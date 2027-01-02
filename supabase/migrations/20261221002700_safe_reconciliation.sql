-- Safe estimates are anchored to a physical count. Old combined counts retain
-- their recorded amounts; remove only their roll component from the bills baseline.
create function public.safe_buy_balance(cutoff timestamptz, purchases_only boolean)
returns numeric language sql stable set search_path=public as $$
 with anchor as (
  select counted_at,counted_amount
    - coalesce((quantities->>'roll_25')::numeric,0)*10 - coalesce((quantities->>'roll_10')::numeric,0)*5
    - coalesce((quantities->>'roll_5')::numeric,0)*2 - coalesce((quantities->>'roll_1')::numeric,0)*0.5 bills
  from public.loot_cash_counts where cash_source='buy' and counted_at<cutoff order by counted_at desc,id desc limit 1
 )
 select bills+coalesce((select sum(case direction when 'in' then amount else -amount end)
  from public.loot_safe_cash_entries where cash_source='buy' and created_at>anchor.counted_at and created_at<cutoff
  and (not purchases_only or (direction='out' and (buy_transaction_id is not null or reason='Buy')))),0) from anchor
$$;
create function public.safe_roll_inventory(cutoff timestamptz)
returns table(denomination int,quantity bigint,unit numeric) language sql stable set search_path=public as $$
 with anchor as (
   select counted_at,quantities,cash_source from public.loot_cash_counts
   where counted_at<cutoff and (cash_source='coins' or (cash_source='buy' and quantities ? 'roll_25'))
   order by counted_at desc,id desc limit 1
 )
 select d,coalesce((quantities->>(case when cash_source='buy' then 'roll_' else '' end||d))::bigint,0)
   +coalesce((select sum(case e.direction when 'in' then e.coin_rolls else -e.coin_rolls end)
    from public.loot_safe_cash_entries e where e.cash_source='coins' and e.coin_denomination=d
    and e.created_at>coalesce(a.counted_at,'-infinity') and e.created_at<cutoff),0),u
 from (values(25,10::numeric),(10,5),(5,2),(1,0.50)) den(d,u) left join anchor a on true
$$;
revoke all on function public.safe_buy_balance(timestamptz,boolean),public.safe_roll_inventory(timestamptz) from public,anon,authenticated;

-- A bank batch may include closing sheets and standalone deposit records.
alter table public.loot_safe_cash_entries add column bank_entry_id uuid references public.loot_safe_cash_entries(id);
create view public.pending_safe_deposits with (security_invoker=true) as
 select id,business_day,recorded_at,staff_label,safe_drop_cents,'closing'::text origin from public.register_cash_sessions
 where phase='closing' and safe_drop_cents>0 and bank_deposited_at is null
 union all
 select id,(entry_at at time zone 'America/New_York')::date,entry_at,staff_label,(amount*100)::bigint,'cash'
 from public.loot_safe_cash_entries where cash_source='register' and reason='Deposit' and direction='in'
   and transfer_id is null and bank_entry_id is null;
revoke all on public.pending_safe_deposits from public,anon,authenticated;

