alter table public.employee_approval_rules drop constraint employee_approval_rules_action_check,
  add constraint employee_approval_rules_action_check check(action in ('buy_card','buy_payout','employee_trade'));
insert into public.employee_approval_rules(action,threshold) values ('buy_card',500);
revoke update on public.employee_approval_rules from authenticated;
grant update(threshold) on public.employee_approval_rules to authenticated;
create policy admin_buy_thresholds on public.employee_approval_rules for update to authenticated
  using (action in ('buy_card','buy_payout') and public.is_reservation_admin())
  with check (action in ('buy_card','buy_payout') and public.is_reservation_admin());

alter table public.loot_buy_transactions
  add column highest_card_price numeric(12,2) check(highest_card_price > 0 and highest_card_price <= appraised_value),
  add column manager_checked_by uuid;

-- Previously flagged cards retain their review requirement. New prices follow live rules.
create function public.buy_card_reason(b public.loot_buy_transactions) returns text
language sql stable set search_path=public as $$
  select coalesce(b.card_review_note,case when b.highest_card_price >=
    (select threshold from public.employee_approval_rules where action='buy_card')
    then 'Highest card: $'||b.highest_card_price::text end);
$$;
revoke all on function public.buy_card_reason(public.loot_buy_transactions) from public,anon;

-- The supervisor's acknowledgement is not a manager's payment authorization.
create function public.guard_pricing_review() returns trigger
language plpgsql set search_path=public as $$
declare card_limit numeric; payout_limit numeric;
begin
  if current_user not in ('postgres','supabase_admin') and
     (tg_op='INSERT' and (new.highest_card_price is not null or new.manager_checked_by is not null)
      or tg_op='UPDATE' and (new.highest_card_price is distinct from old.highest_card_price
        or new.manager_checked_by is distinct from old.manager_checked_by)) then
    raise exception 'Use the pricing screen to record manager checks.';
  end if;
  if new.pricing_completed_at is null then
    new.manager_checked_by:=null;
  elsif tg_op='INSERT' or old.pricing_completed_at is null or old.is_in_progress and not new.is_in_progress then
    select threshold into strict card_limit from public.employee_approval_rules where action='buy_card';
    select threshold into strict payout_limit from public.employee_approval_rules where action='buy_payout';
    if new.appraised_value>0 and new.appraised_value>=card_limit and new.highest_card_price is null then
      raise exception 'Enter the highest individual card price before finishing pricing.';
    end if;
    if new.cash_offer+new.bulk_cash_offer>=payout_limit or public.buy_card_reason(new) is not null then
      if new.manager_checked_by is null or new.manager_checked_by is distinct from auth.uid() then
        raise exception 'Confirm you checked with a manager before finishing pricing. Reopen the buy if approval settings changed.';
      end if;
    else
      new.manager_checked_by:=null;
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_pricing_review before insert or update on public.loot_buy_transactions
  for each row execute function public.guard_pricing_review();

create or replace function public.buy_authorization_fingerprint(b public.loot_buy_transactions)
returns text language sql immutable set search_path=public as $$
 select md5((jsonb_build_array(b.customer_id,b.buy_type,b.cash_offer,b.bulk_cash_offer,b.appraised_value,b.bulk_appraised_value)
   || case when b.card_review_note is null then '[]'::jsonb else jsonb_build_array(b.card_review_note) end
   || case when b.highest_card_price is null then '[]'::jsonb else jsonb_build_array(b.highest_card_price) end)::text);
