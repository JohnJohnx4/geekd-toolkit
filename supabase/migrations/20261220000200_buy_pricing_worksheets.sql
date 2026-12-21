create table public.loot_buy_pricing_worksheets (
 buy_transaction_id uuid primary key references public.loot_buy_transactions(id) on delete cascade,
 singles jsonb not null default '[]', bulk jsonb not null default '[]',
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now(), updated_by uuid references auth.users(id) on delete set null,
 check(jsonb_typeof(singles)='array' and jsonb_typeof(bulk)='array')
);
alter table public.loot_buy_pricing_worksheets enable row level security;
grant select on public.loot_buy_pricing_worksheets to authenticated;
create policy employee_read_buy_worksheets on public.loot_buy_pricing_worksheets for select to authenticated using(public.employee_can_use_tools());

create function public.buy_worksheet_total(p_lines jsonb) returns numeric
language plpgsql immutable set search_path = public as $$
declare item jsonb; total numeric:=0; quantity numeric; price numeric;
begin
 if p_lines is null or jsonb_typeof(p_lines)<>'array' then raise exception 'Pricing rows must be a list.'; end if;
 if jsonb_array_length(p_lines)>1000 then raise exception 'Use at most 1000 pricing rows per category.'; end if;
 for item in select value from jsonb_array_elements(p_lines) loop
  if jsonb_typeof(item)<>'object' or length(coalesce(item->>'name',''))>200 then raise exception 'Invalid pricing row.'; end if;
  if coalesce(item->>'quantity','') !~ '^[0-9]{1,7}$' or coalesce(item->>'unit_price','') !~ '^[0-9]{1,10}(\.[0-9]{1,4})?$' then raise exception 'Enter whole quantities and nonnegative prices with up to four decimal places.'; end if;
  quantity:=(item->>'quantity')::numeric; price:=(item->>'unit_price')::numeric;
  if quantity<1 or quantity>1000000 then raise exception 'Quantities must be from 1 to 1000000.'; end if;
  total:=total+round(quantity*price,2);
 end loop;
 if total>9999999999.99 then raise exception 'Pricing total is too large.'; end if;
 return total;
end;
$$;
revoke all on function public.buy_worksheet_total(jsonb) from public,anon,authenticated;

create function public.save_loot_buy_workspace(p_values jsonb,p_worksheet jsonb,p_expected_revision integer)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; current_revision integer; single_total numeric; bulk_total numeric;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 select * into b from public.loot_buy_transactions where id=(p_values->>'p_transaction_id')::uuid for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b)<>'in_progress' then raise exception 'Resume pricing before editing the card calculator.'; end if;
 select revision into current_revision from public.loot_buy_pricing_worksheets where buy_transaction_id=b.id;
 if coalesce(current_revision,0) is distinct from p_expected_revision then raise exception 'Another employee saved this calculator. Reopen the buy before saving.'; end if;
 single_total:=public.buy_worksheet_total(p_worksheet->'singles');
 bulk_total:=public.buy_worksheet_total(p_worksheet->'bulk');
 if single_total is distinct from (p_values->>'p_appraised_value')::numeric or bulk_total is distinct from (p_values->>'p_bulk_appraised_value')::numeric then raise exception 'Pricing totals must match the saved calculator.'; end if;
 perform public.update_loot_buy_transaction_with_event(
  b.id,p_values->>'p_customer_name',p_values->>'p_customer_phone',(p_values->>'p_transaction_date')::date,p_values->>'p_buy_type',
  single_total,(p_values->>'p_cash_offer')::numeric,bulk_total,(p_values->>'p_bulk_cash_offer')::numeric,
  p_values->>'p_notes',(p_values->>'p_is_in_progress')::boolean,(p_values->>'p_cash_ready')::boolean,p_values->>'p_contact_status',p_values->>'p_customer_decision',
  p_values->>'p_edit_reason',p_values->>'p_actor_label',p_values->'p_buy_items',coalesce((p_values->>'p_complete_pricing')::boolean,false),p_values->'p_intake_details');
 insert into public.loot_buy_pricing_worksheets(buy_transaction_id,singles,bulk,updated_by)
 values(b.id,p_worksheet->'singles',p_worksheet->'bulk',auth.uid())
 on conflict(buy_transaction_id) do update set singles=excluded.singles,bulk=excluded.bulk,revision=loot_buy_pricing_worksheets.revision+1,updated_at=now(),updated_by=auth.uid();
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_calculator_saved','Singles and bulk pricing calculator saved',b.customer_id,b.id,jsonb_build_object('singles_rows',jsonb_array_length(p_worksheet->'singles'),'bulk_rows',jsonb_array_length(p_worksheet->'bulk'),'singles_market',single_total,'bulk_market',bulk_total));
end;
$$;
revoke all on function public.save_loot_buy_workspace(jsonb,jsonb,integer) from public,anon;
grant execute on function public.save_loot_buy_workspace(jsonb,jsonb,integer) to authenticated;
notify pgrst,'reload schema';
