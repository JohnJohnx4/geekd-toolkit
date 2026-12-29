-- Local verification. All fixtures, session records and movements roll back.
begin;
do $$
declare
  manager_id uuid; opening_id uuid:=gen_random_uuid(); closing_id uuid:=gen_random_uuid();
  today date:=((now() at time zone 'America/New_York')-interval '6 hours')::date;
  plan jsonb:='[{"counts":{"10000":4,"25":1},"kept":{"10000":3}},{"counts":{"10000":4,"25":1},"kept":{"10000":3}},{"counts":{"10000":4,"25":1},"kept":{"10000":3}}]';
  today_plan jsonb;
  workspace jsonb;
  cash_day jsonb;
  opening_register numeric;
begin
  select user_id into strict manager_id from public.loot_staff_profiles
    where is_active and role in ('manager','super_admin') limit 1;
  perform set_config('request.jwt.claim.sub',manager_id::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  insert into public.register_cash_sessions(id,business_day,phase,tills,counted_cents,safe_drop_cents,recorded_at,staff_label)
    values(gen_random_uuid(),today-1,'closing','[{"retained_cents":30025},{"retained_cents":30025},{"retained_cents":30025}]',90075,0,now()-interval '1 day','Test closer');
  perform public.finish_register_cash_session(opening_id,today,'opening',
    '[{"counts":{"10000":3,"25":1}},{"counts":{"10000":3,"25":1}},{"counts":{"10000":3,"25":1}}]',null);
  if (select tills->0->>'matches' from public.register_cash_sessions where id=opening_id)<>'true' then
    raise exception 'Opening must match previous close';
  end if;
  opening_register:=coalesce((public.cash_ledger_day(today)#>>'{totals,register,closing}')::numeric,0);
  perform public.finish_register_cash_session(closing_id,today,'closing',plan,null);
  perform public.finish_register_cash_session(closing_id,today,'closing',plan,null);
  select tills into today_plan from public.register_cash_sessions where id=closing_id;
  workspace:=public.register_cash_workspace();
  cash_day:=public.cash_ledger_day(today);
  if not exists(select from jsonb_array_elements(cash_day->'entries') e
      where e->>'id'=closing_id::text and e->>'direction'='internal'
        and e->>'reason'='Safe Deposit' and (e->>'amount')::numeric=300)
    or coalesce((cash_day#>>'{totals,register,closing}')::numeric,0)<>opening_register then
    raise exception 'Safe Deposit must appear in the Safe Cash Log without changing balances';
  end if;
  if (today_plan->0->>'retained_cents')::integer<>30025 or
    (select safe_drop_cents from public.register_cash_sessions where id=closing_id)<>30000
    or not exists(select from jsonb_array_elements(workspace->'pending') p where p->>'id'=closing_id::text)
    or exists(select from public.loot_safe_cash_entries where id=closing_id) then raise exception 'Safe drop did not stay in Register Cash'; end if;
  perform public.deposit_register_safe_drop(closing_id,'Receipt 123');
  perform public.deposit_register_safe_drop(closing_id,'Receipt 123');
  if (select count(*) from public.loot_safe_cash_entries where id=closing_id and cash_source='register'
      and direction='out' and amount=300 and created_by=manager_id)<>1
    or (select bank_reference from public.register_cash_sessions where id=closing_id)<>'Receipt 123' then
    raise exception 'Bank deposit must post exactly once with manager attribution';
  end if;
end $$;
rollback;
