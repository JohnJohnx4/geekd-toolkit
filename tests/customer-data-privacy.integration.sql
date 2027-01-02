-- Local PostgreSQL integration test. All fixtures and audit events roll back.
begin;
create temp table privacy_users(id uuid default gen_random_uuid(),role text);
insert into privacy_users(role) values('staff'),('card_supervisor'),('manager'),('guest');
insert into auth.users(id,email) select id,'privacy-'||id::text||'@example.invalid' from privacy_users;
insert into public.loot_staff_profiles(user_id,display_name,role,is_active)
  select id,'Privacy fixture '||role,role,true from privacy_users;
select set_config('test.'||role,id::text,true) from privacy_users;
with seller as (
  insert into public.loot_customers(name,government_id_number) values('Privacy fixture','SYNTHETIC-ID') returning id
), buy as (
  insert into public.loot_buy_transactions(customer_id,buy_type,buy_items)
    select seller.id,category.name||' - Singles',jsonb_build_array(jsonb_build_object('category_id',category.id,'format','singles'))
    from seller cross join lateral(select id,name from public.loot_buy_categories where is_active and is_buying and slug<>'sealed-product' order by sort_order,id limit 1) category
    returning id,customer_id
)
select set_config('test.customer',customer_id::text,true),set_config('test.buy',id::text,true) from buy;
insert into public.loot_legacy_photo_refs values(current_setting('test.buy')::uuid,
  array['https://base44.app/example/public/fixture.jpg','https://example.invalid/fixture.jpg']);
insert into storage.objects(bucket_id,name,owner_id)
values ('customer-pii','privacy-test/identity.jpg',current_setting('test.manager')),
       ('buy-transaction-images','privacy-test/intake.jpg',current_setting('test.staff'));
set local role authenticated;

do $$
declare customer uuid:=current_setting('test.customer')::uuid; buy uuid:=current_setting('test.buy')::uuid;
begin
  if has_column_privilege('authenticated','public.loot_customers','government_id_number','SELECT')
    or has_column_privilege('authenticated','public.loot_customer_buy_submissions','government_id_number','SELECT')
    or has_function_privilege('anon','public.reveal_customer_id(uuid)','EXECUTE') then
    raise exception 'Protected ID reads must not be directly granted';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.staff'),'role','authenticated')::text,true);
  if not exists(select from public.loot_customer_summary where id=customer and government_id_number is null)
    or not exists(select from public.loot_buy_transaction_summary where id=buy and customer_id_number is null and cardinality(photo_urls)=0) then
    raise exception 'Routine staff views must remain usable and never return ID or public photo links';
  end if;
  begin
    perform public.reveal_customer_id(customer);
    raise exception 'Retail ID read unexpectedly allowed';
  exception when raise_exception then if sqlerrm<>'Manager access required.' then raise; end if; end;
  begin
    perform public.update_loot_customer_with_event(customer,'Privacy fixture',null,'NEW-ID',null,null);
    raise exception 'Retail ID replacement unexpectedly allowed';
  exception when raise_exception then if sqlerrm<>'Manager access is required to replace an ID number.' then raise; end if; end;
  perform public.update_loot_customer_with_event(customer,'Privacy fixture renamed',null,null,null,null);
  if public.can_review_buy_photos() then raise exception 'Retail should only see its own photos'; end if;
  if exists(select from storage.objects where bucket_id='customer-pii' and name='privacy-test/identity.jpg')
    or not exists(select from storage.objects where bucket_id='buy-transaction-images' and name='privacy-test/intake.jpg') then
    raise exception 'Retail storage access is incorrect';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.card_supervisor'),'role','authenticated')::text,true);
  if not public.can_review_buy_photos() then raise exception 'Supervisors must retain evidence access'; end if;
  begin
    perform public.review_legacy_buy_photos(buy);
    raise exception 'Supervisor retrieved public legacy URLs';
  exception when raise_exception then if sqlerrm<>'Manager access required.' then raise; end if; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.guest'),'role','authenticated')::text,true);
  if exists(select from public.loot_customer_summary where id=customer) or public.can_review_buy_photos()
    or exists(select from storage.objects where name in ('privacy-test/identity.jpg','privacy-test/intake.jpg')) then
    raise exception 'Guest reached private customer records';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.manager'),'role','authenticated')::text,true);
  if public.reveal_customer_id(customer) is distinct from 'SYNTHETIC-ID'
    or public.review_legacy_buy_photos(buy) <> array['https://base44.app/example/public/fixture.jpg'] then
    raise exception 'Manager review failed or ordinary edits overwrote the stored ID';
  end if;
  if not exists(select from public.loot_activity_events e where e.action='customer_id_viewed' and e.customer_id=customer and e.actor_user_id=auth.uid()) then
    raise exception 'ID access was not attributed in the audit log';
  end if;
  if not exists(select from storage.objects where bucket_id='customer-pii' and name='privacy-test/identity.jpg') then
    raise exception 'Manager must be able to read private ID evidence';
  end if;
end $$;
rollback;