$$;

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
 tx.buy_items,tx.number_of_items,tx.container,tx.card_review_note,tx.updated_at,tx.bulk_lots,tx.highest_card_price,tx.manager_checked_by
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
  highest_card_price=case when p_intake_details ? 'highest_card_price' then (p_intake_details->>'highest_card_price')::numeric else highest_card_price end,
  manager_checked_by=case when p_complete_pricing then case when p_intake_details->'manager_checked'='true'::jsonb then auth.uid() end else manager_checked_by end,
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
 if p_complete_pricing and exists(select 1 from public.loot_buy_transactions where id=b.id and manager_checked_by is not null) then
   insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
   values('buy_manager_checked','Supervisor confirmed checking with a manager',b.customer_id,b.id,jsonb_build_object('confirmed_by',auth.uid()));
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
 if (offer>=(select threshold from public.employee_approval_rules where action='buy_payout') or (p_entry->>'highest_card_price')::numeric >= (select threshold from public.employee_approval_rules where action='buy_card')) and not public.has_employee_permission('high_value_approval') then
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
 false,false,'not_contacted',null,'On-the-spot completed entry',employee_name,p_entry->'buy_items',true,jsonb_build_object('bulk_lots',p_entry->'bulk_lots','highest_card_price',p_entry->'highest_card_price','manager_checked',public.has_employee_permission('high_value_approval')));
 if (offer>=(select threshold from public.employee_approval_rules where action='buy_payout') or (p_entry->>'highest_card_price')::numeric >= (select threshold from public.employee_approval_rules where action='buy_card')) then perform public.authorize_loot_buy(b.id); end if;
 perform public.prepare_loot_buy_payment_plan(b.id,p_cash_amount,p_checks,employee_name);
 perform public.record_loot_buy_contact(b.id,'answered');
 perform public.complete_loot_buy_pickup(b.id,employee_name);
 insert into public.loot_buy_completed_entries(request_id,buy_transaction_id,created_by) values(p_request_id,b.id,auth.uid());
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('completed_buy_entered','Previously processed buy recorded as contacted and paid',c.id,b.id,jsonb_build_object('source','on_the_spot','request_id',p_request_id,'cash_amount',p_cash_amount,'check_total',check_total));
 return b.id;
end;
$$;



