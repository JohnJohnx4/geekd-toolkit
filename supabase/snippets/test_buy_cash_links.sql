-- Run against local Postgres. Fixtures and assertions are rolled back.
begin;
create function pg_temp.price_buy(p_id uuid) returns void language plpgsql as $$
declare b public.loot_buy_transactions%rowtype;
begin
 select * into b from public.loot_buy_transactions where id=p_id;
 perform public.transition_loot_buy(p_id,'start','','needs_pricing');
 perform public.finish_loot_buy_workspace(p_id,jsonb_build_object('priced_card_count',1,'pricing_notes','Test','appraised_value',b.total_cash_offer*2,'cash_offer',b.cash_offer,'bulk_appraised_value',0,'bulk_cash_offer',b.bulk_cash_offer));
end $$;
select set_config('request.jwt.claim.role', 'authenticated', true);
do $$
declare
  customer uuid;
  buy uuid;
  cash uuid;
  count_entries integer;
begin
  perform set_config('request.jwt.claim.sub', (select user_id::text from public.loot_staff_profiles where is_active and role in ('card_supervisor','manager','super_admin') and user_id is not null limit 1), true);
  insert into public.loot_customers(name) values ('Cash link test') returning id into customer;
  insert into public.loot_buy_transactions(customer_id, buy_type,buy_items, cash_offer, bulk_cash_offer)
    values (customer, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'), 20, 5) returning id into buy;
  perform pg_temp.price_buy(buy);
  perform public.prepare_loot_buy_payment_plan(buy,25,'[]','Test');
  perform public.complete_loot_buy_pickup(buy, 'Test');
  perform public.complete_loot_buy_pickup(buy, 'Retry');
  select count(*) into count_entries from public.loot_safe_cash_entries
    where buy_transaction_id = buy and amount = 25 and direction = 'out';
  if count_entries <> 1 then raise exception 'Expected exactly one payout'; end if;
  select count(*) into count_entries from public.loot_activity_events
    where buy_transaction_id = buy and action = 'pickup_completed';
  if count_entries <> 1 then raise exception 'Expected exactly one completion event'; end if;
  begin
    delete from public.loot_safe_cash_entries where buy_transaction_id = buy;
    raise exception 'Deletion unexpectedly succeeded';
  exception when raise_exception then
    if sqlerrm <> 'Linked buy payouts cannot be deleted.' then raise; end if;
  end;
  insert into public.loot_buy_transactions(customer_id, buy_type,buy_items, cash_offer)
    values (customer, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'), 10) returning id into buy;
  perform pg_temp.price_buy(buy);
  insert into public.loot_safe_cash_entries(direction, amount, reason)
    values ('out', 10, 'Test') returning id into cash;
  perform public.link_loot_buy_cash_entry(buy, cash);
  perform public.link_loot_buy_cash_entry(buy, cash);
  perform public.complete_loot_buy_pickup(buy, 'Test');
  if (select count(*) from public.loot_safe_cash_entries where buy_transaction_id = buy) <> 1 then
    raise exception 'Existing payment was duplicated';
  end if;
  insert into public.loot_buy_transactions(customer_id, buy_type,buy_items, cash_offer)
    values (customer, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'), 35) returning id into buy;
  perform pg_temp.price_buy(buy);
  cash := public.prepare_loot_buy_check(buy, 'TEST-' || buy::text);
  if public.prepare_loot_buy_check(buy, 'TEST-' || buy::text) <> cash then
    raise exception 'Check preparation was not idempotent';
  end if;
  perform public.complete_loot_buy_pickup(buy, 'Test');
  perform public.complete_loot_buy_pickup(buy, 'Retry');
  if exists(select 1 from public.loot_safe_cash_entries where buy_transaction_id = buy) then
    raise exception 'Check pickup created a cash withdrawal';
  end if;
  if not exists(select 1 from public.loot_check_entries where id = cash and status = 'collected' and amount = 35) then
    raise exception 'Check was not marked collected';
  end if;
  if (select count(*) from public.loot_activity_events where buy_transaction_id = buy and action = 'pickup_completed') <> 1 then
    raise exception 'Check completion event was duplicated';
  end if;
  insert into public.loot_buy_transactions(customer_id, buy_type,buy_items, cash_offer)
    values (customer, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'), 750) returning id into buy;
  perform pg_temp.price_buy(buy);
  perform public.prepare_loot_buy_check(buy, 'SPLIT-A-' || buy, 300);
  perform public.prepare_loot_buy_check(buy, 'SPLIT-B-' || buy, 200);
  begin
    perform public.prepare_loot_buy_check(buy, 'OVER-' || buy, 300);
    raise exception 'Overpayment unexpectedly succeeded';
  exception when raise_exception then
    if sqlerrm <> 'Payments exceed the agreed payout.' then raise; end if;
  end;
  perform public.complete_loot_buy_payment_plan(buy,250,'[]','Test');
  perform public.complete_loot_buy_pickup(buy, 'Retry');
  if (select amount from public.loot_safe_cash_entries where buy_transaction_id = buy) <> 250 then
    raise exception 'Incorrect split cash amount';
  end if;
  if (select sum(amount) from public.loot_check_entries where buy_transaction_id = buy and status = 'collected') <> 500 then
    raise exception 'Incorrect split check amount';
  end if;
  if (select count(*) from public.loot_activity_events where buy_transaction_id = buy and action = 'pickup_completed') <> 1 then
    raise exception 'Split completion event was duplicated';
  end if;
  insert into public.loot_buy_transactions(customer_id, buy_type,buy_items, cash_offer)
    values (customer, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'), 100) returning id into buy;
  perform pg_temp.price_buy(buy);
  begin
    perform public.complete_loot_buy_payment_plan(buy, 10,
      jsonb_build_array(jsonb_build_object('check_number', 'DIALOG-' || buy, 'amount', 60)), 'Test');
    raise exception 'Invalid total unexpectedly succeeded';
  exception when raise_exception then
    if sqlerrm <> 'Prepare the full payment before completing pickup.' then raise; end if;
  end;
  if exists(select 1 from public.loot_check_entries where buy_transaction_id = buy) then
    raise exception 'Failed plan left a check behind';
  end if;
  perform public.complete_loot_buy_payment_plan(buy, 40,
    jsonb_build_array(jsonb_build_object('check_number', 'DIALOG-' || buy, 'amount', 60)), 'Test');
  perform public.complete_loot_buy_payment_plan(buy, 40,
    jsonb_build_array(jsonb_build_object('check_number', 'DIALOG-' || buy, 'amount', 60)), 'Retry');
end;
$$;
rollback;
