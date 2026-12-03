create function public.audit_employee_authority_changes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
 insert into public.loot_activity_events(action, description, metadata)
 values('authority_configuration_changed', 'Employee authority configuration changed',
 jsonb_build_object('table', tg_table_name, 'before', to_jsonb(old), 'after', to_jsonb(new), 'actor', auth.uid()));
 if tg_table_name = 'employee_role_permissions' then
   update public.reservation_profiles set is_admin = is_admin;
 end if;
 return null;
end;
$$;
create trigger audit_employee_role_permissions after update on public.employee_role_permissions
 for each row execute function public.audit_employee_authority_changes();
create trigger audit_employee_approval_rules after update on public.employee_approval_rules
 for each row execute function public.audit_employee_authority_changes();
create trigger audit_employee_role_assignment after insert or update or delete on public.loot_staff_profiles
 for each row execute function public.audit_employee_authority_changes();
alter table public.employee_role_permissions add constraint highest_authority_required
 check(role <> 'owner_manager' or (admin_access and high_value_approval and manage_authority));
