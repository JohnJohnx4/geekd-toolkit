-- Install only after admin-test-data.sql, on a local development database.
begin;

create or replace function local_test_data.seed_buy(
  seller public.loot_customers, received timestamptz, stage text, sample integer, categories uuid[]
) returns void language plpgsql set search_path=public as $$
declare
  actor public.loot_staff_profiles%rowtype;
  buy uuid;
  items jsonb;
  game uuid := categories[1+mod(sample,cardinality(categories))];
  phase_done boolean := stage in ('payment','pickup','completed');
  funded boolean := stage in ('pickup','completed');
  price numeric := 80 + 5*mod(sample,7);
  offer numeric := 45 + 5*mod(sample,7);
  paid_at timestamptz := received+interval '30 minutes';
begin
  select * into strict actor from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  items:=jsonb_build_array(jsonb_build_object('category_id',game,'format',case when sample%4=0 then 'sealed' else 'singles' end));
  if stage='tablet' then
    insert into public.loot_customer_buy_submissions(tablet_id,customer_name,phone,buy_items,buy_categories,description,created_at)
    select gen_random_uuid(),seller.name,seller.phone,items,array[name],'Test intake: binder and a sealed deck.',received
    from public.loot_buy_categories where id=game;
    return;
  end if;
  insert into public.loot_buy_transactions(customer_id,transaction_date,submitted_at,buy_type,buy_items,
    appraised_value,cash_offer,number_of_items,container,notes,is_in_progress,intake_completed_at,pricing_completed_at,
    contact_status,highest_card_price,manager_checked_by,created_at,created_by)
  values(seller.id,(received at time zone 'America/New_York')::date,received,'Test buy',items,
    case when stage='new' then 0 else price end,case when stage='new' then 0 else offer end,
    12+sample%43,case when sample%2=0 then 'Binder' else 'Card box' end,'Synthetic test buy',
    stage='progress',received,case when phase_done then received+interval '10 minutes' end,
    case when funded then 'contacted_awaiting_pickup' else 'not_contacted' end,
    case when phase_done then 20 end,case when phase_done then auth.uid() end,received,auth.uid())
  returning id into buy;
  insert into public.loot_buy_transaction_staff(transaction_id,staff_id,role,created_at)
  values(buy,actor.id,'accepted_by',received);
  if stage<>'new' then
    insert into public.loot_buy_transaction_staff(transaction_id,staff_id,role,created_at)
    values(buy,actor.id,'priced_by',received+interval '10 minutes');
  end if;
  if funded then
    if offer>(select threshold from public.employee_approval_rules where action='buy_payout') then
      perform public.authorize_loot_buy(buy);
    end if;
    insert into public.loot_safe_cash_entries(buy_transaction_id,cash_source,staff_id,staff_label,entry_at,direction,amount,reason,created_by)
    values (buy,'buy',actor.id,actor.display_name,paid_at,'out',offer,'Synthetic buy payout',auth.uid());
    insert into public.loot_buy_contact_attempts(buy_transaction_id,outcome,staff_label,contacted_at)
    values (buy,case when stage='completed' then 'answered' else 'left_message' end,actor.display_name,paid_at);
    update public.loot_buy_transactions set cash_ready=true where id=buy;
  end if;
  if stage='completed' then
    update public.loot_buy_transactions set contact_status='picked_up',customer_decision='accepted',
      decision_recorded_at=paid_at+interval '10 minutes' where id=buy;
  end if;
  insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,created_at,metadata)
  values('buy_test_seed','Synthetic '||stage||' buy',seller.id,buy,received,jsonb_build_object('source','test_data','stage',stage));
end;
$$;

create or replace function local_test_data.seed_mixed_buys(sellers uuid[] default null) returns integer
language plpgsql set search_path=public as $$
declare
  actor public.loot_staff_profiles%rowtype;
  i integer:=0;
  seller public.loot_customers%rowtype;
  categories uuid[];
  stage text;
  today date:=((now() at time zone 'America/New_York')-interval '6 hours')::date;
