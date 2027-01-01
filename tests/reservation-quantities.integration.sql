-- Local-only test; no fixture or audit records are retained.
begin;
do $$
declare v_release_id uuid; v_product_id uuid; v_reservation_id uuid;
begin
  insert into public.releases(title,game) values('Rollback quantity test','Union Arena') returning id into v_release_id;
  insert into public.release_products(release_id,name) values(v_release_id,'Test product') returning id into v_product_id;
  insert into public.reservations(release_id,employee_name) values(v_release_id,'Rollback test') returning id into v_reservation_id;
  insert into public.reservation_products(reservation_id,product_id) values(v_reservation_id,v_product_id);
  if not exists(select 1 from public.reservation_products rp where rp.reservation_id=v_reservation_id and rp.product_id=v_product_id and quantity=1) then raise exception 'Default quantity was not one.'; end if;
  update public.reservation_products rp set quantity=2 where rp.reservation_id=v_reservation_id and rp.product_id=v_product_id;
  if not exists(select 1 from public.reservation_products rp where rp.reservation_id=v_reservation_id and rp.product_id=v_product_id and quantity=2) then raise exception 'Multi-product quantity did not persist.'; end if;
  begin
    update public.reservation_products rp set quantity=0 where rp.reservation_id=v_reservation_id;
    raise exception 'Zero quantity was accepted.';
  exception when check_violation then null; end;
  begin
    update public.reservation_products rp set quantity=-1 where rp.reservation_id=v_reservation_id;
    raise exception 'Negative quantity was accepted.';
  exception when check_violation then null; end;
  begin
    update public.reservation_products rp set quantity=null where rp.reservation_id=v_reservation_id;
    raise exception 'Null quantity was accepted.';
  exception when not_null_violation then null; end;
  raise notice 'PASS: default one, quantity two, and invalid quantity constraints';
end;
$$;
rollback;