create or replace function public.loot_buy_approval_status(p_transaction_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype; approval_threshold numeric;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 select * into strict b from public.loot_buy_transactions where id=p_transaction_id;
 select threshold into strict approval_threshold from public.employee_approval_rules where action='buy_payout';
 return jsonb_build_object('threshold',approval_threshold,'required',b.total_cash_offer>=approval_threshold or public.buy_card_reason(b) is not null,
   'approved',public.buy_has_approval(b),'review_note',public.buy_card_reason(b),'version',b.updated_at,
   'can_approve',public.has_employee_permission('high_value_approval'),'can_adjust',public.can_manage_buy_workflow());
end;
$$;

create or replace function public.authorize_loot_buy(p_transaction_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if not public.has_employee_permission('high_value_approval') then raise exception 'Manager approval is required.'; end if;
 select * into strict b from public.loot_buy_transactions where id=p_transaction_id for update;
 if public.loot_buy_stage(b) not in ('needs_payment','ready_for_pickup') then raise exception 'Finish pricing before authorizing this buy.'; end if;
 if public.buy_has_approval(b) then return; end if;
 insert into public.loot_buy_authorizations(buy_transaction_id,amount,fingerprint,approved_by)
 values(b.id,b.total_cash_offer,public.buy_authorization_fingerprint(b),auth.uid());
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_authorized','High-value payout authorized',b.customer_id,b.id,
   jsonb_build_object('amount',b.total_cash_offer,'approved_by',auth.uid(),'card_review_note',public.buy_card_reason(b)));
end;
$$;


create or replace function public.assert_buy_funding_approval() returns trigger language plpgsql security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if new.buy_transaction_id is null then return new; end if;
 select * into strict b from public.loot_buy_transactions where id=new.buy_transaction_id for update;
 if (public.buy_card_reason(b) is not null or b.total_cash_offer>=(select threshold from public.employee_approval_rules where action='buy_payout'))
   and not public.buy_has_approval(b) then raise exception 'Manager approval is required before preparing payment.'; end if;
 return new;
end;
$$;

create or replace function public.enforce_buy_authorization()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if (new.contact_status='picked_up' or new.customer_decision='accepted' or new.cash_ready)
   and (tg_op='INSERT' or new.contact_status is distinct from old.contact_status or new.customer_decision is distinct from old.customer_decision
        or new.cash_ready is distinct from old.cash_ready or public.buy_authorization_fingerprint(new)<>public.buy_authorization_fingerprint(old))
   and (public.buy_card_reason(new) is not null or new.total_cash_offer>=(select threshold from public.employee_approval_rules where action='buy_payout'))
   and not public.buy_has_approval(new) then raise exception 'Manager approval is required for this payout.'; end if;
 return new;
end;
$$;

-- Apply the same rule when adjusting a previously approved payout, even below the threshold.
create or replace function public.adjust_loot_buy_payout(
 p_transaction_id uuid,p_payout numeric,p_expected_offer numeric,p_expected_cash numeric,p_return_confirmed boolean default false
) returns jsonb language plpgsql security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype; c public.loot_safe_cash_entries%rowtype;
 cash_before numeric; checks_total numeric; cash_after numeric; to_return numeric; part numeric;
 singles numeric; bulk numeric; approval_threshold numeric;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required to adjust a payout.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) not in ('needs_payment','ready_for_pickup') or b.payment_reconciliation_required then
   raise exception 'Only an uncollected, priced buy can have its payout adjusted.';
 end if;
 if p_payout is null or p_payout::text in ('NaN','Infinity','-Infinity') or p_payout<=0 or p_payout>9999999999.99 or p_payout<>round(p_payout,2) then
   raise exception 'Enter a positive payout with no more than two decimal places.';
 end if;
 cash_before:=public.buy_cash_prepared(b.id);
 checks_total:=public.buy_checks_prepared(b.id);
 if p_expected_offer is distinct from b.total_cash_offer or p_expected_cash is distinct from cash_before then
   raise exception 'Payment changed on another device. Close and reopen this payment before adjusting it.';
 end if;
 if p_payout<checks_total then raise exception 'Return or void linked checks before reducing the payout below their total.'; end if;
 if p_payout=b.total_cash_offer then return jsonb_build_object('payout',p_payout); end if;
 select threshold into strict approval_threshold from public.employee_approval_rules where action='buy_payout';
 if (p_payout>=approval_threshold or public.buy_card_reason(b) is not null) and not public.has_employee_permission('high_value_approval') then
   raise exception 'An authorized approver must make this high-value payout adjustment.';
 end if;
 cash_after:=least(cash_before,p_payout-checks_total);
 to_return:=cash_before-cash_after;
 if to_return>0 and p_return_confirmed is distinct from true then raise exception 'Confirm the excess cash was returned to the safe.'; end if;
 -- Preserve the singles/bulk offer allocation, rounding once and assigning the remainder.
 bulk:=case when b.total_cash_offer>0 then round(p_payout*b.bulk_cash_offer/b.total_cash_offer,2) else 0 end;
 singles:=p_payout-bulk;
 if to_return>0 then
   for c in select * from public.loot_safe_cash_entries where buy_transaction_id=b.id and direction='out' and returned_at is null and cash_returned<amount order by created_at desc,id for update loop
     part:=least(to_return,c.amount-c.cash_returned);
     update public.loot_safe_cash_entries set cash_returned=cash_returned+part where id=c.id;
     to_return:=to_return-part;
     exit when to_return=0;
   end loop;
   insert into public.loot_safe_cash_entries(staff_label,direction,amount,reason,notes,buy_transaction_id,returned_at,returned_by)
   values((select display_name from public.loot_staff_profiles where user_id=auth.uid()),'in',cash_before-cash_after,'Buy change','Excess buy cash returned after payout adjustment',b.id,now(),auth.uid());
 end if;
 insert into public.loot_buy_payment_adjustment_context values(txid_current(),b.id);
 update public.loot_buy_transactions set cash_offer=singles,bulk_cash_offer=bulk,cash_ready=false,updated_at=now() where id=b.id;
 delete from public.loot_buy_payment_adjustment_context where transaction_id=txid_current() and buy_id=b.id;
 if (p_payout>=approval_threshold or public.buy_card_reason(b) is not null) then perform public.authorize_loot_buy(b.id); end if;
 update public.loot_buy_transactions set cash_ready=(cash_after+checks_total=p_payout),updated_at=now() where id=b.id;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_payout_adjusted','Cash payout and offer percentage adjusted',b.customer_id,b.id,
 jsonb_build_object('before',jsonb_build_object('total_cash_offer',b.total_cash_offer,'cash_offer',b.cash_offer,'bulk_cash_offer',b.bulk_cash_offer,'payout_percentage',b.payout_percentage,'cash_prepared',cash_before),
 'after',jsonb_build_object('total_cash_offer',p_payout,'cash_offer',singles,'bulk_cash_offer',bulk,'payout_percentage',case when b.total_appraised_value>0 then round(p_payout/b.total_appraised_value*100,2) else 0 end,'cash_prepared',cash_after),
 'previous_offer',b.total_cash_offer,'new_offer',p_payout,'previous_singles_offer',b.cash_offer,'singles_offer',singles,
 'previous_bulk_offer',b.bulk_cash_offer,'bulk_offer',bulk,'market_value',b.total_appraised_value,
 'previous_percentage',b.payout_percentage,'new_percentage',case when b.total_appraised_value>0 then round(p_payout/b.total_appraised_value*100,2) else 0 end,
 'cash_returned',cash_before-cash_after,'adjusted_by',auth.uid()));
 return jsonb_build_object('payout',p_payout);