begin
  select * into strict actor from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  select array_agg(id order by sort_order,id) into categories from public.loot_buy_categories
    where is_active and is_buying and slug<>'sealed-product';
  if categories is null then raise exception 'Enable at least one buying category first.'; end if;
  for seller in
    select c.* from public.loot_customers c
    where (sellers is null or c.id=any(sellers))
      and c.phone ~ '^[0-9]{10}$'
      and not exists(select from public.loot_customer_buy_submissions s where s.phone=c.phone and s.status in ('submitted','reviewing'))
      and (sellers is not null or c.notes='Synthetic test seller')
    order by c.created_at desc,c.id limit 10
  loop
    i:=i+1;
    stage:=(array['tablet','tablet','new','new','progress','progress','payment','pickup','completed','completed'])[i];
    perform local_test_data.seed_buy(seller,case
      when stage in ('tablet','progress') then now()-interval '45 minutes'
      when stage='new' and i=3 then (today-7+time '12:00') at time zone 'America/New_York'
      when stage='pickup' then (today-6+time '12:00') at time zone 'America/New_York'
      else (today-1+time '12:00') at time zone 'America/New_York' end,stage,i,categories);
  end loop;
  if i<>10 then raise exception 'Add ten available test sellers first. Sellers with pending tablet requests are skipped.'; end if;
  insert into public.loot_safe_cash_entries(cash_source,staff_id,staff_label,entry_at,direction,amount,reason,notes,created_by)
  values('buy',actor.id,actor.display_name,((today-6)+time '09:00') at time zone 'America/New_York',
    'in',250,'Cash for Safe','Synthetic buy seed funding',auth.uid());
  return i;
end;
$$;

create or replace function local_test_data.seed_safe_days(first_day date, last_day date) returns integer
language plpgsql set search_path=public as $$
declare
  actor public.loot_staff_profiles%rowtype;
  d date;
  phase text;
  cash numeric;
  observed numeric;
  stamp timestamptz;
  cutoff timestamptz;
  quantities jsonb;
  roll_value numeric;
  n integer:=0;
begin
  select * into strict actor from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  for d in select day::date from generate_series(first_day::timestamp,last_day::timestamp,interval '1 day') day loop
    if mod(d-first_day,7)=0 then
      insert into public.loot_safe_cash_entries(cash_source,staff_id,staff_label,entry_at,direction,amount,reason,created_by)
      values ('buy',actor.id,actor.display_name,(d+time '06:30') at time zone 'America/New_York','in',400,'Cash for Safe',auth.uid()),
        ('show',actor.id,actor.display_name,(d+time '18:00') at time zone 'America/New_York','in',85,'Synthetic show sales',auth.uid());
      insert into public.loot_safe_cash_entries(cash_source,staff_id,staff_label,entry_at,direction,amount,reason,
        coin_denomination,coin_rolls,created_by)
      values ('coins',actor.id,actor.display_name,(d+time '09:30') at time zone 'America/New_York','in',20,'Coins',25,2,auth.uid());
    elsif mod(d-first_day,7)=4 then
      insert into public.loot_safe_cash_entries(cash_source,staff_id,staff_label,entry_at,direction,amount,reason,created_by)
      values ('show',actor.id,actor.display_name,(d+time '16:00') at time zone 'America/New_York','out',60,'Deposit show cash at bank',auth.uid());
    end if;
    foreach phase in array array['opening','closing'] loop
      stamp:=(d+case when phase='opening' then time '09:00' else time '22:30' end) at time zone 'America/New_York';
      cutoff:=case when phase='opening' then (d+time '06:00') at time zone 'America/New_York' else stamp end;
      select coalesce(sum(case direction when 'in' then amount else -amount end),0)
      into cash from public.loot_safe_cash_entries where cash_source='buy' and entry_at<cutoff;
      observed:=greatest(0, trunc(cash)-case when mod(d-first_day,11)=6 and phase='closing' then 5 else 0 end);
      insert into public.loot_cash_counts(id,business_day,cash_source,phase,quantities,counted_amount,expected_amount,counted_at,counted_by,staff_label,notes)
      values(gen_random_uuid(),d,'buy',phase,jsonb_build_object('10000',floor(observed/100),'100',mod(observed,100)),observed,cash,stamp,auth.uid(),actor.display_name,
        case when observed<>cash then 'Synthetic count discrepancy' else 'Synthetic safe count' end);
      select jsonb_object_agg(coin,quantity),sum(quantity*unit_price) into quantities,roll_value
      from (
        select u.coin,u.unit_price,greatest(0,coalesce(sum(case e.direction when 'in' then e.coin_rolls else -e.coin_rolls end),0)) quantity
        from (values (1,0.50),(5,2),(10,5),(25,10)) u(coin,unit_price)
        left join public.loot_safe_cash_entries e on e.cash_source='coins' and e.coin_denomination=u.coin and e.entry_at<cutoff
        group by u.coin,u.unit_price
      ) rolls;
      insert into public.loot_cash_counts(id,business_day,cash_source,phase,quantities,counted_amount,expected_amount,counted_at,counted_by,staff_label,notes)
      values(gen_random_uuid(),d,'coins',phase,quantities,roll_value,roll_value,stamp,auth.uid(),actor.display_name,'Synthetic roll count');
    end loop;
    n:=n+1;
  end loop;
  return n;
