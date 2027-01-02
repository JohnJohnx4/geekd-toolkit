-- CI-only fixture for SQL cases that require an active Super Admin. No password or login.
begin;
with actor as (
  insert into auth.users(id,email) values (gen_random_uuid(),'regression-manager@example.invalid') returning id
)
insert into public.loot_staff_profiles(user_id,display_name,role,is_active)
select id,'Regression Manager','super_admin',true from actor;
commit;
