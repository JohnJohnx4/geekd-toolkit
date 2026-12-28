-- Only the paired tablet RPC may create customer requests.
drop policy "Customers can submit buy requests" on public.loot_customer_buy_submissions;
drop policy "Employees can manage buy submissions" on public.loot_customer_buy_submissions;
revoke insert on public.loot_customer_buy_submissions from public, anon, authenticated;
create policy staff_buy_submissions on public.loot_customer_buy_submissions for all to authenticated
  using (public.employee_can_use_tools()) with check (public.employee_can_use_tools());

alter table public.buy_intake_tablets
  add column window_start timestamptz,
  add column lookup_count integer not null default 0;

create function public.has_open_seller_request(p_phone text) returns boolean
language sql stable set search_path=public as $$
  select exists (
    select from public.loot_customer_buy_submissions
    where phone=p_phone and status='submitted'
  ) or exists (
    select from public.loot_customers c join public.loot_buy_transactions b on b.customer_id=c.id
    where c.phone=p_phone and public.loot_buy_stage(b) not in ('completed','cancelled')
  );
$$;
revoke all on function public.has_open_seller_request(text) from public, anon, authenticated;

-- Serialize across devices with the same phone lock as accept_counter_buy.
-- An idempotent retry returns before reaching this trigger.
create function public.guard_seller_request() returns trigger
language plpgsql set search_path=public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.phone,1));
  if public.has_open_seller_request(new.phone) then
    raise exception 'Only one buy request can be open at a time. Please ask staff for help.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_seller_request() from public, anon, authenticated;
create trigger guard_seller_request before insert on public.loot_customer_buy_submissions
  for each row when (new.tablet_id is not null) execute function public.guard_seller_request();

create or replace function public.lookup_tablet_seller(p_token uuid,p_id uuid,p_phone text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare device public.buy_intake_tablets%rowtype; seller uuid; display_name text;
begin
  select * into device from public.buy_intake_tablets where token=p_token and expires_at>now() for update;
  if not found then raise exception 'Pair this tablet again.'; end if;
  if p_id is null or coalesce(p_phone,'') !~ '^[0-9]{10}$' then raise exception 'Enter a 10-digit phone number.'; end if;
  if device.lookup_at>now()-interval '2 seconds' then raise exception 'Please wait a moment and try again.'; end if;
  if device.window_start > now()-interval '5 minutes' and device.lookup_count >= 15 then
    raise exception 'Too many lookups. Please ask staff for help or try again in five minutes.';
  end if;
  update public.buy_intake_tablets set lookup_at=now(),lookup_request=null,lookup_seller=null,
    lookup_count=case when window_start > now()-interval '5 minutes' then lookup_count+1 else 1 end,
    window_start=case when window_start > now()-interval '5 minutes' then window_start else now() end
    where id=device.id;
  if public.has_open_seller_request(p_phone) then
    return jsonb_build_object('status','open');
  end if;
  begin
    select id,substring(name from '\S+')||
      case when name ~ '\S\s+\S' then ' '||upper(left(substring(name from '(\S+)\s*$'),1))||'.' else '' end
      into strict seller,display_name from public.loot_customers where phone=p_phone;
  exception
    when no_data_found then seller:=null;
    when too_many_rows then return jsonb_build_object('status','ambiguous');
  end;
  update public.buy_intake_tablets set lookup_request=p_id,lookup_seller=seller where id=device.id;
  return jsonb_build_object('status',case when seller is null then 'new' else 'existing' end,'display_name',display_name);
end;
$$;
