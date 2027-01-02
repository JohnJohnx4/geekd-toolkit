-- This script receives parsed data via COPY into _legacy_stage. Run only in the local importer transaction.
create schema if not exists legacy_import;
revoke all on schema legacy_import from public,anon,authenticated;
create table if not exists legacy_import.source_rows (
  source_table text not null,
  source_id text not null,
  payload jsonb not null,
  target_id uuid not null default gen_random_uuid(),
  outcome text not null default 'archived',
  imported_at timestamptz not null default now(),
  primary key(source_table,source_id)
);
revoke all on legacy_import.source_rows from public,anon,authenticated;

create or replace function legacy_import.phone(value text) returns text
language sql immutable set search_path=pg_catalog as $$
  select case when digits ~ '^1[0-9]{10}$' then substr(digits,2)
    when digits ~ '^[0-9]{10}$' then digits end
  from (select regexp_replace(coalesce(value,''),'[^0-9]','','g') digits) d;
$$;
create or replace function legacy_import.moment(day_value text, clock_value text, created text) returns timestamptz
language sql stable set search_path=pg_catalog as $$
  select case when day_value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and pg_input_is_valid(day_value,'date') then
    (day_value::date + case
      when clock_value ~* '^[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?[ ]*([ap]m)?$'
        and pg_input_is_valid(clock_value,'time without time zone') then clock_value::time
      when pg_input_is_valid(created,'timestamp with time zone') then (created::timestamptz at time zone 'America/New_York')::time
      else time '12:00' end) at time zone 'America/New_York'
    when pg_input_is_valid(created,'timestamp with time zone') then created::timestamptz end;
$$;
create or replace function legacy_import.amount(value text) returns numeric
language sql immutable set search_path=pg_catalog as $$
  select case when trim(value) ~ '^[+-]?[0-9]+(\.[0-9]+)?$' then trim(value)::numeric else 0 end;
$$;

-- A new export can contain edits to previously imported IDs. Never silently mix snapshots.
do $$
declare changed bigint; missing bigint;
begin
  select count(*) filter (where s.source_id is not null and r.payload is distinct from s.payload),
         count(*) filter (where s.source_id is null)
  into changed, missing
  from legacy_import.source_rows r left join _legacy_stage s using(source_table,source_id);
  if changed>0 or missing>0 then
    raise exception 'Snapshot mismatch: % changed, % missing prior rows. Reconcile before merging.', changed, missing;
  end if;
end $$;

create temp table _legacy_new as
with added as (
  insert into legacy_import.source_rows(source_table,source_id,payload)
  select source_table,source_id,payload from _legacy_stage on conflict do nothing
  returning source_table,source_id,target_id,payload
) select * from added;
create index on _legacy_new(source_table,source_id);
analyze _legacy_new;

-- Preserve original workflow and cash evidence without requiring today's review rules
-- for completed historic transactions. Locks and trigger changes are transaction scoped.
alter table public.loot_buy_transactions disable trigger validate_buy_game_selections;
alter table public.loot_buy_transactions disable trigger guard_pricing_review;
alter table public.loot_buy_transactions disable trigger enforce_buy_authorization;
alter table public.loot_buy_transactions disable trigger app_record_audit;
alter table public.loot_customers disable trigger app_record_audit;
alter table public.loot_staff_profiles disable trigger app_record_audit;
alter table public.loot_buy_transaction_staff disable trigger app_record_audit;
alter table public.loot_safe_cash_entries disable trigger assert_buy_cash_approval;
alter table public.loot_safe_cash_entries disable trigger assert_linked_cash_approval;
alter table public.loot_safe_cash_entries disable trigger guard_buy_cash_allocation;
alter table public.loot_safe_cash_entries disable trigger guard_linked_buy_cash;
alter table public.loot_safe_cash_entries disable trigger app_record_audit;
alter table public.loot_card_show_transactions disable trigger app_record_audit;

