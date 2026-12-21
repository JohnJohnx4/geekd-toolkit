-- Cash reconciliation and the final payment action must either both save or both roll back.
create function public.save_adjusted_loot_buy_payment(
 p_transaction_id uuid,p_cash_amount numeric,p_checks jsonb,p_expected_offer numeric,
 p_expected_cash numeric,p_return_confirmed boolean,p_complete boolean,p_actor_label text
) returns void language plpgsql security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype; c public.loot_safe_cash_entries%rowtype;
 item jsonb; check_amount numeric; check_total numeric:=0; cash_before numeric; remaining numeric; part numeric;
 payout numeric; numbers text[]:='{}'; number text;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required to adjust a payout.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) not in ('needs_payment','ready_for_pickup') or b.payment_reconciliation_required then raise exception 'Only an uncollected, priced buy can have its payout adjusted.'; end if;
 cash_before:=public.buy_cash_prepared(b.id);
 if p_expected_offer is distinct from b.total_cash_offer or p_expected_cash is distinct from cash_before then raise exception 'Payment changed on another device. Close and reopen this payment before adjusting it.'; end if;
 if p_cash_amount is null or p_cash_amount::text in ('NaN','Infinity','-Infinity') or p_cash_amount<0 or p_cash_amount<>round(p_cash_amount,2)
   or jsonb_typeof(p_checks) is distinct from 'array' or p_complete is null then raise exception 'A valid cash/check breakdown is required.'; end if;
 for item in select value from jsonb_array_elements(p_checks) loop
   check_amount:=(item->>'amount')::numeric;
   number:=nullif(trim(item->>'check_number'),'');
   if number is null or number=any(numbers) or exists(select 1 from public.loot_check_entries where buy_transaction_id=b.id and status<>'returned' and check_number=number)
     or check_amount is null or check_amount::text in ('NaN','Infinity','-Infinity') or check_amount<=0 or check_amount<>round(check_amount,2) then raise exception 'Each new check needs a unique number and a valid amount.'; end if;
   numbers:=array_append(numbers,number);
   check_total:=check_total+check_amount;
 end loop;
 payout:=p_cash_amount+public.buy_checks_prepared(b.id)+check_total;
 if payout<=0 or payout>9999999999.99 then raise exception 'Enter a positive payout.'; end if;
 remaining:=greatest(0,cash_before-p_cash_amount);
 if remaining>0 then
   if p_return_confirmed is distinct from true then raise exception 'Confirm the excess cash was returned to the safe.'; end if;
   for c in select * from public.loot_safe_cash_entries where buy_transaction_id=b.id and direction='out' and returned_at is null and cash_returned<amount order by created_at desc,id for update loop
     part:=least(remaining,c.amount-c.cash_returned);
     update public.loot_safe_cash_entries set cash_returned=cash_returned+part where id=c.id;
     remaining:=remaining-part;
     exit when remaining=0;
   end loop;
   insert into public.loot_safe_cash_entries(staff_label,direction,amount,reason,notes,buy_transaction_id,returned_at,returned_by)
   values((select display_name from public.loot_staff_profiles where user_id=auth.uid()),'in',cash_before-p_cash_amount,'Buy change','Excess buy cash returned during payment adjustment',b.id,now(),auth.uid());
   insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
   values('buy_cash_adjusted','Prepared buy cash returned to safe',b.customer_id,b.id,
     jsonb_build_object('before',jsonb_build_object('cash_prepared',cash_before),'after',jsonb_build_object('cash_prepared',p_cash_amount),'cash_returned',cash_before-p_cash_amount));
 end if;
 perform public.adjust_loot_buy_payout(b.id,payout,b.total_cash_offer,public.buy_cash_prepared(b.id),true);
 if p_complete then perform public.complete_loot_buy_payment_plan(b.id,p_cash_amount,p_checks,p_actor_label);
 else perform public.prepare_loot_buy_payment_plan(b.id,p_cash_amount,p_checks,p_actor_label); end if;
end;
$$;
revoke all on function public.save_adjusted_loot_buy_payment(uuid,numeric,jsonb,numeric,numeric,boolean,boolean,text) from public,anon;
grant execute on function public.save_adjusted_loot_buy_payment(uuid,numeric,jsonb,numeric,numeric,boolean,boolean,text) to authenticated;
notify pgrst,'reload schema';
