begin;
insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-000000000301', 'photos-staff@example.invalid', now()),
 ('00000000-0000-0000-0000-000000000302', 'photos-guest@example.invalid', now());
insert into public.loot_staff_profiles(user_id, display_name, role)
values ('00000000-0000-0000-0000-000000000301', 'Photo test supervisor', 'card_supervisor');
insert into public.loot_customers(id, name) values ('00000000-0000-0000-0000-000000000303', 'Photo test seller');
insert into public.loot_buy_transactions(id, customer_id, buy_type,buy_items)
values ('00000000-0000-0000-0000-000000000304', '00000000-0000-0000-0000-000000000303', 'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'));
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000301', true);
insert into public.loot_buy_photos(id, transaction_id, image_path, thumbnail_path) values (
 '00000000-0000-0000-0000-000000000305', '00000000-0000-0000-0000-000000000304',
 '00000000-0000-0000-0000-000000000304/00000000-0000-0000-0000-000000000305/image.jpg',
 '00000000-0000-0000-0000-000000000304/00000000-0000-0000-0000-000000000305/thumbnail.jpg');
insert into storage.objects(bucket_id, name) values
 ('buy-transaction-images', '00000000-0000-0000-0000-000000000304/00000000-0000-0000-0000-000000000305/image.jpg');
do $$ begin
 if (select count(*) from public.loot_buy_photos) < 1 then raise exception 'Employee cannot view photos'; end if;
 if not exists(select 1 from storage.objects where bucket_id = 'buy-transaction-images') then raise exception 'Employee cannot view photo objects'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000302', true);
do $$ begin
 if exists(select 1 from public.loot_buy_photos) then raise exception 'Customer can view staff photos'; end if;
 if exists(select 1 from storage.objects where bucket_id = 'buy-transaction-images') then raise exception 'Customer can sign or read photo objects'; end if;
 begin
  insert into storage.objects(bucket_id, name) values ('buy-transaction-images', '00000000-0000-0000-0000-000000000304/test.jpg');
  raise exception 'Customer can upload staff photos';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if (select public from storage.buckets where id = 'buy-transaction-images') then raise exception 'Buy photos bucket is public'; end if;
end $$;
rollback;