create temp table _legacy_buy as
select target_id,source_id,payload,
  coalesce(nullif(regexp_replace(trim(payload->>'customer_name'),'[[:space:]]+',' ','g'),''),'Unknown legacy seller') name,
  nullif(legacy_import.phone(payload->>'customer_phone'),'') phone,
  nullif(trim(payload->>'customer_id_number'),'') government_id,
  lower(coalesce(nullif(regexp_replace(trim(payload->>'customer_name'),'[[:space:]]+',' ','g'),''),'Unknown legacy seller'))
    ||'|'||coalesce(legacy_import.phone(payload->>'customer_phone'),'') identity_key,
  legacy_import.moment(payload->>'date',payload->>'time_submitted',payload->>'created_date') stamp,
  legacy_import.amount(payload->>'total_value') market,
  legacy_import.amount(payload->>'cash_paid') offer,
  legacy_import.amount(payload->>'bulk_total_value') bulk_market,
  legacy_import.amount(payload->>'bulk_cash_offer') bulk_offer
from _legacy_new where source_table='BuyTransaction';

update legacy_import.source_rows r set outcome='archived: invalid price or missing date'
from _legacy_buy b where r.source_table='BuyTransaction' and r.source_id=b.source_id
  and (least(b.market,b.offer,b.bulk_market,b.bulk_offer)<0 or b.stamp is null);
delete from _legacy_buy where least(market,offer,bulk_market,bulk_offer)<0 or stamp is null;

-- The app has one customer per name and phone. Keep the newest nonblank legacy
-- ID for a new profile. Original values remain available per source buy.
create temp table _legacy_people as
select identity_key,(array_agg(government_id order by stamp desc,source_id desc) filter(where government_id is not null))[1] government_id,
  min(name) name,min(phone) phone,min(stamp) stamp,gen_random_uuid() customer_id,false existing,
  count(distinct lower(government_id))>1 conflicting_ids
from _legacy_buy group by identity_key;

update _legacy_people p set customer_id=c.id,existing=true
from public.loot_customers c where c.customer_lookup=p.identity_key;
insert into public.loot_customers(id,name,phone,government_id_number,created_at,updated_at)
select customer_id,name,phone,government_id,stamp,stamp from _legacy_people where not existing;

insert into public.loot_buy_transactions(id,customer_id,transaction_date,submitted_at,buy_type,buy_items,
  appraised_value,cash_offer,bulk_appraised_value,bulk_cash_offer,check_number,notes,contact_status,is_in_progress,cash_ready,
  customer_decision,intake_completed_at,pricing_completed_at,decision_recorded_at,created_at,updated_at)
select b.target_id,p.customer_id,(b.stamp at time zone 'America/New_York')::date,b.stamp,
  coalesce(nullif(trim(b.payload->>'buy_type'),''),'Legacy type not recorded'),
  public.legacy_buy_items(b.payload->>'buy_type'),
  b.market,b.offer,b.bulk_market,b.bulk_offer,nullif(trim(b.payload->>'check_number'),''),nullif(trim(b.payload->>'notes'),''),
  case when b.payload->>'contact_status' in ('not_contacted','contacted_awaiting_pickup','no_answer','picked_up')
    then b.payload->>'contact_status' else 'not_contacted' end,
  coalesce((b.payload->>'is_in_progress')::boolean,false),
  coalesce((b.payload->>'cash_ready')::boolean,false),
  case when b.payload->>'step3_outcome'='declined' then 'declined' when b.payload->>'contact_status'='picked_up' then 'accepted' end,
  case when (b.payload->>'step1_completed')::boolean then coalesce(legacy_import.moment(null,null,b.payload->>'step1_timestamp'),b.stamp) end,
  case when (b.payload->>'step2_completed')::boolean then coalesce(legacy_import.moment(null,null,b.payload->>'step2_timestamp'),b.stamp) end,
  case when b.payload->>'contact_status'='picked_up' or b.payload->>'step3_outcome'='declined'
    then coalesce(legacy_import.moment(null,null,b.payload->>'step3_timestamp'),b.stamp) end,
  b.stamp,coalesce(legacy_import.moment(null,null,b.payload->>'updated_date'),b.stamp)
