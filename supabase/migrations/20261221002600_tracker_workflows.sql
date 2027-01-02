-- Explicitly distinguish a supervisor PASS from a customer's decision.
alter table public.loot_buy_transactions
  add column passed_on boolean not null default false,
  add column legacy_accepted_by text,
  add column legacy_supervisor text;
create or replace view public.loot_buy_transaction_summary with (security_invoker = true) as
select tx.id,tx.transaction_date,tx.submitted_at,tx.buy_type,
 tx.appraised_value,tx.cash_offer,tx.bulk_appraised_value,tx.bulk_cash_offer,
 tx.total_appraised_value,tx.total_cash_offer,tx.payout_percentage,tx.store_margin,
 tx.check_number,tx.notes,tx.priced_card_count,tx.pricing_notes,
 tx.is_in_progress,tx.cash_ready,tx.contact_status,tx.customer_decision,
 tx.intake_completed_at,tx.pricing_completed_at,tx.decision_recorded_at,
 c.id as customer_id,c.name as customer_name,c.phone as customer_phone,c.government_id_number as customer_id_number,
 coalesce(array_agg(distinct accepted.staff_id) filter(where accepted.staff_id is not null),array[]::uuid[]) as accepted_by_staff_ids,
 coalesce(array_agg(distinct priced.staff_id) filter(where priced.staff_id is not null),array[]::uuid[]) as priced_by_staff_ids,
 coalesce(array_agg(distinct purchaser.staff_id) filter(where purchaser.staff_id is not null),array[]::uuid[]) as purchaser_staff_ids,
 coalesce(array_agg(distinct photos.public_url) filter(where photos.public_url is not null),array[]::text[]) as photo_urls,
 tx.buy_items,tx.number_of_items,tx.container,tx.card_review_note,tx.updated_at,tx.bulk_lots,tx.highest_card_price,tx.manager_checked_by,tx.passed_on,tx.legacy_accepted_by,tx.legacy_supervisor
from public.loot_buy_transactions tx
join public.loot_customers c on c.id=tx.customer_id
left join public.loot_buy_transaction_staff accepted on accepted.transaction_id=tx.id and accepted.role='accepted_by'
left join public.loot_buy_transaction_staff priced on priced.transaction_id=tx.id and priced.role='priced_by'
left join public.loot_buy_transaction_staff purchaser on purchaser.transaction_id=tx.id and purchaser.role='purchaser'
left join public.loot_buy_transaction_photos tx_photos on tx_photos.transaction_id=tx.id
left join public.loot_photos photos on photos.id=tx_photos.photo_id group by tx.id,c.id;

create or replace view public.loot_customer_summary with (security_invoker=true) as
select c.id,c.name,c.phone,c.government_id_number,c.notes,c.created_at,c.updated_at,
 count(t.id)::integer buy_count,
 (count(t.id) filter(where t.customer_decision is null and t.contact_status<>'picked_up'))::integer open_buy_count,
 max(t.transaction_date) latest_buy_date,
 coalesce(sum(t.total_cash_offer) filter(where t.customer_decision='accepted' and not t.passed_on),0) total_paid,
 coalesce(sum(t.total_appraised_value) filter(where t.customer_decision='accepted' and not t.passed_on),0) total_value
from public.loot_customers c left join public.loot_buy_transactions t on t.customer_id=c.id group by c.id;

create function public.guard_buy_pass() returns trigger language plpgsql set search_path=public as $$
begin
 if current_user not in ('postgres','supabase_admin') and
 (new.passed_on or (tg_op='UPDATE' and old.passed_on) or
  (tg_op='INSERT' and (new.legacy_accepted_by is not null or new.legacy_supervisor is not null)) or
  (tg_op='UPDATE' and (new.legacy_accepted_by,new.legacy_supervisor) is distinct from (old.legacy_accepted_by,old.legacy_supervisor))) then
   raise exception 'Use the supervisor workflow.';
 end if;
 if new.is_in_progress and tg_op='UPDATE' and old.passed_on then new.passed_on:=false; end if;
 if new.passed_on and new.cash_offer+new.bulk_cash_offer>0 then raise exception 'Cannot pay a passed buy.'; end if;
 return new;
