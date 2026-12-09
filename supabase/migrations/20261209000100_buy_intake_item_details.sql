alter table public.loot_buy_transactions
 add column number_of_items integer check(number_of_items is null or number_of_items > 0),
 add column container text check(container is null or (length(trim(container)) > 0 and length(container) <= 200));

-- Recover only unambiguous whole-number values written by the old intake form.
with legacy as (
 select id,(regexp_match(notes,'(?m)^Estimated card count: ([0-9]{1,10})\r?$'))[1] as quantity
 from public.loot_buy_transactions where number_of_items is null
 and (select count(*) from regexp_matches(notes,'(?m)^Estimated card count: [0-9]{1,10}\r?$','g'))=1
)
update public.loot_buy_transactions b set number_of_items=l.quantity::integer from legacy l
where b.id=l.id and l.quantity::numeric between 1 and 2147483647;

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
 tx.buy_items,tx.number_of_items,tx.container
from public.loot_buy_transactions tx
join public.loot_customers c on c.id=tx.customer_id
left join public.loot_buy_transaction_staff accepted on accepted.transaction_id=tx.id and accepted.role='accepted_by'
left join public.loot_buy_transaction_staff priced on priced.transaction_id=tx.id and priced.role='priced_by'
left join public.loot_buy_transaction_staff purchaser on purchaser.transaction_id=tx.id and purchaser.role='purchaser'
left join public.loot_buy_transaction_photos tx_photos on tx_photos.transaction_id=tx.id
left join public.loot_photos photos on photos.id=tx_photos.photo_id group by tx.id,c.id;

drop function public.update_loot_buy_transaction_with_event(uuid,text,text,date,text,numeric,numeric,numeric,numeric,text,boolean,boolean,text,text,text,text,jsonb,boolean);
create function public.update_loot_buy_transaction_with_event(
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
  transaction_date=p_transaction_date,buy_items=coalesce(p_buy_items,buy_items),buy_type=case when p_buy_items is not null then buy_type else trim(p_buy_type) end,
  number_of_items=case when p_intake_details ? 'number_of_items' then (p_intake_details->>'number_of_items')::integer else number_of_items end,
  container=case when p_intake_details ? 'container' then nullif(trim(p_intake_details->>'container'),'') else container end,
  appraised_value=coalesce(p_appraised_value,0),cash_offer=coalesce(p_cash_offer,0),bulk_appraised_value=coalesce(p_bulk_appraised_value,0),bulk_cash_offer=coalesce(p_bulk_cash_offer,0),
  notes=nullif(trim(coalesce(p_notes,'')),''),is_in_progress=p_is_in_progress,cash_ready=p_cash_ready,contact_status=p_contact_status,customer_decision=p_customer_decision,
  pricing_completed_at=case when p_complete_pricing then now() else pricing_completed_at end,
  decision_recorded_at=case when p_customer_decision is not null then coalesce(decision_recorded_at,now()) else decision_recorded_at end,updated_at=now()
 where id=b.id;
 select to_jsonb(s) into v_after from public.loot_buy_transaction_summary s where s.id=b.id;
 insert into public.loot_activity_events(action,description,actor_label,customer_id,buy_transaction_id,metadata)
 values('buy_transaction_edited','Buy transaction edited: '||trim(p_edit_reason),nullif(trim(coalesce(p_actor_label,'')),''),b.customer_id,b.id,jsonb_build_object('reason',trim(p_edit_reason),'before',v_before,'after',v_after));
end;
$$;
revoke all on function public.update_loot_buy_transaction_with_event(uuid,text,text,date,text,numeric,numeric,numeric,numeric,text,boolean,boolean,text,text,text,text,jsonb,boolean,jsonb) from public,anon;
grant execute on function public.update_loot_buy_transaction_with_event(uuid,text,text,date,text,numeric,numeric,numeric,numeric,text,boolean,boolean,text,text,text,text,jsonb,boolean,jsonb) to authenticated;

create function public.audit_buy_intake_details() returns trigger language plpgsql security definer set search_path=public as $$
declare previous jsonb := '{}'; current_details jsonb;
begin
 if tg_op='UPDATE' then previous:=jsonb_build_object('number_of_items',old.number_of_items,'container',old.container); end if;
 current_details:=jsonb_build_object('number_of_items',new.number_of_items,'container',new.container);
 if tg_op='INSERT' and new.number_of_items is null and new.container is null then return new; end if;
 if previous=current_details then return new; end if;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_intake_details_saved','Buy item count or customer container saved',new.customer_id,new.id,jsonb_build_object('source','buy_intake','before',previous,'after',current_details));
 return new;
end;
$$;
revoke all on function public.audit_buy_intake_details() from public,anon,authenticated;
create trigger audit_buy_intake_details after insert or update of number_of_items,container on public.loot_buy_transactions for each row execute function public.audit_buy_intake_details();
notify pgrst,'reload schema';
