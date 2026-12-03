alter table public.loot_check_entries drop constraint loot_check_entries_buy_transaction_id_key;
create index loot_check_entries_buy_idx on public.loot_check_entries(buy_transaction_id);
drop trigger prevent_cash_for_check_buy on public.loot_safe_cash_entries;
drop function public.prevent_cash_for_check_buy();

create function public.prepare_loot_buy_check(p_transaction_id uuid, p_check_number text, p_amount numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  b public.loot_buy_transactions%rowtype;
  c public.loot_check_entries%rowtype;
  allocated numeric;
  payee_name text;
begin
  if auth.role() is distinct from 'authenticated' or not exists
    (select 1 from public.loot_staff_profiles where user_id = auth.uid() and is_active) then
    raise exception 'Active employee access is required.';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2)
    or nullif(trim(p_check_number), '') is null then
    raise exception 'A check number and positive amount in cents are required.';
  end if;
  select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
  if not found then raise exception 'Buy was not found.'; end if;
  select * into c from public.loot_check_entries where check_number = trim(p_check_number);
  if found then
    if c.buy_transaction_id = b.id and c.amount = p_amount then return c.id; end if;
    raise exception 'Check number is already in use.';
  end if;
  if b.contact_status = 'picked_up' or b.customer_decision = 'declined' then
    raise exception 'Completed or declined buys cannot receive a check.';
  end if;
  select coalesce(sum(amount), 0) into allocated from public.loot_check_entries where buy_transaction_id = b.id;
  allocated := allocated + coalesce((select amount from public.loot_safe_cash_entries where buy_transaction_id = b.id), 0);
  if allocated + p_amount > b.total_cash_offer then raise exception 'Payments exceed the agreed payout.'; end if;
  select name into payee_name from public.loot_customers where id = b.customer_id;
  insert into public.loot_check_entries(buy_transaction_id, check_number, payee, amount)
    values(b.id, trim(p_check_number), payee_name, p_amount) returning * into c;
  update public.loot_buy_transactions set check_number = coalesce(check_number, c.check_number) where id = b.id;
  insert into public.loot_activity_events(action, description, customer_id, buy_transaction_id, metadata)
    values('check_prepared', 'Check associated with buy', b.customer_id, b.id,
      jsonb_build_object('check_entry_id', c.id, 'amount', c.amount));
  return c.id;
end;
$$;

-- Retain full-check callers; split payments supply an explicit check amount.
create or replace function public.prepare_loot_buy_check(p_transaction_id uuid, p_check_number text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare amount numeric;
begin
  select total_cash_offer into amount from public.loot_buy_transactions where id = p_transaction_id;
  return public.prepare_loot_buy_check(p_transaction_id, p_check_number, amount);
end;
$$;

create or replace function public.complete_loot_buy_pickup(p_transaction_id uuid, p_actor_label text)
returns void language plpgsql security definer set search_path = public as $$
declare
  b public.loot_buy_transactions%rowtype;
  cash public.loot_safe_cash_entries%rowtype;
  check_total numeric;
  cash_total numeric;
begin
  if auth.role() is distinct from 'authenticated' or not exists
    (select 1 from public.loot_staff_profiles where user_id = auth.uid() and is_active) then
    raise exception 'Active employee access is required.';
  end if;
  select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
  if not found then raise exception 'Buy was not found.'; end if;
  if b.customer_decision = 'declined' or b.total_cash_offer <= 0 then raise exception 'Buy cannot be paid out.'; end if;
  select coalesce(sum(amount), 0) into check_total from public.loot_check_entries where buy_transaction_id = b.id;
  if check_total = 0 and nullif(trim(b.check_number), '') is not null then
    raise exception 'Prepare the check before completing pickup.';
  end if;
  cash_total := b.total_cash_offer - check_total;
  if cash_total < 0 then raise exception 'Checks exceed the agreed payout.'; end if;
  select * into cash from public.loot_safe_cash_entries where buy_transaction_id = b.id;
  if found and (cash.direction <> 'out' or cash.amount <> cash_total) then
    raise exception 'Linked cash does not match the remaining payout.';
  end if;
  if b.contact_status = 'picked_up' then
    if cash_total > 0 and cash.id is null then raise exception 'Completed buy is missing its cash entry.'; end if;
    return;
  end if;
  if cash_total > 0 and cash.id is null then
    insert into public.loot_safe_cash_entries(staff_label, direction, amount, reason, notes, buy_transaction_id)
      values(p_actor_label, 'out', cash_total, 'Buy', 'Cash portion of customer payout', b.id) returning * into cash;
  end if;
  update public.loot_check_entries set status = 'collected', collected_at = now(), collected_by = auth.uid()
    where buy_transaction_id = b.id and status = 'prepared';
  update public.loot_buy_transactions set contact_status = 'picked_up', customer_decision = 'accepted',
    cash_ready = cash_total > 0, is_in_progress = false, decision_recorded_at = coalesce(decision_recorded_at, now()) where id = b.id;
  insert into public.loot_activity_events(action, description, actor_label, customer_id, buy_transaction_id, metadata)
    values('pickup_completed', 'Customer collected payment', p_actor_label, b.customer_id, b.id,
      jsonb_build_object('cash_entry_id', cash.id, 'cash_amount', cash_total, 'check_amount', check_total,
        'check_entry_ids', (select jsonb_agg(id) from public.loot_check_entries where buy_transaction_id = b.id)));
end;
$$;

revoke all on function public.prepare_loot_buy_check(uuid, text, numeric) from public, anon;
grant execute on function public.prepare_loot_buy_check(uuid, text, numeric) to authenticated;
notify pgrst, 'reload schema';
