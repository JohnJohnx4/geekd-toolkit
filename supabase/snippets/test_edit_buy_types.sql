begin;
insert into auth.users(id, email, email_confirmed_at) values ('00000000-0000-0000-0000-000000000401', 'buy-type-test@example.invalid', now());
insert into public.loot_staff_profiles(user_id, display_name, role) values ('00000000-0000-0000-0000-000000000401', 'Buy type test', 'card_supervisor');
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000401', true);
do $$
declare seller uuid; game uuid; buy uuid; before_items jsonb; after_items jsonb; saved public.loot_buy_transaction_summary%rowtype; audit jsonb;
begin
 select id into game from public.loot_buy_categories where is_active and is_buying and slug <> 'sealed-product' limit 1;
 if game is null then raise exception 'Test requires an enabled game'; end if;
 insert into public.loot_customers(name) values ('Buy type test seller') returning id into seller;
 before_items := jsonb_build_array(jsonb_build_object('category_id', game, 'format', 'singles'));
 after_items := before_items || jsonb_build_array(jsonb_build_object('category_id', game, 'format', 'sealed'));
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(seller,'ignored',before_items) returning id into buy;
 perform public.transition_loot_buy(buy,'start','','needs_pricing');
 perform public.update_loot_buy_transaction_with_event(buy,'Buy type test seller','4075551234',current_date,'not trusted',0,0,0,0,null,true,false,'not_contacted',null,'Buy progress updated','Test',after_items);
 select * into saved from public.loot_buy_transaction_summary where id = buy;
 if saved.buy_items <> after_items or saved.buy_type not like '%Sealed Product' then raise exception 'Buy Type selections did not persist'; end if;
 select metadata into audit from public.loot_activity_events where buy_transaction_id = buy and action = 'buy_transaction_edited' order by created_at desc limit 1;
 if audit->'before'->'buy_items' <> before_items or audit->'after'->'buy_items' <> after_items then raise exception 'Missing structured Buy Type audit'; end if;
 begin
  perform public.update_loot_buy_transaction_with_event(buy,'Must roll back','4075551234',current_date,'ignored',0,0,0,0,null,true,false,'not_contacted',null,'Test','Test','[]'::jsonb);
  raise exception 'Empty selections accepted';
 exception when raise_exception then if sqlerrm <> 'Select at least one buy type.' then raise; end if; end;
 if (select name from public.loot_customers where id = seller) <> 'Buy type test seller' then raise exception 'Failed save changed customer'; end if;
end $$;
rollback;
