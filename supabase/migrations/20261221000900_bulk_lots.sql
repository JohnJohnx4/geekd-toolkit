alter table public.loot_buy_categories add column bulk_rate_per_1000 numeric(9,2)
  check (bulk_rate_per_1000 between 0.01 and 9999999.99);
update public.loot_buy_categories set bulk_rate_per_1000=case slug when 'pokemon' then 20 else 10 end
  where slug in ('pokemon','magic-the-gathering');

-- Null means percentage/manual pricing. Lot prices are snapshots, not references to current rates.
alter table public.loot_buy_transactions add column bulk_lots jsonb;

create function public.validate_bulk_lots() returns trigger language plpgsql set search_path=public as $$
declare lot jsonb; total numeric := 0;
begin
  if new.bulk_lots is null then return new; end if;
  -- A negotiated payout replaces the original offer, which remains in the pricing event.
  if tg_op='UPDATE' and old.bulk_lots=new.bulk_lots and old.bulk_cash_offer<>new.bulk_cash_offer then
    new.bulk_lots:=null;
    return new;
  end if;
  if jsonb_typeof(new.bulk_lots)<>'array' or jsonb_array_length(new.bulk_lots) not between 1 and 100 then
    raise exception 'Enter between 1 and 100 bulk lots.';
  end if;
  for lot in select value from jsonb_array_elements(new.bulk_lots) loop
    if coalesce(lot->>'count','') !~ '^[0-9]{1,9}$' or
       coalesce(lot->>'price','') !~ '^([0-9]{1,7}([.][0-9]{0,5})?|[.][0-9]{1,5})$' or
       (lot->>'count')::numeric <= 0 or (lot->>'price')::numeric <= 0 then
      raise exception 'Enter a positive whole count and price for each bulk lot.';
    end if;
    total:=total+round((lot->>'count')::numeric*(lot->>'price')::numeric,2);
  end loop;
  if total is distinct from new.bulk_cash_offer then raise exception 'Bulk lots do not match the bulk offer.'; end if;
  return new;
end;
$$;
create trigger validate_bulk_lots before insert or update of bulk_lots,bulk_cash_offer on public.loot_buy_transactions
  for each row execute function public.validate_bulk_lots();

create or replace view public.loot_buy_transaction_summary with (security_invoker = true) as
select tx.id,tx.transaction_date,tx.submitted_at,tx.buy_type,
 tx.appraised_value,tx.cash_offer,tx.bulk_appraised_value,tx.bulk_cash_offer,
 tx.total_appraised_value,tx.total_cash_offer,tx.payout_percentage,tx.store_margin,
 tx.check_number,tx.notes,tx.priced_card_count,tx.pricing_notes,
 tx.is_in_progress,tx.cash_ready,tx.contact_status,tx.customer_decision,
 tx.intake_completed_at,tx.pricing_completed_at,tx.decision_recorded_at,
 c.id as customer_id,c.name as customer_name,c.phone as customer_phone,c.government_id_number as customer_id_number,
 coalesce(array_agg(distinct accepted.staff_id) filter(where accepted.staff_id is not null),array[]::uuid[]) as accepted_by_staff_ids,
 coalesce(array_agg(distinct priced.staff_id) filter(where priced.staff_id is not null),array[]::uuid[]) as priced_by_staff_ids,
 coalesce(array_agg(distinct purchaser.staff_id) filter(where purchaser.staff_id is not null),array[]::uuid[]) as purchaser_staff_ids,
 coalesce(array_agg(distinct photos.public_url) filter(where photos.public_url is not null),array[]::text[]) as photo_urls,
 tx.buy_items,tx.number_of_items,tx.container,tx.card_review_note,tx.updated_at,tx.bulk_lots
from public.loot_buy_transactions tx
join public.loot_customers c on c.id=tx.customer_id
left join public.loot_buy_transaction_staff accepted on accepted.transaction_id=tx.id and accepted.role='accepted_by'
left join public.loot_buy_transaction_staff priced on priced.transaction_id=tx.id and priced.role='priced_by'
left join public.loot_buy_transaction_staff purchaser on purchaser.transaction_id=tx.id and purchaser.role='purchaser'
left join public.loot_buy_transaction_photos tx_photos on tx_photos.transaction_id=tx.id
left join public.loot_photos photos on photos.id=tx_photos.photo_id group by tx.id,c.id;

