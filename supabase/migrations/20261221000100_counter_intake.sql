-- The tablet holds a submission-only credential, never an employee session.
create table public.buy_intake_tablets (
  id uuid primary key default gen_random_uuid(),
  paired_by uuid references auth.users(id) on delete cascade not null,
  code text unique,
  token uuid unique,
  expires_at timestamptz not null,
  last_submission_at timestamptz
);
alter table public.buy_intake_tablets enable row level security;
revoke all on public.buy_intake_tablets from public, anon, authenticated;

alter table public.loot_customer_buy_submissions
  add column tablet_id uuid,
  add column buy_items jsonb,
  add column transaction_id uuid unique references public.loot_buy_transactions(id);
create index pending_tablet_intakes on public.loot_customer_buy_submissions(created_at)
  where tablet_id is not null and status='submitted';

-- Existing generic upload policies must not allow forging or editing tablet requests.
create policy tablet_insert_guard on public.loot_customer_buy_submissions as restrictive
  for insert to anon,authenticated with check(tablet_id is null and transaction_id is null);
create policy tablet_update_guard on public.loot_customer_buy_submissions as restrictive
  for update to anon,authenticated using(tablet_id is null) with check(tablet_id is null and transaction_id is null);
create policy tablet_delete_guard on public.loot_customer_buy_submissions as restrictive
  for delete to anon,authenticated using(tablet_id is null);
create policy tablet_read_guard on public.loot_customer_buy_submissions as restrictive
  for select to anon,authenticated using(tablet_id is null or public.employee_can_use_tools());

create function public.issue_buy_tablet_code() returns text language plpgsql security definer set search_path=public as $$
declare pairing text := upper(left(replace(gen_random_uuid()::text,'-',''),10));
begin
  if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access required.'; end if;
  delete from public.buy_intake_tablets where expires_at<=now() or (paired_by=auth.uid() and code is not null);
  insert into public.buy_intake_tablets(paired_by,code,expires_at) values(auth.uid(),pairing,now()+interval '5 minutes');
  return pairing;
end;
$$;

create function public.pair_buy_tablet(p_code text) returns uuid language plpgsql security definer set search_path=public as $$
declare credential uuid;
begin
  update public.buy_intake_tablets set code=null,token=gen_random_uuid(),expires_at=now()+interval '12 hours'
  where code=upper(trim(p_code)) and expires_at>now() returning token into credential;
  if not found then raise exception 'This pairing code is invalid or expired.'; end if;
  return credential;
end;
$$;

create function public.buy_tablet_games(p_token uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not exists(select 1 from public.buy_intake_tablets where token=p_token and expires_at>now()) then
    raise exception 'Pair this tablet again.';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'logo_path',logo_path) order by sort_order,name),'[]')
    from public.loot_buy_categories where is_active and is_buying and slug<>'sealed-product');
end;
$$;

