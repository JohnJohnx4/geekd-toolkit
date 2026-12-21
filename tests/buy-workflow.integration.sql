-- Local PostgreSQL integration test. Every fixture, payment, and audit event rolls back.
-- Run with psql -v ON_ERROR_STOP=1 against the local Supabase database only.
begin;
create temp table workflow_test_user(id uuid default gen_random_uuid(),role text);
insert into workflow_test_user(role) values('card_supervisor'),('staff'),('super_admin');
insert into auth.users(id,email) select id,'workflow-rollback-'||id::text||'@example.invalid' from workflow_test_user;
insert into public.loot_staff_profiles(user_id,display_name,role,is_active)
 select id,'Rollback workflow '||role,role,true from workflow_test_user;
update public.employee_approval_rules set threshold=1000 where action='buy_payout';
select set_config('test.super_admin',id::text,true) from workflow_test_user where role='super_admin';
select set_config('test.staff',id::text,true) from workflow_test_user where role='staff';
select set_config('request.jwt.claims',jsonb_build_object('sub',id,'role','authenticated')::text,true) from workflow_test_user where role='card_supervisor';
set local role authenticated;

do $$
declare category public.loot_buy_categories%rowtype; customer uuid; buy uuid; replay uuid; request uuid;
 entry jsonb; checks jsonb; cash numeric; v_phone text; i integer; row_count integer; settings_before jsonb; worksheet jsonb; values jsonb;
 supervisor uuid:=auth.uid(); original_customer uuid; existing_count integer; invalid jsonb; previous_buy_count integer;
