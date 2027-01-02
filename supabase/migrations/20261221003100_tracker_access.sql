-- Global activity is a manager report. Individual buy history remains available to staff.
alter policy employee_read_activity on public.loot_activity_events using (public.tracker_manager());
create function public.tracker_buy_history(p_buy uuid,p_customer uuid default null)
returns setof public.loot_activity_event_summary language sql stable security definer set search_path=public as $$
 select e.* from public.loot_activity_event_summary e join public.loot_buy_transactions b on b.id=p_buy
 where public.employee_can_use_tools() and (e.buy_transaction_id=b.id or
  (e.buy_transaction_id is null and e.customer_id=b.customer_id and p_customer=b.customer_id))
$$;
revoke all on function public.tracker_buy_history(uuid,uuid) from public,anon;
grant execute on function public.tracker_buy_history(uuid,uuid) to authenticated;

-- A bank run must select deposit records so that they cannot be banked twice.
alter function public.record_cash_movement(uuid,text,text,numeric,text,text,integer,integer) rename to record_cash_movement_internal;
revoke all on function public.record_cash_movement_internal(uuid,text,text,numeric,text,text,integer,integer) from public,anon,authenticated;
create function public.record_cash_movement(
 p_id uuid,p_from text,p_to text,p_amount numeric,p_reason text,p_notes text default null,
 p_coin_denomination integer default null,p_coin_rolls integer default null
) returns void language plpgsql security definer set search_path=public as $$
begin
 if lower(trim(p_reason)) in ('bank deposit','register bank deposit') then
   raise exception 'Select the unbanked deposits in Bank Deposit.';
 end if;
 perform public.record_cash_movement_internal(p_id,p_from,p_to,p_amount,p_reason,p_notes,p_coin_denomination,p_coin_rolls);
end $$;
revoke all on function public.record_cash_movement(uuid,text,text,numeric,text,text,integer,integer) from public,anon;
grant execute on function public.record_cash_movement(uuid,text,text,numeric,text,text,integer,integer) to authenticated;
notify pgrst,'reload schema';
