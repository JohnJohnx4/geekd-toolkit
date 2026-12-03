create table public.employee_role_permissions (
  role text primary key,
  label text not null,
  admin_access boolean not null default false,
  high_value_approval boolean not null default false,
  manage_authority boolean not null default false
);
insert into public.employee_role_permissions values
 ('buy_intake', 'Buy Intake Only', false, false, false),
 ('staff', 'Staff', false, false, false),
 ('lead', 'Lead', false, false, false),
 ('card_supervisor', 'Card Supervisor', false, false, false),
 ('manager', 'Manager', true, false, false),
 ('owner', 'Owner', false, false, false),
 ('owner_manager', 'Owner + Manager', true, true, true);
alter table public.loot_staff_profiles drop constraint loot_staff_profiles_role_check;
update public.loot_staff_profiles set role = 'manager' where role = 'admin';
-- Preserve legacy administrators without giving them owner authority.
insert into public.loot_staff_profiles(user_id, display_name, role, is_active)
 select p.id, p.display_name, 'manager', true from public.reservation_profiles p
 where p.is_admin and not exists(select 1 from public.loot_staff_profiles s where s.user_id = p.id);
alter table public.loot_staff_profiles add constraint employee_role_fk foreign key(role)
 references public.employee_role_permissions(role);

create function public.has_employee_permission(p_permission text)
returns boolean language sql stable security definer set search_path = public as $$
 select exists(select 1 from public.loot_staff_profiles s join public.employee_role_permissions r on r.role = s.role
 where s.user_id = auth.uid() and s.is_active and case p_permission
 when 'admin_access' then r.admin_access when 'high_value_approval' then r.high_value_approval
 when 'manage_authority' then r.manage_authority else false end);
$$;
create or replace function public.is_reservation_admin()
returns boolean language sql stable security definer set search_path = public as $$
 select public.has_employee_permission('admin_access');
$$;

create function public.can_assign_employee_role(p_role text)
returns boolean language sql stable security definer set search_path = public as $$
 select public.has_employee_permission('admin_access') and exists(
 select 1 from public.employee_role_permissions r where r.role = p_role
 and (not(r.high_value_approval or r.manage_authority) or public.has_employee_permission('manage_authority')));
$$;

create function public.guard_employee_authority()
returns trigger language plpgsql security definer set search_path = public as $$
begin
 if auth.role() = 'authenticated' then
   if tg_op = 'DELETE' then
     if not public.has_employee_permission('admin_access') or
       (exists(select 1 from public.employee_role_permissions where role = old.role and (manage_authority or high_value_approval))
        and not public.has_employee_permission('manage_authority')) then
       raise exception 'You cannot remove this employee authority.';
     end if;
     return old;
   end if;
   if tg_op = 'INSERT' or new.role is distinct from old.role or new.is_active is distinct from old.is_active
     or new.user_id is distinct from old.user_id then
     if not public.can_assign_employee_role(new.role) then raise exception 'You cannot assign this role.'; end if;
     if tg_op = 'UPDATE' and exists(select 1 from public.employee_role_permissions where role = old.role and (manage_authority or high_value_approval))
       and not public.has_employee_permission('manage_authority') then raise exception 'Owner + Manager authority is required.'; end if;
   end if;
 end if;
 return new;
end;
$$;
create trigger guard_employee_authority before insert or update or delete on public.loot_staff_profiles
 for each row execute function public.guard_employee_authority();

create function public.derive_employee_admin_flag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
 new.is_admin := exists(select 1 from public.loot_staff_profiles s join public.employee_role_permissions r using(role)
   where s.user_id = new.id and s.is_active and r.admin_access);
 return new;
end;
$$;
create trigger derive_employee_admin_flag before insert or update on public.reservation_profiles
 for each row execute function public.derive_employee_admin_flag();
create function public.sync_employee_admin_flag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
 update public.reservation_profiles set is_admin = is_admin where id = coalesce(new.user_id, old.user_id);
 return null;
