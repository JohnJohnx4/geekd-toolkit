-- Historical receipts are never a new cash movement. Do not let a historical
-- receipt be reopened into a second live payment without a reconciliation.
alter table public.loot_buy_transactions add column historical_receipt boolean not null default false;
create function public.guard_imported_receipt() returns trigger language plpgsql set search_path=public as $$
begin
 if new.historical_receipt and current_user not in ('postgres','supabase_admin') then raise exception 'Import access required.';end if;
 if tg_op='UPDATE' and old.historical_receipt and (not new.historical_receipt or new.customer_decision is distinct from old.customer_decision
   or new.is_in_progress or new.cash_offer<>old.cash_offer or new.bulk_cash_offer<>old.bulk_cash_offer) then
   raise exception 'Historical receipts cannot be reopened for payment.';
 end if;
 return new;
end $$;
create trigger historical_receipt_guard before insert or update on public.loot_buy_transactions for each row execute function public.guard_imported_receipt();

create function public.import_buy_receipts(p_rows jsonb) returns integer language plpgsql security definer set search_path=public as $$
declare r jsonb; n integer:=0; seller text; phone_digits text; person uuid; paid numeric; market numeric;
 sale_day date; stamp timestamptz; items jsonb; label text;
begin
 if not exists(select from public.loot_staff_profiles where is_active and user_id=auth.uid() and role='super_admin') then
   raise exception 'Only a super admin can import receipts.';
 end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then raise exception 'Choose 1 to 500 receipts.';end if;
 perform pg_advisory_xact_lock(194621,99);
 for r in select value from jsonb_array_elements(p_rows) loop
  n:=n+1;
  seller:=trim(r->>'customer');phone_digits:=r->>'phone';sale_day:=(r->>'date')::date;
  paid:=(r->>'paid')::numeric;market:=(r->>'market')::numeric;label:=trim(r->>'type');
  if nullif(seller,'') is null or coalesce(phone_digits,'')!~'^[0-9]{10}$' or sale_day is null or not isfinite(sale_day)
    or sale_day>=(now() at time zone 'America/New_York')::date or paid is null or market is null or paid<=0 or market<=0
    or paid<>round(paid,2) or market<>round(market,2) or paid>=(select threshold from public.employee_approval_rules where action='buy_payout')
    or market>=(select threshold from public.employee_approval_rules where action='buy_card') then
    raise exception 'Receipt %: check name, phone, past date and prices. Threshold reviews require manual reconciliation.',n;
  end if;
  items:=public.legacy_buy_items(label);
  if items='[]' or items @> '[{"format":"unspecified"}]' then raise exception 'Receipt %: specify an active game and Singles or Sealed Product.',n;end if;
  select id into person from public.loot_customers where customer_lookup=lower(seller)||'|'||phone_digits;
  if exists(select from public.loot_buy_transactions b join public.loot_customers c on c.id=b.customer_id
     where c.phone=phone_digits and b.transaction_date=sale_day and b.total_cash_offer=paid and b.total_appraised_value=market) then
    raise exception 'Receipt % may be a duplicate. No rows imported.',n;
  end if;
  if person is null then insert into public.loot_customers(name,phone) values(seller,phone_digits) returning id into person;end if;
  stamp:=(sale_day+time '12:00') at time zone 'America/New_York';
  insert into public.loot_buy_transactions(customer_id,transaction_date,submitted_at,buy_type,buy_items,appraised_value,cash_offer,
    customer_decision,contact_status,decision_recorded_at,pricing_completed_at,intake_completed_at,historical_receipt,
    legacy_accepted_by,legacy_supervisor,notes,created_by)
  values(person,sale_day,stamp,label,items,market,paid,'accepted','picked_up',stamp,stamp,stamp,true,
    nullif(trim(r->>'employee'),''),nullif(trim(r->>'supervisor'),''),'Historical CSV receipt. Time not recorded. No safe withdrawal.',auth.uid());
 end loop;
 return n;
end $$;
revoke all on function public.import_buy_receipts(jsonb) from public,anon;
grant execute on function public.import_buy_receipts(jsonb) to authenticated;
notify pgrst,'reload schema';
