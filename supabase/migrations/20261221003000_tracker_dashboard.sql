-- One bounded dashboard response instead of downloading every seller's ID and entire buy history.
create or replace function public.buy_desk(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare
  today date := (now() at time zone 'America/New_York')::date;
  staff public.loot_staff_profiles%rowtype;
  approval_threshold numeric;
  approver boolean := public.has_employee_permission('high_value_approval');
  reports boolean;
  result jsonb;
begin
  if not public.employee_can_use_tools() or p_days is null or p_days not in (1,7,30) then raise exception 'Invalid dashboard access.'; end if;
  select * into strict staff from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  reports := staff.role in ('card_supervisor','manager','owner','super_admin');
  select threshold into strict approval_threshold from public.employee_approval_rules where action='buy_payout';
  with active as (
    select b.id,b.buy_type,b.submitted_at,c.name,b.updated_at,public.buy_card_reason(b) as card_review_note,b.total_cash_offer,b.total_appraised_value,
      public.loot_buy_stage(b) stage,
      exists(select 1 from public.loot_buy_transaction_staff s where s.transaction_id=b.id and s.role='priced_by' and s.staff_id=staff.id) mine,
      (public.buy_card_reason(b) is not null or b.total_cash_offer>=approval_threshold) and not public.buy_has_approval(b) pending
    from public.loot_buy_transactions b join public.loot_customers c on c.id=b.customer_id
    where b.customer_decision is null and b.contact_status<>'picked_up' and not b.payment_review
  ), paid as (
    select b.id,b.buy_type,c.name,b.total_cash_offer,b.total_appraised_value,
      coalesce((b.decision_recorded_at at time zone 'America/New_York')::date,b.transaction_date) paid_on
    from public.loot_buy_transactions b join public.loot_customers c on c.id=b.customer_id
    where reports and b.customer_decision='accepted' and not b.passed_on
  ), purchases as (
    select * from paid where paid_on between today-(p_days-1) and today
  ), days as (
    select today-n as day from generate_series(0,p_days-1) n
  ), daily as (
    select d.day,count(p.id) as count,coalesce(sum(p.total_cash_offer),0) as total
    from days d left join purchases p on p.paid_on=d.day group by d.day
  ), exceptions as (
    select id,name,buy_type,total_cash_offer,total_appraised_value,paid_on,
      case when total_cash_offer<=0 or total_appraised_value<=0 then 'Missing price or payout'
        when total_cash_offer>total_appraised_value then 'Paid above market'
        when public.buy_cash_prepared(id)+public.buy_checks_prepared(id)<>total_cash_offer then 'Payment logs do not match'
      end reason
    from purchases where approver
  )
  select jsonb_build_object(
    'held',(select count(*) from public.loot_buy_transactions where payment_review),
    'oldest',coalesce((select jsonb_agg(q order by submitted_at,id) from (select id,name,buy_type,submitted_at from active where stage='in_progress' order by submitted_at,id limit 10) q),'[]'),
    'periods',case when reports then (select jsonb_build_object(
       'today',coalesce(sum(total_cash_offer) filter(where paid_on=today),0),
       'transactions',count(*) filter(where paid_on=today),
       'week',coalesce(sum(total_cash_offer) filter(where paid_on>=date_trunc('week',today)::date),0),
       'month',coalesce(sum(total_cash_offer) filter(where paid_on>=date_trunc('month',today)::date),0),
       'average',round(avg(total_cash_offer/nullif(total_appraised_value,0))*100,1))
      from paid where paid_on<=today) end,
    'threshold',approval_threshold,'can_approve',approver,'can_price',public.can_manage_buy_workflow(),
    'submitted',(select count(*) from public.loot_customer_buy_submissions where tablet_id is not null and status='submitted'),
    'waiting',(select count(*) from active where stage='needs_pricing'),
    'pricing',(select count(*) from active where stage='in_progress'),
    'funding',(select count(*) from active where stage='needs_payment'),
    'ready',(select count(*) from active where stage='ready_for_pickup'),
    'queue',coalesce((select jsonb_agg(q order by submitted_at,id) from (select id,name,buy_type,submitted_at from active where stage='needs_pricing' order by submitted_at,id limit 8) q),'[]'),
    'mine',coalesce((select jsonb_agg(a order by submitted_at,id) from active a where mine and stage='in_progress'),'[]'),
    'reviews',coalesce((select jsonb_agg(a order by submitted_at,id) from active a where approver and pending and stage in ('needs_payment','ready_for_pickup')),'[]'),
    'exceptions',coalesce((select jsonb_agg(e order by paid_on desc,id) from exceptions e where reason is not null),'[]'),
    'report',case when reports then jsonb_build_object(
      'count',(select count(*) from purchases),
      'paid',(select coalesce(sum(total_cash_offer),0) from purchases),
      'market',(select coalesce(sum(total_appraised_value),0) from purchases),
      'daily',(select jsonb_agg(d order by day) from daily d)
    ) end
  ) into result;
  return result;
end;
$$;
revoke all on function public.buy_desk(integer) from public,anon;
grant execute on function public.buy_desk(integer) to authenticated;
notify pgrst,'reload schema';
