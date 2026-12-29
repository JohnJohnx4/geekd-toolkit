-- Existing safe entries remain in Buy Cash, including linked withdrawals and returns.
alter table public.loot_safe_cash_entries
  add column cash_source text not null default 'buy',
  add column transfer_id uuid,
  add column coin_denomination integer,
  add column coin_rolls integer,
  add constraint cash_ledger_source check (cash_source in ('register','buy','show','coins')),
  add constraint linked_cash_is_buy_cash check (buy_transaction_id is null or cash_source='buy'),
  add constraint valid_coin_ledger_entry check (
    (cash_source<>'coins' and coin_denomination is null and coin_rolls is null)
    or (cash_source='coins' and coin_denomination is not null and coin_rolls is not null
      and coin_rolls between 1 and 10000 and coin_denomination in (1,5,10,25)
      and amount=coin_rolls*(case coin_denomination when 1 then 0.50 when 5 then 2 when 10 then 5 when 25 then 10 end))
  );

-- Manual movements are append-only. Existing buy RPCs still write their linked records.
revoke insert, update, delete on public.loot_safe_cash_entries from public, anon, authenticated;

create function public.record_cash_movement(
  p_id uuid, p_from text, p_to text, p_amount numeric, p_reason text,
  p_notes text default null, p_coin_denomination integer default null, p_coin_rolls integer default null
) returns void language plpgsql security definer set search_path=public as $$
declare
  employee public.loot_staff_profiles%rowtype;
  amount_value numeric := p_amount;
  on_hand bigint;
  occurred_at timestamptz;
  reason_label text := trim(p_reason);
begin
  select * into employee from public.loot_staff_profiles where user_id=auth.uid() and is_active and role<>'guest';
  if not found then raise exception 'Employee access required.'; end if;
  if p_id is null or p_from is null or p_to is null or p_from=p_to
    or p_from not in ('external','register','buy','show','coins')
    or p_to not in ('external','register','buy','show','coins')
    or coalesce(length(reason_label),0) not between 1 and 100 or length(coalesce(p_notes,''))>500 then
    raise exception 'Choose different locations and enter a reason.';
  end if;

  -- Serialize manual actions for inventory and retry safety across employee devices.
  perform pg_advisory_xact_lock(194621,1);
  if exists(select from public.loot_safe_cash_entries where id=p_id and created_by=auth.uid() and buy_transaction_id is null) then return; end if;
  occurred_at := clock_timestamp();

  if 'coins' in (p_from,p_to) then
    if p_coin_denomination is null or p_coin_denomination not in (1,5,10,25)
      or p_coin_rolls is null or p_coin_rolls not between 1 and 10000
      or (p_from='coins' and p_to<>'register')
      or (p_to='coins' and p_from not in ('external','register')) then
      raise exception 'Select a valid denomination, roll count, and location.';
    end if;
    amount_value := p_coin_rolls*(case p_coin_denomination when 1 then 0.50 when 5 then 2 when 10 then 5 when 25 then 10 end);
    if p_from='coins' then
      select coalesce(sum(case direction when 'in' then coin_rolls else -coin_rolls end),0) into on_hand
      from public.loot_safe_cash_entries where cash_source='coins' and coin_denomination=p_coin_denomination;
      if p_coin_rolls>on_hand then raise exception 'There are not enough rolls of that denomination in the safe.'; end if;
    end if;
  elsif p_coin_denomination is not null or p_coin_rolls is not null then
    raise exception 'Roll counts are only for the coin safe.';
  end if;

  if amount_value is null or amount_value not between 0.01 and 9999999999.99 or amount_value<>round(amount_value,2) then
    raise exception 'Enter a positive dollar amount with at most two decimal places.';
  end if;
  if p_from<>'external' then
    insert into public.loot_safe_cash_entries(id,cash_source,transfer_id,coin_denomination,coin_rolls,staff_id,staff_label,entry_at,direction,amount,reason,notes,created_by)
    values(p_id,p_from,case when p_to<>'external' then p_id end,case when p_from='coins' then p_coin_denomination end,
      case when p_from='coins' then p_coin_rolls end,employee.id,employee.display_name,occurred_at,'out',amount_value,reason_label,nullif(trim(p_notes),''),auth.uid());
  end if;
  if p_to<>'external' then
    insert into public.loot_safe_cash_entries(id,cash_source,transfer_id,coin_denomination,coin_rolls,staff_id,staff_label,entry_at,direction,amount,reason,notes,created_by)
    values(case when p_from='external' then p_id else gen_random_uuid() end,p_to,case when p_from<>'external' then p_id end,
      case when p_to='coins' then p_coin_denomination end,case when p_to='coins' then p_coin_rolls end,employee.id,employee.display_name,
      occurred_at,'in',amount_value,reason_label,nullif(trim(p_notes),''),auth.uid());
  end if;
