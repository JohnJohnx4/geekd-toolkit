begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-000000000501','workflow-sup@example.invalid',now()),
 ('00000000-0000-0000-0000-000000000502','workflow-staff@example.invalid',now());
insert into public.loot_staff_profiles(user_id,display_name,role) values
 ('00000000-0000-0000-0000-000000000501','Workflow Supervisor','card_supervisor'),
 ('00000000-0000-0000-0000-000000000502','Workflow Retail','staff');
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000501',true);
do $$
declare seller uuid; buy uuid; other uuid; n integer; current_stage text;
begin
 insert into public.loot_customers(name) values('Workflow test seller') returning id into seller;
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(seller,'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon')) returning id into buy;
 select public.loot_buy_stage(b) into current_stage from public.loot_buy_transactions b where id=buy;
 if current_stage <> 'needs_pricing' then raise exception 'Wrong initial state'; end if;
 begin
  update public.loot_buy_transactions set cash_ready=true where id=buy;
  raise exception 'Direct state change accepted';
 exception when raise_exception then if sqlerrm <> 'Use the contextual buy workflow actions to change state.' then raise; end if; end;
 perform public.transition_loot_buy(buy,'start','','needs_pricing');
 perform public.finish_loot_buy_workspace(buy,jsonb_build_object('priced_card_count',20,'pricing_notes','Priced','appraised_value',200,'cash_offer',100,'bulk_appraised_value',0,'bulk_cash_offer',0));
 perform public.prepare_loot_buy_payment_plan(buy,30,'[]','Sup');
 if (select cash_ready from public.loot_buy_transactions where id=buy) then raise exception 'Partial cash marked ready'; end if;
 perform public.prepare_loot_buy_payment_plan(buy,60,'[]','Retry');
 perform public.prepare_loot_buy_payment_plan(buy,60,'[]','Retry again');
 if public.buy_cash_prepared(buy) <> 60 then raise exception 'Cash top-up target is incorrect'; end if;
 perform public.prepare_loot_buy_payment_plan(buy,60,jsonb_build_array(jsonb_build_object('check_number','WORKFLOW-'||buy,'amount',40)),'Sup');
 if not (select cash_ready from public.loot_buy_transactions where id=buy) then raise exception 'Split payment not ready'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000502',true);
 perform public.complete_loot_buy_payment_plan(buy,60,'[]','Retail');
 perform public.complete_loot_buy_payment_plan(buy,60,'[]','Retry');
 if not exists(select 1 from public.loot_buy_transaction_staff s join public.loot_staff_profiles p on p.id=s.staff_id where s.transaction_id=buy and s.role='purchaser' and p.user_id=auth.uid()) then raise exception 'Pickup employee is missing'; end if;
 if (select count(*) from public.loot_safe_cash_entries where buy_transaction_id=buy and direction='out') <> 2 then raise exception 'Cash deducted twice'; end if;
 begin
  perform public.transition_loot_buy(buy,'reopen','Correction','completed');
  raise exception 'Retail reopened buy';
 exception when raise_exception then if sqlerrm <> 'Card Supervisor access is required.' then raise; end if; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000501',true);
 perform public.transition_loot_buy(buy,'reopen','Corrected pricing notes','completed');
 perform public.finish_loot_buy_workspace(buy,jsonb_build_object('priced_card_count',20,'pricing_notes','Corrected notes','appraised_value',200,'cash_offer',100,'bulk_appraised_value',0,'bulk_cash_offer',0));
 begin
  perform public.prepare_loot_buy_payment_plan(buy,60,'[]','Must not pay twice');
  raise exception 'Collected payment treated as money still in bag';
 exception when raise_exception then if sqlerrm not like 'Reconcile the previously collected payment%' then raise; end if; end;
 perform public.finalize_loot_buy_correction(buy,'Notes corrected; original payout retained');
 if (select count(*) from public.loot_safe_cash_entries where buy_transaction_id=buy and direction='out') <> 2 then raise exception 'Correction paid customer again'; end if;
 perform public.transition_loot_buy(buy,'reopen','Customer returned one card','completed');
 if public.buy_cash_prepared(buy) <> 60 then raise exception 'Reopening destroyed payment history'; end if;
 begin
  update public.loot_buy_transactions set cash_offer=80 where id=buy;
  raise exception 'Funded offer changed';
 exception when raise_exception then if sqlerrm <> 'Return or reconcile the prepared payment before changing the offer.' then raise; end if; end;
 perform public.return_loot_buy_payment(buy,'Cash recovered and check voided');
 perform public.return_loot_buy_payment(buy,'Retry');
 if (select count(*) from public.loot_safe_cash_entries where buy_transaction_id=buy and direction='in') <> 1 then raise exception 'Cash return duplicated'; end if;
 perform public.finish_loot_buy_workspace(buy,jsonb_build_object('priced_card_count',19,'pricing_notes','Returned one card','appraised_value',160,'cash_offer',80,'bulk_appraised_value',0,'bulk_cash_offer',0));
 perform public.complete_loot_buy_payment_plan(buy,80,'[]','Sup');
 if (select contact_status from public.loot_buy_transactions where id=buy) <> 'picked_up' then raise exception 'Combined payment and pickup failed'; end if;
 if not exists(select 1 from public.loot_activity_events where buy_transaction_id=buy and action='buy_reopen' and actor_user_id=auth.uid()) then raise exception 'Missing reopen attribution'; end if;
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(seller,'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon')) returning id into other;
 perform public.transition_loot_buy(other,'start','','needs_pricing');
 perform public.finish_loot_buy_workspace(other,jsonb_build_object('priced_card_count',1,'pricing_notes','','appraised_value',40,'cash_offer',20,'bulk_appraised_value',0,'bulk_cash_offer',0));
 perform public.prepare_loot_buy_payment_plan(other,20,'[]','Sup');
 perform public.transition_loot_buy(other,'cancel','Customer changed their mind','ready_for_pickup');
 if public.buy_cash_prepared(other) <> 20 then raise exception 'Cancellation silently returned cash'; end if;
 perform public.return_loot_buy_payment(other,'Cancelled buy cash returned');
 perform public.transition_loot_buy(other,'cards_returned','','cancelled');
 if (public.loot_buy_payment_summary(other)->>'cards_returned_at') is null then raise exception 'Cards return missing'; end if;
 perform public.transition_loot_buy(other,'reopen','Customer decided to sell','cancelled');
 if not (select is_in_progress from public.loot_buy_transactions where id=other) then raise exception 'Cancelled buy cannot reopen'; end if;
end $$;
rollback;
