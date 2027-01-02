-- Synthetic rows exercise the history RPC under ordinary staff RLS.
begin;
with game as (
  insert into public.loot_buy_categories(name,slug,is_active,is_buying)
  values('History fixture','history-fixture',true,true) returning id
)
select set_config('test.history_game',game.id::text,true) from game;

with actor as (
  insert into auth.users(id,email) values(gen_random_uuid(),'history-fixture@example.invalid') returning id
), profile as (
  insert into public.loot_staff_profiles(user_id,display_name,role,is_active)
  select id,'History fixture staff','card_supervisor',true from actor returning user_id
), seller as (
  insert into public.loot_customers(name,phone,government_id_number)
  values('Paging Fixture % Seller','2025550147','HISTORY-FIXTURE-ID') returning id
)
select set_config('test.history_staff',profile.user_id::text,true),set_config('test.history_seller',seller.id::text,true)
from profile cross join seller;

insert into public.loot_buy_transactions(customer_id,buy_type,buy_items,submitted_at,transaction_date,notes,appraised_value,legacy_accepted_by)
select current_setting('test.history_seller')::uuid,'History fixture - Singles',
  jsonb_build_array(jsonb_build_object('category_id',current_setting('test.history_game'),'format','singles')),
  timestamptz '2024-03-01 18:00+00' + n * interval '1 minute',date '2024-03-01',
  concat('paging row ',n,case when n=1 then ' last-page-needle' end,
    case n when 25 then ' literal % mark' when 26 then ' literal X mark' end),
  n*10,case when n=17 then 'AAA Fixture Employee' else 'ZZZ Fixture Employee' end
from generate_series(1,55) n;

insert into public.loot_buy_transactions(customer_id,buy_type,buy_items,submitted_at,transaction_date,notes,pricing_completed_at,cash_ready,customer_decision,payment_review)
select current_setting('test.history_seller')::uuid,'History fixture - Sealed Product',
  jsonb_build_array(jsonb_build_object('category_id',current_setting('test.history_game'),'format','sealed')),
  '2024-03-02 18:00+00','2024-03-02',
  note,'2024-03-02 19:00+00',ready,decision,held
from (values ('review',false,null,true),('waiting',false,null,false),
  ('pickup',true,null,false),('sold',true,'accepted',false),('cancelled',false,'declined',false))
  as fixture(note,ready,decision,held);

insert into public.loot_buy_contact_attempts(buy_transaction_id,outcome,contacted_at,staff_label)
select id,fixture.outcome,'2024-03-02 20:00+00','History fixture staff'
from public.loot_buy_transactions cross join (values ('no_answer'),('answered')) fixture(outcome)
where customer_id=current_setting('test.history_seller')::uuid and notes='pickup'
order by fixture.outcome desc;

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.history_staff'),'role','authenticated')::text,true);

do $$
declare
  filters jsonb := '{"search":"(202) 555-0147"}';
  pending jsonb := '{"needs_pricing":{"offset":0,"sort":"newest"}}';
  result jsonb;
  first_page jsonb;
  second_page jsonb;
begin
  result := public.buy_history_page(filters,pending);
  first_page := result#>'{groups,needs_pricing}';
  second_page := public.buy_history_page(filters||jsonb_build_object('asOf',result->>'asOf'),
    '{"needs_pricing":{"offset":50,"sort":"newest"}}')#>'{groups,needs_pricing}';
  if (result#>>'{counts,needs_pricing}') is distinct from '55'
    or (result#>>'{counts,needs_payment}') is distinct from '2'
    or jsonb_array_length(first_page) is distinct from 50 or jsonb_array_length(second_page) is distinct from 5
    or first_page#>>'{0,notes}' is distinct from 'paging row 55'
    or second_page#>>'{4,notes}' is distinct from 'paging row 1 last-page-needle'
    or exists(select from jsonb_array_elements(first_page) a join jsonb_array_elements(second_page) b on a->>'id'=b->>'id')
    or exists(select from jsonb_array_elements(first_page) entry where entry->>'customer_id_number' is not null)
    or result#>'{groups,needs_payment}' is not null then
    raise exception 'History pages were incomplete, overlapping, out of order, overfetched, or disclosed a private ID';
  end if;
  result := public.buy_history_page('{"search":"last-page-needle"}',pending);
  if result#>>'{counts,needs_pricing}' is distinct from '1' then
    raise exception 'Search did not inspect matches past the first page';
  end if;
  result := public.buy_history_page('{"search":"literal % mark"}',pending);
  if result#>>'{counts,needs_pricing}' is distinct from '1' then raise exception 'Literal search failed'; end if;
  result := public.buy_history_page(filters || '{"type":"History fixture - Singles","dateFrom":"2024-03-01","dateTo":"2024-03-01",
    "timeFrom":"13:10","timeTo":"13:12","timezone":"America/New_York"}',pending);
  if result#>>'{counts,needs_pricing}' is distinct from '3' then raise exception 'Combined date, local time, and type filters failed'; end if;
  result := public.buy_history_page(filters,'{"needs_pricing":{"offset":0,"sort":"employee"}}');
  if result#>>'{groups,needs_pricing,0,notes}' is distinct from 'paging row 17' then raise exception 'Employee sort failed'; end if;
  result := public.buy_history_page(filters,'{"needs_pricing":{"offset":0,"sort":"value"}}');
  if result#>>'{groups,needs_pricing,0,notes}' is distinct from 'paging row 55' then raise exception 'Value sort failed'; end if;
  result := public.buy_history_page(filters,'{"needs_payment":{"offset":0,"sort":"pickup_ready"}}');
  if result#>>'{groups,needs_payment,0,notes}' is distinct from 'pickup'
    or result#>>'{contacts,0,outcome}' is distinct from 'answered' then raise exception 'Pickup ordering or latest contact failed'; end if;
  result := public.buy_history_page(filters || '{"heldOnly":true}', '{"needs_payment":{"offset":0,"sort":"oldest"}}');
  if result#>>'{counts,needs_payment}' is distinct from '1'
    or result#>>'{groups,needs_payment,0,notes}' is distinct from 'review' then raise exception 'Payment hold filtering failed'; end if;
  result := public.buy_history_page(filters || '{"completedOnly":true}', '{"completed":{"offset":0,"sort":"newest"}}');
  if result#>>'{counts,completed}' is distinct from '2'
    or (result->'counts') ? 'needs_pricing' then raise exception 'Completed export filters failed'; end if;

  if has_function_privilege('anon','public.buy_history_page(jsonb,jsonb)','EXECUTE') then raise exception 'Anonymous history access is granted'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  begin
    perform public.buy_history_page(filters,pending);
    raise exception 'A non-employee was able to access history';
  exception when raise_exception then
    if sqlerrm<>'Employee access required.' then raise; end if;
  end;
end;
$$;
rollback;
