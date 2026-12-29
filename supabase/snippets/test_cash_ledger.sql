-- Run on local Postgres with an active employee. All test records roll back.
begin;
set local timezone='UTC';
do $$
declare
  employee public.loot_staff_profiles%rowtype;
  previous_day date := ((now() at time zone 'America/New_York')-interval '6 hours')::date-2;
  previous_before jsonb;
  previous_after jsonb;
  before_day jsonb;
  after_day jsonb;
  roll_transfer uuid := gen_random_uuid();
  show_deposit uuid := gen_random_uuid();
begin
  select * into strict employee from public.loot_staff_profiles where is_active and role<>'guest' limit 1;
  perform set_config('request.jwt.claim.sub',employee.user_id::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  if has_table_privilege('authenticated','public.loot_safe_cash_entries','INSERT')
    or has_table_privilege('authenticated','public.loot_safe_cash_entries','DELETE') then
    raise exception 'Direct ledger mutations must be blocked';
  end if;
  if has_function_privilege('anon','public.cash_ledger_day(date)','execute') then
    raise exception 'Anonymous users must not be able to view the ledger';
  end if;
  previous_before:=public.cash_ledger_day(previous_day);
  insert into public.loot_safe_cash_entries(cash_source,direction,amount,entry_at,reason)
  values('show','in',50,((previous_day+1)+time '02:30') at time zone 'America/New_York','After-midnight movement'),
        ('show','in',70,((previous_day+1)+time '06:00') at time zone 'America/New_York','Next business day');
  previous_after:=public.cash_ledger_day(previous_day);
  if coalesce((previous_after#>>'{totals,show,closing}')::numeric,0) -
    coalesce((previous_before#>>'{totals,show,closing}')::numeric,0) <> 50
    or (previous_after#>>'{totals,show,opening}')::numeric <>
       coalesce((previous_before#>>'{totals,show,opening}')::numeric,0) then
    raise exception 'Business-day boundaries or opening balance are incorrect';
  end if;
  before_day:=public.cash_ledger_day();

  perform public.record_cash_movement(show_deposit,'external','show',200,'Bank withdrawal to show till');
  perform public.record_cash_movement(show_deposit,'external','show',200,'Bank withdrawal to show till');
  perform public.record_cash_movement(gen_random_uuid(),'external','show',60,'Show cash sales');
  perform public.record_cash_movement(gen_random_uuid(),'show','external',250,'Deposit show cash at bank');
  perform public.record_cash_movement(gen_random_uuid(),'external','coins',null,'Coin rolls from bank',null,25,3);
  perform public.record_cash_movement(roll_transfer,'coins','register',null,'Coin rolls to register',null,25,2);
  perform public.record_cash_movement(roll_transfer,'coins','register',null,'Coin rolls to register',null,25,2);
  after_day:=public.cash_ledger_day();

  if (after_day#>>'{totals,show,closing}')::numeric-coalesce((before_day#>>'{totals,show,closing}')::numeric,0) <> 10 then
    raise exception 'Show cash movements did not reconcile';
  end if;
  if (after_day#>>'{totals,register,closing}')::numeric-coalesce((before_day#>>'{totals,register,closing}')::numeric,0) <> 20
    or (after_day#>>'{totals,coins,closing}')::numeric-coalesce((before_day#>>'{totals,coins,closing}')::numeric,0) <> 10
    or (after_day#>>'{rolls,25}')::integer-coalesce((before_day#>>'{rolls,25}')::integer,0) <> 1 then
    raise exception 'Roll transfer did not reconcile coin inventory and register cash';
  end if;
  if (select count(*) from public.loot_safe_cash_entries where transfer_id=roll_transfer
      and created_by=employee.user_id and staff_label=employee.display_name)<>2 then
    raise exception 'Transfer must have exactly two attributed entries';
  end if;
  begin
    perform public.record_cash_movement(gen_random_uuid(),'coins','register',null,'Coin rolls to register',
      null,25,(after_day#>>'{rolls,25}')::integer+1);
    raise exception 'Coin overdraft unexpectedly succeeded';
  exception when raise_exception then
    if sqlerrm <> 'There are not enough rolls of that denomination in the safe.' then raise; end if;
  end;
end $$;

do $$
declare
  snapshot jsonb := public.cash_ledger_day();
  today date := (snapshot->>'day')::date;
  count_id uuid := gen_random_uuid();
  saved public.loot_cash_counts%rowtype;
begin
  perform public.record_cash_count(count_id,today,'coins','opening','{"25":3}');
  perform public.record_cash_count(count_id,today,'coins','opening','{"25":3}');
  perform public.record_cash_count(gen_random_uuid(),today,'buy','closing','{"2000":7,"25":2}');
  select * into strict saved from public.cash_count_summary(today) where cash_source='coins' and phase='opening';
  if saved.counted_amount<>30 or saved.expected_amount<>coalesce((snapshot#>>'{totals,coins,opening}')::numeric,0)
    or saved.counted_by is distinct from auth.uid() then
    raise exception 'Opening roll count or attribution did not reconcile';
  end if;
  select * into strict saved from public.cash_count_summary(today) where cash_source='buy' and phase='closing';
  if saved.counted_amount<>140.50 or saved.expected_amount<>coalesce((snapshot#>>'{totals,buy,closing}')::numeric,0)
    or public.cash_ledger_day()<>snapshot or (select count(*) from public.loot_cash_counts where id=count_id)<>1 then
    raise exception 'Cash count was incorrect or affected the ledger';
  end if;
end $$;
rollback;
