-- All fixtures and resets are rolled back. Run only against local Supabase.
begin;
-- Run as the local supabase_admin role so this test can load PostgREST's guard.
load 'safeupdate';
create temp table safeupdate_probe (id integer);
do $$
declare
  admin uuid:=gen_random_uuid();
  staff uuid:=gen_random_uuid();
  today date:=((now() at time zone 'America/New_York')-interval '6 hours')::date;
begin
  begin
    delete from safeupdate_probe;
    raise exception 'Expected the API safe-delete guard to block this query';
  exception when others then
    if sqlerrm <> 'DELETE requires a WHERE clause' then raise; end if;
  end;
  insert into auth.users(id,email) values(admin,admin::text||'@example.invalid'),(staff,staff::text||'@example.invalid');
  insert into public.loot_staff_profiles(user_id,display_name,role) values(admin,'Local test admin','super_admin'),(staff,'Local test staff','staff');
  perform set_config('request.jwt.claim.sub',staff::text,true);
  begin
    perform public.local_test_data_action('seed_customers');
    raise exception 'Staff could seed data';
  exception when raise_exception then if sqlerrm<>'Active super admin access is required.' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  begin
    perform public.local_test_data_action('clear_all','clear all');
    raise exception 'Clear accepted incorrect confirmation';
  exception when raise_exception then if sqlerrm<>'Enter the exact confirmation phrase.' then raise; end if;
  end;

  perform public.local_test_data_action('clear_all','CLEAR ALL');
  if not exists(select from auth.users where id=admin) or exists(select from auth.users where id=staff)
    or exists(select from public.loot_buy_transactions) or exists(select from public.loot_customers)
    or exists(select from public.loot_activity_events) or exists(select from public.register_cash_sessions)
    or not exists(select from public.loot_buy_categories) then raise exception 'Reset scope was incorrect'; end if;

  perform public.local_test_data_action('seed_customers');
  perform public.local_test_data_action('seed_buys');
  if (select count(*) from public.loot_customers)<>10 or
     (select count(*) from public.loot_buy_transactions)<>8 or
     (select count(*) from public.loot_customer_buy_submissions where tablet_id is not null and status='submitted')<>2 or
     (select count(*) from public.loot_buy_transactions b where public.loot_buy_stage(b)='completed')<>2 or
     (select count(*) from public.loot_safe_cash_entries where buy_transaction_id is not null)<>3 then
    raise exception 'Mixed buy fixtures are incomplete';
  end if;
  begin
    perform public.local_test_data_action('clear_logs','CLEAR LOGS');
    raise exception 'Cleared payments while buys remained';
  exception when raise_exception then
    if sqlerrm not like 'Clear buys first.%' then raise; end if;
  end;
  perform public.local_test_data_action('clear_buys','CLEAR BUYS');
  if exists(select from public.loot_buy_transactions) or exists(select from public.loot_safe_cash_entries where buy_transaction_id is not null)
    or not exists(select from public.loot_safe_cash_entries where buy_transaction_id is null)
    or (select count(*) from public.loot_customers)<>10 then raise exception 'Clear buys crossed its scope'; end if;
  insert into auth.users(id,email) values(staff,staff::text||'@example.invalid');
  perform public.local_test_data_action('clear_users','CLEAR USERS');
  if exists(select from auth.users where id=staff) or not exists(select from auth.users where id=admin)
    or (select count(*) from public.loot_customers)<>10 then raise exception 'Clear users crossed its scope'; end if;
  perform public.local_test_data_action('clear_logs','CLEAR LOGS');
  if exists(select from public.loot_safe_cash_entries) or exists(select from public.loot_activity_events)
    or (select count(*) from public.loot_customers)<>10 then raise exception 'Clear logs crossed its scope'; end if;

  perform public.local_test_data_action('seed_safe');
  if (select count(distinct business_day) from public.loot_cash_counts)<>30 or exists(select from public.register_cash_sessions)
     or exists(select from public.loot_buy_transactions) then raise exception 'Safe-only history crossed its scope'; end if;
  perform public.local_test_data_action('seed_history');
  if (select min(business_day) from public.register_cash_sessions)<>(today-interval '6 months')::date
    or (select count(*) from public.register_cash_sessions where phase='closing' and bank_deposited_at is null)<>7
    or not exists(select from public.register_cash_sessions where bank_deposited_at is not null)
    or exists(select from public.register_cash_sessions where safe_rolls is null)
    or (select count(*) from public.loot_buy_transactions b where public.loot_buy_stage(b)='completed')<50 then
    raise exception 'Six-month history is incomplete';
  end if;
  perform public.local_test_data_action('clear_counts','CLEAR COUNTS');
  if exists(select from public.register_cash_sessions) or exists(select from public.loot_cash_counts)
    or not exists(select from public.loot_safe_cash_entries) or not exists(select from public.loot_buy_transactions) then
    raise exception 'Clear counts crossed its scope';
  end if;
end $$;
rollback;
