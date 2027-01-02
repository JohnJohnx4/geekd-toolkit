-- Opt-in local development tools. Never add this file to migrations or hosted seeds.
begin;
create schema if not exists local_test_data;
revoke all on schema local_test_data from public, anon, authenticated;

create table if not exists local_test_data.file_cleanup (
  bucket text not null,
  path text not null,
  primary key (bucket,path)
);

create or replace function local_test_data.require_admin() returns void
language plpgsql stable set search_path=public as $$
begin
  if not exists(select from public.loot_staff_profiles where user_id=auth.uid() and is_active and role='super_admin') then
    raise exception 'Active super admin access is required.';
  end if;
end;
$$;

create or replace function public.local_test_file_allowed(bucket text, path text) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select from public.loot_staff_profiles where user_id=auth.uid() and is_active and role='super_admin')
    and exists(select from local_test_data.file_cleanup f where (f.bucket,f.path)=($1,$2));
$$;
revoke all on function public.local_test_file_allowed(text,text) from public,anon;
grant execute on function public.local_test_file_allowed(text,text) to authenticated;
drop policy if exists local_test_read_cleanup on storage.objects;
drop policy if exists local_test_delete_cleanup on storage.objects;
create policy local_test_read_cleanup on storage.objects for select to authenticated
  using (public.local_test_file_allowed(bucket_id,name));
create policy local_test_delete_cleanup on storage.objects for delete to authenticated
  using (public.local_test_file_allowed(bucket_id,name));

create or replace function public.local_test_pending_files() returns jsonb
language plpgsql security definer set search_path=public as $$
begin
  perform local_test_data.require_admin();
  delete from local_test_data.file_cleanup f where not exists (
    select from storage.objects o where o.bucket_id=f.bucket and o.name=f.path);
  return coalesce((select jsonb_agg(f) from (
    select bucket,path from local_test_data.file_cleanup order by bucket,path limit 100
  ) f),'[]');
end;
$$;
revoke all on function public.local_test_pending_files() from public,anon;
grant execute on function public.local_test_pending_files() to authenticated;

create or replace function local_test_data.clear_buys() returns void
language plpgsql set search_path=public as $$
begin
  lock table public.loot_buy_transactions, public.loot_customer_buy_submissions in share row exclusive mode;
  insert into local_test_data.file_cleanup
    select bucket_id,name from storage.objects where bucket_id in ('buy-transaction-images','customer-buy-images')
    union
    select bucket,object_path from public.loot_customer_pii_files where buy_submission_id is not null
    union
    select p.bucket,p.object_path from public.loot_photos p
      where exists(select from public.loot_buy_transaction_photos where photo_id=p.id)
        and not exists(select from public.loot_card_show_transaction_photos where photo_id=p.id)
    on conflict do nothing;
  -- The API's safeupdate guard also applies inside the confirmed reset RPC.
  delete from public.loot_customer_buy_submissions where id is not null;
  delete from public.loot_buy_authorizations where id is not null;
  delete from public.loot_check_entries where id is not null;
  -- Only the explicitly confirmed local reset can delete linked payment rows.
  alter table public.loot_safe_cash_entries disable trigger protect_loot_linked_cash_entry;
  delete from public.loot_safe_cash_entries where buy_transaction_id is not null;
  alter table public.loot_safe_cash_entries enable trigger protect_loot_linked_cash_entry;
  delete from public.loot_photos p where exists(select from public.loot_buy_transaction_photos where photo_id=p.id)
    and not exists(select from public.loot_card_show_transaction_photos where photo_id=p.id);
  delete from public.loot_activity_events where buy_transaction_id is not null;
  delete from public.loot_buy_transactions where id is not null;
  delete from public.loot_activity_events where metadata->>'table' in (
    'loot_buy_transactions','loot_buy_photos','loot_buy_transaction_photos','loot_buy_transaction_staff',
    'loot_check_entries','loot_buy_authorizations','loot_customer_buy_submissions','loot_customer_buy_files')
    or metadata#>>'{before,buy_transaction_id}' is not null;
end;
$$;

create or replace function local_test_data.clear_users() returns integer
language plpgsql set search_path=public as $$
declare
  targets uuid[];
