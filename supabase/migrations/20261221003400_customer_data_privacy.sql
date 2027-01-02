-- Keep compatibility columns null, but deny direct access to the stored identifier.
create or replace view public.loot_buy_transaction_summary with (security_invoker = true) as
select tx.id,tx.transaction_date,tx.submitted_at,tx.buy_type,
 tx.appraised_value,tx.cash_offer,tx.bulk_appraised_value,tx.bulk_cash_offer,
 tx.total_appraised_value,tx.total_cash_offer,tx.payout_percentage,tx.store_margin,
 tx.check_number,tx.notes,tx.priced_card_count,tx.pricing_notes,
 tx.is_in_progress,tx.cash_ready,tx.contact_status,tx.customer_decision,
 tx.intake_completed_at,tx.pricing_completed_at,tx.decision_recorded_at,
 c.id as customer_id,c.name as customer_name,c.phone as customer_phone,null::text as customer_id_number,
 coalesce(array_agg(distinct accepted.staff_id) filter(where accepted.staff_id is not null),array[]::uuid[]) as accepted_by_staff_ids,
 coalesce(array_agg(distinct priced.staff_id) filter(where priced.staff_id is not null),array[]::uuid[]) as priced_by_staff_ids,
 coalesce(array_agg(distinct purchaser.staff_id) filter(where purchaser.staff_id is not null),array[]::uuid[]) as purchaser_staff_ids,
 array[]::text[] as photo_urls,
 tx.buy_items,tx.number_of_items,tx.container,tx.card_review_note,tx.updated_at,tx.bulk_lots,tx.highest_card_price,tx.manager_checked_by,tx.passed_on,tx.legacy_accepted_by,tx.legacy_supervisor,tx.payment_review
from public.loot_buy_transactions tx
join public.loot_customers c on c.id=tx.customer_id
left join public.loot_buy_transaction_staff accepted on accepted.transaction_id=tx.id and accepted.role='accepted_by'
left join public.loot_buy_transaction_staff priced on priced.transaction_id=tx.id and priced.role='priced_by'
left join public.loot_buy_transaction_staff purchaser on purchaser.transaction_id=tx.id and purchaser.role='purchaser'
group by tx.id,c.id;

create or replace view public.loot_customer_summary with (security_invoker=true) as
select c.id,c.name,c.phone,null::text as government_id_number,c.notes,c.created_at,c.updated_at,
 count(t.id)::integer buy_count,
 (count(t.id) filter(where t.customer_decision is null and t.contact_status<>'picked_up'))::integer open_buy_count,
 max(t.transaction_date) latest_buy_date,
 coalesce(sum(t.total_cash_offer) filter(where t.customer_decision='accepted' and not t.passed_on),0) total_paid,
 coalesce(sum(t.total_appraised_value) filter(where t.customer_decision='accepted' and not t.passed_on),0) total_value
from public.loot_customers c left join public.loot_buy_transactions t on t.customer_id=c.id group by c.id;

revoke select,insert,update,delete on public.loot_customers from public,anon,authenticated;
revoke select(government_id_number),insert(government_id_number),update(government_id_number)
  on public.loot_customers from public,anon,authenticated;
grant select(id,name,phone,notes,created_at,updated_at) on public.loot_customers to authenticated;

revoke select,update,delete on public.loot_customer_buy_submissions from public,anon,authenticated;
grant select(id,customer_name,phone,description,buy_items,created_at,tablet_id,status)
  on public.loot_customer_buy_submissions to authenticated;

create or replace function public.update_loot_customer_with_event(
  p_customer_id uuid,
  p_name text,
  p_phone text,
  p_government_id_number text,
  p_notes text,
  p_actor_label text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before jsonb;
  v_after jsonb;
begin
  if not public.employee_can_use_tools() then
    raise exception 'Authentication is required to edit customers.';
  end if;

  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Customer name is required.';
  end if;

  if nullif(trim(p_government_id_number),'') is not null and not public.tracker_manager() then
    raise exception 'Manager access is required to replace an ID number.';
  end if;

  select to_jsonb(summary.*)
    into v_before
  from public.loot_customer_summary summary
  where summary.id = p_customer_id;

  if v_before is null then
    raise exception 'Customer % was not found.', p_customer_id;
  end if;

  update public.loot_customers
  set
    name = trim(p_name),
    phone = nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), ''),
    government_id_number = coalesce(nullif(trim(p_government_id_number),''),government_id_number),
    notes = nullif(trim(coalesce(p_notes, '')), ''),
    updated_at = now()
  where id = p_customer_id;

  select to_jsonb(summary.*)
    into v_after
  from public.loot_customer_summary summary
  where summary.id = p_customer_id;

  insert into public.loot_activity_events (
    action,
    description,
    actor_label,
    customer_id,
    metadata
  )
  values (
    'customer_edited',
    'Customer edited',
    nullif(trim(coalesce(p_actor_label, '')), ''),
    p_customer_id,
    jsonb_build_object(
      'before', v_before,
      'after', v_after,
      'id_updated', nullif(trim(p_government_id_number),'') is not null
    )
  );