create or replace function public.deposit_register_batch(p_sessions uuid[],p_reference text)
returns void language plpgsql security definer set search_path=public as $$
declare employee public.loot_staff_profiles; item uuid; deposit public.loot_safe_cash_entries; bank uuid;
begin
 select * into employee from public.loot_staff_profiles where user_id=auth.uid() and is_active and role in ('manager','super_admin');
 if not found then raise exception 'Manager access required.'; end if;
 if coalesce(cardinality(p_sessions),0)=0 or coalesce(length(trim(p_reference)),0) not between 1 and 100 then raise exception 'Choose deposits and enter a bank reference.'; end if;
 perform pg_advisory_xact_lock(194621,1);
 foreach item in array p_sessions loop
   if exists(select from public.register_cash_sessions where id=item) then
     perform public.deposit_register_safe_drop(item,p_reference);
   else
     select * into deposit from public.loot_safe_cash_entries where id=item and cash_source='register'
       and reason='Deposit' and direction='in' and transfer_id is null for update;
     if not found then raise exception 'Deposit not found.'; end if;
     if deposit.bank_entry_id is not null then
       if exists(select from public.loot_safe_cash_entries where id=deposit.bank_entry_id and notes=trim(p_reference) and created_by=auth.uid()) then continue; end if;
       raise exception 'This deposit is already banked.';
     end if;
     insert into public.loot_safe_cash_entries(cash_source,staff_id,staff_label,entry_at,direction,amount,reason,notes,created_by)
       values('register',employee.id,employee.display_name,clock_timestamp(),'out',deposit.amount,'Bank Deposit',trim(p_reference),auth.uid())
       returning id into bank;
     update public.loot_safe_cash_entries set bank_entry_id=bank where id=item;
   end if;
 end loop;
end $$;