from _legacy_buy b
join _legacy_people p on p.identity_key=b.identity_key;
update legacy_import.source_rows r set outcome='buy'
where r.source_table='BuyTransaction' and exists (select 1 from _legacy_buy b where b.target_id=r.target_id)
  and exists (select 1 from public.loot_buy_transactions b where b.id=r.target_id);

-- Reconcile immutable import snapshots once, including databases populated by the first importer.
-- Source timestamps without offsets are UTC; the date and clock fields are Orlando wall time.
create table if not exists legacy_import.applied (
  target_id uuid primary key, applied_at timestamptz not null default now()
);
revoke all on legacy_import.applied from public,anon,authenticated;
create temp table _parity as
select r.target_id,r.source_table,r.payload,
  (r.payload->>'created_date')::timestamp at time zone 'UTC' created_utc
from legacy_import.source_rows r where not exists(select from legacy_import.applied a where a.target_id=r.target_id);

alter table public.loot_buy_transactions disable trigger loot_buy_transactions_touch_updated_at;
alter table public.loot_buy_transactions disable trigger record_buy_milestone_staff;
update public.loot_buy_transactions b set
  customer_decision=case when p.payload->>'step3_completed'='true' and p.payload->>'step3_outcome'='accepted'
    then 'accepted' else b.customer_decision end,
  decision_recorded_at=case when p.payload->>'step3_completed'='true' or b.customer_decision is not null
    then coalesce((p.payload->>'updated_date')::timestamp at time zone 'UTC',b.decision_recorded_at,b.submitted_at) end,
  legacy_accepted_by=coalesce(nullif(trim(p.payload->>'accepted_by'),''),nullif(trim(p.payload->>'step1_initials'),'')),
  legacy_supervisor=nullif(trim(p.payload->>'step2_initials'),''),
  passed_on=coalesce(upper(trim(p.payload->>'step2_initials'))='PASS' and b.total_cash_offer=0,false),
  updated_at=coalesce((p.payload->>'updated_date')::timestamp at time zone 'UTC',b.submitted_at)
from _parity p where p.target_id=b.id and p.source_table='BuyTransaction'
  and b.updated_at=coalesce(legacy_import.moment(null,null,p.payload->>'updated_date'),b.submitted_at);
alter table public.loot_buy_transactions enable trigger record_buy_milestone_staff;
alter table public.loot_buy_transactions enable trigger loot_buy_transactions_touch_updated_at;

insert into public.loot_consignments(id,employee_name,tcg,card_name,card_description,approved_by,date_consigned,
 asking_price,employee_percent,status,sold_price,sold_date,square_fee,payout_amount,store_amount,payout_status,
 payout_date,payout_method,check_number,notes,created_at)
select target_id,payload->>'employee_name',payload->>'tcg',payload->>'card_name',payload->>'card_description',
 payload->>'approved_by',(payload->>'date_consigned')::date,(payload->>'asking_price')::numeric,
 coalesce((payload->>'employee_percent')::numeric,70),payload->>'status',(payload->>'sold_price')::numeric,
 (payload->>'sold_date')::date,(payload->>'square_fee')::numeric,(payload->>'payout_amount')::numeric,
 (payload->>'store_amount')::numeric,coalesce(payload->>'payout_status','pending'),(payload->>'payout_date')::date,
 payload->>'payout_method',payload->>'check_number',payload->>'notes',created_utc
from _parity where source_table='Consignment';

insert into public.loot_employee_trades(id,transaction_date,employee_name,priced_by,approved_by,
 received_description,given_description,received_value,given_value,notes,created_at)
