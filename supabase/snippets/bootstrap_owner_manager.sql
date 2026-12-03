-- Trusted database operator only. Supply owner_email with psql -v.
-- Do not infer authority from an employee name or existing Owner role.
begin;
select set_config('geekd.bootstrap_owner_email', :'owner_email', true);
do $$
declare target uuid;
begin
 select s.id into target from public.loot_staff_profiles s join auth.users u on u.id = s.user_id
 where lower(u.email) = lower(current_setting('geekd.bootstrap_owner_email')) and s.is_active;
 if target is null then raise exception 'An active employee with this email was not found.'; end if;
 update public.loot_staff_profiles set role = 'super_admin' where id = target;
end;
$$;
commit;