end;
$$;
revoke all on function public.update_loot_customer_with_event(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.update_loot_customer_with_event(uuid,text,text,text,text,text) to authenticated;

create function public.reveal_customer_id(p_customer_id uuid) returns text
language plpgsql security definer set search_path=public as $$
declare stored_id text;
begin
  if not public.tracker_manager() then raise exception 'Manager access required.'; end if;
  select government_id_number into stored_id from public.loot_customers where id=p_customer_id;
  if not found then raise exception 'Customer not found.'; end if;
  insert into public.loot_activity_events(action,description,customer_id)
    values('customer_id_viewed','Manager requested the stored customer ID',p_customer_id);
  return stored_id;
end $$;
revoke all on function public.reveal_customer_id(uuid) from public,anon;
grant execute on function public.reveal_customer_id(uuid) to authenticated;

-- Legacy public links are not private files. Do not put them into routine list responses.
revoke all on public.loot_photos,public.loot_buy_transaction_photos,public.loot_legacy_photo_refs from public,anon,authenticated;
create function public.review_legacy_buy_photos(p_buy_id uuid) returns text[]
language plpgsql security definer set search_path=public as $$
declare urls text[];
begin
  if not public.tracker_manager() then raise exception 'Manager access required.'; end if;
  select array_agg(distinct url order by url) into urls from (
    select unnest(r.urls) url from public.loot_legacy_photo_refs r where r.buy_id=p_buy_id
    union all
    select p.public_url from public.loot_photos p join public.loot_buy_transaction_photos l on l.photo_id=p.id
      where l.transaction_id=p_buy_id
  ) source where url ~ '^https://base44[.]app/[^?#[:space:]]+/public/[^?#[:space:]]+$';
  return coalesce(urls,array[]::text[]);
end $$;
revoke all on function public.review_legacy_buy_photos(uuid) from public,anon;
grant execute on function public.review_legacy_buy_photos(uuid) to authenticated;

-- Remove the unused anonymous ID-upload path and limit private file access.
drop policy "Customers can upload pii images" on storage.objects;
drop policy "Customers can attach pii files" on public.loot_customer_pii_files;
revoke insert on public.loot_customer_pii_files from public,anon;
alter policy "Employees can manage pii files" on public.loot_customer_pii_files
  using(public.tracker_manager()) with check(public.tracker_manager());
alter policy "Employees can manage private customer files" on storage.objects
  using((bucket_id in ('customer-buy-images','customer-interest-images') and public.employee_can_use_tools())
    or (bucket_id='customer-pii' and public.tracker_manager()))
  with check((bucket_id in ('customer-buy-images','customer-interest-images') and public.employee_can_use_tools())
    or (bucket_id='customer-pii' and public.tracker_manager()));
alter policy "Employees can manage tcg logos" on storage.objects
  using(bucket_id='tcg-logos' and public.is_reservation_admin())
  with check(bucket_id='tcg-logos' and public.is_reservation_admin());

-- Intake staff can access evidence they uploaded. Higher staff roles can review buy evidence.
create function public.can_review_buy_photos() returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.loot_staff_profiles
    where user_id=auth.uid() and is_active and role in ('lead','card_supervisor','manager','super_admin'))
$$;
revoke all on function public.can_review_buy_photos() from public,anon;
grant execute on function public.can_review_buy_photos() to authenticated;
alter policy employee_read_buy_photos on public.loot_buy_photos
  using(public.employee_can_use_tools() and (uploaded_by=auth.uid() or public.can_review_buy_photos()));

drop policy employee_buy_photo_storage on storage.objects;
create policy read_buy_photo_storage on storage.objects for select to authenticated
  using(bucket_id='buy-transaction-images' and public.employee_can_use_tools()
    and (owner_id=auth.uid()::text or public.can_review_buy_photos()));
create policy insert_buy_photo_storage on storage.objects for insert to authenticated
  with check(bucket_id='buy-transaction-images' and public.employee_can_use_tools()
    and owner_id=auth.uid()::text
    and exists(select from public.loot_buy_transactions b where b.id::text=(storage.foldername(name))[1]));
create policy retry_own_buy_photo_storage on storage.objects for update to authenticated
  using(bucket_id='buy-transaction-images' and public.employee_can_use_tools() and owner_id=auth.uid()::text)
  with check(bucket_id='buy-transaction-images' and public.employee_can_use_tools() and owner_id=auth.uid()::text);
notify pgrst,'reload schema';