create function public.submit_buy_tablet(p_token uuid,p_id uuid,p_name text,p_phone text,p_items jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare device public.buy_intake_tablets%rowtype; labels text[]; selections jsonb;
begin
  select * into device from public.buy_intake_tablets where token=p_token and expires_at>now() for update;
  if not found then raise exception 'Pair this tablet again.'; end if;
  if exists(select 1 from public.loot_customer_buy_submissions where id=p_id and tablet_id=device.id) then return; end if;
  if device.last_submission_at>now()-interval '5 seconds' then raise exception 'Wait a moment before submitting again.'; end if;
  if coalesce(length(trim(p_name)),0) not between 1 and 100 or coalesce(p_phone,'') !~ '^[0-9]{10}$'
    or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Check the seller details and game selections.';
  end if;
  select array_agg(name||case when format='singles' then ' - Singles' else ' - Sealed Product' end order by sort_order,name,format),
    jsonb_agg(jsonb_build_object('category_id',id,'format',format) order by sort_order,name,format)
  into labels,selections from (
    select distinct c.id,c.name,c.sort_order,i->>'format' as format
    from jsonb_array_elements(p_items) i join public.loot_buy_categories c on c.id::text=i->>'category_id'
    where c.is_active and c.is_buying and c.slug<>'sealed-product' and i->>'format' in ('singles','sealed')
  ) valid;
  if cardinality(labels) is distinct from jsonb_array_length(p_items) then raise exception 'Game choices changed. Refresh and select again.'; end if;
  insert into public.loot_customer_buy_submissions(id,tablet_id,customer_name,phone,buy_items,buy_categories,description)
    values(p_id,device.id,trim(p_name),p_phone,selections,labels,array_to_string(labels,', '));
  update public.buy_intake_tablets set last_submission_at=now() where id=device.id;
end;
$$;

create function public.dismiss_buy_submission(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.employee_can_use_tools() then raise exception 'Employee access required.'; end if;
  update public.loot_customer_buy_submissions set status='canceled'
    where id=p_id and tablet_id is not null and status='submitted';
  if not found then raise exception 'This submission has already been handled.'; end if;
  insert into public.loot_activity_events(action,description,metadata)
    values('buy_submission_dismissed','Tablet submission dismissed',jsonb_build_object('submission_id',p_id));
end;
$$;

alter table public.loot_buy_transactions add column intake_request_id uuid unique;

-- Accept the seller, buy, intake employee and optional immediate assignment atomically.
create function public.accept_counter_buy(p_request_id uuid,p_entry jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare
  receipt uuid; staff uuid; seller uuid; submission public.loot_customer_buy_submissions%rowtype;
  submission_id uuid := (p_entry->>'submission_id')::uuid;
  phone_digits text := p_entry->>'customer_phone'; seller_name text := trim(p_entry->>'customer_name');
  license text := nullif(trim(p_entry->>'customer_id_number'),'');
begin
  if not public.employee_can_use_tools() or p_request_id is null then raise exception 'Employee access and request ID required.'; end if;
  select id into strict staff from public.loot_staff_profiles where user_id=auth.uid() and is_active;
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
  select id into receipt from public.loot_buy_transactions where intake_request_id=p_request_id and created_by=auth.uid();
  if found then return receipt; end if;
  if submission_id is not null then
    select * into submission from public.loot_customer_buy_submissions where id=submission_id and tablet_id is not null for update;
    if not found or submission.status<>'submitted' then raise exception 'This submission has already been handled. Refresh the inbox.'; end if;
    if phone_digits is distinct from submission.phone then raise exception 'Seller phone number changed.'; end if;
  end if;
  if coalesce(phone_digits,'') !~ '^[0-9]{10}$' or coalesce(seller_name,'')='' or
    jsonb_typeof(p_entry->'buy_items') is distinct from 'array' or jsonb_array_length(p_entry->'buy_items')=0 then
    raise exception 'Enter the customer name, phone and game selections.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(phone_digits,1));
  select id into seller from public.loot_customers where phone=phone_digits and lower(trim(name))=lower(seller_name) for update;
  if found then
    if license is not null then update public.loot_customers set government_id_number=license where id=seller and government_id_number is distinct from license; end if;
  elsif exists(select 1 from public.loot_customers where phone=phone_digits) then
    raise exception 'This number belongs to another seller. Verify their record before continuing.';
  else
    insert into public.loot_customers(name,phone,government_id_number) values(seller_name,phone_digits,license) returning id into seller;
  end if;
  insert into public.loot_buy_transactions(intake_request_id,customer_id,transaction_date,buy_type,buy_items,number_of_items,container,notes,intake_completed_at)
    values(p_request_id,seller,(now() at time zone 'America/New_York')::date,p_entry->>'buy_type',p_entry->'buy_items',
      (p_entry->>'number_of_items')::integer,nullif(trim(p_entry->>'container'),''),nullif(trim(p_entry->>'notes'),''),now()) returning id into receipt;
  insert into public.loot_buy_transaction_staff(transaction_id,staff_id,role) values(receipt,staff,'accepted_by');
  if submission_id is not null then
    update public.loot_customer_buy_submissions set transaction_id=receipt,status='accepted' where id=submission_id;
  end if;
  if (p_entry->>'start_now')::boolean then perform public.transition_loot_buy(receipt,'start','','needs_pricing'); end if;
  return receipt;
end;
$$;

create function public.start_next_counter_buy() returns uuid language plpgsql security definer set search_path=public as $$
declare receipt uuid;
begin
  if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access required.'; end if;
  select id into receipt from public.loot_buy_transactions b where public.loot_buy_stage(b)='needs_pricing'
    order by submitted_at,id limit 1 for update skip locked;
  if not found then raise exception 'No unassigned buys remain.'; end if;
  perform public.transition_loot_buy(receipt,'start','','needs_pricing');
  return receipt;
end;
$$;

revoke all on function public.issue_buy_tablet_code(),public.dismiss_buy_submission(uuid),public.accept_counter_buy(uuid,jsonb),
  public.start_next_counter_buy(),public.pair_buy_tablet(text),public.buy_tablet_games(uuid),public.submit_buy_tablet(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.issue_buy_tablet_code(),public.dismiss_buy_submission(uuid),public.accept_counter_buy(uuid,jsonb),
  public.start_next_counter_buy() to authenticated;
grant execute on function public.pair_buy_tablet(text),public.buy_tablet_games(uuid),public.submit_buy_tablet(uuid,uuid,text,text,jsonb) to anon;
notify pgrst,'reload schema';
