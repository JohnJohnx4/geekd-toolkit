create function public.cancel_own_reservation(p_reservation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare r public.reservations%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to cancel a request.'; end if;
  select * into r from public.reservations where id=p_reservation_id for update;
  if not found or r.user_id is distinct from auth.uid() then raise exception 'You can only cancel your own request.'; end if;
  perform 1 from public.reservation_products where reservation_id=r.id order by product_id for update;
  if r.status='picked_up' or exists(select 1 from public.reservation_products where reservation_id=r.id and status='picked_up') then
    raise exception 'Collected products cannot be canceled. Contact an administrator.';
  end if;
  update public.reservation_products set status='canceled' where reservation_id=r.id and status<>'canceled';
  update public.reservations set status='canceled' where id=r.id and status<>'canceled';
end;
$$;

create function public.delete_archived_release(p_release_id uuid,p_confirmation text)
returns void language plpgsql security definer set search_path=public as $$
declare active boolean;
begin
  if not public.is_reservation_admin() then raise exception 'Admin access is required to delete releases.'; end if;
  if p_confirmation is distinct from 'DELETE' then raise exception 'Type DELETE to permanently delete this release.'; end if;
  select is_active into active from public.releases where id=p_release_id for update;
  if not found then raise exception 'Release was not found.'; end if;
  if active then raise exception 'Archive the release before deleting it.'; end if;
  delete from public.releases where id=p_release_id;
end;
$$;
revoke all on function public.cancel_own_reservation(uuid) from public,anon;
revoke all on function public.delete_archived_release(uuid,text) from public,anon;
grant execute on function public.cancel_own_reservation(uuid) to authenticated;
grant execute on function public.delete_archived_release(uuid,text) to authenticated;
notify pgrst,'reload schema';