select target_id,(payload->>'date')::date,payload->>'employee_name',payload->>'priced_by',payload->>'approved_by',
 coalesce(nullif(trim(payload->>'received_description'),''),'Not recorded'),coalesce(nullif(trim(payload->>'given_description'),''),'Not recorded'),(payload->>'received_value')::numeric,
 (payload->>'given_value')::numeric,payload->>'notes',created_utc
from _parity where source_table='EmployeeTrade';
update legacy_import.source_rows r set outcome=case r.source_table when 'Consignment' then 'consignment' else 'employee trade' end
from _parity p where p.target_id=r.target_id and r.source_table in ('Consignment','EmployeeTrade');

-- Historical attribution is an inactive roster, not new sign-in accounts or approvals.
create temp table _legacy_staff as
select target_id,nullif(trim(payload->>'name'),'') name from _legacy_new where source_table='StaffMember';
insert into public.loot_staff_profiles(id,display_name,role,is_active)
select s.target_id,s.name,'staff',false from _legacy_staff s
where s.name is not null and not exists(select 1 from public.loot_staff_profiles p where lower(trim(p.display_name))=lower(s.name))
  and s.target_id=(select x.target_id from _legacy_staff x where lower(x.name)=lower(s.name) order by x.target_id limit 1);
update legacy_import.source_rows r set outcome='staff roster' where r.source_table='StaffMember'
  and exists(select 1 from _legacy_staff s where s.target_id=r.target_id and s.name is not null);
insert into public.loot_buy_transaction_staff(transaction_id,staff_id,role,created_at)
select i.id, roster.id, matched.role, b.stamp
from _legacy_buy b join public.loot_buy_transactions i on i.id=b.target_id
cross join lateral (values ('accepted_by',b.payload->>'accepted_by'),('priced_by',b.payload->>'step2_initials'),
  ('purchaser',case when i.contact_status='picked_up' then b.payload->>'buyer_initials' end)) matched(role,label)
join lateral (select (array_agg(s.id))[1] id from public.loot_staff_profiles s
  where lower(trim(s.display_name))=lower(trim(matched.label)) having count(*)=1) roster on true;


-- Keep the legacy pool and explicit buy link. Ambiguous unclassified movements
-- stay in the archive instead of being silently included in Buy Cash.
create temp table _legacy_cash as
select x.target_id,x.source_id,x.payload,
  coalesce(b.id,null) buy_id,deposit.target_id deposit_id,
  legacy_import.moment(x.payload->>'date',x.payload->>'time',x.payload->>'created_date') stamp,
  legacy_import.amount(x.payload->>'cash_in') incoming,legacy_import.amount(x.payload->>'cash_out') outgoing,
  coalesce(nullif(trim(x.payload->>'type'),''),'Other') reason,
  case
    when b.id is not null or lower(x.payload->>'pool') in ('buy','buy cash','buy_cash') then 'buy'
    when lower(x.payload->>'pool') in ('register','register deposits','register_deposits') then 'register'
    when lower(x.payload->>'pool') in ('show','show_cash') then 'show'
    when lower(x.payload->>'type') in ('deposit','bank deposit','coins') then 'register'
    when lower(x.payload->>'type') in ('buy','cash for safe') then 'buy'
  end cash_source
from _legacy_new x
left join legacy_import.source_rows linked on linked.source_table='BuyTransaction' and linked.source_id=x.payload->>'buy_transaction_id'
left join public.loot_buy_transactions b on b.id=linked.target_id
left join legacy_import.source_rows deposit on deposit.source_table='SafeCashLog' and deposit.source_id=x.payload->>'bank_deposit_id'
where x.source_table='SafeCashLog';

