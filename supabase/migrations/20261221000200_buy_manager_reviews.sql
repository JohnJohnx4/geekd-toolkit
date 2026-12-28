-- Manager approval is independent of ownership and authority administration.
update public.employee_role_permissions set high_value_approval=true where role='manager';

alter table public.loot_buy_transactions add column card_review_note text
  check(card_review_note is null or length(trim(card_review_note)) between 1 and 500);
create function public.guard_card_review_note() returns trigger language plpgsql set search_path=public as $$
begin
  if (tg_op='INSERT' and new.card_review_note is not null) or
    (tg_op='UPDATE' and old.card_review_note is distinct from new.card_review_note
     and (old.card_review_note is not null or current_user not in ('postgres','supabase_admin'))) then
    raise exception 'Manager review cannot be removed or changed.';
  end if;
  return new;
end;
$$;
create trigger guard_card_review_note before insert or update of card_review_note on public.loot_buy_transactions
  for each row execute function public.guard_card_review_note();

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
 tx.buy_items,tx.number_of_items,tx.container,tx.card_review_note,tx.updated_at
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

-- Retain existing fingerprints on buys without a flag.
create or replace function public.buy_authorization_fingerprint(b public.loot_buy_transactions)
returns text language sql immutable set search_path=public as $$
 select md5((jsonb_build_array(b.customer_id,b.buy_type,b.cash_offer,b.bulk_cash_offer,b.appraised_value,b.bulk_appraised_value)
   || case when b.card_review_note is null then '[]'::jsonb else jsonb_build_array(b.card_review_note) end)::text);
$$;

create index buy_approval_lookup on public.loot_buy_authorizations(buy_transaction_id,fingerprint);
create function public.buy_has_approval(b public.loot_buy_transactions)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.loot_buy_authorizations a
   join public.loot_staff_profiles s on s.user_id=a.approved_by and s.is_active
   join public.employee_role_permissions r on r.role=s.role and r.high_value_approval
   where a.buy_transaction_id=b.id and a.fingerprint=public.buy_authorization_fingerprint(b));
$$;
revoke all on function public.buy_has_approval(public.loot_buy_transactions) from public,anon,authenticated;

create or replace function public.loot_buy_approval_status(p_transaction_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype; approval_threshold numeric;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 select * into strict b from public.loot_buy_transactions where id=p_transaction_id;
 select threshold into strict approval_threshold from public.employee_approval_rules where action='buy_payout';
 return jsonb_build_object('threshold',approval_threshold,'required',b.total_cash_offer>approval_threshold or b.card_review_note is not null,
   'approved',public.buy_has_approval(b),'review_note',b.card_review_note,'version',b.updated_at,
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
   jsonb_build_object('amount',b.total_cash_offer,'approved_by',auth.uid(),'card_review_note',b.card_review_note));
end;
$$;

-- Interactive approvals must match the exact version displayed to the manager.
create function public.approve_counter_buy(p_id uuid,p_version timestamptz)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_employee_permission('high_value_approval') then raise exception 'Manager approval is required.'; end if;
 perform 1 from public.loot_buy_transactions where id=p_id and updated_at=p_version for update;
 if not found then raise exception 'This buy changed. Reopen it before approving.'; end if;
 perform public.authorize_loot_buy(p_id);
end;
$$;
revoke all on function public.authorize_loot_buy(uuid) from authenticated;
revoke all on function public.approve_counter_buy(uuid,timestamptz) from public,anon;
grant execute on function public.approve_counter_buy(uuid,timestamptz) to authenticated;

create or replace function public.assert_buy_funding_approval() returns trigger language plpgsql security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if new.buy_transaction_id is null then return new; end if;
 select * into strict b from public.loot_buy_transactions where id=new.buy_transaction_id for update;
 if (b.card_review_note is not null or b.total_cash_offer>(select threshold from public.employee_approval_rules where action='buy_payout'))
   and not public.buy_has_approval(b) then raise exception 'Manager approval is required before preparing payment.'; end if;
 return new;
end;
$$;
create trigger assert_linked_check_approval before update of buy_transaction_id on public.loot_check_entries
  for each row when (new.buy_transaction_id is distinct from old.buy_transaction_id)
  execute function public.assert_buy_funding_approval();

create or replace function public.enforce_buy_authorization()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if (new.contact_status='picked_up' or new.customer_decision='accepted' or new.cash_ready)
   and (tg_op='INSERT' or new.contact_status is distinct from old.contact_status or new.customer_decision is distinct from old.customer_decision
        or new.cash_ready is distinct from old.cash_ready or public.buy_authorization_fingerprint(new)<>public.buy_authorization_fingerprint(old))
   and (new.card_review_note is not null or new.total_cash_offer>(select threshold from public.employee_approval_rules where action='buy_payout'))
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
 if (p_payout>approval_threshold or b.card_review_note is not null) and not public.has_employee_permission('high_value_approval') then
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
 if (p_payout>approval_threshold or b.card_review_note is not null) then perform public.authorize_loot_buy(b.id); end if;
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
notify pgrst,'reload schema';
