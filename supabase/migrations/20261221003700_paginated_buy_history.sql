-- Filter against narrow transaction rows; hydrate the summary view only for the selected IDs.
create function public.buy_history_page(p_filters jsonb,p_pages jsonb)
returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare
  query text := lower(trim(coalesce(p_filters->>'search','')));
  digits text := regexp_replace(query,'[^0-9]','','g');
  kind text := nullif(p_filters->>'type','');
  date_from date := nullif(p_filters->>'dateFrom','')::date;
  date_to date := nullif(p_filters->>'dateTo','')::date;
  time_from time := nullif(p_filters->>'timeFrom','')::time;
  time_to time := nullif(p_filters->>'timeTo','')::time;
  zone text := coalesce(p_filters->>'timezone','America/New_York');
  exact_stage text := p_filters->>'stage';
  finished_only boolean := coalesce((p_filters->>'completedOnly')::boolean,false);
  held_only boolean := coalesce((p_filters->>'heldOnly')::boolean,false);
  snapshot timestamptz := coalesce((p_filters->>'asOf')::timestamptz,statement_timestamp());
  staff uuid;
  settings public.loot_buy_workflow_settings%rowtype;
  uses_employee_sort boolean;
  result jsonb;
begin
  if not public.employee_can_use_tools() then raise exception 'Employee access required.'; end if;
  if jsonb_typeof(p_filters) is distinct from 'object' or jsonb_typeof(p_pages) is distinct from 'object'
    or length(query)>200 or length(kind)>500 or not isfinite(snapshot) or snapshot>statement_timestamp()
    or (exact_stage is not null and exact_stage not in ('needs_pricing','in_progress','needs_payment','ready_for_pickup','completed','cancelled'))
    or exists (
      select from jsonb_each(p_pages) as item(key,value)
      where key not in ('needs_pricing','in_progress','needs_payment','completed')
        or jsonb_typeof(value) is distinct from 'object'
        or coalesce(value->>'sort','') not in ('oldest','newest','pickup_ready','value','employee')
        or coalesce(value->>'offset','') !~ '^[0-9]{1,7}$'
    ) then raise exception 'Invalid buy history filters or page.'; end if;
  if (time_from is not null or time_to is not null) and not exists(select from pg_timezone_names where name=zone) then
    raise exception 'Invalid time zone.';
  end if;
  select id into strict staff from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  select * into strict settings from public.loot_buy_workflow_settings where id;
  select exists(select from jsonb_each(p_pages) where value->>'sort'='employee') into uses_employee_sort;

  with requested as (
    select key as bucket, value->>'sort' as sort, (value->>'offset')::integer as page_offset
    from jsonb_each(p_pages)
  ), filtered as materialized (
    select b.id,b.submitted_at,b.total_appraised_value,b.pricing_completed_at,b.contact_status,s.stage,
      coalesce(st.names_accepted,nullif(b.legacy_accepted_by,''),'') as accepted_name,
      case when b.payment_review or s.stage='ready_for_pickup' then 'needs_payment'
        when s.stage='cancelled' then 'completed' else s.stage end as bucket
    from public.loot_buy_transactions b
    join public.loot_customers c on c.id=b.customer_id
    cross join lateral (select public.loot_buy_stage(b) as stage) s
    left join lateral (
      select string_agg(p.display_name,', ' order by p.id) filter(where link.role='accepted_by') as names_accepted,
             string_agg(p.display_name,', ' order by p.id) filter(where link.role='priced_by') as names_priced
      from public.loot_buy_transaction_staff link join public.loot_staff_profiles p on p.id=link.staff_id
      where (query<>'' or uses_employee_sort) and link.transaction_id=b.id and link.role in ('accepted_by','priced_by')
    ) st on true
    where b.payment_review=held_only and b.submitted_at<=snapshot
      and (exact_stage is null or s.stage=exact_stage)
      and (not finished_only or s.stage in ('completed','cancelled'))
      and (kind is null or b.buy_type=kind)
      and (date_from is null or b.transaction_date>=date_from)
      and (date_to is null or b.transaction_date<=date_to)
      and (time_from is null or date_trunc('minute',b.submitted_at at time zone zone)::time>=time_from)
      and (time_to is null or date_trunc('minute',b.submitted_at at time zone zone)::time<=time_to)
      and (
        query='' or strpos(lower(c.name),query)>0
        or strpos(lower(coalesce(b.buy_type,'')),query)>0
        or strpos(lower(coalesce(b.notes,'')),query)>0
        or strpos(lower(coalesce(st.names_accepted,b.legacy_accepted_by,'')),query)>0
        or strpos(lower(coalesce(st.names_priced,b.legacy_supervisor,'')),query)>0
        or (digits<>'' and strpos(regexp_replace(coalesce(c.phone,''),'[^0-9]','','g'),digits)>0)
      )
  ), bucket_counts as (
    select bucket,count(*)::integer as total from filtered group by bucket
  ), ordered as (
    select f.*,q.sort,q.page_offset,
      attempt.last_contact_at,attempt.outcome,attempt.staff_label,
      case
        when held_only then -2
        when f.stage='needs_payment' then -1
        when f.stage='needs_pricing' then case
          when extract(epoch from snapshot-f.submitted_at)>settings.severe_days*86400 then 0
          when extract(epoch from snapshot-f.submitted_at)>settings.warning_days*86400 then 1 else 2 end
        when f.stage='in_progress' then case when exists(
          select from public.loot_buy_transaction_staff s where s.transaction_id=f.id and s.role='priced_by' and s.staff_id=staff
        ) then 0 else 1 end
        when f.stage='ready_for_pickup' then case
          when attempt.outcome='no_answer' or (attempt.outcome is null and f.contact_status<>'contacted_awaiting_pickup') then 0
          when extract(epoch from snapshot-attempt.last_contact_at)>settings.follow_up_days*86400 then 1 else 2 end
        else 0
      end as priority
    from filtered f join requested q on q.bucket=f.bucket
    left join lateral (
      select a.contacted_at as last_contact_at,a.outcome,a.staff_label
      from public.loot_buy_contact_attempts a
      where f.stage='ready_for_pickup' and a.buy_transaction_id=f.id
        and a.contacted_at>=coalesce(f.pricing_completed_at,f.submitted_at) and a.contacted_at<=snapshot
      order by a.contacted_at desc,a.sequence desc limit 1
    ) attempt on true
  ), ranked as (
    select o.*,row_number() over(partition by o.bucket order by
      case when o.sort='pickup_ready' then (o.stage='ready_for_pickup')::integer end desc,
      o.priority,
      case when o.sort='value' then o.total_appraised_value end desc,
      case when o.sort='employee' then lower(o.accepted_name) end asc,
      case when o.sort='newest' then o.submitted_at end desc,
      case when o.sort in ('oldest','pickup_ready') then o.submitted_at end asc,
      o.id) as position
    from ordered o
  ), page as materialized (
    select * from ranked where position>page_offset and position<=page_offset+50
  ), hydrated as (
    select p.bucket,p.position,p.id,p.last_contact_at,p.outcome,p.staff_label,s.row
    from page p join lateral (
      select to_jsonb(summary) as row from public.loot_buy_transaction_summary summary where summary.id=p.id limit 1
    ) s on true
  ), grouped as (
    select bucket,jsonb_agg(row order by position) as entries from hydrated group by bucket
  ), types as (
    select distinct b.buy_type from public.loot_buy_transactions b where nullif(b.buy_type,'') is not null
  )
  select jsonb_build_object(
    'asOf',snapshot,'settings',jsonb_build_object('warning_days',settings.warning_days,'severe_days',settings.severe_days,'follow_up_days',settings.follow_up_days),
    'held',(select count(*) from public.loot_buy_transactions where payment_review),
    'types',coalesce((select jsonb_agg(buy_type order by buy_type) from types),'[]'::jsonb),
    'counts',coalesce((select jsonb_object_agg(bucket,total) from bucket_counts),'{}'::jsonb),
    'groups',coalesce((select jsonb_object_agg(bucket,entries) from grouped),'{}'::jsonb),
    'contacts',coalesce((select jsonb_agg(jsonb_build_object('buy_transaction_id',id,'last_contact_at',last_contact_at,
      'outcome',outcome,'staff_label',staff_label)) from hydrated where outcome is not null),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.buy_history_page(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.buy_history_page(jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
