-- Historical counts keep their original amounts. New sessions include a linked Buy Cash snapshot.
alter table public.register_cash_sessions add column buy_cash jsonb;

create or replace function public.register_cash_workspace() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare today date:=((now() at time zone 'America/New_York')-interval '6 hours')::date; employee_role text;
begin
  select role into employee_role from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  if employee_role is null or employee_role not in ('lead','manager','super_admin') then raise exception 'Lead access required.'; end if;
  return jsonb_build_object('day',today,'can_deposit',employee_role in ('manager','super_admin'),
    'buy_expected_cents',coalesce((public.cash_ledger_day(today)#>>'{totals,buy,opening}')::numeric*100,0),
    'previous_close',(select to_jsonb(s) from public.register_cash_sessions s where s.phase='closing' and s.business_day<today order by s.business_day desc limit 1),
    'sessions',coalesce((select jsonb_agg(s order by business_day desc,recorded_at desc) from
      (select * from public.register_cash_sessions order by business_day desc,recorded_at desc limit 60) s),'[]'::jsonb),
    'pending',coalesce((select jsonb_agg(s order by business_day) from public.register_cash_sessions s
      where s.phase='closing' and s.safe_drop_cents>0 and s.bank_deposited_at is null),'[]'::jsonb));
end;
$$;

drop function public.finish_register_cash_session(uuid,date,text,jsonb,text);
create function public.finish_register_cash_session(p_id uuid,p_day date,p_phase text,p_tills jsonb,p_notes text,p_buy jsonb default null)
returns void language plpgsql security definer set search_path=public as $$
declare
  employee public.loot_staff_profiles%rowtype; previous public.register_cash_sessions%rowtype;
  already public.register_cash_sessions%rowtype; recorded timestamptz; today date;
  till jsonb; counts jsonb; kept jsonb; expected integer; counted integer;
  retained integer; coins integer; total integer:=0; safe_drop integer:=0;
  entries jsonb:='[]'; i integer; item record; mismatch boolean:=false;
  buy public.loot_cash_counts%rowtype; snapshot jsonb;
begin
  select * into employee from public.loot_staff_profiles where user_id=auth.uid() and is_active and role in ('lead','manager','super_admin');
  if not found then raise exception 'Lead access required.'; end if;
  if p_id is null or p_phase is null or p_phase not in ('opening','closing') or length(coalesce(p_notes,''))>500
    or jsonb_typeof(p_tills) is distinct from 'array' or jsonb_array_length(p_tills)<>3 then raise exception 'Count all three tills.'; end if;
  perform pg_advisory_xact_lock(194621,1);
  select * into already from public.register_cash_sessions where id=p_id;
  if found then
    if already.recorded_by is distinct from auth.uid() then raise exception 'This count belongs to another employee.'; end if;
    return;
  end if;
  recorded:=clock_timestamp();
  today:=((recorded at time zone 'America/New_York')-interval '6 hours')::date;
  if p_day is distinct from today then raise exception 'The business day changed. Reload the calculator before starting a new count.'; end if;
  if exists(select from public.register_cash_sessions where business_day=today and phase=p_phase)
    or (p_phase='opening' and exists(select from public.register_cash_sessions where business_day=today and phase='closing')) then
    raise exception 'This business day already has a count for this step or has been closed.';
  end if;
  select * into previous from public.register_cash_sessions where phase='closing' and business_day<today order by business_day desc limit 1;
  for i in 0..2 loop
    till:=p_tills->i;
    counts:=till->'counts';
    counted:=public.register_cash_count_cents(counts);
    coins:=counted-public.register_cash_count_cents(counts,true);
    if counts='{}'::jsonb then raise exception 'Enter each count, including explicit zero counts.'; end if;
    total:=total+counted;
    if p_phase='opening' then
      expected:=coalesce((previous.tills->i->>'retained_cents')::integer,30000+mod(coins,100));
      mismatch:=mismatch or (counted<>expected);
      entries:=entries||jsonb_build_array(jsonb_build_object('counts',counts,'counted_cents',counted,'coins_cents',coins,'expected_cents',expected,'matches',not (counted<>expected)));
    else
      kept:=till->'kept';
      retained:=public.register_cash_count_cents(kept);
      if retained+coins not between 30000 and 30099 or public.register_cash_count_cents(kept,true)<>retained then raise exception 'Each till must retain $300.00 to $300.99 including all loose change.'; end if;
      for item in select key,value from jsonb_each_text(kept) loop
        if item.value::integer>coalesce((counts->>item.key)::integer,0) then raise exception 'Retained bills cannot exceed the counted bills in that till.'; end if;
      end loop;
      safe_drop:=safe_drop+counted-retained-coins;
      entries:=entries||jsonb_build_array(jsonb_build_object('counts',counts,'kept',kept,'counted_cents',counted,'coins_cents',coins,'retained_cents',retained+coins,'drop_cents',counted-retained-coins));
    end if;
  end loop;
  if p_phase='opening' then
    perform public.register_cash_count_cents(p_buy);
    perform public.record_cash_count(p_id,today,'buy','opening',p_buy);
    select * into strict buy from public.loot_cash_counts where id=p_id and counted_by=auth.uid()
      and business_day=today and phase='opening' and cash_source='buy' and quantities=p_buy;
    snapshot:=jsonb_build_object('counts',p_buy,'counted_cents',buy.counted_amount*100,'expected_cents',buy.expected_amount*100);
    mismatch:=mismatch or buy.counted_amount<>buy.expected_amount;
  end if;
  if mismatch and coalesce(p_notes,'') !~ '[^[:space:]]' then raise exception 'Add a note about the opening discrepancy.'; end if;
  insert into public.register_cash_sessions(id,business_day,phase,tills,counted_cents,safe_drop_cents,notes,recorded_at,recorded_by,staff_label,buy_cash)
  values(p_id,today,p_phase,entries,total,safe_drop,nullif(trim(p_notes),''),recorded,auth.uid(),employee.display_name,snapshot);
end;
$$;


-- Post each safe drop against one bank receipt, all or none.
create function public.deposit_register_batch(p_sessions uuid[],p_reference text)
returns void language plpgsql security definer set search_path=public as $$
declare session_id uuid;
begin
  if coalesce(cardinality(p_sessions),0)=0 then raise exception 'Choose a deposit.'; end if;
  foreach session_id in array p_sessions loop
    perform public.deposit_register_safe_drop(session_id,p_reference);
  end loop;
end;
$$;

revoke all on function public.finish_register_cash_session(uuid,date,text,jsonb,text,jsonb),
  public.deposit_register_batch(uuid[],text) from public,anon;
grant execute on function public.finish_register_cash_session(uuid,date,text,jsonb,text,jsonb),
  public.deposit_register_batch(uuid[],text) to authenticated;
notify pgrst,'reload schema';
