alter table public.loot_cash_counts add column notes text;

create function public.save_safe_count(p_id uuid,p_day date,p_source text,p_phase text,p_quantities jsonb,p_notes text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if length(p_notes)>500 then raise exception 'Notes must be at most 500 characters.'; end if;
  perform pg_advisory_xact_lock(194621,1);
  if exists(select from public.loot_cash_counts where id=p_id and counted_by=auth.uid()) then return; end if;
  perform public.record_cash_count(p_id,p_day,p_source,p_phase,p_quantities);
  update public.loot_cash_counts set notes=nullif(trim(p_notes),'') where id=p_id and counted_by=auth.uid();
  if not found then raise exception 'Could not save count.'; end if;
end;
$$;

create function public.safe_history(p_counts boolean,p_start date,p_end date,p_source text,p_kind text,p_page integer)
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
    into result from public.register_cash_sessions where phase='closing' and bank_deposited_at is null and safe_drop_cents>0;
  else
    with movements as (
      select e.id,e.entry_at,e.cash_source,e.direction,e.amount,e.reason,e.notes,e.buy_transaction_id,
        e.coin_denomination,e.coin_rolls,coalesce(e.staff_label,s.display_name) as staff_label,
        case when e.buy_transaction_id is not null then 'Buy'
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
        and (p_source is null or cash_source=p_source) and (p_kind is null or kind=p_kind)
    ), page as (select * from history order by entry_at desc,id desc,direction limit 50 offset p_page*50)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(p order by entry_at desc,id desc,direction) from page p),'[]'::jsonb),
      'total',count(*),'cash_out',coalesce(sum(amount) filter(where direction='out'),0),
      'cash_in',coalesce(sum(amount) filter(where direction in ('in','internal')),0),
      'buys',count(distinct buy_transaction_id) filter(where direction='out'),
      'buy_paid',coalesce(sum(amount) filter(where direction='out' and buy_transaction_id is not null),0))
    into result from history;
  end if;
  return result;
end;
$$;
revoke all on function public.safe_history(boolean,date,date,text,text,integer), public.save_safe_count(uuid,date,text,text,jsonb,text) from public,anon;
grant execute on function public.safe_history(boolean,date,date,text,text,integer), public.save_safe_count(uuid,date,text,text,jsonb,text) to authenticated;
notify pgrst,'reload schema';