end $$;
create trigger guard_buy_pass before insert or update on public.loot_buy_transactions for each row execute function public.guard_buy_pass();

create function public.pass_loot_buy(p_id uuid,p_return boolean) returns void
language plpgsql security definer set search_path=public as $$
declare b public.loot_buy_transactions;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Supervisor access required.'; end if;
 select * into strict b from public.loot_buy_transactions where id=p_id for update;
 if b.total_cash_offer<>0 or public.buy_cash_prepared(p_id)<>0 or public.buy_checks_prepared(p_id)<>0 or b.payment_reconciliation_required then
   raise exception 'Reconcile the payment and clear the offer before passing.';
 end if;
 if p_return and b.passed_on and public.loot_buy_stage(b)='ready_for_pickup' and b.contact_status='contacted_awaiting_pickup' then
   perform public.transition_loot_buy(p_id,'cancel','Passed on buy - no purchase','ready_for_pickup');
   perform public.transition_loot_buy(p_id,'cards_returned','Returned to seller','cancelled');
 elsif p_return=false and public.loot_buy_stage(b)='in_progress' and b.total_appraised_value=0 then
   update public.loot_buy_transactions set passed_on=true,pricing_completed_at=now(),cash_ready=true,is_in_progress=false where id=p_id;
   insert into public.loot_activity_events(action,description,buy_transaction_id,customer_id)
     values('buy_passed','Supervisor passed on buy. Return cards to seller.',p_id,b.customer_id);
 else raise exception 'Start pricing with no value or offer to pass. Contact the seller before returning cards.'; end if;
end $$;
revoke all on function public.pass_loot_buy(uuid,boolean) from public,anon;
grant execute on function public.pass_loot_buy(uuid,boolean) to authenticated;

create table public.loot_consignments(
 id uuid primary key default gen_random_uuid(),employee_name text not null check(trim(employee_name)<>''),
 tcg text not null,card_name text not null check(trim(card_name)<>''),card_description text,
 approved_by text not null check(trim(approved_by)<>''),date_consigned date not null,
 asking_price numeric(12,2) not null check(asking_price>0 and asking_price<'NaN'),
 employee_percent numeric(5,2) not null default 70 check(employee_percent between 0 and 100),
 status text not null default 'consigned' check(status in ('consigned','sold','returned')),
 sold_price numeric(12,2),sold_date date,square_fee numeric(12,2),payout_amount numeric(12,2),store_amount numeric(12,2),
 payout_status text not null default 'pending' check(payout_status in ('pending','paid')),payout_date date,
 payout_method text check(payout_method in ('cash','check')),check_number text,notes text,
 created_at timestamptz not null default now(),created_by uuid default auth.uid() references auth.users on delete set null
);
create table public.loot_employee_trades(
 id uuid primary key default gen_random_uuid(),transaction_date date not null,
 employee_name text not null check(trim(employee_name)<>''),priced_by text not null check(trim(priced_by)<>''),
 approved_by text not null check(trim(approved_by)<>''),received_description text not null check(trim(received_description)<>''),
 given_description text not null check(trim(given_description)<>''),received_value numeric(12,2) not null check(received_value>0),
 given_value numeric(12,2) not null check(given_value>0),
 value_difference numeric generated always as (received_value-given_value) stored,
 check(abs(received_value-given_value)<=5),notes text,created_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users on delete set null
);
create table public.loot_singles_adjustments(
 id uuid primary key default gen_random_uuid(),transaction_date date not null,label text not null check(trim(label)<>''),
 entry_type text not null check(entry_type in ('purchase','sale')),amount numeric(12,2) not null check(amount>0 and amount<'NaN'),
 source text generated always as (case when entry_type='sale' then 'square_report' else 'manual' end) stored,
 notes text,created_at timestamptz not null default now(),created_by uuid default auth.uid() references auth.users on delete set null
);

