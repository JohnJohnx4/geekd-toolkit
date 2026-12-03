-- Update security-definer payment entry points as well as table RLS.
do $$
declare f record; definition text;
begin
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in
 ('prepare_loot_buy_check', 'complete_loot_buy_pickup', 'authorize_loot_buy', 'enforce_buy_authorization', 'guard_employee_authority') loop
   definition := pg_get_functiondef(f.oid);
   definition := replace(definition, 'where user_id = auth.uid() and is_active)', 'where user_id = auth.uid() and is_active and role <> ''guest'')');
   definition := replace(definition, 'Owner + Manager', 'Super Admin');
   execute definition;
 end loop;
end;
$$;
create policy employee_staff_visibility on public.loot_staff_profiles as restrictive for select to authenticated
 using(public.employee_can_use_tools() or user_id = auth.uid());
create policy employee_staff_updates on public.loot_staff_profiles as restrictive for update to authenticated
 using(public.employee_can_use_tools()) with check(public.employee_can_use_tools());
notify pgrst, 'reload schema';
