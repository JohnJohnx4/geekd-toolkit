do $$
declare
  employee uuid := gen_random_uuid();
  customer uuid := gen_random_uuid();
  buy uuid := gen_random_uuid();
  state public.loot_buy_transactions%rowtype;
begin
  begin
    insert into auth.users(id, email) values(employee, employee::text || '@pricing-test.invalid');
    insert into public.loot_staff_profiles(user_id, display_name, role) values(employee, 'Pricing Test Employee', 'card_supervisor');
    perform set_config('request.jwt.claims', jsonb_build_object('sub', employee, 'role', 'authenticated')::text, true);
    insert into public.loot_customers(id, name) values(customer, 'Pricing fixture');
    insert into public.loot_buy_transactions(id, customer_id, buy_type,buy_items, is_in_progress) values(buy, customer, 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'), true);
    perform public.update_loot_buy_transaction_with_event(buy, 'Pricing fixture', null, current_date, 'Pokemon - Singles',
      100,60,50,10,'Draft saved',true,false,'not_contacted',null,'Progress saved',null);
    select * into state from public.loot_buy_transactions where id = buy;
    if state.pricing_completed_at is not null or not state.is_in_progress then
      raise exception 'Saving progress incorrectly completed pricing';
    end if;
    perform public.update_loot_buy_transaction_with_event(buy, 'Pricing fixture', null, current_date, 'Pokemon - Singles',
      120,75,50,10,'Finished pricing',false,false,'not_contacted',null,'Pricing completed',null,null,true);
    select * into state from public.loot_buy_transactions where id = buy;
    if state.is_in_progress or state.pricing_completed_at is null or state.cash_ready or state.total_cash_offer <> 85 or state.total_appraised_value <> 170 then
      raise exception 'Pricing completion did not save totals and move to Needs Cash / Check';
    end if;
    if not exists(select 1 from public.loot_activity_events where buy_transaction_id = buy and action = 'buy_pricing_completed' and actor_user_id = employee) then
      raise exception 'Pricing completion employee was not recorded';
    end if;
    begin
      perform public.update_loot_buy_transaction_with_event(buy, 'Changed incorrectly', null, current_date, 'Pokemon - Singles',
        200,100,0,0,'Should fail',false,false,'not_contacted',null,'Pricing completed again',null,null,true);
      raise exception 'Repeated completion should be rejected';
    exception when raise_exception then
      if sqlerrm not like 'This buy is no longer in progress.%' then raise; end if;
    end;
    if exists(select 1 from public.loot_customers where id = customer and name = 'Changed incorrectly') then
      raise exception 'Failed completion partially saved edits';
    end if;
    raise exception using errcode = 'PZ001', message = 'Rollback pricing fixtures';
  exception when sqlstate 'PZ001' then
    raise notice 'Explicit pricing completion assertions passed';
  end;
end;
$$;
