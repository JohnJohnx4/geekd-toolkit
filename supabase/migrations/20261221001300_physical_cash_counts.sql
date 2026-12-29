create table public.loot_cash_counts (
  id uuid primary key,
  business_day date not null,
  cash_source text not null check (cash_source in ('register','buy','show','coins')),
  phase text not null check (phase in ('opening','closing')),
  quantities jsonb not null,
  counted_amount numeric(12,2) not null,
  expected_amount numeric(14,2) not null,
  counted_at timestamptz not null,
  counted_by uuid references auth.users(id) on delete set null,
  staff_label text not null
);
create index loot_cash_counts_day_latest_idx on public.loot_cash_counts
  (business_day,cash_source,phase,counted_at desc,id desc);
alter table public.loot_cash_counts enable row level security;
revoke all on public.loot_cash_counts from public,anon,authenticated;

create function public.record_cash_count(p_id uuid,p_day date,p_source text,p_phase text,p_quantities jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare
  employee public.loot_staff_profiles%rowtype;
  counted_at timestamptz;
  current_day date;
  cutoff timestamptz;
  denomination text;
  quantity text;
  unit_cents integer;
  counted_cents bigint := 0;
  expected numeric;
begin
  select * into employee from public.loot_staff_profiles where user_id=auth.uid() and is_active and role<>'guest';
  if not found then raise exception 'Employee access required.'; end if;
  if exists(select from public.loot_cash_counts c where c.id=p_id and c.counted_by=auth.uid()) then return; end if;
  if p_id is null or p_source is null or p_source not in ('register','buy','show','coins')
    or p_phase is null or p_phase not in ('opening','closing')
    or jsonb_typeof(p_quantities) is distinct from 'object' or p_quantities='{}'::jsonb then
    raise exception 'Select a source and enter a count.';
  end if;
  for denomination,quantity in select key,value from jsonb_each_text(p_quantities) loop
    if quantity is null or quantity !~ '^(0|[1-9][0-9]{0,5})$' then
      raise exception 'Enter whole quantities from 0 to 999999.';
    end if;
    if p_source='coins' then
      unit_cents:=case denomination when '1' then 50 when '5' then 200 when '10' then 500 when '25' then 1000 end;
    elsif denomination in ('1','5','10','25','50','100','200','500','1000','2000','5000','10000') then
      unit_cents:=denomination::integer;
    else unit_cents:=null;
    end if;
    if unit_cents is null then raise exception 'Unknown cash denomination.'; end if;
    counted_cents:=counted_cents+unit_cents::bigint*quantity::bigint;
  end loop;
  perform pg_advisory_xact_lock(194621,1);
  counted_at:=clock_timestamp();
  current_day:=((counted_at at time zone 'America/New_York')-interval '6 hours')::date;
  if p_day is distinct from current_day then raise exception 'The business day changed. Refresh the cash log before counting.'; end if;
  cutoff:=(current_day+time '06:00') at time zone 'America/New_York';
  select coalesce(sum(case direction when 'in' then amount else -amount end),0) into expected
    from public.loot_safe_cash_entries e where e.cash_source=p_source
      and case when p_phase='opening' then e.entry_at<cutoff else e.entry_at<=counted_at end;
  insert into public.loot_cash_counts(id,business_day,cash_source,phase,quantities,counted_amount,expected_amount,counted_at,counted_by,staff_label)
  values(p_id,current_day,p_source,p_phase,p_quantities,counted_cents/100.0,expected,counted_at,auth.uid(),employee.display_name)
  on conflict (id) do nothing;
end;
$$;

create function public.cash_count_summary(p_day date) returns setof public.loot_cash_counts
language plpgsql stable security definer set search_path=public as $$
begin
  if not public.employee_can_use_tools() then raise exception 'Employee access required.'; end if;
  return query select distinct on (c.cash_source,c.phase) c.*
    from public.loot_cash_counts c where c.business_day=p_day
    order by c.cash_source,c.phase,c.counted_at desc,c.id desc;
end;
$$;
revoke all on function public.record_cash_count(uuid,date,text,text,jsonb),public.cash_count_summary(date) from public,anon,authenticated;
grant execute on function public.record_cash_count(uuid,date,text,text,jsonb),public.cash_count_summary(date) to authenticated;
notify pgrst,'reload schema';