end;
$$;
create trigger sync_employee_admin_flag after insert or update or delete on public.loot_staff_profiles
 for each row execute function public.sync_employee_admin_flag();
update public.reservation_profiles set is_admin = is_admin;

create table public.employee_approval_rules (
  action text primary key check(action in ('buy_payout', 'employee_trade')),
  threshold numeric(12,2) not null check(threshold >= 0)
);
insert into public.employee_approval_rules values ('buy_payout', 1000), ('employee_trade', 1000);
create table public.loot_buy_authorizations (
  id uuid primary key default gen_random_uuid(),
  buy_transaction_id uuid not null references public.loot_buy_transactions(id),
  amount numeric(12,2) not null,
  fingerprint text not null,
  approved_by uuid not null references auth.users(id),
  approved_at timestamptz not null default now()
);
create function public.buy_authorization_fingerprint(b public.loot_buy_transactions)
returns text language sql immutable as $$
 select md5(jsonb_build_array(b.customer_id, b.buy_type, b.cash_offer, b.bulk_cash_offer, b.appraised_value, b.bulk_appraised_value)::text);
$$;
create function public.authorize_loot_buy(p_transaction_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if not public.has_employee_permission('high_value_approval') then raise exception 'Owner + Manager approval is required.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if b.contact_status = 'picked_up' or b.customer_decision = 'declined' then raise exception 'Buy is closed.'; end if;
 insert into public.loot_buy_authorizations(buy_transaction_id, amount, fingerprint, approved_by)
 values(b.id, b.total_cash_offer, public.buy_authorization_fingerprint(b), auth.uid());
 insert into public.loot_activity_events(action, description, customer_id, buy_transaction_id, metadata)
 values('buy_authorized', 'High-value payout authorized', b.customer_id, b.id,
 jsonb_build_object('amount', b.total_cash_offer, 'approved_by', auth.uid()));
end;
$$;
create function public.enforce_buy_authorization()
returns trigger language plpgsql security definer set search_path = public as $$
begin
 if new.contact_status = 'picked_up' and (tg_op = 'INSERT' or old.contact_status <> 'picked_up'
   or public.buy_authorization_fingerprint(new) <> public.buy_authorization_fingerprint(old))
   and new.total_cash_offer > (select threshold from public.employee_approval_rules where action = 'buy_payout') then
   if not exists(select 1 from public.loot_buy_authorizations a
     join public.loot_staff_profiles s on s.user_id = a.approved_by and s.is_active
     join public.employee_role_permissions r on r.role = s.role and r.high_value_approval
     where a.buy_transaction_id = new.id and a.fingerprint = public.buy_authorization_fingerprint(new)) then
     raise exception 'Owner + Manager approval is required for this payout.';
   end if;
 end if;
 return new;
end;
$$;
-- AFTER triggers can read stored generated totals.
create trigger enforce_buy_authorization after insert or update on public.loot_buy_transactions
 for each row execute function public.enforce_buy_authorization();

alter table public.employee_role_permissions enable row level security;
alter table public.employee_approval_rules enable row level security;
alter table public.loot_buy_authorizations enable row level security;
create policy read_roles on public.employee_role_permissions for select to authenticated using(true);
create policy configure_roles on public.employee_role_permissions for update to authenticated
 using(public.has_employee_permission('manage_authority')) with check(public.has_employee_permission('manage_authority'));
create policy read_rules on public.employee_approval_rules for select to authenticated using(true);
create policy configure_rules on public.employee_approval_rules for update to authenticated
 using(public.has_employee_permission('manage_authority')) with check(public.has_employee_permission('manage_authority'));
create policy read_authorizations on public.loot_buy_authorizations for select to authenticated using(true);
grant select, update on public.employee_role_permissions, public.employee_approval_rules to authenticated;
grant select on public.loot_buy_authorizations to authenticated;
revoke all on function public.authorize_loot_buy(uuid) from public, anon;
grant execute on function public.authorize_loot_buy(uuid) to authenticated;
notify pgrst, 'reload schema';
