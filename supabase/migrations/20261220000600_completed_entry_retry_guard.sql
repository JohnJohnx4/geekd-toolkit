alter table public.loot_buy_completed_entries add column request_payload jsonb;
alter function public.create_completed_loot_buy(uuid,jsonb,numeric,jsonb) rename to create_completed_loot_buy_internal;
revoke all on function public.create_completed_loot_buy_internal(uuid,jsonb,numeric,jsonb) from public,anon,authenticated;
create function public.create_completed_loot_buy(p_request_id uuid,p_entry jsonb,p_cash_amount numeric,p_checks jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare receipt public.loot_buy_completed_entries%rowtype; payload jsonb; buy uuid;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 if p_request_id is null then raise exception 'An entry request ID is required.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 payload:=jsonb_build_object('entry',p_entry,'cash_amount',p_cash_amount,'checks',p_checks);
 select * into receipt from public.loot_buy_completed_entries where request_id=p_request_id;
 if found then
  if receipt.created_by is distinct from auth.uid() then raise exception 'This request belongs to another employee.'; end if;
  if receipt.request_payload is not null and receipt.request_payload<>payload then
   raise exception 'This entry was already recorded with different details. Open Completed Buys to review it; no additional payment was saved.';
  end if;
  return receipt.buy_transaction_id;
 end if;
 buy:=public.create_completed_loot_buy_internal(p_request_id,p_entry,p_cash_amount,p_checks);
 update public.loot_buy_completed_entries set request_payload=payload where request_id=p_request_id;
 return buy;
end;
$$;
revoke all on function public.create_completed_loot_buy(uuid,jsonb,numeric,jsonb) from public,anon;
grant execute on function public.create_completed_loot_buy(uuid,jsonb,numeric,jsonb) to authenticated;
notify pgrst,'reload schema';
