-- Legacy public references are only retrieved on demand. Never sign legacy private paths.
create table public.loot_legacy_photo_refs (
 buy_id uuid primary key references public.loot_buy_transactions on delete cascade,
 urls text[] not null
);
alter table public.loot_legacy_photo_refs enable row level security;
revoke all on public.loot_legacy_photo_refs from public,anon,authenticated;
grant select on public.loot_legacy_photo_refs to authenticated;
create policy staff_legacy_photo_read on public.loot_legacy_photo_refs for select to authenticated using(public.employee_can_use_tools());

-- A physical count establishes the spendable cash baseline, not just a note.
create function public.check_safe_counter() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is not null and not exists(select from public.loot_staff_profiles
  where user_id=auth.uid() and is_active and role in ('lead','card_supervisor','manager','super_admin')) then
   raise exception 'Lead or supervisor access required to record a safe count.';
 end if;
 return new;
end $$;
create trigger check_safe_counter before insert on public.loot_cash_counts for each row execute function public.check_safe_counter();

-- Reopening an accepted legacy buy where contact status was never marked picked up
-- must not create a second payout from an incomplete historical payment trail.
create function public.protect_unmatched_receipt() returns trigger language plpgsql set search_path=public as $$
begin
 if old.customer_decision='accepted' and old.contact_status<>'picked_up'
   and (new.customer_decision is distinct from old.customer_decision or new.is_in_progress)
   and old.total_cash_offer>0 then
   raise exception 'Historical decision without a pickup record. Reconcile with a manager before reopening.';
 end if;
 return new;
end $$;
create trigger protect_unmatched_receipt before update on public.loot_buy_transactions
 for each row execute function public.protect_unmatched_receipt();
notify pgrst,'reload schema';
