create table public.register_cash_sessions (
  id uuid primary key,
  business_day date not null,
  phase text not null check (phase in ('opening','closing')),
  tills jsonb not null,
  counted_cents integer not null,
  safe_drop_cents integer not null default 0,
  notes text,
  recorded_at timestamptz not null,
  recorded_by uuid references auth.users(id) on delete set null,
  staff_label text not null,
  bank_deposited_at timestamptz,
  bank_deposited_by uuid references auth.users(id) on delete set null,
  bank_staff_label text,
  bank_reference text,
  unique (business_day,phase)
);
alter table public.register_cash_sessions enable row level security;
revoke all on public.register_cash_sessions from public,anon,authenticated;

create function public.register_cash_count_cents(p_counts jsonb,p_bills_only boolean default false)
returns integer language plpgsql immutable set search_path=public as $$
declare denomination text; qty text; total integer:=0;
begin
  if jsonb_typeof(p_counts) is distinct from 'object' then raise exception 'Enter denomination counts for each till.'; end if;
  for denomination,qty in select key,value from jsonb_each_text(p_counts) loop
    if denomination not in ('1','5','10','25','50','100','200','500','1000','2000','5000','10000')
      or qty is null or qty !~ '^(0|[1-9][0-9]{0,3})$' then raise exception 'Invalid till denomination or quantity.'; end if;
    if not p_bills_only or denomination::int>=100 then total:=total+denomination::int*qty::int; end if;
  end loop;
  return total;
end;
$$;

create function public.register_cash_workspace() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare today date:=((now() at time zone 'America/New_York')-interval '6 hours')::date; employee_role text;
begin
  select role into employee_role from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  if employee_role is null or employee_role not in ('lead','manager','super_admin') then raise exception 'Lead access required.'; end if;
  return jsonb_build_object('day',today,'can_deposit',employee_role in ('manager','super_admin'),
    'previous_close',(select to_jsonb(s) from public.register_cash_sessions s where s.phase='closing' and s.business_day<today order by s.business_day desc limit 1),
    'sessions',coalesce((select jsonb_agg(s order by business_day desc,recorded_at desc) from
      (select * from public.register_cash_sessions order by business_day desc,recorded_at desc limit 60) s),'[]'::jsonb),
    'pending',coalesce((select jsonb_agg(s order by business_day) from public.register_cash_sessions s
      where s.phase='closing' and s.safe_drop_cents>0 and s.bank_deposited_at is null),'[]'::jsonb));
end;
$$;

create function public.finish_register_cash_session(p_id uuid,p_day date,p_phase text,p_tills jsonb,p_notes text)
returns void language plpgsql security definer set search_path=public as $$
declare
  employee public.loot_staff_profiles%rowtype; previous public.register_cash_sessions%rowtype;
  already public.register_cash_sessions%rowtype; recorded timestamptz; today date;
  till jsonb; counts jsonb; kept jsonb; expected integer; counted integer;
  retained integer; coins integer; total integer:=0; safe_drop integer:=0;
  entries jsonb:='[]'; i integer; item record; mismatch boolean:=false;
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
    total:=total+counted;
    if p_phase='opening' then
      expected:=coalesce((previous.tills->i->>'retained_cents')::integer,30000);
      mismatch:=mismatch or (case when previous.id is null then counted-coins<>expected else counted<>expected end);
      entries:=entries||jsonb_build_array(jsonb_build_object('counts',counts,'counted_cents',counted,'coins_cents',coins,'expected_cents',expected,'matches',not (case when previous.id is null then counted-coins<>expected else counted<>expected end)));
    else
      kept:=till->'kept';
      retained:=public.register_cash_count_cents(kept);
      if retained<>30000 or public.register_cash_count_cents(kept,true)<>retained then raise exception 'Each till must retain exactly $300 in bills, plus its loose change.'; end if;
      for item in select key,value from jsonb_each_text(kept) loop
        if item.value::integer>coalesce((counts->>item.key)::integer,0) then raise exception 'Retained bills cannot exceed the counted bills in that till.'; end if;
      end loop;
      safe_drop:=safe_drop+counted-retained-coins;
      entries:=entries||jsonb_build_array(jsonb_build_object('counts',counts,'kept',kept,'counted_cents',counted,'coins_cents',coins,'retained_cents',retained+coins,'drop_cents',counted-retained-coins));
    end if;
  end loop;
  if mismatch and nullif(trim(p_notes),'') is null then raise exception 'Add a note about the opening discrepancy.'; end if;
  insert into public.register_cash_sessions(id,business_day,phase,tills,counted_cents,safe_drop_cents,notes,recorded_at,recorded_by,staff_label)
  values(p_id,today,p_phase,entries,total,safe_drop,nullif(trim(p_notes),''),recorded,auth.uid(),employee.display_name);
end;
$$;

create function public.deposit_register_safe_drop(p_session uuid,p_reference text)
returns void language plpgsql security definer set search_path=public as $$
declare employee public.loot_staff_profiles%rowtype; drop_session public.register_cash_sessions%rowtype; recorded timestamptz;
begin
  select * into employee from public.loot_staff_profiles where user_id=auth.uid() and is_active and role in ('manager','super_admin');
  if not found then raise exception 'Manager access required.'; end if;
  if coalesce(length(trim(p_reference)),0) not between 1 and 100 then raise exception 'Enter a bank deposit reference.'; end if;
  perform pg_advisory_xact_lock(194621,1);
  select * into drop_session from public.register_cash_sessions where id=p_session and phase='closing' and safe_drop_cents>0 for update;
  if not found then raise exception 'Safe drop not found.'; end if;
  if drop_session.bank_deposited_at is not null then
    if drop_session.bank_deposited_by=auth.uid() and drop_session.bank_reference=trim(p_reference) then return; end if;
    raise exception 'This safe drop is already marked deposited.';
  end if;
  recorded:=clock_timestamp();
  insert into public.loot_safe_cash_entries(id,cash_source,staff_id,staff_label,entry_at,direction,amount,reason,notes,created_by)
  values(p_session,'register',employee.id,employee.display_name,recorded,'out',drop_session.safe_drop_cents/100.0,'Register bank deposit',trim(p_reference),auth.uid());
  update public.register_cash_sessions set bank_deposited_at=recorded,bank_deposited_by=auth.uid(),
    bank_reference=trim(p_reference),bank_staff_label=employee.display_name where id=p_session;
end;
$$;

revoke all on function public.register_cash_count_cents(jsonb,boolean),public.register_cash_workspace(),
  public.finish_register_cash_session(uuid,date,text,jsonb,text),public.deposit_register_safe_drop(uuid,text)
  from public,anon,authenticated;
grant execute on function public.register_cash_workspace(),public.finish_register_cash_session(uuid,date,text,jsonb,text),
  public.deposit_register_safe_drop(uuid,text) to authenticated;
notify pgrst,'reload schema';