create temp table _legacy_cash_movement_ids (id uuid primary key);
with inserted as (
insert into public.loot_safe_cash_entries(id,cash_source,staff_label,entry_at,direction,amount,reason,notes,
  buy_transaction_id,transfer_id,created_at)
select case when leg.direction='in' or c.incoming<=0 then c.target_id else gen_random_uuid() end,
  c.cash_source,nullif(trim(c.payload->>'name'),''),c.stamp,leg.direction,leg.amount,c.reason,
  nullif(trim(c.payload->>'reason'),''),c.buy_id,
  case when lower(c.reason)='coins' then c.target_id else c.deposit_id end,c.stamp
from _legacy_cash c cross join lateral (values ('in',c.incoming),('out',c.outgoing)) leg(direction,amount)
where c.cash_source is not null and c.stamp is not null and leg.amount>0
returning id
) insert into _legacy_cash_movement_ids select id from inserted;

-- The legacy log reported roll exchanges against register cash. Preserve that
-- leg and record the corresponding movement into or out of the coin inventory.
with inserted as (
insert into public.loot_safe_cash_entries(cash_source,staff_label,entry_at,direction,amount,reason,notes,
  transfer_id,coin_denomination,coin_rolls,created_at)
select 'coins',nullif(trim(c.payload->>'name'),''),c.stamp,case when c.outgoing>0 then 'in' else 'out' end,
  abs(rolls.quantity)*rolls.unit,'Coins','Legacy coin roll exchange',c.target_id,rolls.denomination,abs(rolls.quantity),c.stamp
from _legacy_cash c cross join lateral (values
  (25,10,legacy_import.amount(c.payload->>'coin_quarters')),
  (10,5,legacy_import.amount(c.payload->>'coin_dimes')),
  (5,2,legacy_import.amount(c.payload->>'coin_nickels')),
  (1,0.50,legacy_import.amount(c.payload->>'coin_pennies'))
) rolls(denomination,unit,quantity)
where lower(c.reason)='coins' and c.cash_source='register' and c.stamp is not null
  and ((c.outgoing>0 and c.incoming=0) or (c.incoming>0 and c.outgoing=0))
  and abs(rolls.quantity) between 1 and 10000 and rolls.quantity=trunc(rolls.quantity)
returning id
) insert into _legacy_cash_movement_ids select id from inserted;

update legacy_import.source_rows r set outcome=case
  when c.stamp is null then 'archived: missing timestamp'
  when c.incoming<=0 and c.outgoing<=0 then 'archived: no cash amount'
  when c.cash_source is null then 'archived: unclassified cash pool'
  else 'cash movement' end
from _legacy_cash c where r.source_table='SafeCashLog' and r.source_id=c.source_id;

insert into public.loot_cash_counts(id,business_day,cash_source,phase,quantities,counted_amount,expected_amount,counted_at,staff_label,notes)
select r.target_id,(stamp at time zone 'America/New_York')::date,'buy',lower(r.payload->>'shift'),
  jsonb_build_object(
    '10000',legacy_import.amount(r.payload->>'count_100'),'5000',legacy_import.amount(r.payload->>'count_50'),
    '2000',legacy_import.amount(r.payload->>'count_20'),'1000',legacy_import.amount(r.payload->>'count_10'),
    '500',legacy_import.amount(r.payload->>'count_5'),'200',legacy_import.amount(r.payload->>'count_2'),
    '100',legacy_import.amount(r.payload->>'count_1'),'roll_25',legacy_import.amount(r.payload->>'count_quarter_rolls'),
    'roll_10',legacy_import.amount(r.payload->>'count_dime_rolls'),'roll_5',legacy_import.amount(r.payload->>'count_nickel_rolls'),
    'roll_1',legacy_import.amount(r.payload->>'count_penny_rolls')),
  legacy_import.amount(r.payload->>'counted_total'),legacy_import.amount(r.payload->>'expected_total'),stamp,
  coalesce(nullif(trim(r.payload->>'counted_by'),''),nullif(trim(r.payload->>'counted_initials'),''),'Legacy staff'),
  concat_ws(' ', 'Legacy count includes coin rolls.',nullif(trim(r.payload->>'notes'),''))
