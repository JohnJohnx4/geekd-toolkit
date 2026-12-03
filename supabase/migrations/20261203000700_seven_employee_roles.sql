insert into public.employee_role_permissions(role, label, admin_access, high_value_approval, manage_authority)
 select 'super_admin', 'Super Admin', admin_access, high_value_approval, manage_authority
 from public.employee_role_permissions where role = 'owner_manager';
insert into public.employee_role_permissions values('guest', 'Guest', false, false, false);
update public.loot_staff_profiles set role = 'super_admin' where role = 'owner_manager';
update public.loot_staff_profiles set role = 'staff' where role = 'buy_intake';
update public.employee_role_permissions set label = 'Retail Staff' where role = 'staff';
alter table public.employee_role_permissions drop constraint highest_authority_required;
delete from public.employee_role_permissions where role in ('owner_manager', 'buy_intake');
alter table public.employee_role_permissions add constraint highest_authority_required
 check(role <> 'super_admin' or (admin_access and high_value_approval and manage_authority));
alter table public.employee_role_permissions add constraint guest_has_no_staff_authority
 check(role <> 'guest' or not (admin_access or high_value_approval or manage_authority));

create function public.employee_can_use_tools()
returns boolean language sql stable security definer set search_path = public as $$
 select exists(select 1 from public.loot_staff_profiles where user_id = auth.uid() and is_active and role <> 'guest');
$$;
-- Guest is not an employee role. Enforce this at the database as well as navigation.
do $$
declare t record;
begin
 for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'loot_%'
   and tablename <> 'loot_staff_profiles' loop
   execute format('create policy employee_tools_only on public.%I as restrictive for all to authenticated using(public.employee_can_use_tools()) with check(public.employee_can_use_tools())', t.tablename);
 end loop;
end;
$$;
notify pgrst, 'reload schema';
