create table public.loot_buy_completed_entries (
 request_id uuid primary key,
 buy_transaction_id uuid not null unique references public.loot_buy_transactions(id) on delete cascade,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
alter table public.loot_buy_completed_entries enable row level security;
grant select on public.loot_buy_completed_entries to authenticated;
create policy employee_read_completed_entries on public.loot_buy_completed_entries for select to authenticated using(public.employee_can_use_tools());

create function public.create_completed_loot_buy(p_request_id uuid,p_entry jsonb,p_cash_amount numeric,p_checks jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare c public.loot_customers%rowtype; b public.loot_buy_transactions%rowtype; receipt public.loot_buy_completed_entries%rowtype;
 phone_digits text; employee uuid; employee_name text; market numeric; offer numeric; check_total numeric;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 if p_request_id is null then raise exception 'An entry request ID is required.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into receipt from public.loot_buy_completed_entries where request_id=p_request_id;
 if found then
  if receipt.created_by is distinct from auth.uid() then raise exception 'This request belongs to another employee.'; end if;
  return receipt.buy_transaction_id;
 end if;
 phone_digits:=regexp_replace(coalesce(p_entry->>'customer_phone',''),'\D','','g');
 if length(phone_digits)<>10 or nullif(trim(p_entry->>'customer_name'),'') is null then raise exception 'Customer name and a 10-digit phone number are required.'; end if;
 if coalesce((p_entry->>'confirmed')::boolean,false) is not true then raise exception 'Confirm the customer was contacted, received payment, and the store retained the cards.'; end if;
 if (p_entry->>'transaction_date')::date>current_date then raise exception 'A completed buy cannot have a future transaction date.'; end if;
 if jsonb_typeof(p_entry->'buy_items') is distinct from 'array' or jsonb_array_length(p_entry->'buy_items')=0 then raise exception 'Select at least one buy type.'; end if;
 market:=coalesce((p_entry->>'appraised_value')::numeric,0)+coalesce((p_entry->>'bulk_appraised_value')::numeric,0);
 offer:=coalesce((p_entry->>'cash_offer')::numeric,0)+coalesce((p_entry->>'bulk_cash_offer')::numeric,0);
 if market<=0 or offer<=0 then raise exception 'Market value and payout totals must be positive.'; end if;
 if p_cash_amount is null or p_cash_amount<0 or jsonb_typeof(p_checks) is distinct from 'array' then raise exception 'Enter a valid cash/check breakdown.'; end if;
 select coalesce(sum((value->>'amount')::numeric),0) into check_total from jsonb_array_elements(p_checks);
 if p_cash_amount+check_total<>offer then raise exception 'Cash and checks must equal the final offer.'; end if;
 if offer>(select threshold from public.employee_approval_rules where action='buy_payout') and not public.has_employee_permission('high_value_approval') then
  raise exception 'An authorized high-value approver must submit this completed entry. No buy or payment was saved.';
 end if;
 if (select count(*) from public.loot_customers where regexp_replace(coalesce(phone,''),'\D','','g')=phone_digits)>1 then raise exception 'Multiple customers share this phone number. Resolve their profiles before recording a completed buy.'; end if;
 select * into c from public.loot_customers where regexp_replace(coalesce(phone,''),'\D','','g')=phone_digits for update;
 if not found then
  insert into public.loot_customers(name,phone,government_id_number) values(trim(p_entry->>'customer_name'),phone_digits,nullif(trim(p_entry->>'customer_id_number'),'')) returning * into c;
 else
  update public.loot_customers set name=trim(p_entry->>'customer_name'),government_id_number=coalesce(nullif(trim(p_entry->>'customer_id_number'),''),government_id_number),updated_at=now() where id=c.id;
 end if;
 select id,display_name into employee,employee_name from public.loot_staff_profiles where user_id=auth.uid() and is_active;
 insert into public.loot_buy_transactions(customer_id,transaction_date,buy_type,buy_items,container,notes,intake_completed_at)
 values(c.id,coalesce((p_entry->>'transaction_date')::date,current_date),trim(p_entry->>'buy_type'),p_entry->'buy_items',nullif(trim(p_entry->>'container'),''),nullif(trim(p_entry->>'notes'),''),now()) returning * into b;
 insert into public.loot_buy_transaction_staff(transaction_id,staff_id,role,sort_order) values(b.id,employee,'accepted_by',0) on conflict do nothing;
 perform public.transition_loot_buy(b.id,'start','','needs_pricing');
 perform public.update_loot_buy_transaction_with_event(b.id,trim(p_entry->>'customer_name'),phone_digits,b.transaction_date,b.buy_type,
 coalesce((p_entry->>'appraised_value')::numeric,0),coalesce((p_entry->>'cash_offer')::numeric,0),coalesce((p_entry->>'bulk_appraised_value')::numeric,0),coalesce((p_entry->>'bulk_cash_offer')::numeric,0),b.notes,
 false,false,'not_contacted',null,'On-the-spot completed entry',employee_name,p_entry->'buy_items',true);
 if offer>(select threshold from public.employee_approval_rules where action='buy_payout') then perform public.authorize_loot_buy(b.id); end if;
 perform public.prepare_loot_buy_payment_plan(b.id,p_cash_amount,p_checks,employee_name);
 perform public.record_loot_buy_contact(b.id,'answered');
 perform public.complete_loot_buy_pickup(b.id,employee_name);
 insert into public.loot_buy_completed_entries(request_id,buy_transaction_id,created_by) values(p_request_id,b.id,auth.uid());
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('completed_buy_entered','Previously processed buy recorded as contacted and paid',c.id,b.id,jsonb_build_object('source','on_the_spot','request_id',p_request_id,'cash_amount',p_cash_amount,'check_total',check_total));
 return b.id;
end;
$$;
revoke all on function public.create_completed_loot_buy(uuid,jsonb,numeric,jsonb) from public,anon;
grant execute on function public.create_completed_loot_buy(uuid,jsonb,numeric,jsonb) to authenticated;
notify pgrst,'reload schema';
