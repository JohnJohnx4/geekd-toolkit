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
  return result;
end;
$$;
notify pgrst,'reload schema';
