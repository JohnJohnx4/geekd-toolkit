-- Keep identity resolution on the server. A phone number is not proof of identity.
alter table public.buy_intake_tablets
  add column lookup_at timestamptz,
  add column lookup_request uuid,
  add column lookup_seller uuid;

create index if not exists loot_customers_phone_idx on public.loot_customers(phone);

create function public.lookup_tablet_seller(p_token uuid,p_id uuid,p_phone text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare device public.buy_intake_tablets%rowtype; seller uuid; initials text;
begin
  select * into device from public.buy_intake_tablets where token=p_token and expires_at>now() for update;
  if not found then raise exception 'Pair this tablet again.'; end if;
  if p_id is null or coalesce(p_phone,'') !~ '^[0-9]{10}$' then raise exception 'Enter a 10-digit phone number.'; end if;
  if device.lookup_at>now()-interval '2 seconds' then raise exception 'Please wait a moment and try again.'; end if;
  update public.buy_intake_tablets set lookup_at=now(),lookup_request=null,lookup_seller=null where id=device.id;
  begin
    select id,upper(left(trim(name),1))||'.'||
      case when trim(name) ~ '\s' then ' '||upper(left(regexp_replace(trim(name),'^.*\s+',''),1))||'.' else '' end
      into strict seller,initials from public.loot_customers where phone=p_phone;
  exception
    when no_data_found then seller:=null;
    when too_many_rows then return jsonb_build_object('status','ambiguous');
  end;
  update public.buy_intake_tablets set lookup_request=p_id,lookup_seller=seller where id=device.id;
  return jsonb_build_object('status',case when seller is null then 'new' else 'existing' end,'initials',initials);
end;
$$;

-- Reuse the existing validation, duplicate protection and game selection checks.
revoke execute on function public.submit_buy_tablet(uuid,uuid,text,text,jsonb) from anon;
create function public.submit_tablet_seller(p_token uuid,p_id uuid,p_name text,p_phone text,p_items jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare device public.buy_intake_tablets%rowtype; seller_name text;
begin
  select * into device from public.buy_intake_tablets where token=p_token and expires_at>now() for update;
  if not found then raise exception 'Pair this tablet again.'; end if;
  if exists(select 1 from public.loot_customer_buy_submissions where id=p_id and tablet_id=device.id) then return; end if;
  if p_id is null or device.lookup_request is distinct from p_id then raise exception 'Please check your phone number again.'; end if;
  if device.lookup_seller is not null then
    select name into seller_name from public.loot_customers where id=device.lookup_seller and phone=p_phone;
    if not found then raise exception 'Please check your phone number again.'; end if;
  else
    if exists(select 1 from public.loot_customers where phone=p_phone) then raise exception 'Please check your phone number again.'; end if;
    seller_name:=p_name;
  end if;
  perform public.submit_buy_tablet(p_token,p_id,seller_name,p_phone,p_items);
  update public.buy_intake_tablets set lookup_request=null,lookup_seller=null where id=device.id;
end;
$$;
revoke all on function public.lookup_tablet_seller(uuid,uuid,text), public.submit_tablet_seller(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.lookup_tablet_seller(uuid,uuid,text), public.submit_tablet_seller(uuid,uuid,text,text,jsonb) to anon;
notify pgrst,'reload schema';
