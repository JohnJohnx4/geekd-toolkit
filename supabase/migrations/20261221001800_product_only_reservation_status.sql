-- Product statuses are authoritative; do not overwrite them with legacy request statuses.
create or replace function public.cancel_own_reservation(p_reservation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare r public.reservations%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to cancel a request.'; end if;
  select * into r from public.reservations where id=p_reservation_id for update;
  if not found or r.user_id is distinct from auth.uid() then raise exception 'You can only cancel your own request.'; end if;
  perform 1 from public.reservation_products where reservation_id=r.id order by product_id for update;
  if exists(select 1 from public.reservation_products where reservation_id=r.id and status='picked_up') then
    raise exception 'Collected products cannot be canceled. Contact an administrator.';
  end if;
  update public.reservation_products set status='canceled' where reservation_id=r.id and status<>'canceled';
end;
$$;

alter table public.reservations drop column status;
notify pgrst,'reload schema';