end;
$$;

-- One bounded dashboard response instead of downloading every seller's ID and entire buy history.
create or replace function public.buy_desk(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare
  today date := (now() at time zone 'America/New_York')::date;
  staff public.loot_staff_profiles%rowtype;
  approval_threshold numeric;
  approver boolean := public.has_employee_permission('high_value_approval');
  reports boolean;
  result jsonb;
begin
  if not public.employee_can_use_tools() or p_days is null or p_days not in (1,7,30) then raise exception 'Invalid dashboard access.'; end if;
  select * into strict staff from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  reports := staff.role in ('card_supervisor','manager','owner','super_admin');
  select threshold into strict approval_threshold from public.employee_approval_rules where action='buy_payout';
  with active as (
    select b.id,b.buy_type,b.submitted_at,c.name,b.updated_at,public.buy_card_reason(b) as card_review_note,b.total_cash_offer,b.total_appraised_value,
      public.loot_buy_stage(b) stage,
      exists(select 1 from public.loot_buy_transaction_staff s where s.transaction_id=b.id and s.role='priced_by' and s.staff_id=staff.id) mine,
      (public.buy_card_reason(b) is not null or b.total_cash_offer>=approval_threshold) and not public.buy_has_approval(b) pending
    from public.loot_buy_transactions b join public.loot_customers c on c.id=b.customer_id
    where b.customer_decision is null and b.contact_status<>'picked_up'
  ), paid as (
    select b.id,b.buy_type,c.name,b.total_cash_offer,b.total_appraised_value,
      coalesce((b.decision_recorded_at at time zone 'America/New_York')::date,b.transaction_date) paid_on
    from public.loot_buy_transactions b join public.loot_customers c on c.id=b.customer_id
    where reports and b.contact_status='picked_up' and b.customer_decision is distinct from 'declined'
  ), purchases as (
    select * from paid where paid_on between today-(p_days-1) and today
  ), days as (
    select today-n as day from generate_series(0,p_days-1) n
  ), daily as (
    select d.day,count(p.id) as count,coalesce(sum(p.total_cash_offer),0) as total
    from days d left join purchases p on p.paid_on=d.day group by d.day
  ), exceptions as (
    select id,name,buy_type,total_cash_offer,total_appraised_value,paid_on,
      case when total_cash_offer<=0 or total_appraised_value<=0 then 'Missing price or payout'
        when total_cash_offer>total_appraised_value then 'Paid above market'
        when public.buy_cash_prepared(id)+public.buy_checks_prepared(id)<>total_cash_offer then 'Payment logs do not match'
      end reason
    from purchases where approver
  )
  select jsonb_build_object(
    'threshold',approval_threshold,'can_approve',approver,'can_price',public.can_manage_buy_workflow(),
    'submitted',(select count(*) from public.loot_customer_buy_submissions where tablet_id is not null and status='submitted'),
    'waiting',(select count(*) from active where stage='needs_pricing'),
    'pricing',(select count(*) from active where stage='in_progress'),
    'funding',(select count(*) from active where stage='needs_payment'),
    'ready',(select count(*) from active where stage='ready_for_pickup'),
    'queue',coalesce((select jsonb_agg(q order by submitted_at,id) from (select id,name,buy_type,submitted_at from active where stage='needs_pricing' order by submitted_at,id limit 8) q),'[]'),
    'mine',coalesce((select jsonb_agg(a order by submitted_at,id) from active a where mine and stage='in_progress'),'[]'),
    'reviews',coalesce((select jsonb_agg(a order by submitted_at,id) from active a where approver and pending and stage in ('needs_payment','ready_for_pickup')),'[]'),
    'exceptions',coalesce((select jsonb_agg(e order by paid_on desc,id) from exceptions e where reason is not null),'[]'),
    'report',case when reports then jsonb_build_object(
      'count',(select count(*) from purchases),
      'paid',(select coalesce(sum(total_cash_offer),0) from purchases),
      'market',(select coalesce(sum(total_appraised_value),0) from purchases),
      'daily',(select jsonb_agg(d order by day) from daily d)
    ) end
  ) into result;
  return result;
end;
$$;
revoke all on function public.buy_desk(integer) from public,anon;
grant execute on function public.buy_desk(integer) to authenticated;
notify pgrst,'reload schema';
