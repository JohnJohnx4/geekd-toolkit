create or replace view public.loot_buy_transaction_summary with (security_invoker = true) as
select tx.id, tx.transaction_date, tx.submitted_at, tx.buy_type,
  tx.appraised_value, tx.cash_offer, tx.bulk_appraised_value, tx.bulk_cash_offer,
  tx.total_appraised_value, tx.total_cash_offer, tx.payout_percentage, tx.store_margin,
  tx.check_number, tx.notes, tx.priced_card_count, tx.pricing_notes,
  tx.is_in_progress, tx.cash_ready, tx.contact_status, tx.customer_decision,
  tx.intake_completed_at, tx.pricing_completed_at, tx.decision_recorded_at,
  c.id as customer_id, c.name as customer_name, c.phone as customer_phone,
  c.government_id_number as customer_id_number,
  coalesce(array_agg(distinct accepted.staff_id) filter (where accepted.staff_id is not null), array[]::uuid[]) as accepted_by_staff_ids,
  coalesce(array_agg(distinct priced.staff_id) filter (where priced.staff_id is not null), array[]::uuid[]) as priced_by_staff_ids,
  coalesce(array_agg(distinct purchaser.staff_id) filter (where purchaser.staff_id is not null), array[]::uuid[]) as purchaser_staff_ids,
  coalesce(array_agg(distinct photos.public_url) filter (where photos.public_url is not null), array[]::text[]) as photo_urls,
  tx.buy_items
from public.loot_buy_transactions tx
join public.loot_customers c on c.id = tx.customer_id
left join public.loot_buy_transaction_staff accepted on accepted.transaction_id = tx.id and accepted.role = 'accepted_by'
left join public.loot_buy_transaction_staff priced on priced.transaction_id = tx.id and priced.role = 'priced_by'
left join public.loot_buy_transaction_staff purchaser on purchaser.transaction_id = tx.id and purchaser.role = 'purchaser'
left join public.loot_buy_transaction_photos tx_photos on tx_photos.transaction_id = tx.id
left join public.loot_photos photos on photos.id = tx_photos.photo_id
group by tx.id, c.id;

create or replace function public.validate_buy_game_selections()
returns trigger language plpgsql set search_path = public as $$
declare item jsonb; game public.loot_buy_categories%rowtype; labels text[] := '{}'; seen text[] := '{}'; identity text; retained boolean;
begin
 if jsonb_typeof(new.buy_items) <> 'array' then raise exception 'Game selections must be a list.'; end if;
 if tg_op = 'UPDATE' and new.buy_items = old.buy_items then
   if jsonb_array_length(new.buy_items) > 0 and new.buy_type is distinct from old.buy_type then
     raise exception 'Update the structured game selections rather than the buy-type label.';
   end if;
   return new;
 end if;
 if jsonb_array_length(new.buy_items) = 0 then return new; end if;
 for item in select value from jsonb_array_elements(new.buy_items) loop
   if item->>'format' not in ('singles', 'sealed') or item->>'format' is null then raise exception 'Invalid product type.'; end if;
   retained := false;
   if tg_op = 'UPDATE' then retained := old.buy_items @> jsonb_build_array(item); end if;
   select * into game from public.loot_buy_categories where id = (item->>'category_id')::uuid
     and slug <> 'sealed-product' and ((is_active and is_buying) or retained);
   if not found then raise exception 'Selected game is not currently available for buying.'; end if;
   identity := game.id::text || ':' || (item->>'format');
   if identity = any(seen) then raise exception 'Duplicate game selection.'; end if;
   seen := array_append(seen, identity);
   labels := array_append(labels, game.name || ' - ' || case when item->>'format' = 'singles' then 'Singles' else 'Sealed Product' end);
 end loop;
 new.buy_type := array_to_string(labels, ', ');
 return new;
end;
$$;

drop function public.update_loot_buy_transaction_with_event(uuid,text,text,date,text,numeric,numeric,numeric,numeric,text,boolean,boolean,text,text,text,text);
create function public.update_loot_buy_transaction_with_event(
  p_transaction_id uuid, p_customer_name text, p_customer_phone text,
  p_transaction_date date, p_buy_type text, p_appraised_value numeric,
  p_cash_offer numeric, p_bulk_appraised_value numeric, p_bulk_cash_offer numeric,
  p_notes text, p_is_in_progress boolean, p_cash_ready boolean,
  p_contact_status text, p_customer_decision text, p_edit_reason text, p_actor_label text,
  p_buy_items jsonb default null
) returns void language plpgsql security invoker set search_path = public as $$
declare v_before jsonb; v_after jsonb; v_customer_id uuid;
begin
  if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
  if length(trim(coalesce(p_edit_reason, ''))) = 0 then raise exception 'An edit reason is required.'; end if;
  perform 1 from public.loot_buy_transactions where id = p_transaction_id for update;
  select to_jsonb(summary.*) into v_before from public.loot_buy_transaction_summary summary where summary.id = p_transaction_id;
  if v_before is null then raise exception 'Buy transaction % was not found.', p_transaction_id; end if;
  if p_buy_items is not null then
    if jsonb_typeof(p_buy_items) <> 'array' then raise exception 'Game selections must be a list.'; end if;
    if jsonb_array_length(p_buy_items) = 0 then raise exception 'Select at least one buy type.'; end if;
  end if;
  v_customer_id := (v_before->>'customer_id')::uuid;
  update public.loot_customers set name = trim(p_customer_name),
    phone = nullif(regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g'), ''), updated_at = now()
  where id = v_customer_id;
  update public.loot_buy_transactions set
    transaction_date = p_transaction_date,
    buy_items = coalesce(p_buy_items, buy_items),
    buy_type = case when p_buy_items is not null then buy_type else trim(p_buy_type) end,
    appraised_value = coalesce(p_appraised_value, 0), cash_offer = coalesce(p_cash_offer, 0),
    bulk_appraised_value = coalesce(p_bulk_appraised_value, 0), bulk_cash_offer = coalesce(p_bulk_cash_offer, 0),
    notes = nullif(trim(coalesce(p_notes, '')), ''), is_in_progress = p_is_in_progress,
    cash_ready = p_cash_ready, contact_status = p_contact_status, customer_decision = p_customer_decision,
    pricing_completed_at = case when coalesce(p_appraised_value, 0) > 0 or coalesce(p_bulk_appraised_value, 0) > 0 then coalesce(pricing_completed_at, now()) else pricing_completed_at end,
    decision_recorded_at = case when p_customer_decision is not null then coalesce(decision_recorded_at, now()) else decision_recorded_at end,
    updated_at = now()
  where id = p_transaction_id;
  select to_jsonb(summary.*) into v_after from public.loot_buy_transaction_summary summary where summary.id = p_transaction_id;
  insert into public.loot_activity_events(action, description, actor_label, customer_id, buy_transaction_id, metadata)
  values('buy_transaction_edited', 'Buy transaction edited: ' || trim(p_edit_reason),
    nullif(trim(coalesce(p_actor_label, '')), ''), v_customer_id, p_transaction_id,
    jsonb_build_object('reason', trim(p_edit_reason), 'before', v_before, 'after', v_after));
end;
$$;
revoke all on function public.update_loot_buy_transaction_with_event(uuid,text,text,date,text,numeric,numeric,numeric,numeric,text,boolean,boolean,text,text,text,text,jsonb) from public, anon;
grant execute on function public.update_loot_buy_transaction_with_event(uuid,text,text,date,text,numeric,numeric,numeric,numeric,text,boolean,boolean,text,text,text,text,jsonb) to authenticated;
notify pgrst, 'reload schema';
