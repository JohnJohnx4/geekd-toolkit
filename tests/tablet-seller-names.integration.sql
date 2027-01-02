begin;
do $$
declare
  actor uuid := (select user_id from public.loot_staff_profiles where is_active and user_id is not null limit 1);
  token uuid := gen_random_uuid();
  returning_token uuid := gen_random_uuid();
  request_id uuid := gen_random_uuid();
  returning_request uuid := gen_random_uuid();
  new_phone text := '2025550191';
  returning_phone text := '2025550192';
  items jsonb;
  invalid_name text;
begin
  select jsonb_build_array(jsonb_build_object('category_id',id,'format','singles')) into strict items
  from public.loot_buy_categories where is_active and is_buying and slug <> 'sealed-product' limit 1;
  insert into public.buy_intake_tablets(paired_by,token,expires_at)
  values(actor,token,now()+interval '1 hour'),(actor,returning_token,now()+interval '1 hour');

  if public.lookup_tablet_seller(token,request_id,new_phone)->>'status' <> 'new' then
    raise exception 'Expected an unused fixture phone';
  end if;
  foreach invalid_name in array array[null,' ',E'Maya\t '] loop
    begin
      perform public.submit_tablet_seller(token,request_id,invalid_name,new_phone,items);
      raise exception 'Accepted an incomplete new customer name';
    exception when raise_exception then
      if sqlerrm <> 'Enter both your first and last name.' then raise; end if;
    end;
  end loop;

  perform public.submit_tablet_seller(token,request_id,'  Maya   O''Neil  ',new_phone,items);
  perform public.submit_tablet_seller(token,request_id,null,new_phone,items);
  if (select customer_name from public.loot_customer_buy_submissions where id=request_id) is distinct from 'Maya O''Neil' then
    raise exception 'New name was not normalized and saved';
  end if;

  insert into public.loot_customers(name,phone) values('Maya',returning_phone);
  if public.lookup_tablet_seller(returning_token,returning_request,returning_phone)->>'status' <> 'existing' then
    raise exception 'Expected returning seller';
  end if;
  perform public.submit_tablet_seller(returning_token,returning_request,null,returning_phone,items);
  if (select customer_name from public.loot_customer_buy_submissions where id=returning_request) is distinct from 'Maya' then
    raise exception 'Existing name should not be changed or rejected';
  end if;
end $$;
rollback;
