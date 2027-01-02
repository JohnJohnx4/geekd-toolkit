begin;
create function pg_temp.price_buy(p_id uuid) returns void language plpgsql as $$
declare b public.loot_buy_transactions%rowtype;
begin
 select * into b from public.loot_buy_transactions where id=p_id;
 perform public.transition_loot_buy(p_id,'start','','needs_pricing');
 perform public.finish_loot_buy_workspace(p_id,jsonb_build_object('priced_card_count',1,'pricing_notes','Test','appraised_value',b.total_cash_offer*2,'cash_offer',b.cash_offer,'bulk_appraised_value',0,'bulk_cash_offer',b.bulk_cash_offer));
end $$;
insert into auth.users(id, email) values
 ('00000000-0000-0000-0000-000000000101', 'role-manager-test@example.invalid'),
 ('00000000-0000-0000-0000-000000000102', 'role-owner-test@example.invalid'),
 ('00000000-0000-0000-0000-000000000103', 'role-highest-test@example.invalid'),
 ('00000000-0000-0000-0000-000000000104', 'role-guest-test@example.invalid');
insert into public.reservation_profiles(id, display_name) select id, email from auth.users
 where id in ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000103');
insert into public.loot_staff_profiles(user_id, display_name, role) values
 ('00000000-0000-0000-0000-000000000101', 'Test manager', 'manager'),
 ('00000000-0000-0000-0000-000000000102', 'Test owner', 'owner'),
 ('00000000-0000-0000-0000-000000000103', 'Test highest', 'super_admin'),
 ('00000000-0000-0000-0000-000000000104', 'Test guest', 'guest');
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
do $$
declare customer uuid; buy uuid;
begin
 if not public.is_reservation_admin() then raise exception 'Manager must be admin'; end if;
 if public.has_employee_permission('high_value_approval') then raise exception 'Manager must not approve'; end if;
 if public.can_assign_employee_role('super_admin') then raise exception 'Manager must not promote'; end if;
 update public.employee_approval_rules set threshold = 99999 where action = 'buy_payout';
 if (select threshold from public.employee_approval_rules where action = 'buy_payout') <> 1000 then
   raise exception 'Manager changed protected threshold';
 end if;
 update public.employee_role_permissions set high_value_approval = true where role = 'manager';
 if public.has_employee_permission('high_value_approval') then raise exception 'Manager escalated permissions'; end if;
 begin
   update public.loot_staff_profiles set role = 'super_admin' where user_id = auth.uid();
   raise exception 'Promotion succeeded';
 exception when raise_exception then if sqlerrm <> 'You cannot assign this role.' then raise; end if; end;
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000102', true);
 if public.is_reservation_admin() then raise exception 'Owner must not be admin'; end if;
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
 insert into public.loot_customers(name) values ('Authority test') returning id into customer;
 insert into public.loot_buy_transactions(customer_id, buy_type,buy_items, cash_offer) values(customer, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'), 1000) returning id into buy;
 perform pg_temp.price_buy(buy);
 perform public.complete_loot_buy_payment_plan(buy,1000,'[]','Manager');
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000104', true);
 if public.employee_can_use_tools() or public.is_reservation_admin() then raise exception 'Guest has employee access'; end if;
 if exists(select 1 from public.loot_buy_transactions where id = buy) then raise exception 'Guest can read employee buy'; end if;
 begin
   perform public.complete_loot_buy_pickup(buy, 'Guest');
   raise exception 'Guest payout succeeded';
 exception when raise_exception then if sqlerrm <> 'Employee access is required.' then raise; end if; end;
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
 insert into public.loot_buy_transactions(customer_id, buy_type,buy_items, cash_offer) values(customer, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'), 1001) returning id into buy;
 perform pg_temp.price_buy(buy);
 begin
   perform public.complete_loot_buy_payment_plan(buy,1001,'[]','Manager');
   raise exception 'Unauthorized payout succeeded';
 exception when raise_exception then if sqlerrm <> 'High-value payout approval is required before preparing payment.' then raise; end if; end;
 if exists(select 1 from public.loot_safe_cash_entries where buy_transaction_id = buy) then raise exception 'Failed payout left cash'; end if;
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000103', true);
 perform public.authorize_loot_buy(buy);
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
 update public.loot_buy_transactions set cash_offer = 1002 where id = buy;
 begin
   perform public.complete_loot_buy_payment_plan(buy,1002,'[]','Manager');
   raise exception 'Stale approval succeeded';
 exception when raise_exception then if sqlerrm <> 'High-value payout approval is required before preparing payment.' then raise; end if; end;
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000103', true);
 perform public.authorize_loot_buy(buy);
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
 perform public.complete_loot_buy_payment_plan(buy,1002,'[]','Manager');
end;
$$;
rollback;