begin
 select * into category from public.loot_buy_categories where is_active and is_buying order by id limit 1;
 if not found then raise exception 'Enable at least one buying category before running this test.'; end if;
 select to_jsonb(s) into settings_before from public.loot_buy_workflow_settings s;
 update public.loot_buy_workflow_settings set follow_up_days=case when follow_up_days=365 then 364 else follow_up_days+1 end;
 get diagnostics row_count=row_count;
 if row_count<>0 then raise exception 'Non-admin changed workflow settings.'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.super_admin'),'role','authenticated')::text,true);
 update public.loot_buy_workflow_settings set warning_days=3,severe_days=8,follow_up_days=7;
 if not exists(select 1 from public.loot_buy_workflow_settings where warning_days=3 and severe_days=8 and follow_up_days=7) then raise exception 'Admin settings did not persist.'; end if;
 begin
  update public.loot_buy_workflow_settings set severe_days=warning_days;
  raise exception 'Invalid shared thresholds accepted';
 exception when check_violation then null;
 end;
 update public.loot_buy_workflow_settings set warning_days=(settings_before->>'warning_days')::integer,severe_days=(settings_before->>'severe_days')::integer,follow_up_days=(settings_before->>'follow_up_days')::integer;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',supervisor,'role','authenticated')::text,true);
 if has_function_privilege('anon','public.create_completed_loot_buy(uuid,jsonb,numeric,jsonb)','execute') or has_function_privilege('anon','public.save_loot_buy_workspace(jsonb,jsonb,integer)','execute') then raise exception 'Anonymous workflow execution is allowed.'; end if;
 raise notice 'PASS: settings admin permissions, persisted settings, validation, and anonymous access';
 for i in 1..3 loop
  loop
   v_phone:='202'||lpad(floor(random()*10000000)::integer::text,7,'0');
   exit when not exists(select 1 from public.loot_customers where loot_customers.phone=v_phone);
  end loop;
  entry:=jsonb_build_object('customer_name','Rollback workflow '||i,'customer_phone',v_phone,'transaction_date',current_date,
   'buy_type',category.name||' - Singles','buy_items',jsonb_build_array(jsonb_build_object('category_id',category.id,'format','singles')),
   'appraised_value',100,'cash_offer',60,'bulk_appraised_value',0,'bulk_cash_offer',0,'confirmed',true);
  request:=gen_random_uuid();
  cash:=case i when 1 then 60 when 2 then 0 else 30 end;
  checks:=case when i=1 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('check_number','ROLLBACK-'||request::text,'amount',60-cash)) end;
  buy:=public.create_completed_loot_buy(request,entry,cash,checks);
  replay:=public.create_completed_loot_buy(request,entry,cash,checks);
  if replay<>buy or (select public.loot_buy_stage(b) from public.loot_buy_transactions b where id=buy)<>'completed' then raise exception 'Completed entry or retry failed.'; end if;
  begin
   perform public.create_completed_loot_buy(request,entry||jsonb_build_object('notes','Changed after submission'),cash,checks);
   raise exception 'Changed retry silently accepted';
  exception when others then
   if sqlerrm not like '%already recorded with different details%' then raise; end if;
  end;
  if public.buy_cash_prepared(buy)+public.buy_checks_prepared(buy)<>60 then raise exception 'Payment duplicated or missing.'; end if;
  if exists(select 1 from public.loot_check_entries where buy_transaction_id=buy and status<>'collected') then raise exception 'Completed-entry check was not collected.'; end if;
 end loop;
 raise notice 'PASS: cash, check, mixed completed entries and idempotent retries';
 select customer_id into original_customer from public.loot_buy_transactions where id=buy;
 select count(*) into existing_count from public.loot_customers where phone=v_phone;
 replay:=public.create_completed_loot_buy(gen_random_uuid(),entry,60,'[]');
 if (select customer_id from public.loot_buy_transactions where id=replay)<>original_customer or (select count(*) from public.loot_customers where phone=v_phone)<>existing_count then raise exception 'Existing customer was duplicated.'; end if;
 select count(*) into previous_buy_count from public.loot_buy_transactions;
 for invalid in select value from jsonb_array_elements(jsonb_build_array(
  entry||jsonb_build_object('confirmed',false),entry||jsonb_build_object('customer_phone','123'),entry||jsonb_build_object('customer_name',' '),
  entry||jsonb_build_object('transaction_date',current_date+1),entry||jsonb_build_object('buy_items','[]'::jsonb),entry||jsonb_build_object('appraised_value',-1)
 )) loop
  begin
   perform public.create_completed_loot_buy(gen_random_uuid(),invalid,60,'[]');
   raise exception 'Invalid completed entry accepted';
  exception when others then
   if sqlerrm='Invalid completed entry accepted' then raise; end if;
  end;
 end loop;
 if (select count(*) from public.loot_buy_transactions)<>previous_buy_count then raise exception 'Failed completed entry left a buy behind.'; end if;
 begin
  perform public.create_completed_loot_buy(gen_random_uuid(),entry,0,jsonb_build_array(jsonb_build_object('check_number','DUPLICATE-'||request::text,'amount',30),jsonb_build_object('check_number','DUPLICATE-'||request::text,'amount',30)));
  raise exception 'Duplicate completed-entry checks accepted';
 exception when others then
  if sqlerrm='Duplicate completed-entry checks accepted' then raise; end if;
 end;
 if (select count(*) from public.loot_buy_transactions)<>previous_buy_count then raise exception 'Duplicate check failure left a buy behind.'; end if;
 raise notice 'PASS: existing-customer reuse, invalid submissions, duplicate checks, and rollback';
 begin
  perform public.create_completed_loot_buy(gen_random_uuid(),entry,20,'[]');
  raise exception 'Invalid payment accepted';
 exception when others then
  if sqlerrm not like '%must equal the final offer%' then raise; end if;
 end;
 begin
  perform public.create_completed_loot_buy(gen_random_uuid(),entry||jsonb_build_object('cash_offer',1001),1001,'[]');
  raise exception 'Unauthorized high-value entry accepted';
 exception when others then
  if sqlerrm not like '%authorized high-value approver%' then raise; end if;
 end;
 raise notice 'PASS: invalid payment and unauthorized high-value entries rejected';
 replay:=public.create_completed_loot_buy(gen_random_uuid(),entry||jsonb_build_object('cash_offer',1000),1000,'[]');
 if exists(select 1 from public.loot_buy_authorizations where buy_transaction_id=replay) then raise exception 'Exact threshold unexpectedly required approval.'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.super_admin'),'role','authenticated')::text,true);
 replay:=public.create_completed_loot_buy(gen_random_uuid(),entry||jsonb_build_object('cash_offer',1001),1001,'[]');
 if not exists(select 1 from public.loot_buy_authorizations where buy_transaction_id=replay and approved_by=auth.uid()) then raise exception 'High-value approval actor was not recorded.'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.staff'),'role','authenticated')::text,true);
 begin
  perform public.create_completed_loot_buy(gen_random_uuid(),entry,60,'[]');
  raise exception 'Ordinary employee completed-entry access allowed';
 exception when others then
  if sqlerrm not like '%Card Supervisor access%' then raise; end if;
 end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',supervisor,'role','authenticated')::text,true);
 raise notice 'PASS: exact approval threshold, authorized high-value payment, and staff restrictions';
 insert into public.loot_customers(name,phone) values('Rollback calculator',null) returning id into customer;
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items)
 values(customer,category.name||' - Singles',entry->'buy_items') returning id into buy;
 perform public.transition_loot_buy(buy,'start','','needs_pricing');
 values:=jsonb_build_object('p_transaction_id',buy,'p_customer_name','Rollback calculator','p_transaction_date',current_date,'p_buy_type',category.name||' - Singles',
 'p_appraised_value',20,'p_cash_offer',12,'p_bulk_appraised_value',0.60,'p_bulk_cash_offer',0.30,'p_is_in_progress',true,'p_cash_ready',false,
 'p_contact_status','not_contacted','p_edit_reason','Rollback integration test','p_actor_label','Rollback test');
 worksheet:=jsonb_build_object('singles',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'name','Test single','quantity','2','unit_price','10')),
 'bulk',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'name','Test bulk','quantity','200','unit_price','0.003')));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.staff'),'role','authenticated')::text,true);
 begin
  perform public.save_loot_buy_workspace(values,worksheet,0);
  raise exception 'Ordinary employee calculator access allowed';
 exception when others then
  if sqlerrm not like '%Card Supervisor access%' then raise; end if;
 end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',supervisor,'role','authenticated')::text,true);
 perform public.save_loot_buy_workspace(values,worksheet,0);
 for invalid in select value from jsonb_array_elements(jsonb_build_array(
  jsonb_build_object('singles',jsonb_build_array(jsonb_build_object('name','Invalid','quantity','0','unit_price','10')),'bulk','[]'::jsonb),
  jsonb_build_object('singles',jsonb_build_array(jsonb_build_object('name','Invalid','quantity','1','unit_price','-10')),'bulk','[]'::jsonb),
  jsonb_build_object('singles','{}'::jsonb,'bulk','[]'::jsonb),
  jsonb_build_object('singles',jsonb_build_array(jsonb_build_object('name','Invalid','quantity','1','unit_price','0.00001')),'bulk','[]'::jsonb)
 )) loop
  begin
   perform public.save_loot_buy_workspace(values,invalid,1);
   raise exception 'Invalid worksheet accepted';
  exception when others then
   if sqlerrm='Invalid worksheet accepted' then raise; end if;
  end;
 end loop;
 if (select revision from public.loot_buy_pricing_worksheets where buy_transaction_id=buy)<>1 then raise exception 'Failed worksheet changed its revision.'; end if;
 begin
  perform public.save_loot_buy_workspace(values,worksheet,0);
  raise exception 'Stale calculator write accepted';
 exception when others then
  if sqlerrm not like '%Another employee saved%' then raise; end if;
 end;
 begin
  update public.loot_buy_transactions set appraised_value=99 where id=buy;
  raise exception 'Market value bypassed calculator';
 exception when others then
  if sqlerrm not like '%Update the saved card calculator%' then raise; end if;
 end;
 perform public.save_loot_buy_workspace(values||jsonb_build_object('p_complete_pricing',true,'p_is_in_progress',false),worksheet,1);
 if (select revision from public.loot_buy_pricing_worksheets where buy_transaction_id=buy)<>2 then raise exception 'Calculator revision is incorrect.'; end if;
 perform public.prepare_loot_buy_payment_plan(buy,12.30,'[]','Rollback test');
 begin
  perform public.complete_loot_buy_pickup(buy,'Rollback test');
  raise exception 'Uncontacted pickup accepted';
 exception when others then
  if sqlerrm not like '%Confirm customer contact%' then raise; end if;
 end;
 perform public.record_loot_buy_contact(buy,'no_answer');
 begin
  perform public.complete_loot_buy_pickup(buy,'Rollback test');
  raise exception 'Unanswered call allowed pickup';
 exception when others then
  if sqlerrm not like '%Confirm customer contact%' then raise; end if;
 end;
 perform public.record_loot_buy_contact(buy,'left_message');
 if not exists(select 1 from public.loot_buy_contact_summary() where buy_transaction_id=buy and outcome='left_message') then raise exception 'Latest contact outcome is incorrect.'; end if;
 perform public.complete_loot_buy_pickup(buy,'Rollback test');
 begin
  perform public.record_loot_buy_contact(buy,'answered');
  raise exception 'Closed buy accepted a contact update';
 exception when others then
  if sqlerrm not like '%Prepare the full payment%' then raise; end if;
 end;
 if (select public.loot_buy_stage(b) from public.loot_buy_transactions b where id=buy)<>'completed' then raise exception 'Pickup did not complete.'; end if;
 raise notice 'PASS: saved calculator, revision guard, market-value guard, contact confirmation, and pickup';
 -- Reopening a paid buy must never allow an un-reconciled payout change or pay twice.
 select count(*) into existing_count from public.loot_safe_cash_entries where buy_transaction_id=buy and direction='out';
 perform public.transition_loot_buy(buy,'reopen','Correcting notes','completed');
 begin
  update public.loot_buy_transactions set cash_offer=cash_offer+1 where id=buy;
  raise exception 'Paid buy payout changed before reconciliation';
 exception when others then
  if sqlerrm not like '%Return or reconcile%' then raise; end if;
 end;
 perform public.transition_loot_buy(buy,'finish_pricing','','in_progress');
 perform public.finalize_loot_buy_correction(buy,'Notes-only correction; original payout retained');
 if (select public.loot_buy_stage(b) from public.loot_buy_transactions b where id=buy)<>'completed'
 or (select count(*) from public.loot_safe_cash_entries where buy_transaction_id=buy and direction='out')<>existing_count then raise exception 'Unchanged correction withdrew payment again.'; end if;
 raise notice 'PASS: reopening paid buys requires reconciliation and unchanged corrections do not pay twice';
 -- Cancellation preserves the audit trail and requires explicit physical returns.
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(customer,category.name||' - Singles',entry->'buy_items') returning id into buy;
 perform public.transition_loot_buy(buy,'start','','needs_pricing');
 values:=values||jsonb_build_object('p_transaction_id',buy,'p_complete_pricing',true,'p_is_in_progress',false);
 perform public.save_loot_buy_workspace(values,worksheet,0);
 perform public.prepare_loot_buy_payment_plan(buy,12.30,'[]','Rollback test');
 perform public.transition_loot_buy(buy,'cancel','Customer withdrew the buy','ready_for_pickup');
 if public.buy_cash_prepared(buy)<>12.30 then raise exception 'Cancellation silently returned physical cash.'; end if;
 perform public.return_loot_buy_payment(buy,'Cash physically returned to safe');
 if public.buy_cash_prepared(buy)<>0 then raise exception 'Reconciled cancellation still has cash allocated.'; end if;
 if (select sum(case direction when 'in' then amount else -amount end) from public.loot_safe_cash_entries where buy_transaction_id=buy)<>0 then raise exception 'Cancellation cash ledger does not balance.'; end if;
 perform public.transition_loot_buy(buy,'cards_returned','Cards physically returned','cancelled');
 if not exists(select 1 from public.loot_buy_transactions where id=buy and cards_returned_at is not null) then raise exception 'Card return was not recorded.'; end if;
 raise notice 'PASS: cancellation, cash reconciliation, balanced ledger, and card return';
end;
$$;
rollback;
