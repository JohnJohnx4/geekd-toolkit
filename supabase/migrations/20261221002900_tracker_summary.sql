-- The anchor uses clock_timestamp(); now() would predate counts in the same transaction.
alter table public.loot_safe_cash_entries alter column created_at set default clock_timestamp();

create function public.tracker_daily_summary() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare ledger jsonb; day_start timestamptz; day_end timestamptz; staff text;
begin
 select display_name into staff from public.loot_staff_profiles where user_id=auth.uid() and is_active and role in ('manager','super_admin','lead','card_supervisor');
 if not found then raise exception 'Lead or supervisor access required.'; end if;
 ledger:=public.cash_ledger_day();
 day_start:=(ledger->>'opens_at')::timestamptz;
 day_end:=(ledger->>'closes_at')::timestamptz;
 return jsonb_build_object('day',ledger->>'day','poster',staff,'bills',ledger#>'{totals,buy,closing}',
 'has_count',ledger#>>'{totals,buy,expected}' is not null,'deposits',ledger->'pending_value','coins',ledger#>'{totals,coins,closing}',
 'rolls',ledger->'rolls',
 'counts',(select jsonb_object_agg(phase,counted_amount) from public.cash_count_summary((ledger->>'day')::date) where cash_source='buy'),
 'movements',(select jsonb_object_agg(kind,jsonb_build_array(incoming,outgoing)) from (
   select kind,sum(incoming) incoming,sum(outgoing) outgoing from (
    select case when buy_transaction_id is not null then 'Buy'
     when reason in ('Register bank deposit','Bank Deposit','Bank deposit','Deposit show cash at bank') then 'Bank Deposit'
     when reason='Coins' or cash_source='coins' then 'Coins'
     when reason in ('Deposit','Cash for Safe','Buy') then reason when transfer_id is not null then 'Transfer' else 'Other' end kind,
     case direction when 'in' then amount else 0 end incoming,case direction when 'out' then amount else 0 end outgoing
    from public.loot_safe_cash_entries where entry_at>=day_start and entry_at<day_end
    union all select 'Deposit',safe_drop_cents/100.0,0 from public.register_cash_sessions
     where recorded_at>=day_start and recorded_at<day_end and phase='closing' and safe_drop_cents>0
   ) movements group by kind
 ) totals),
 'completed',count(*) filter(where customer_decision='accepted' and not passed_on and decision_recorded_at>=day_start and decision_recorded_at<day_end),
 'open',count(*) filter(where customer_decision is null and contact_status<>'picked_up'),
 'review',count(*) filter(where payment_review),
 'needed',coalesce(sum(greatest(total_cash_offer-public.buy_cash_prepared(id)-public.buy_checks_prepared(id),0))
   filter(where customer_decision is null and contact_status<>'picked_up' and not payment_review and not cash_ready and pricing_completed_at is not null),0))
 from public.loot_buy_transactions;
end $$;
revoke all on function public.tracker_daily_summary() from public,anon;
grant execute on function public.tracker_daily_summary() to authenticated;

create function public.tracker_pickups() returns bigint language sql stable security definer set search_path=public as $$
 select count(*) from public.loot_buy_transactions where public.employee_can_use_tools()
  and customer_decision is null and contact_status<>'picked_up' and not is_in_progress and cash_ready and not payment_review
$$;
revoke all on function public.tracker_pickups() from public,anon;
grant execute on function public.tracker_pickups() to authenticated;
notify pgrst,'reload schema';