create function public.tracker_manager() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select from public.loot_staff_profiles where user_id=auth.uid() and is_active and role in ('manager','super_admin'))
$$;
revoke all on function public.tracker_manager() from public,anon;
grant execute on function public.tracker_manager() to authenticated;
do $$
declare t text;
begin
 foreach t in array array['loot_consignments','loot_employee_trades','loot_singles_adjustments'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy staff_read on public.%I for select to authenticated using(public.employee_can_use_tools())',t);
  execute format('create trigger app_record_audit after insert or update or delete on public.%I for each row execute function public.audit_app_record_change()',t);
 end loop;
end $$;
grant insert(id,employee_name,tcg,card_name,card_description,approved_by,date_consigned,asking_price,employee_percent,notes) on public.loot_consignments to authenticated;
grant delete on public.loot_consignments to authenticated;
create policy manager_intake on public.loot_consignments for insert to authenticated with check(public.tracker_manager());
create policy admin_delete on public.loot_consignments for delete to authenticated using(
 exists(select from public.loot_staff_profiles where user_id=auth.uid() and is_active and role='super_admin'));
grant insert(id,transaction_date,employee_name,priced_by,approved_by,received_description,given_description,received_value,given_value,notes) on public.loot_employee_trades to authenticated;
create policy staff_trade on public.loot_employee_trades for insert to authenticated with check(public.employee_can_use_tools());
grant insert(id,transaction_date,label,entry_type,amount,notes) on public.loot_singles_adjustments to authenticated;
create policy manager_adjust on public.loot_singles_adjustments for insert to authenticated with check(public.tracker_manager());

-- The database calculates and locks every card in a payout together.
create function public.process_consignment(p_action text,p_cards jsonb,p_date date,p_method text default null,
 p_check text default null,p_fee numeric default 0) returns void language plpgsql security definer set search_path=public as $$
declare c public.loot_consignments; item jsonb; price numeric; pct numeric; fee numeric; payout numeric; seller text;
begin
 if not public.tracker_manager() then raise exception 'Manager access required.'; end if;
 if p_date is null or p_date>(now() at time zone 'America/New_York')::date or jsonb_typeof(p_cards) is distinct from 'array'
  or jsonb_array_length(p_cards)=0 or p_fee is null or p_fee not between 0 and 100 then raise exception 'Check the date, cards and fee.'; end if;
 for item in select value from jsonb_array_elements(p_cards) order by value->>'id' loop
  select * into strict c from public.loot_consignments where id=(item->>'id')::uuid for update;
  if seller is not null and seller<>c.employee_name then raise exception 'Pay one employee at a time.'; end if;
  seller:=c.employee_name;
  if p_date<c.date_consigned then raise exception 'Date precedes consignment.'; end if;
  if p_action='return' and c.status='consigned' then
    update public.loot_consignments set status='returned' where id=c.id;
  elsif p_action='sell' and c.status='consigned' or p_action='pay' and c.status='sold' and c.payout_status='pending' then
    pct:=round((item->>'percent')::numeric,2);
    price:=case when p_action='sell' then round((item->>'price')::numeric,2) else c.sold_price end;
    if price is null or price not between 0.01 and 9999999999.99 or pct is null or pct not between 0 and 100 then raise exception 'Check sale price and split.'; end if;
    fee:=case when p_action='pay' then round(price*p_fee/100,2) else 0 end;
    payout:=round((price-fee)*pct/100,2);
    if p_action='sell' then
      update public.loot_consignments set status='sold',sold_price=price,sold_date=p_date,employee_percent=pct,
        payout_amount=payout,store_amount=price-payout where id=c.id;
    else
      if p_date<c.sold_date or p_method is null or p_method not in ('cash','check') or
       (p_method='check' and nullif(trim(p_check),'') is null) then raise exception 'Check payout date, method and check number.'; end if;
      update public.loot_consignments set employee_percent=pct,square_fee=fee,payout_amount=payout,store_amount=price-fee-payout,
        payout_status='paid',payout_method=p_method,payout_date=p_date,check_number=case when p_method='check' then trim(p_check) end where id=c.id;
    end if;
  else raise exception 'Card status changed. Refresh before continuing.'; end if;
 end loop;
end $$;
revoke all on function public.process_consignment(text,jsonb,date,text,text,numeric) from public,anon;
grant execute on function public.process_consignment(text,jsonb,date,text,text,numeric) to authenticated;
notify pgrst,'reload schema';