from _legacy_new r
cross join lateral (select legacy_import.moment(r.payload->>'date',null,r.payload->>'created_date') stamp) d
where r.source_table='SafeCount' and lower(r.payload->>'shift') in ('opening','closing') and stamp is not null
  and r.payload->>'counted_total' is not null and r.payload->>'expected_total' is not null;

insert into public.loot_card_show_transactions(id,transaction_date,show_name,transaction_type,payment_method,
  appraised_value,cash_offered,change_given,trade_cash_direction,trade_cash_amount,trade_cash_payment_method,staff_label,notes,created_at)
select r.target_id,(stamp at time zone 'America/New_York')::date,nullif(trim(r.payload->>'show_name'),''),r.payload->>'transaction_type',
  case when r.payload->>'payment_method' in ('Square','Venmo','PayPal','Zelle','Cash App','Cash') then r.payload->>'payment_method' end,
  legacy_import.amount(r.payload->>'total_value'),legacy_import.amount(r.payload->>'cash_offered'),
  legacy_import.amount(r.payload->>'change_given'),
  case when r.payload->>'trade_cash_direction' in ('geekd_paid','customer_paid') then r.payload->>'trade_cash_direction' end,
  legacy_import.amount(r.payload->>'trade_cash_amount'),
  case when r.payload->>'trade_cash_payment_method' in ('Square','Venmo','PayPal','Zelle','Cash App','Cash') then r.payload->>'trade_cash_payment_method' end,
  nullif(trim(r.payload->>'employee_initials'),''),nullif(trim(r.payload->>'notes'),''),stamp
from _legacy_new r
cross join lateral (select legacy_import.moment(r.payload->>'date',null,r.payload->>'created_date') stamp) d
where r.source_table='CardShowBuy' and stamp is not null
  and r.payload->>'transaction_type' in ('buy','sell','trade','partial_trade');

-- The original descriptions and details remain private. Show the recorded
-- action/actor and exact transaction link without copying sensitive audit text.
insert into public.loot_activity_events(id,action,description,actor_label,buy_transaction_id,customer_id,card_show_transaction_id,metadata,created_at)
select x.target_id,'legacy_'||verb,'Legacy: '||replace(verb,'_',' '),nullif(trim(x.payload->>'performed_by'),''),
  b.id,b.customer_id,s.id,jsonb_build_object('source','legacy_export','source_id',x.source_id),
  legacy_import.moment(null,null,x.payload->>'created_date')
from _legacy_new x
cross join lateral (select coalesce(substring(lower(x.payload->>'action') from '^[a-z0-9_]{1,60}$'),'activity') verb) a
left join legacy_import.source_rows linked on linked.source_table in ('BuyTransaction','CardShowBuy')
  and linked.source_id=x.payload->>'transaction_id'
left join public.loot_buy_transactions b on linked.source_table='BuyTransaction' and b.id=linked.target_id
left join public.loot_card_show_transactions s on linked.source_table='CardShowBuy' and s.id=linked.target_id
where x.source_table='ActivityLog' and legacy_import.moment(null,null,x.payload->>'created_date') is not null;

update legacy_import.source_rows r set outcome='safe count'
from _legacy_new x join public.loot_cash_counts c on c.id=x.target_id
where r.source_table='SafeCount' and r.target_id=x.target_id;
update legacy_import.source_rows r set outcome='card show buy'
from _legacy_new x join public.loot_card_show_transactions c on c.id=x.target_id
where r.source_table='CardShowBuy' and r.target_id=x.target_id;
update legacy_import.source_rows r set outcome='activity'
from _legacy_new x join public.loot_activity_events c on c.id=x.target_id
where r.source_table='ActivityLog' and r.target_id=x.target_id;

update public.loot_safe_cash_entries e set created_at=p.created_utc from _parity p
where p.source_table='SafeCashLog' and p.created_utc is not null
  and (e.id=p.target_id or (e.cash_source='coins' and e.transfer_id=p.target_id));