end;
$$;

create or replace function local_test_data.seed_register_days(first_day date,last_day date) returns integer
language plpgsql set search_path=public as $$
declare
  actor public.loot_staff_profiles%rowtype;
  d date;
  cash integer;
  open_tills jsonb;
  close_tills jsonb;
  drop_id uuid;
  stamped timestamptz;
  banked timestamptz;
  n integer:=0;
begin
  select * into strict actor from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  open_tills:=jsonb_build_array(
    jsonb_build_object('counts','{"10000":3,"25":1}'::jsonb,'counted_cents',30025,'coins_cents',25,'expected_cents',30025,'matches',true),
    jsonb_build_object('counts','{"10000":3,"25":2}'::jsonb,'counted_cents',30050,'coins_cents',50,'expected_cents',30050,'matches',true),
    jsonb_build_object('counts','{"10000":3,"25":3}'::jsonb,'counted_cents',30075,'coins_cents',75,'expected_cents',30075,'matches',true));
  for d in select day::date from generate_series(first_day::timestamp,last_day::timestamp,interval '1 day') day loop
    if exists(select from public.register_cash_sessions where business_day=d) then continue; end if;
    cash:=1+mod(d-first_day,4);
    select jsonb_agg(value || jsonb_build_object(
      'counts',(value->'counts')||jsonb_build_object('10000',3+cash),'kept','{"10000":3}'::jsonb,
      'counted_cents',(value->>'counted_cents')::int+cash*10000,'retained_cents',(value->>'counted_cents')::int,
      'drop_cents',cash*10000) order by position) into close_tills
    from jsonb_array_elements(open_tills) with ordinality t(value,position);
    insert into public.register_cash_sessions(id,business_day,phase,tills,counted_cents,recorded_at,recorded_by,staff_label,notes,buy_cash)
    select gen_random_uuid(),d,'opening',open_tills,90150,(d+time '09:00') at time zone 'America/New_York',auth.uid(),actor.display_name,
      'Synthetic register opening',(select jsonb_build_object('counts',quantities,'counted_cents',counted_amount*100,'expected_cents',expected_amount*100)
        from public.loot_cash_counts where business_day=d and phase='opening' and cash_source='buy'
        order by counted_at desc limit 1);
    drop_id:=gen_random_uuid();
    stamped:=(d+time '23:00') at time zone 'America/New_York';
    insert into public.register_cash_sessions(id,business_day,phase,tills,counted_cents,safe_drop_cents,recorded_at,recorded_by,staff_label,notes)
    values(drop_id,d,'closing',close_tills,90150+cash*30000,cash*30000,stamped,auth.uid(),actor.display_name,'Synthetic register closing');
    update public.register_cash_sessions s set safe_rolls=(
      select jsonb_build_object('id',c.id,'counts',c.quantities,'counted_cents',c.counted_amount*100,'expected_cents',c.expected_amount*100)
      from public.loot_cash_counts c where c.business_day=d and c.phase=s.phase and c.cash_source='coins'
      order by c.counted_at desc,c.id desc limit 1
    ) where s.business_day=d;
    insert into public.loot_safe_cash_entries(cash_source,staff_id,staff_label,entry_at,direction,amount,reason,created_by)
    values('register',actor.id,actor.display_name,(d+time '18:00') at time zone 'America/New_York','in',cash*300,'Synthetic register sales',auth.uid());
    if d<=last_day-7 then
      banked:=((d+(7-mod(d-first_day,7)))+time '10:00') at time zone 'America/New_York';
      insert into public.loot_safe_cash_entries(id,cash_source,staff_id,staff_label,entry_at,direction,amount,reason,notes,created_by)
      values(drop_id,'register',actor.id,actor.display_name,banked,'out',cash*300,'Register bank deposit','Synthetic bank run',auth.uid());
      update public.register_cash_sessions set bank_deposited_at=banked,bank_deposited_by=auth.uid(),
        bank_staff_label=actor.display_name,bank_reference='Test bank run '||(banked at time zone 'America/New_York')::date where id=drop_id;
    end if;
    n:=n+1;
  end loop;
  return n;
