alter table public.loot_buy_categories add column archived_at timestamptz;
alter table public.loot_buy_categories add constraint archived_category_unavailable
  check (archived_at is null or (not is_active and not is_buying));

drop policy "Authenticated users can manage buy categories" on public.loot_buy_categories;
create policy admin_insert_buy_category on public.loot_buy_categories for insert to authenticated
  with check (public.is_reservation_admin() and archived_at is null);
create policy admin_update_buy_category on public.loot_buy_categories for update to authenticated
  using (public.is_reservation_admin() and archived_at is null)
  with check (public.is_reservation_admin() and archived_at is null);

create function public.archive_loot_buy_category(p_id uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not public.is_reservation_admin() then raise exception 'Admin access required.'; end if;
  update public.loot_buy_categories set archived_at=now(),is_active=false,is_buying=false
    where id=p_id and slug<>'sealed-product' and archived_at is null;
  if not found then raise exception 'This TCG is unavailable or already deleted.'; end if;
end;
$$;
revoke all on function public.archive_loot_buy_category(uuid) from public,anon,authenticated;
grant execute on function public.archive_loot_buy_category(uuid) to authenticated;
