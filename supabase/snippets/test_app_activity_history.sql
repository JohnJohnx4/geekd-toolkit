do $$
declare
  seller uuid := gen_random_uuid();
  buy uuid := gen_random_uuid();
  check_buy uuid := gen_random_uuid();
  employee uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  cash_employee uuid := gen_random_uuid();
  pickup_employee uuid := gen_random_uuid();
  photo uuid := gen_random_uuid();
  previous_count bigint;
begin
  begin
  insert into auth.users(id, email) values(employee, employee::text || '@audit-test.invalid');
  insert into public.loot_staff_profiles(id, user_id, display_name, role) values(staff, employee, 'Audit Test Employee', 'staff');
  insert into auth.users(id, email) values(cash_employee, cash_employee::text || '@audit-test.invalid'), (pickup_employee, pickup_employee::text || '@audit-test.invalid');
  insert into public.loot_staff_profiles(user_id, display_name, role) values(cash_employee, 'Audit Cash Employee', 'card_supervisor'), (pickup_employee, 'Audit Pickup Employee', 'staff');
  perform set_config('request.jwt.claims', jsonb_build_object('sub', employee, 'role', 'authenticated')::text, true);
  insert into public.loot_customers(id, name, phone, government_id_number)
    values(seller, 'Audit Fixture', 'PRIVATE_PHONE', 'PRIVATE_LICENSE');
  insert into public.loot_buy_transactions(id, customer_id, buy_type,buy_items) values(buy, seller, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'));
  if not exists(select 1 from public.loot_activity_events where buy_transaction_id = buy and action = 'buy_logged' and actor_user_id = employee) then
    raise exception 'Buy creation was not logged';
  end if;
  update public.loot_buy_transactions set appraised_value = 100, cash_offer = 60, is_in_progress = true where id = buy;
  if not exists(select 1 from public.loot_activity_events where buy_transaction_id = buy
    and actor_user_id = employee and actor_label = 'Audit Test Employee'
    and metadata->'before'->>'cash_offer' = '0.00' and metadata->'after'->>'cash_offer' = '60.00') then
    raise exception 'Pricing changes or employee identity were not logged';
  end if;
  select count(*) into previous_count from public.loot_activity_events where buy_transaction_id = buy;
  update public.loot_buy_transactions set updated_at = clock_timestamp() where id = buy;
  if (select count(*) from public.loot_activity_events where buy_transaction_id = buy) <> previous_count then
    raise exception 'Timestamp-only update created a noisy audit event';
  end if;
  insert into public.loot_buy_transaction_staff(transaction_id, staff_id, role) values(buy, staff, 'priced_by');
  insert into public.loot_buy_photos(id, transaction_id, image_path, thumbnail_path, uploaded_by)
    values(photo, buy, buy::text || '/' || photo::text || '/image.jpg', buy::text || '/' || photo::text || '/thumbnail.jpg', employee);
  update public.loot_buy_transactions set cash_offer = 55 where id = buy;
  update public.loot_buy_transactions set pricing_completed_at = clock_timestamp(), priced_card_count = 25, is_in_progress = false where id = buy;
  if (select count(distinct action) from public.loot_activity_events where buy_transaction_id = buy and actor_user_id = employee
    and action in ('buy_logged','buy_pricing_started','buy_price_saved','buy_price_adjusted','buy_pricing_progress_saved','buy_pricing_completed')) <> 6 then
    raise exception 'Named pricing milestones or pricing employee attribution are missing';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', cash_employee, 'role', 'authenticated')::text, true);
  update public.loot_buy_transactions set cash_ready = true where id = buy;
  insert into public.loot_safe_cash_entries(direction, amount, reason, buy_transaction_id) values('out', 55, 'Audit fixture', buy);
  if (select count(distinct action) from public.loot_activity_events where buy_transaction_id = buy and actor_user_id = cash_employee
    and action in ('buy_payment_prepared','buy_cash_added')) <> 2 then
    raise exception 'Cash preparation or cash employee attribution is missing';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pickup_employee, 'role', 'authenticated')::text, true);
  perform public.complete_loot_buy_pickup(buy, 'Do not trust this label');
  if (select count(distinct action) from public.loot_activity_events where buy_transaction_id = buy and actor_user_id = pickup_employee
    and actor_label = 'Audit Pickup Employee' and action in ('buy_handed_to_customer','buy_completed')) <> 2 then
    raise exception 'Handoff or completion employee attribution is missing';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', cash_employee, 'role', 'authenticated')::text, true);
  insert into public.loot_buy_transactions(id, customer_id, buy_type,buy_items, appraised_value, cash_offer, pricing_completed_at)
    values(check_buy, seller, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'), 40, 25, clock_timestamp());
  perform public.prepare_loot_buy_check(check_buy, 'AUDIT-' || check_buy::text, 25);
  if not exists(select 1 from public.loot_activity_events where buy_transaction_id = check_buy and action = 'buy_check_prepared' and actor_user_id = cash_employee) then
    raise exception 'Check preparation employee attribution is missing';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pickup_employee, 'role', 'authenticated')::text, true);
  perform public.complete_loot_buy_pickup(check_buy, 'Do not trust this label');
  if not exists(select 1 from public.loot_activity_events where buy_transaction_id = check_buy and action = 'buy_check_handed_to_customer' and actor_user_id = pickup_employee) then
    raise exception 'Check handoff employee attribution is missing';
  end if;
  if (select count(distinct metadata->>'table') from public.loot_activity_events where buy_transaction_id = buy and metadata->>'source' like 'database%') < 4 then
    raise exception 'Related staff, photo, or payment events are missing';
  end if;
  update public.loot_customers set government_id_number = 'OTHER_PRIVATE_LICENSE', phone = 'OTHER_PRIVATE_PHONE' where id = seller;
  insert into public.loot_activity_events(action, description, customer_id, metadata)
    values('audit_fixture', 'Sensitive metadata fixture', seller, '{"before":{"government_id_number":"PRIVATE_LICENSE"},"after":{"notes":"PRIVATE_NOTES"}}');
  if exists(select 1 from public.loot_activity_events where customer_id = seller and metadata::text like '%PRIVATE_%') then
    raise exception 'Sensitive customer values leaked into the audit metadata';
  end if;
  if not exists(select 1 from public.loot_activity_events where customer_id = seller and buy_transaction_id is null and action = 'loot_customers_updated') then
    raise exception 'Customer changes are missing from related history';
  end if;
  if has_table_privilege('authenticated', 'public.loot_activity_events', 'UPDATE')
    or has_table_privilege('authenticated', 'public.loot_activity_events', 'DELETE') then
    raise exception 'Employees can alter audit history';
  end if;
  execute 'set local role authenticated';
  if not exists(select 1 from public.loot_activity_event_summary where buy_transaction_id = buy) then
    raise exception 'Employee cannot read buy history';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  if exists(select 1 from public.loot_activity_event_summary where buy_transaction_id = buy) then
    raise exception 'Non-employee can read internal buy history';
  end if;
  execute 'reset role';
  -- Roll the fixture changes back without relying on multi-statement CLI support.
  raise exception using errcode = 'PZ001', message = 'Rollback audit fixtures';
  exception when sqlstate 'PZ001' then
    raise notice 'App activity audit assertions passed';
  end;
end;
$$;
