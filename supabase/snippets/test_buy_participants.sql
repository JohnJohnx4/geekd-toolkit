begin;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000601','participants-intake@example.invalid'),
 ('00000000-0000-0000-0000-000000000602','participants-pricer@example.invalid'),
 ('00000000-0000-0000-0000-000000000603','participants-other@example.invalid'),
 ('00000000-0000-0000-0000-000000000604','participants-guest@example.invalid');
insert into public.loot_staff_profiles(user_id,display_name,role) values
 ('00000000-0000-0000-0000-000000000601','Test Intake','staff'),
 ('00000000-0000-0000-0000-000000000602','Test Pricer','card_supervisor'),
 ('00000000-0000-0000-0000-000000000603','Other Buy Employee','lead');
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000601',true);
do $$
declare seller uuid; buy uuid; other uuid; people jsonb; staff uuid;
begin
 insert into public.loot_customers(name) values('Participant test') returning id into seller;
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(seller,'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon')) returning id into buy;
 select id into staff from public.loot_staff_profiles where user_id=auth.uid();
 insert into public.loot_buy_transaction_staff(transaction_id,staff_id,role) values(buy,staff,'accepted_by');
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000602',true);
 insert into public.loot_activity_events(action,description,buy_transaction_id) select 'test_touch','Priced',buy from generate_series(1,60);
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000603',true);
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(seller,'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon')) returning id into other;
 insert into public.loot_activity_events(action,description,buy_transaction_id) values('test_touch','Other buy only',other);
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000602',true);
 select jsonb_agg(to_jsonb(p)) into people from public.loot_buy_participants(buy) p;
 if jsonb_array_length(people) <> 2 then raise exception 'People duplicated or omitted due to pagination'; end if;
 if people::text not like '%Test Intake%' or people::text not like '%Test Pricer%' or people::text like '%Other Buy Employee%' then raise exception 'Incorrect buy participants'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000604',true);
 begin
  perform public.loot_buy_participants(buy);
  raise exception 'Non-employee account read internal participants';
 exception when raise_exception then if sqlerrm <> 'Employee access is required.' then raise; end if; end;
end $$;
rollback;
