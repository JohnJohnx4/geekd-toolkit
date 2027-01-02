begin;
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000701','item-details-test@example.invalid');
insert into public.loot_staff_profiles(user_id,display_name,role) values('00000000-0000-0000-0000-000000000701','Item Details Supervisor','card_supervisor');
create function pg_temp.save_intake(p_id uuid,p_name text,p_details jsonb default null) returns void language plpgsql as $$
declare b public.loot_buy_transaction_summary%rowtype;
begin
 select * into b from public.loot_buy_transaction_summary where id=p_id;
 perform public.update_loot_buy_transaction_with_event(b.id,p_name,b.customer_phone,b.transaction_date,b.buy_type,
 b.appraised_value,b.cash_offer,b.bulk_appraised_value,b.bulk_cash_offer,b.notes,b.is_in_progress,b.cash_ready,b.contact_status,b.customer_decision,
 'Corrected intake details','Test',null,false,p_details);
end $$;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000701',true);
do $$
declare seller uuid; buy uuid; saved public.loot_buy_transaction_summary%rowtype;
begin
 insert into public.loot_customers(name) values('Intake detail test') returning id into seller;
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items,number_of_items,container)
 values(seller,'Pokemon - Singles', (select jsonb_build_array(jsonb_build_object('category_id', id, 'format', 'singles')) from public.loot_buy_categories where slug='pokemon'),7,'Binder and sealed box') returning id into buy;
 select * into saved from public.loot_buy_transaction_summary where id=buy;
 if saved.number_of_items<>7 or saved.container<>'Binder and sealed box' or saved.priced_card_count<>0 then raise exception 'Intake fields did not persist separately from priced count'; end if;
 perform pg_temp.save_intake(buy,'Intake detail test','{"number_of_items":12,"container":"Blue binder"}');
 if not exists(select 1 from public.loot_activity_events where buy_transaction_id=buy and action='buy_transaction_edited'
 and metadata->'before'->>'number_of_items'='7' and metadata->'after'->>'number_of_items'='12'
 and metadata->'after'->>'container'='Blue binder' and actor_user_id=auth.uid()) then raise exception 'Intake changes were not audited'; end if;
 perform pg_temp.save_intake(buy,'Intake detail test');
 if (select number_of_items from public.loot_buy_transactions where id=buy)<>12 then raise exception 'Legacy save cleared intake details'; end if;
 begin
  perform pg_temp.save_intake(buy,'Must roll back','{"number_of_items":0}');
  raise exception 'Zero count accepted';
 exception when check_violation then null; end;
 if (select name from public.loot_customers where id=seller)<>'Intake detail test' then raise exception 'Invalid intake save partially changed customer'; end if;
 begin
  perform pg_temp.save_intake(buy,'Intake detail test','{"number_of_items":1.5}');
  raise exception 'Fractional count accepted';
 exception when invalid_text_representation then null; end;
 begin
  perform pg_temp.save_intake(buy,'Intake detail test',jsonb_build_object('container',repeat('x',201)));
  raise exception 'Oversized container accepted';
 exception when check_violation then null; end;
 perform pg_temp.save_intake(buy,'Intake detail test','{"number_of_items":null,"container":null}');
 if exists(select 1 from public.loot_buy_transactions where id=buy and (number_of_items is not null or container is not null)) then raise exception 'Optional fields could not be cleared'; end if;
end $$;
rollback;