create or replace function public.record_cash_movement(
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
  select * into employee from public.loot_staff_profiles where user_id=auth.uid() and is_active and role in ('manager','super_admin','lead','card_supervisor');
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
      select quantity into on_hand from public.safe_roll_inventory(occurred_at) where denomination=p_coin_denomination;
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

create or replace function public.record_cash_count(p_id uuid,p_day date,p_source text,p_phase text,p_quantities jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare
  employee public.loot_staff_profiles%rowtype;
  counted_at timestamptz;
  current_day date;
  cutoff timestamptz;
  denomination text;
  quantity text;
  unit_cents integer;
  counted_cents bigint := 0;
  expected numeric;
begin
  select * into employee from public.loot_staff_profiles where user_id=auth.uid() and is_active and role<>'guest';
  if not found then raise exception 'Employee access required.'; end if;
  if exists(select from public.loot_cash_counts c where c.id=p_id and c.counted_by=auth.uid()) then return; end if;
  if p_id is null or p_source is null or p_source not in ('register','buy','show','coins')
    or p_phase is null or p_phase not in ('opening','closing')
    or jsonb_typeof(p_quantities) is distinct from 'object' or p_quantities='{}'::jsonb then
    raise exception 'Select a source and enter a count.';
  end if;
  for denomination,quantity in select key,value from jsonb_each_text(p_quantities) loop
    if quantity is null or quantity !~ '^(0|[1-9][0-9]{0,5})$' then
      raise exception 'Enter whole quantities from 0 to 999999.';
    end if;
    if p_source='coins' then
      unit_cents:=case denomination when '1' then 50 when '5' then 200 when '10' then 500 when '25' then 1000 end;
    elsif denomination in ('1','5','10','25','50','100','200','500','1000','2000','5000','10000') then
      unit_cents:=denomination::integer;
    else unit_cents:=null;
    end if;
    if unit_cents is null then raise exception 'Unknown cash denomination.'; end if;
    counted_cents:=counted_cents+unit_cents::bigint*quantity::bigint;
  end loop;
  perform pg_advisory_xact_lock(194621,1);
  counted_at:=clock_timestamp();
  current_day:=((counted_at at time zone 'America/New_York')-interval '6 hours')::date;
  if p_day is distinct from current_day then raise exception 'The business day changed. Refresh the cash log before counting.'; end if;
  cutoff:=(current_day+time '06:00') at time zone 'America/New_York';
  select coalesce(sum(case direction when 'in' then amount else -amount end),0) into expected
    from public.loot_safe_cash_entries e where e.cash_source=p_source
      and case when p_phase='opening' then e.entry_at<cutoff else e.entry_at<=counted_at end;
  if p_source='buy' then
    expected:=coalesce(public.safe_buy_balance(counted_at,true),counted_cents/100.0);
  elsif p_source='coins' then
    select sum(quantity*unit) into expected from public.safe_roll_inventory(counted_at);
  end if;
  insert into public.loot_cash_counts(id,business_day,cash_source,phase,quantities,counted_amount,expected_amount,counted_at,counted_by,staff_label)
  values(p_id,current_day,p_source,p_phase,p_quantities,counted_cents/100.0,expected,counted_at,auth.uid(),employee.display_name)
  on conflict (id) do nothing;
end;
$$;

-- Closing sessions are the durable record of cash moved from tills to the safe.
-- Show that custody change in the register log without adding a ledger credit/debit.
create or replace function public.cash_ledger_day(p_day date default null) returns jsonb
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
  ), movements as (
    select e.id,e.entry_at,e.created_at,e.cash_source,e.direction,e.amount,e.reason,e.notes,e.buy_transaction_id,
      e.coin_denomination,e.coin_rolls,e.transfer_id,coalesce(e.staff_label,s.display_name) as staff_label
    from public.loot_safe_cash_entries e left join public.loot_staff_profiles s on s.user_id=e.created_by
    where e.entry_at>=period_start and e.entry_at<period_end
    union all
    select r.id,r.recorded_at,r.recorded_at,'register','internal',r.safe_drop_cents/100.0,
      'Safe Deposit',r.notes,null,null,null,null,r.staff_label
    from public.register_cash_sessions r
    where r.business_day=report_day and r.phase='closing' and r.safe_drop_cents>0
  ), daily as (
    select * from movements order by entry_at desc,created_at desc,id desc,direction limit 201
  ), entries as (
    select * from daily order by entry_at desc,created_at desc,id desc,direction limit 200
  )
  select jsonb_build_object('day',report_day,'current_day',today,'opens_at',period_start,'closes_at',period_end,
    'totals',coalesce((select jsonb_object_agg(cash_source,to_jsonb(t)-'cash_source') from totals t),'{}'::jsonb),
    'rolls',coalesce((select jsonb_object_agg(denomination,quantity) from rolls),'{}'::jsonb),
    'entries',coalesce((select jsonb_agg(e order by entry_at desc,created_at desc,id desc,direction) from entries e),'[]'::jsonb),
    'has_more',(select count(*)>200 from daily)) into result;
  -- Keep ordinary inflows/outflows, but replace cumulative ledger estimates.
  result:=jsonb_set(result,'{totals,buy}',coalesce(result#>'{totals,buy}','{"deposits":0,"withdrawals":0}')||
    jsonb_build_object('opening',coalesce(public.safe_buy_balance(period_start,false),0),
      'closing',coalesce(public.safe_buy_balance(period_end,false),0),
      'expected',public.safe_buy_balance(period_end,true)));
  result:=jsonb_set(result,'{totals,coins}',coalesce(result#>'{totals,coins}','{"deposits":0,"withdrawals":0}')||
    jsonb_build_object('opening',(select sum(quantity*unit) from public.safe_roll_inventory(period_start)),
      'closing',(select sum(quantity*unit) from public.safe_roll_inventory(period_end))));
  return result||jsonb_build_object('rolls',(select jsonb_object_agg(denomination,quantity) from public.safe_roll_inventory(period_end)),
    'pending_value',(select coalesce(sum(safe_drop_cents),0)/100.0 from public.pending_safe_deposits));
end;
$$;


create or replace function public.register_cash_workspace() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare today date:=((now() at time zone 'America/New_York')-interval '6 hours')::date; employee_role text;
begin
  select role into employee_role from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  if employee_role is null or employee_role not in ('lead','manager','super_admin') then raise exception 'Lead access required.'; end if;
  return jsonb_build_object('day',today,'can_deposit',employee_role in ('manager','super_admin'),
    'buy_expected_cents',coalesce((public.cash_ledger_day(today)#>>'{totals,buy,expected}')::numeric*100,0),
    'previous_close',(select to_jsonb(s) from public.register_cash_sessions s where s.phase='closing' and s.business_day<today order by s.business_day desc limit 1),
    'sessions',coalesce((select jsonb_agg(s order by business_day desc,recorded_at desc) from
      (select * from public.register_cash_sessions order by business_day desc,recorded_at desc limit 60) s),'[]'::jsonb),
    'pending',coalesce((select jsonb_agg(s order by business_day) from public.pending_safe_deposits s),'[]'::jsonb));
end;
$$;
create or replace function public.safe_history(p_counts boolean,p_start date,p_end date,p_source text,p_kind text,p_page integer)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare
  start_at timestamptz := (p_start+time '06:00') at time zone 'America/New_York';
  end_at timestamptz := ((p_end+1)+time '06:00') at time zone 'America/New_York';
  result jsonb;
begin
  if not public.employee_can_use_tools() then raise exception 'Employee access required.'; end if;
  if p_start>p_end or p_page<0 or p_page is null then raise exception 'Invalid date range or page.'; end if;
  if p_counts then
    with history as (
      select c.id,c.business_day,c.cash_source,c.phase,c.counted_at,c.staff_label,c.counted_amount,c.expected_amount,
        coalesce(c.notes,r.notes) as notes,c.quantities
      from public.loot_cash_counts c left join public.register_cash_sessions r on r.id=c.id and r.phase='opening'
      where (p_start is null or c.business_day>=p_start) and (p_end is null or c.business_day<=p_end)
        and (p_source is null or c.cash_source=p_source)
    ), page as (select * from history order by counted_at desc,id desc limit 50 offset p_page*50)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(p order by counted_at desc,id desc) from page p),'[]'::jsonb),
      'total',(select count(*) from history),'pending',count(*),'pending_value',coalesce(sum(safe_drop_cents),0)/100.0)
    into result from public.pending_safe_deposits;
  else
    with movements as (
      select e.id,e.entry_at,e.cash_source,e.direction,e.amount,e.reason,e.notes,e.buy_transaction_id,
        e.coin_denomination,e.coin_rolls,coalesce(e.staff_label,s.display_name) as staff_label,
        case when e.buy_transaction_id is not null then 'Buy'
          when e.reason in ('Buy','Cash for Safe','Deposit','Bank Deposit','Coins','Other') then e.reason
          when e.reason='Bank deposit' then 'Bank Deposit'
          when e.coin_rolls is not null then 'Coins'
          when e.reason in ('Register bank deposit','Deposit show cash at bank') then 'Bank Deposit'
          when e.transfer_id is not null then 'Transfer'
          when e.direction='in' then 'Cash for Safe' else 'Other' end as kind
      from public.loot_safe_cash_entries e left join public.loot_staff_profiles s on s.user_id=e.created_by
      union all
      select id,recorded_at,'register','internal',safe_drop_cents/100.0,'Safe Deposit',notes,null,null,null,staff_label,'Deposit'
      from public.register_cash_sessions where phase='closing' and safe_drop_cents>0
    ), history as (
      select * from movements where (start_at is null or entry_at>=start_at) and (end_at is null or entry_at<end_at)
        and (p_source is null or cash_source=p_source) and (p_kind is null or kind=any(string_to_array(p_kind,',')))
    ), page as (select * from history order by entry_at desc,id desc,direction limit 50 offset p_page*50)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(p order by entry_at desc,id desc,direction) from page p),'[]'::jsonb),
      'total',count(*),'cash_out',coalesce(sum(amount) filter(where direction='out'),0),
      'cash_in',coalesce(sum(amount) filter(where direction in ('in','internal')),0),
      'buys',count(distinct coalesce(buy_transaction_id,id)) filter(where direction='out' and kind='Buy'),
      'buy_paid',coalesce(sum(amount) filter(where direction='out' and kind='Buy'),0))
    into result from history;
  end if;
  return result;
end;
$$;


notify pgrst,'reload schema';
