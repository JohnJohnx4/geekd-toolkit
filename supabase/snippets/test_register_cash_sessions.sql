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
  -- Make today's slots available only inside this rollback-only test.
  lock table public.register_cash_sessions in share row exclusive mode;
  update public.register_cash_sessions set business_day=business_day+100000
    where business_day between today-1 and today;
  insert into public.register_cash_sessions(id,business_day,phase,tills,counted_cents,safe_drop_cents,recorded_at,staff_label)
    values(gen_random_uuid(),today-1,'closing','[{"retained_cents":30025},{"retained_cents":30025},{"retained_cents":30025}]',90075,0,now()-interval '1 day','Test closer');
  perform public.finish_register_cash_session(opening_id,today,'opening',
    '[{"counts":{"10000":3,"25":1}},{"counts":{"10000":3,"25":1}},{"counts":{"10000":3,"25":1}}]','Test Buy Cash difference','{"2000":2}','{"25":1,"10":0,"5":0,"1":2}');
  if not exists(select from public.register_cash_sessions where id=opening_id and (buy_cash->>'counted_cents')::numeric=4000)
    or not exists(select from public.loot_cash_counts where id=opening_id and cash_source='buy' and counted_amount=40) then
    raise exception 'Missing Buy Cash snapshot';
  end if;
  if (select tills->0->>'matches' from public.register_cash_sessions where id=opening_id)<>'true' then
    raise exception 'Opening must match previous close';
  end if;
  begin
    perform public.finish_register_cash_session(closing_id,today,'closing',jsonb_set(plan,'{0,counts,25}','5'),null,null,'{}');
    raise exception 'Accepted an excessive float';
  exception when others then
    if sqlerrm not like 'Each till must retain%' then raise; end if;
  end;
  plan:=jsonb_set(plan,'{0}','{"counts":{"10000":2,"2000":5,"25":81},"kept":{"10000":2,"2000":4}}');
  opening_register:=coalesce((public.cash_ledger_day(today)#>>'{totals,register,closing}')::numeric,0);
  perform public.finish_register_cash_session(closing_id,today,'closing',plan,null,null,'{"25":0,"10":4,"5":0,"1":0}');
  perform public.finish_register_cash_session(closing_id,today,'closing',plan,null,null,'{"25":0,"10":4,"5":0,"1":0}');
  if (select count(*) from public.loot_cash_counts c join public.register_cash_sessions r
        on c.id=(r.safe_rolls->>'id')::uuid and c.phase=r.phase and c.cash_source='coins'
        where r.id in (opening_id,closing_id) and c.counted_amount=case r.phase when 'opening' then 11 else 20 end)<>2 then
    raise exception 'Missing roll counts';
  end if;
  select tills into today_plan from public.register_cash_sessions where id=closing_id;
  workspace:=public.register_cash_workspace();
  cash_day:=public.cash_ledger_day(today);
  if not exists(select from jsonb_array_elements(cash_day->'entries') e
      where e->>'id'=closing_id::text and e->>'direction'='internal'
        and e->>'reason'='Safe Deposit' and (e->>'amount')::numeric=220)
    or coalesce((cash_day#>>'{totals,register,closing}')::numeric,0)<>opening_register then
    raise exception 'Safe Deposit must appear in the Safe Cash Log without changing balances';
  end if;
  if (today_plan->0->>'retained_cents')::integer<>30025 or
    (select safe_drop_cents from public.register_cash_sessions where id=closing_id)<>22000
    or not exists(select from jsonb_array_elements(workspace->'pending') p where p->>'id'=closing_id::text)
    or exists(select from public.loot_safe_cash_entries where id=closing_id) then raise exception 'Safe drop did not stay in Register Cash'; end if;
  begin
    perform public.deposit_register_batch(array[closing_id,gen_random_uuid()],'Receipt 123');
    raise exception 'Accepted unknown drop';
  exception when others then
    if sqlerrm <> 'Deposit not found.' then raise; end if;
  end;
  if exists(select from public.loot_safe_cash_entries where id=closing_id) then raise exception 'Partial bank posting'; end if;
  perform public.deposit_register_batch(array[closing_id],'Receipt 123');
  perform public.deposit_register_safe_drop(closing_id,'Receipt 123');
  if (select count(*) from public.loot_safe_cash_entries where id=closing_id and cash_source='register'
      and direction='out' and amount=220 and created_by=manager_id)<>1
    or (select bank_reference from public.register_cash_sessions where id=closing_id)<>'Receipt 123' then
    raise exception 'Bank deposit must post exactly once with manager attribution';
  end if;
end $$;
rollback;
