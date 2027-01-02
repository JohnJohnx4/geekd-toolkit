begin;
insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-000000000201', 'portal-a@example.invalid', now()),
 ('00000000-0000-0000-0000-000000000202', 'portal-b@example.invalid', now()),
 ('00000000-0000-0000-0000-000000000203', 'portal-staff@example.invalid', now());
insert into public.loot_staff_profiles(user_id, display_name, role) values('00000000-0000-0000-0000-000000000203', 'Portal staff', 'manager');
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000203', true);
do $$
declare a uuid; b uuid; data jsonb;
 game public.loot_buy_categories%rowtype;
begin
 select * into strict game from public.loot_buy_categories where is_active and is_buying and slug<>'sealed-product' order by sort_order,id limit 1;
 insert into public.loot_customers(name, notes, government_id_number) values('Seller A', 'PRIVATE NOTE', 'PRIVATE ID') returning id into a;
 insert into public.loot_customers(name) values('Seller B') returning id into b;
 insert into public.loot_buy_transactions(customer_id, buy_type, buy_items, cash_offer) values
   (a, game.name||' - Singles', jsonb_build_array(jsonb_build_object('category_id', game.id, 'format', 'singles')), 10),
   (b, game.name||' - Sealed Product', jsonb_build_array(jsonb_build_object('category_id', game.id, 'format', 'sealed')), 20);
 execute 'set local role authenticated';
 perform public.link_loot_customer_account(a, 'portal-a@example.invalid');
 perform public.link_loot_customer_account(b, 'portal-b@example.invalid');
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000201', true);
 data := public.customer_buy_portal();
 if jsonb_array_length(data->'buys') <> 1 or data->'buys'->0->>'buy_type' <> game.name||' - Singles' then
   raise exception 'Customer isolation failed';
 end if;
 if data::text like '%PRIVATE%' or data::text like '%Seller B%' then raise exception 'Private data leaked'; end if;
 if exists(select 1 from public.loot_buy_transaction_summary where customer_id in (a,b)) then raise exception 'Raw summary exposed'; end if;
 begin
   perform public.link_loot_customer_account(b, 'portal-a@example.invalid');
   raise exception 'Customer claimed another seller';
 exception when raise_exception then if sqlerrm <> 'Employee access is required.' then raise; end if; end;
 perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000202', true);
 data := public.customer_buy_portal();
 if jsonb_array_length(data->'buys') <> 1 or data->'buys'->0->>'buy_type' <> game.name||' - Sealed Product' then raise exception 'Second customer isolation failed'; end if;
end;
$$;
rollback;