begin
  select coalesce(array_agg(u.id),'{}') into targets from auth.users u where not exists (
    select from public.loot_staff_profiles s join public.employee_role_permissions r using (role)
    where s.user_id=u.id and (r.admin_access or r.manage_authority or s.role='owner')
  ) and not exists(select from public.reservation_profiles p where p.id=u.id and p.is_admin);
  if exists(select from public.loot_buy_photos where uploaded_by=any(targets)) or
    exists(select from public.loot_buy_authorizations where approved_by=any(targets)) then
    raise exception 'Some accounts own historical buy photos or approvals. Clear buys first to remove their dependent records.';
  end if;
  update public.loot_customer_accounts set linked_by=null where linked_by=any(targets);
  update public.loot_safe_cash_entries set returned_by=null where returned_by=any(targets);
  update public.loot_check_entries set returned_by=null where returned_by=any(targets);
  delete from public.loot_staff_profiles s where s.user_id=any(targets)
    and not exists(select from public.loot_buy_transaction_staff t where t.staff_id=s.id)
    and not exists(select from public.loot_safe_cash_entries l where l.staff_id=s.id)
    and not exists(select from public.loot_card_show_transactions l where l.staff_id=s.id);
  update public.loot_staff_profiles set user_id=null,is_active=false where user_id=any(targets);
  delete from auth.users where id=any(targets);
  return cardinality(targets);
end;
$$;

create or replace function local_test_data.clear_counts() returns void
language sql set search_path=public as $$
  truncate public.register_cash_sessions, public.loot_cash_counts;
$$;

create or replace function local_test_data.clear_logs() returns void
language plpgsql set search_path=public as $$
begin
  lock table public.loot_buy_transactions, public.loot_safe_cash_entries, public.loot_check_entries in share row exclusive mode;
  if exists(select from public.loot_safe_cash_entries where buy_transaction_id is not null) or
     exists(select from public.loot_check_entries where buy_transaction_id is not null) then
    raise exception 'Clear buys first. Removing these logs alone would erase payment evidence from existing buys.';
  end if;
  truncate public.loot_activity_events, public.loot_safe_cash_entries, public.loot_check_entries,
    public.loot_inventory_adjustments, public.loot_buy_contact_attempts;
  perform local_test_data.clear_counts();
end;
$$;

create or replace function local_test_data.clear_all() returns integer
language plpgsql set search_path=public as $$
declare removed integer;
begin
  perform local_test_data.clear_buys();
  insert into local_test_data.file_cleanup
    select bucket_id,name from storage.objects
    where bucket_id in ('customer-interest-images','customer-pii','loot-tracker')
    union select bucket,object_path from public.loot_photos
    on conflict do nothing;
  delete from public.loot_customer_interest_submissions where id is not null;
  delete from public.loot_customer_accounts where customer_id is not null;
  delete from public.loot_customers where id is not null;
  delete from public.loot_tracker_photos where id is not null;
  delete from public.loot_consignments where id is not null;
  delete from public.loot_employee_trades where id is not null;
  delete from public.loot_singles_adjustments where id is not null;
  delete from public.loot_card_show_transactions where id is not null;
  delete from public.loot_photos where id is not null;
  delete from public.info_articles where id is not null;
  delete from public.releases where id is not null;
  delete from public.buy_intake_tablets where id is not null;
  perform local_test_data.clear_counts();
  truncate public.loot_safe_cash_entries;
  removed:=local_test_data.clear_users();
  delete from public.loot_staff_profiles where user_id is null;
  if to_regclass('legacy_import.source_rows') is not null then
    execute 'truncate legacy_import.source_rows';
    if to_regclass('legacy_import.applied') is not null then execute 'truncate legacy_import.applied'; end if;
  end if;
  perform local_test_data.clear_logs();
  return removed;
end;
$$;

create or replace function local_test_data.seed_customers() returns uuid[]
language plpgsql set search_path=public as $$
declare ids uuid[];
begin
  with names(first,last,n) as (
    values ('Maya','Bennett',1),('Julian','Reed',2),('Nina','Ortiz',3),('Marcus','Cole',4),
      ('Priya','Shah',5),('Evan','Brooks',6),('Sofia','Rivera',7),('Caleb','Foster',8),
      ('Leah','Mitchell',9),('Adrian','Park',10)
  ), phones as (
    select phone, row_number() over (order by phone) n from (
      select '40755501'||lpad(i::text,2,'0') phone from generate_series(0,99) i
    ) candidates where not exists(select from public.loot_customers c where regexp_replace(c.phone,'[^0-9]','','g')=candidates.phone)
    order by phone limit 10
  ), added as (
    insert into public.loot_customers(name,phone,notes)
    select first||' '||last,phone,'Synthetic test seller' from names join phones using(n) returning id
  )
  select array_agg(id) into ids from added;
  if coalesce(cardinality(ids),0)<>10 then raise exception 'There are fewer than ten unused test phone numbers.'; end if;
  return ids;
end;
$$;
commit;