create or replace function public.update_loot_buy_transaction_with_event(
 p_transaction_id uuid,p_customer_name text,p_customer_phone text,p_transaction_date date,p_buy_type text,
 p_appraised_value numeric,p_cash_offer numeric,p_bulk_appraised_value numeric,p_bulk_cash_offer numeric,
 p_notes text,p_is_in_progress boolean,p_cash_ready boolean,p_contact_status text,p_customer_decision text,
 p_edit_reason text,p_actor_label text,p_buy_items jsonb default null,p_complete_pricing boolean default false,
 p_intake_details jsonb default null
) returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; v_before jsonb; v_after jsonb;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 if nullif(trim(p_edit_reason),'') is null then raise exception 'An edit reason is required.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if p_intake_details ? 'expected_updated_at' and (p_intake_details->>'expected_updated_at')::timestamptz is distinct from b.updated_at then
   raise exception 'Another employee changed this buy. Reopen it to see the latest prices.';
 end if;
 if p_intake_details ? 'card_review_note' and (not b.is_in_progress or b.card_review_note is not null
   or coalesce(length(trim(p_intake_details->>'card_review_note')),0) not between 1 and 500) then
   raise exception 'Flag a card during pricing with a note of up to 500 characters.';
 end if;
 if public.loot_buy_stage(b) in ('completed','cancelled') then raise exception 'Reopen this buy before making changes.'; end if;
 if p_cash_ready is distinct from b.cash_ready or p_customer_decision is distinct from b.customer_decision
 or p_contact_status='picked_up' or (p_is_in_progress is distinct from b.is_in_progress and not p_complete_pricing) then
   raise exception 'Use the contextual buy workflow actions to change state.';
 end if;
 if p_complete_pricing then
   if public.loot_buy_stage(b) <> 'in_progress' then raise exception 'This buy is no longer in progress. Refresh the buy before continuing.'; end if;
   if coalesce(p_appraised_value,0)+coalesce(p_bulk_appraised_value,0)<=0 or coalesce(p_cash_offer,0)+coalesce(p_bulk_cash_offer,0)<=0 then
     raise exception 'Enter market value and offer totals before completing pricing.';
   end if;
   if p_is_in_progress or p_cash_ready or p_customer_decision is not null then raise exception 'Completed pricing must move to Needs Cash / Check, not pickup or completion.'; end if;
 end if;
 if p_buy_items is not null then
   if jsonb_typeof(p_buy_items)<>'array' then raise exception 'Game selections must be a list.'; end if;
   if jsonb_array_length(p_buy_items)=0 then raise exception 'Select at least one buy type.'; end if;
 end if;
 if p_intake_details is not null and jsonb_typeof(p_intake_details)<>'object' then raise exception 'Intake details must be an object.'; end if;
 if p_intake_details ? 'container' and jsonb_typeof(p_intake_details->'container') not in ('string','null') then raise exception 'Container must be text.'; end if;
 select to_jsonb(s) into v_before from public.loot_buy_transaction_summary s where s.id=b.id;
 update public.loot_customers set name=trim(p_customer_name),phone=nullif(regexp_replace(coalesce(p_customer_phone,''),'\D','','g'),''),updated_at=now() where id=b.customer_id;
 update public.loot_buy_transactions set
  bulk_lots=case when p_intake_details ? 'bulk_lots' then nullif(p_intake_details->'bulk_lots','null'::jsonb) else bulk_lots end,
  card_review_note=coalesce(b.card_review_note,trim(p_intake_details->>'card_review_note')),
  transaction_date=p_transaction_date,buy_items=coalesce(p_buy_items,buy_items),buy_type=case when p_buy_items is not null then buy_type else trim(p_buy_type) end,
  number_of_items=case when p_intake_details ? 'number_of_items' then (p_intake_details->>'number_of_items')::integer else number_of_items end,
  container=case when p_intake_details ? 'container' then nullif(trim(p_intake_details->>'container'),'') else container end,
  appraised_value=coalesce(p_appraised_value,0),cash_offer=coalesce(p_cash_offer,0),bulk_appraised_value=coalesce(p_bulk_appraised_value,0),bulk_cash_offer=coalesce(p_bulk_cash_offer,0),
  notes=nullif(trim(coalesce(p_notes,'')),''),is_in_progress=p_is_in_progress,cash_ready=p_cash_ready,contact_status=p_contact_status,customer_decision=p_customer_decision,
  pricing_completed_at=case when p_complete_pricing then now() else pricing_completed_at end,
  decision_recorded_at=case when p_customer_decision is not null then coalesce(decision_recorded_at,now()) else decision_recorded_at end,updated_at=now()
 where id=b.id;
 if p_intake_details ? 'card_review_note' then
   insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
   values('buy_card_flagged','High-value card flagged for manager approval',b.customer_id,b.id,
     jsonb_build_object('note',trim(p_intake_details->>'card_review_note'),'flagged_by',auth.uid()));
 end if;
 select to_jsonb(s) into v_after from public.loot_buy_transaction_summary s where s.id=b.id;
 insert into public.loot_activity_events(action,description,actor_label,customer_id,buy_transaction_id,metadata)
 values('buy_transaction_edited','Buy transaction edited: '||trim(p_edit_reason),nullif(trim(coalesce(p_actor_label,'')),''),b.customer_id,b.id,jsonb_build_object('reason',trim(p_edit_reason),'before',v_before,'after',v_after));
end;
$$;

