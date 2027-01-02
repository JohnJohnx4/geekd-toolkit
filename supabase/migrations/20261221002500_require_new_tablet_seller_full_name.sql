create or replace function public.submit_tablet_seller(p_token uuid,p_id uuid,p_name text,p_phone text,p_items jsonb)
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
    seller_name:=trim(regexp_replace(coalesce(p_name,''),'[[:space:]]+',' ','g'));
    if strpos(seller_name,' ')=0 then raise exception 'Enter both your first and last name.'; end if;
  end if;
  perform public.submit_buy_tablet(p_token,p_id,seller_name,p_phone,p_items);
  update public.buy_intake_tablets set lookup_request=null,lookup_seller=null where id=device.id;
end;
$$;
notify pgrst,'reload schema';