update public.loot_cash_counts c set counted_at=p.created_utc from _parity p
where c.id=p.target_id and p.source_table='SafeCount' and p.created_utc is not null;
update public.loot_activity_events e set created_at=p.created_utc from _parity p
where e.id=p.target_id and p.source_table='ActivityLog' and p.created_utc is not null;
alter table public.loot_buy_transactions disable trigger require_payment_review;
alter table public.loot_buy_transactions disable trigger loot_buy_transactions_touch_updated_at;
update public.loot_buy_transactions b set payment_review=true from _parity p where p.target_id=b.id
 and b.customer_decision is null and b.total_cash_offer>0 and (b.cash_ready or b.check_number is not null)
 and b.total_cash_offer<>public.buy_cash_prepared(b.id)+public.buy_checks_prepared(b.id);
alter table public.loot_buy_transactions enable trigger loot_buy_transactions_touch_updated_at;
alter table public.loot_buy_transactions enable trigger require_payment_review;
insert into public.loot_legacy_photo_refs(buy_id,urls)
select b.id,array_agg(url order by pos)
from legacy_import.source_rows r join public.loot_buy_transactions b on r.target_id=b.id
cross join lateral unnest(case when r.payload->>'photos' like '%/public/%'
 and pg_input_is_valid(r.payload->>'photos','text[]') then (r.payload->>'photos')::text[] end)
 with ordinality as image(url,pos)
where r.source_table='BuyTransaction' and url ~ '^https://base44[.]app/[^?#[:space:]]+/public/[^?#[:space:]]+'
 and not exists(select from public.loot_legacy_photo_refs p where p.buy_id=b.id)
group by b.id on conflict do nothing;
insert into legacy_import.applied(target_id) select target_id from _parity;
alter table public.loot_buy_transactions enable trigger validate_buy_game_selections;
alter table public.loot_buy_transactions enable trigger guard_pricing_review;
alter table public.loot_buy_transactions enable trigger enforce_buy_authorization;
alter table public.loot_buy_transactions enable trigger app_record_audit;
alter table public.loot_customers enable trigger app_record_audit;
alter table public.loot_staff_profiles enable trigger app_record_audit;
alter table public.loot_buy_transaction_staff enable trigger app_record_audit;
alter table public.loot_safe_cash_entries enable trigger assert_buy_cash_approval;
alter table public.loot_safe_cash_entries enable trigger assert_linked_cash_approval;
alter table public.loot_safe_cash_entries enable trigger guard_buy_cash_allocation;
alter table public.loot_safe_cash_entries enable trigger guard_linked_buy_cash;
alter table public.loot_safe_cash_entries enable trigger app_record_audit;
alter table public.loot_card_show_transactions enable trigger app_record_audit;

select jsonb_build_object(
  'sourceRows',(select count(*) from _legacy_stage),
  'newSourceRows',(select count(*) from _legacy_new),
  'outcomes',coalesce((select jsonb_object_agg(outcome,qty) from (
    select r.outcome,count(*) qty from legacy_import.source_rows r join _legacy_new x using(source_table,source_id) group by r.outcome
  ) outcomes),'{}'::jsonb),
  'customersAdded',(select count(*) from _legacy_people where not existing),
  'customerLookupsWithConflictingIds',(select count(*) from _legacy_people where conflicting_ids),
  'legacyBuysWithStructuredTypes',(select count(*) from _legacy_new x join public.loot_buy_transactions b on b.id=x.target_id where b.buy_items<>'[]'),
  'knownLinkedCashEntries',(select count(*) from _legacy_cash where buy_id is not null and cash_source is not null and stamp is not null and (incoming>0 or outgoing>0)),
  'unmatchedCashLinks',(select count(*) from _legacy_cash where buy_id is null and nullif(trim(payload->>'buy_transaction_id'),'') is not null),
  'safeMovementRows',(select count(*) from _legacy_cash_movement_ids),
  'consignments',(select count(*) from _legacy_new where source_table='Consignment'),
  'employeeTrades',(select count(*) from _legacy_new where source_table='EmployeeTrade')
);
