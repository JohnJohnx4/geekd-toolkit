-- Run against local Supabase only; fixtures and audit rows always roll back.
begin;
create temp table reservation_test_actors(id uuid default gen_random_uuid(),role text);
insert into reservation_test_actors(role) values('staff'),('lead'),('manager');
insert into auth.users(id,email) select id,'reservation-test-'||id::text||'@example.invalid' from reservation_test_actors;
insert into public.reservation_profiles(id,display_name) select id,'Reservation test '||role from reservation_test_actors;
insert into public.loot_staff_profiles(user_id,display_name,role,is_active) select id,'Reservation test '||role,role,true from reservation_test_actors;
select set_config('test.reservation_owner',id::text,true) from reservation_test_actors where role='staff';
select set_config('test.reservation_other',id::text,true) from reservation_test_actors where role='lead';
select set_config('test.reservation_admin',id::text,true) from reservation_test_actors where role='manager';
do $$
declare active_id uuid; archived_id uuid; collected_id uuid; p1 uuid; p2 uuid; pa uuid; pc uuid; own_id uuid; other_id uuid; collected_request uuid; archived_request uuid;
begin
 insert into public.releases(title,game) values('Rollback active release','Magic: The Gathering') returning id into active_id;
 insert into public.releases(title,game,is_active) values('Rollback archived release','Magic: The Gathering',false) returning id into archived_id;
 insert into public.releases(title,game) values('Rollback collected release','Magic: The Gathering') returning id into collected_id;
 insert into public.release_products(release_id,name) values(active_id,'Box') returning id into p1;
 insert into public.release_products(release_id,name) values(active_id,'Bundle') returning id into p2;
 insert into public.release_products(release_id,name) values(archived_id,'Box') returning id into pa;
 insert into public.release_products(release_id,name) values(collected_id,'Box') returning id into pc;
 insert into public.reservations(release_id,employee_name,user_id) values(active_id,'Owner',current_setting('test.reservation_owner')::uuid) returning id into own_id;
 insert into public.reservations(release_id,employee_name,user_id) values(active_id,'Other',current_setting('test.reservation_other')::uuid) returning id into other_id;
 insert into public.reservations(release_id,employee_name,user_id) values(collected_id,'Owner',current_setting('test.reservation_owner')::uuid) returning id into collected_request;
 insert into public.reservations(release_id,employee_name,user_id) values(archived_id,'Owner',current_setting('test.reservation_owner')::uuid) returning id into archived_request;
 insert into public.reservation_products(reservation_id,product_id,status,quantity) values(own_id,p1,'pending',2),(own_id,p2,'set_aside',1),(other_id,p1,'pending',1),(collected_request,pc,'picked_up',1),(archived_request,pa,'pending',1);
 perform set_config('test.active_release',active_id::text,true);
 perform set_config('test.archived_release',archived_id::text,true);
 perform set_config('test.own_request',own_id::text,true);
 perform set_config('test.other_request',other_id::text,true);
 perform set_config('test.collected_request',collected_request::text,true);
 perform set_config('test.archived_request',archived_request::text,true);
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.reservation_owner'),'role','authenticated')::text,true);
do $$
declare own_id uuid:=current_setting('test.own_request')::uuid; archived_id uuid:=current_setting('test.archived_release')::uuid;
begin
 perform public.cancel_own_reservation(own_id);
 perform public.cancel_own_reservation(own_id);
 if exists(select 1 from information_schema.columns where table_schema='public' and table_name='reservations' and column_name='status') then raise exception 'Obsolete request status column remains.'; end if;
 if not exists(select 1 from public.reservations where id=own_id)
   or (select count(*) from public.reservation_products where reservation_id=own_id and status='canceled')<>2
   or (select sum(quantity) from public.reservation_products where reservation_id=own_id)<>3 then raise exception 'Cancellation lost history, quantities, or product status.'; end if;
 begin
   perform public.cancel_own_reservation(current_setting('test.other_request')::uuid);
   raise exception 'Canceled another employee request';
 exception when others then if sqlerrm not like '%only cancel your own%' then raise; end if; end;
 begin
   perform public.cancel_own_reservation(current_setting('test.collected_request')::uuid);
   raise exception 'Canceled a collected product';
 exception when others then if sqlerrm not like '%Collected products cannot%' then raise; end if; end;
 begin
   perform public.delete_archived_release(archived_id,'DELETE');
   raise exception 'Employee deleted a release';
 exception when others then if sqlerrm not like '%Admin access%' then raise; end if; end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.reservation_admin'),'role','authenticated')::text,true);
 begin
   perform public.delete_archived_release(archived_id,'delete');
   raise exception 'Deleted without exact confirmation';
 exception when others then if sqlerrm not like '%Type DELETE%' then raise; end if; end;
 begin
   perform public.delete_archived_release(current_setting('test.active_release')::uuid,'DELETE');
   raise exception 'Deleted an active release';
 exception when others then if sqlerrm not like '%Archive the release%' then raise; end if; end;
 perform public.delete_archived_release(archived_id,'DELETE');
 if exists(select 1 from public.releases where id=archived_id)
   or exists(select 1 from public.release_products where release_id=archived_id)
   or exists(select 1 from public.reservations where release_id=archived_id)
   or exists(select 1 from public.reservation_products where reservation_id=current_setting('test.archived_request')::uuid) then raise exception 'Archived release children were not deleted.'; end if;
 if has_function_privilege('anon','public.cancel_own_reservation(uuid)','execute') or has_function_privilege('anon','public.delete_archived_release(uuid,text)','execute') then raise exception 'Anonymous reservation actions allowed.'; end if;
 raise notice 'PASS: own cancellation, history and quantities retained, collected/other requests protected, archive-only admin deletion, exact DELETE confirmation and cascades';
end;
$$;
rollback;
