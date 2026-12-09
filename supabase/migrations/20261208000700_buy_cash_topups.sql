drop index public.loot_buy_active_cash_idx;
create index loot_buy_active_cash_idx on public.loot_safe_cash_entries(buy_transaction_id)
where buy_transaction_id is not null and direction='out' and returned_at is null;
create or replace function public.prepare_loot_buy_payment_plan(p_transaction_id uuid,p_cash_amount numeric,p_checks jsonb,p_actor_label text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; item jsonb; cash_total numeric;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) not in ('needs_payment','ready_for_pickup') then raise exception 'Finish pricing before preparing payment.'; end if;
 if p_cash_amount is null or p_cash_amount < 0 or p_cash_amount <> round(p_cash_amount,2) or jsonb_typeof(p_checks) is distinct from 'array' then raise exception 'A valid payment breakdown is required.'; end if;
 for item in select value from jsonb_array_elements(p_checks) loop
   perform public.prepare_loot_buy_check(b.id,item->>'check_number',(item->>'amount')::numeric);
 end loop;
 cash_total:=public.buy_cash_prepared(b.id);
 if p_cash_amount < cash_total then raise exception 'Reconcile existing cash before reducing its amount.'; end if;
 if p_cash_amount+public.buy_checks_prepared(b.id)>b.total_cash_offer then raise exception 'Payments exceed the agreed payout.'; end if;
 if p_cash_amount>cash_total then
   insert into public.loot_safe_cash_entries(staff_label,direction,amount,reason,notes,buy_transaction_id)
   values((select display_name from public.loot_staff_profiles where user_id=auth.uid()),'out',p_cash_amount-cash_total,'Buy','Cash pulled from safe for buy bag',b.id);
 end if;
 update public.loot_buy_transactions set cash_ready=(public.buy_cash_prepared(b.id)+public.buy_checks_prepared(b.id)=b.total_cash_offer and b.total_cash_offer>0),updated_at=now() where id=b.id;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_funding_saved','Cash/check payment prepared for buy bag',b.customer_id,b.id,jsonb_build_object('cash_total',p_cash_amount,'cash_pulled',p_cash_amount-cash_total,'check_total',public.buy_checks_prepared(b.id)));
end;
$$;
create trigger assert_linked_cash_approval before update of buy_transaction_id on public.loot_safe_cash_entries
for each row when(new.buy_transaction_id is not null and old.buy_transaction_id is distinct from new.buy_transaction_id and new.direction='out') execute function public.assert_buy_funding_approval();
notify pgrst,'reload schema';
