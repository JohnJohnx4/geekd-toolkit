-- Imported cash-ready flags do not prove that cash was withdrawn or a check was issued.
alter table public.loot_buy_transactions add column payment_review boolean not null default false;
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
 tx.buy_items,tx.number_of_items,tx.container,tx.card_review_note,tx.updated_at,tx.bulk_lots,tx.highest_card_price,tx.manager_checked_by,tx.passed_on,tx.legacy_accepted_by,tx.legacy_supervisor,tx.payment_review
from public.loot_buy_transactions tx
join public.loot_customers c on c.id=tx.customer_id
left join public.loot_buy_transaction_staff accepted on accepted.transaction_id=tx.id and accepted.role='accepted_by'
left join public.loot_buy_transaction_staff priced on priced.transaction_id=tx.id and priced.role='priced_by'
left join public.loot_buy_transaction_staff purchaser on purchaser.transaction_id=tx.id and purchaser.role='purchaser'
left join public.loot_buy_transaction_photos tx_photos on tx_photos.transaction_id=tx.id
left join public.loot_photos photos on photos.id=tx_photos.photo_id group by tx.id,c.id;
create function public.guard_legacy_payment() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_table_name='loot_buy_transactions' then
   if new.payment_review and (tg_op='UPDATE' or current_user not in ('postgres','supabase_admin')) then
     raise exception 'A manager must reconcile the historical payment first.';
   end if;
   if tg_op='UPDATE' and old.payment_review and current_user not in ('postgres','supabase_admin') then raise exception 'Manager review required.'; end if;
 elsif exists(select from public.loot_buy_transactions where id=new.buy_transaction_id and payment_review) then
   raise exception 'A manager must reconcile the historical payment first.';
 end if;
 return new;
end $$;
create trigger require_payment_review before insert or update on public.loot_buy_transactions for each row execute function public.guard_legacy_payment();
create trigger review_cash before insert or update of buy_transaction_id on public.loot_safe_cash_entries for each row execute function public.guard_legacy_payment();
create trigger review_check before insert or update of buy_transaction_id on public.loot_check_entries for each row execute function public.guard_legacy_payment();

create function public.clear_payment_review(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.tracker_manager() or nullif(trim(p_reason),'') is null then raise exception 'Manager confirmation and notes required.'; end if;
 update public.loot_buy_transactions set payment_review=false,cash_ready=false where id=p_id and payment_review;
 if not found then raise exception 'Already reviewed. Refresh the buy.'; end if;
 insert into public.loot_activity_events(action,description,buy_transaction_id,metadata)
 values('payment_review','Manager verified no outstanding historical payment',p_id,jsonb_build_object('reason',left(p_reason,500)));
end $$;
revoke all on function public.clear_payment_review(uuid,text) from public,anon;
grant execute on function public.clear_payment_review(uuid,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('tracker-images','tracker-images',false,10485760,array['image/jpeg']);
create policy tracker_images_view on storage.objects for select to authenticated
 using(bucket_id='tracker-images' and public.employee_can_use_tools());
create policy tracker_images_insert on storage.objects for insert to authenticated
 with check(bucket_id='tracker-images' and public.employee_can_use_tools() and (storage.foldername(name))[1]=auth.uid()::text);
create policy tracker_images_retry on storage.objects for update to authenticated
 using(bucket_id='tracker-images' and public.employee_can_use_tools() and (storage.foldername(name))[1]=auth.uid()::text)
 with check(bucket_id='tracker-images' and (storage.foldername(name))[1]=auth.uid()::text);

create table public.loot_tracker_photos(
 id uuid primary key, record_id uuid not null, side text not null check(side in ('received','given','card','show')),
 uploaded_by uuid not null default auth.uid(),created_at timestamptz default now()
);
create index tracker_images_idx on public.loot_tracker_photos(record_id,side);
alter table public.loot_tracker_photos enable row level security;
revoke all on public.loot_tracker_photos from public,anon,authenticated;
grant select,delete on public.loot_tracker_photos to authenticated;
grant insert(id,record_id,side) on public.loot_tracker_photos to authenticated;
create policy staff_images on public.loot_tracker_photos for select to authenticated using(public.employee_can_use_tools());
create policy attach_images on public.loot_tracker_photos for insert to authenticated with check(
 uploaded_by=auth.uid() and public.employee_can_use_tools() and case
 when side='card' then public.tracker_manager() and exists(select from public.loot_consignments where id=record_id)
 when side='show' then exists(select from public.loot_card_show_transactions where id=record_id)
 else exists(select from public.loot_employee_trades where id=record_id) end);
create policy remove_images on public.loot_tracker_photos for delete to authenticated
 using(public.employee_can_use_tools() and (uploaded_by=auth.uid() or public.tracker_manager()));
create trigger app_record_audit after insert or delete on public.loot_tracker_photos for each row execute function public.audit_app_record_change();

create policy detach_buy_image on public.loot_buy_photos for delete to authenticated
 using(public.employee_can_use_tools() and (uploaded_by=auth.uid() or public.tracker_manager()));
grant delete on public.loot_buy_photos to authenticated;
notify pgrst,'reload schema';
