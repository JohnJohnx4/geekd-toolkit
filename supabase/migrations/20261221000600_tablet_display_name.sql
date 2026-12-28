create or replace function public.lookup_tablet_seller(p_token uuid,p_id uuid,p_phone text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare device public.buy_intake_tablets%rowtype; seller uuid; display_name text;
begin
  select * into device from public.buy_intake_tablets where token=p_token and expires_at>now() for update;
  if not found then raise exception 'Pair this tablet again.'; end if;
  if p_id is null or coalesce(p_phone,'') !~ '^[0-9]{10}$' then raise exception 'Enter a 10-digit phone number.'; end if;
  if device.lookup_at>now()-interval '2 seconds' then raise exception 'Please wait a moment and try again.'; end if;
  update public.buy_intake_tablets set lookup_at=now(),lookup_request=null,lookup_seller=null where id=device.id;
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
