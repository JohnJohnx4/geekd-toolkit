-- Run with disposable local fixtures. Category and threshold changes roll back.
begin;
create temp table admin_test_users(id uuid default gen_random_uuid(),role text);
insert into admin_test_users(role) values('manager'),('card_supervisor');
insert into auth.users(id,email) select id,'admin-check-'||id||'@example.invalid' from admin_test_users;
insert into public.loot_staff_profiles(user_id,display_name,role,is_active)
  select id,'Admin test '||role,role,true from admin_test_users;
select set_config('test.'||role,id::text,true) from admin_test_users;
set local role authenticated;
do $$
declare
  game uuid:=gen_random_uuid(); receipt uuid; card_limit numeric; phone text;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.manager'),'role','authenticated')::text,true);
  insert into public.loot_buy_categories(id,name,slug,is_active,is_buying)
    values(game,'Test archive game','test-archive-'||game,true,true);
  update public.loot_buy_categories set bulk_rate_per_1000=15 where id=game;
  if not found then raise exception 'Manager could not edit the bulk rate'; end if;
  update public.employee_approval_rules set threshold=520 where action='buy_card' returning threshold into card_limit;
  if card_limit is distinct from 520 then raise exception 'Manager could not edit the buy threshold'; end if;
  select candidate into strict phone from (
    select '202555'||lpad(n::text,4,'0') candidate from generate_series(9000,9999) n
  ) available where not exists(select from public.loot_customers c where c.phone=candidate) limit 1;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.card_supervisor'),'role','authenticated')::text,true);
  update public.employee_approval_rules set threshold=530 where action='buy_card';
  if found then raise exception 'Supervisor could edit an admin threshold';end if;
  receipt:=public.accept_counter_buy(gen_random_uuid(),jsonb_build_object(
    'customer_name','Archive test seller','customer_phone',phone,'buy_type','Test archive game - Singles',
    'buy_items',jsonb_build_array(jsonb_build_object('category_id',game,'format','singles')),'start_now',false));
  begin
    perform public.archive_loot_buy_category(game);
    raise exception 'Supervisor could archive a supported game';
  exception when raise_exception then if sqlerrm<>'Admin access required.' then raise;end if;end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.manager'),'role','authenticated')::text,true);
  perform public.archive_loot_buy_category(game);
  if not exists(select from public.loot_buy_categories where id=game and not is_active and not is_buying and archived_at is not null)
    or not exists(select from public.loot_buy_transaction_summary where id=receipt and buy_type='Test archive game - Singles') then
    raise exception 'Archived game remained available or its old buy was lost';
  end if;
end $$;
rollback;