end;
$$;

create or replace function public.local_test_data_action(p_action text,p_confirmation text default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
  today date:=((now() at time zone 'America/New_York')-interval '6 hours')::date;
  start_day date:=(today-interval '6 months')::date;
  ids uuid[];
  games uuid[];
  seller public.loot_customers%rowtype;
  d date;
  n integer:=0;
  register_days integer;
begin
  perform local_test_data.require_admin();
  if p_action in ('clear_all','clear_buys','clear_users','clear_logs','clear_counts')
    and p_confirmation is distinct from ('CLEAR '||upper(substr(p_action,7))) then raise exception 'Enter the exact confirmation phrase.'; end if;
  perform pg_advisory_xact_lock(194621,99);
  perform pg_advisory_xact_lock(194621,1);
  case p_action
    when 'clear_all' then
      perform local_test_data.clear_all();
      return jsonb_build_object('message','Local app data cleared. Administrator accounts and configuration were kept.');
    when 'clear_buys' then
      perform local_test_data.clear_buys();
      return jsonb_build_object('message','Buys, submissions and linked payments cleared.');
    when 'clear_users' then
      n:=local_test_data.clear_users();
      return jsonb_build_object('message',n||' non-admin logins removed.');
    when 'clear_logs' then
      perform local_test_data.clear_logs();
      return jsonb_build_object('message','Activity, cash, inventory and count logs cleared.');
    when 'clear_counts' then
      perform local_test_data.clear_counts();
      return jsonb_build_object('message','Opening, closing and Safe Counts records cleared.');
    when 'seed_customers' then
      ids:=local_test_data.seed_customers();
      return jsonb_build_object('message',cardinality(ids)||' test sellers added.');
    when 'seed_buys' then
      n:=local_test_data.seed_mixed_buys();
      return jsonb_build_object('message',n||' buy and tablet fixtures added.');
    when 'seed_safe' then
      n:=local_test_data.seed_safe_days(today-30,today-1);
      return jsonb_build_object('message','Added '||n||' days of safe movements and counts.');
    when 'seed_history' then
      ids:=local_test_data.seed_customers();
      select array_agg(id order by sort_order,id) into games from public.loot_buy_categories
        where is_active and is_buying and slug<>'sealed-product';
      if games is null then raise exception 'Enable at least one buying category first.'; end if;
      for d in select day::date from generate_series(start_day::timestamp,(today-2)::timestamp,interval '3 days') day loop
        select * into strict seller from public.loot_customers where id=ids[1+mod(n,cardinality(ids))];
        perform local_test_data.seed_buy(seller,(d+time '13:00') at time zone 'America/New_York','completed',n,games);
        n:=n+1;
      end loop;
      n:=n+local_test_data.seed_mixed_buys(ids);
      perform local_test_data.seed_safe_days(start_day,today-1);
      register_days:=local_test_data.seed_register_days(start_day,today-1);
      return jsonb_build_object('message','Added 10 test sellers, '||n||' buy and tablet fixtures, six months of safe history, and '||register_days||' register days.');
    else raise exception 'Unknown test data action.';
  end case;
end;
$$;
revoke all on function public.local_test_data_action(text,text) from public,anon;
grant execute on function public.local_test_data_action(text,text) to authenticated;
notify pgrst,'reload schema';
commit;