create or replace function public.create_completed_loot_buy_internal(p_request_id uuid,p_entry jsonb,p_cash_amount numeric,p_checks jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare c public.loot_customers%rowtype; b public.loot_buy_transactions%rowtype; receipt public.loot_buy_completed_entries%rowtype;
 phone_digits text; employee uuid; employee_name text; market numeric; offer numeric; check_total numeric;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 if p_request_id is null then raise exception 'An entry request ID is required.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into receipt from public.loot_buy_completed_entries where request_id=p_request_id;
 if found then
  if receipt.created_by is distinct from auth.uid() then raise exception 'This request belongs to another employee.'; end if;
  return receipt.buy_transaction_id;
 end if;
 phone_digits:=regexp_replace(coalesce(p_entry->>'customer_phone',''),'\D','','g');
 if length(phone_digits)<>10 or nullif(trim(p_entry->>'customer_name'),'') is null then raise exception 'Customer name and a 10-digit phone number are required.'; end if;
 if coalesce((p_entry->>'confirmed')::boolean,false) is not true then raise exception 'Confirm the customer was contacted, received payment, and the store retained the cards.'; end if;
 if (p_entry->>'transaction_date')::date>current_date then raise exception 'A completed buy cannot have a future transaction date.'; end if;
 if jsonb_typeof(p_entry->'buy_items') is distinct from 'array' or jsonb_array_length(p_entry->'buy_items')=0 then raise exception 'Select at least one buy type.'; end if;
 market:=coalesce((p_entry->>'appraised_value')::numeric,0)+coalesce((p_entry->>'bulk_appraised_value')::numeric,0);
 offer:=coalesce((p_entry->>'cash_offer')::numeric,0)+coalesce((p_entry->>'bulk_cash_offer')::numeric,0);
 if market<=0 or offer<=0 then raise exception 'Market value and payout totals must be positive.'; end if;
 if p_cash_amount is null or p_cash_amount<0 or jsonb_typeof(p_checks) is distinct from 'array' then raise exception 'Enter a valid cash/check breakdown.'; end if;
 select coalesce(sum((value->>'amount')::numeric),0) into check_total from jsonb_array_elements(p_checks);
 if p_cash_amount+check_total<>offer then raise exception 'Cash and checks must equal the final offer.'; end if;
 if offer>(select threshold from public.employee_approval_rules where action='buy_payout') and not public.has_employee_permission('high_value_approval') then
  raise exception 'An authorized high-value approver must submit this completed entry. No buy or payment was saved.';
 end if;
 if (select count(*) from public.loot_customers where regexp_replace(coalesce(phone,''),'\D','','g')=phone_digits)>1 then raise exception 'Multiple customers share this phone number. Resolve their profiles before recording a completed buy.'; end if;
 select * into c from public.loot_customers where regexp_replace(coalesce(phone,''),'\D','','g')=phone_digits for update;
 if not found then
  insert into public.loot_customers(name,phone,government_id_number) values(trim(p_entry->>'customer_name'),phone_digits,nullif(trim(p_entry->>'customer_id_number'),'')) returning * into c;
 else
  update public.loot_customers set name=trim(p_entry->>'customer_name'),government_id_number=coalesce(nullif(trim(p_entry->>'customer_id_number'),''),government_id_number),updated_at=now() where id=c.id;
 end if;
 select id,display_name into employee,employee_name from public.loot_staff_profiles where user_id=auth.uid() and is_active;
 insert into public.loot_buy_transactions(customer_id,transaction_date,buy_type,buy_items,container,notes,intake_completed_at)
 values(c.id,coalesce((p_entry->>'transaction_date')::date,current_date),trim(p_entry->>'buy_type'),p_entry->'buy_items',nullif(trim(p_entry->>'container'),''),nullif(trim(p_entry->>'notes'),''),now()) returning * into b;
 insert into public.loot_buy_transaction_staff(transaction_id,staff_id,role,sort_order) values(b.id,employee,'accepted_by',0) on conflict do nothing;
 perform public.transition_loot_buy(b.id,'start','','needs_pricing');
 perform public.update_loot_buy_transaction_with_event(b.id,trim(p_entry->>'customer_name'),phone_digits,b.transaction_date,b.buy_type,
 coalesce((p_entry->>'appraised_value')::numeric,0),coalesce((p_entry->>'cash_offer')::numeric,0),coalesce((p_entry->>'bulk_appraised_value')::numeric,0),coalesce((p_entry->>'bulk_cash_offer')::numeric,0),b.notes,
 false,false,'not_contacted',null,'On-the-spot completed entry',employee_name,p_entry->'buy_items',true,jsonb_build_object('bulk_lots',p_entry->'bulk_lots'));
 if offer>(select threshold from public.employee_approval_rules where action='buy_payout') then perform public.authorize_loot_buy(b.id); end if;
 perform public.prepare_loot_buy_payment_plan(b.id,p_cash_amount,p_checks,employee_name);
 perform public.record_loot_buy_contact(b.id,'answered');
 perform public.complete_loot_buy_pickup(b.id,employee_name);
 insert into public.loot_buy_completed_entries(request_id,buy_transaction_id,created_by) values(p_request_id,b.id,auth.uid());
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('completed_buy_entered','Previously processed buy recorded as contacted and paid',c.id,b.id,jsonb_build_object('source','on_the_spot','request_id',p_request_id,'cash_amount',p_cash_amount,'check_total',check_total));
 return b.id;
end;
$$;

notify pgrst,'reload schema';
