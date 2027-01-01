begin;
do $$
declare
  actor uuid;
  today date:=((now() at time zone 'America/New_York')-interval '6 hours')::date;
  report jsonb;
  prior_count integer;
  first_id uuid:=gen_random_uuid();
begin
  select user_id into strict actor from public.loot_staff_profiles where is_active and role in ('manager','super_admin','lead') limit 1;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  report:=public.safe_history(false,today,today,null,null,0);
  prior_count:=(report->>'total')::int;
  perform public.save_safe_count(first_id,today,'buy','opening','{"100":5}','First count');
  perform public.save_safe_count(first_id,today,'buy','opening','{"100":5}','Duplicate');
  perform public.save_safe_count(gen_random_uuid(),today,'buy','opening','{"100":6}','Recount');
  report:=public.safe_history(true,today,today,'buy',null,0);
  if report#>>'{rows,0,notes}' is distinct from 'Recount' or report#>>'{rows,1,notes}' is distinct from 'First count' then
    raise exception 'Recount or retry lost history';
  end if;
  report:=public.safe_history(false,today,today,null,null,0);
  if (report->>'total')::int<>prior_count then raise exception 'Count created a movement'; end if;
  first_id:=gen_random_uuid();
  perform public.record_safe_rolls(first_id,true,'{"25":2,"1":3}','Mixed rolls');
  perform public.record_safe_rolls(first_id,true,'{"25":2,"1":3}','Mixed rolls');
  if (select count(*) from public.loot_safe_cash_entries where notes='Mixed rolls' and created_at>=now())<>4 then
    raise exception 'Wrong number of transfer legs';
  end if;
  perform public.record_safe_rolls(gen_random_uuid(),false,'{"25":2,"1":3}','Return rolls');
  first_id:=gen_random_uuid();
  begin
    perform public.record_safe_rolls(first_id,true,'{"1":1,"5":0}',null);
    raise exception 'Accepted zero rolls';
  exception when others then
    if sqlerrm <> 'Invalid coin denomination or roll count.' then raise; end if;
  end;
  if exists(select from public.loot_safe_cash_entries where id=first_id) then raise exception 'Partial batch'; end if;
  perform public.safe_history(false,null,null,'buy','Buy',1);
end $$;
rollback;