end;
$$;

create function public.cash_ledger_day(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare
  today date := ((now() at time zone 'America/New_York')-interval '6 hours')::date;
  report_day date := coalesce(p_day,today);
  period_start timestamptz := (report_day+time '06:00') at time zone 'America/New_York';
  period_end timestamptz := ((report_day+1)+time '06:00') at time zone 'America/New_York';
  result jsonb;
begin
  if not public.employee_can_use_tools() then raise exception 'Employee access required.'; end if;
  if not isfinite(report_day) or report_day>today then raise exception 'Select a current or past business day.'; end if;
  with totals as (
    select cash_source,
      coalesce(sum(case direction when 'in' then amount else -amount end) filter(where entry_at<period_start),0) as opening,
      coalesce(sum(case direction when 'in' then amount else -amount end),0) as closing,
      coalesce(sum(amount) filter(where direction='in' and entry_at>=period_start),0) as deposits,
      coalesce(sum(amount) filter(where direction='out' and entry_at>=period_start),0) as withdrawals
    from public.loot_safe_cash_entries where entry_at<period_end group by cash_source
  ), rolls as (
    select coin_denomination as denomination,sum(case direction when 'in' then coin_rolls else -coin_rolls end) as quantity
    from public.loot_safe_cash_entries where cash_source='coins' and entry_at<period_end group by coin_denomination
  ), daily as (
    select * from public.loot_safe_cash_entries where entry_at>=period_start and entry_at<period_end
    order by entry_at desc,created_at desc,id desc limit 201
  ), entries as (
    select d.id,d.entry_at,d.created_at,d.cash_source,d.direction,d.amount,d.reason,d.notes,d.buy_transaction_id,
      d.coin_denomination,d.coin_rolls,d.transfer_id,coalesce(d.staff_label,s.display_name) as staff_label
    from daily d left join public.loot_staff_profiles s on s.user_id=d.created_by
    order by d.entry_at desc,d.created_at desc,d.id desc limit 200
  )
  select jsonb_build_object('day',report_day,'current_day',today,'opens_at',period_start,'closes_at',period_end,
    'totals',coalesce((select jsonb_object_agg(cash_source,to_jsonb(t)-'cash_source') from totals t),'{}'::jsonb),
    'rolls',coalesce((select jsonb_object_agg(denomination,quantity) from rolls),'{}'::jsonb),
    'entries',coalesce((select jsonb_agg(e order by entry_at desc,created_at desc,id desc) from entries e),'[]'::jsonb),
    'has_more',(select count(*)>200 from daily)) into result;
  return result;
end;
$$;

revoke all on function public.record_cash_movement(uuid,text,text,numeric,text,text,integer,integer),public.cash_ledger_day(date) from public,anon,authenticated;
grant execute on function public.record_cash_movement(uuid,text,text,numeric,text,text,integer,integer),public.cash_ledger_day(date) to authenticated;
notify pgrst,'reload schema';
