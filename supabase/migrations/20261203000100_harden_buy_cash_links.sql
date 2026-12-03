-- Serialize pickup and manual linking against the same buy row.
create or replace function public.link_loot_buy_cash_entry(
  p_transaction_id uuid,
  p_cash_entry_id uuid
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_buy public.loot_buy_transactions%rowtype;
  v_cash public.loot_safe_cash_entries%rowtype;
begin
  if auth.role() is distinct from 'authenticated' then
    raise exception 'Authentication is required.';
  end if;
  select * into v_buy from public.loot_buy_transactions
    where id = p_transaction_id for update;
  if not found then raise exception 'Buy was not found.'; end if;
  select * into v_cash from public.loot_safe_cash_entries
    where id = p_cash_entry_id for update;
  if not found then raise exception 'Cash entry was not found.'; end if;
  if v_cash.buy_transaction_id = p_transaction_id then return; end if;
  if v_cash.buy_transaction_id is not null then
    raise exception 'Cash entry is already linked to another buy.';
  end if;
  if v_cash.direction <> 'out' or
     v_cash.amount <> coalesce(v_buy.cash_offer, 0) + coalesce(v_buy.bulk_cash_offer, 0) then
    raise exception 'Cash entry must be an outgoing payment matching the buy payout.';
  end if;
  update public.loot_safe_cash_entries set buy_transaction_id = p_transaction_id
    where id = p_cash_entry_id;
  insert into public.loot_activity_events
    (action, description, customer_id, buy_transaction_id, metadata)
  values ('cash_entry_linked', 'Existing cash entry linked to buy', v_buy.customer_id,
    p_transaction_id, jsonb_build_object('cash_entry_id', p_cash_entry_id, 'amount', v_cash.amount));
end;
$$;

create or replace function public.complete_loot_buy_pickup(p_transaction_id uuid, p_actor_label text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_buy public.loot_buy_transactions%rowtype;
  v_cash public.loot_safe_cash_entries%rowtype;
  v_amount numeric(12,2);
begin
  if auth.role() is distinct from 'authenticated' then
    raise exception 'Authentication is required to complete buy pickups.';
  end if;
  select * into v_buy from public.loot_buy_transactions
    where id = p_transaction_id for update;
  if not found then raise exception 'Buy was not found.'; end if;
  if v_buy.customer_decision = 'declined' then
    raise exception 'A declined buy cannot be paid out.';
  end if;
  v_amount := coalesce(v_buy.cash_offer, 0) + coalesce(v_buy.bulk_cash_offer, 0);
  if v_amount <= 0 then raise exception 'Buy must have a positive payout.'; end if;
  select * into v_cash from public.loot_safe_cash_entries where buy_transaction_id = p_transaction_id;
  if found then
    if v_cash.direction <> 'out' or v_cash.amount <> v_amount then
      raise exception 'Linked cash entry does not match the payout. Reconciliation is required.';
    end if;
    if v_buy.contact_status = 'picked_up' and v_buy.customer_decision = 'accepted' then return; end if;
  else
    insert into public.loot_safe_cash_entries
      (staff_label, direction, amount, reason, notes, buy_transaction_id)
    values (nullif(trim(p_actor_label), ''), 'out', v_amount, 'Buy',
      'Customer buy payout', p_transaction_id) returning * into v_cash;
  end if;
  update public.loot_buy_transactions set cash_ready = true, contact_status = 'picked_up',
    customer_decision = 'accepted', is_in_progress = false,
    decision_recorded_at = coalesce(decision_recorded_at, now()), updated_at = now()
    where id = p_transaction_id;
  insert into public.loot_activity_events
    (action, description, actor_label, customer_id, buy_transaction_id, metadata)
  values ('pickup_completed', 'Customer payment collected', nullif(trim(p_actor_label), ''),
    v_buy.customer_id, p_transaction_id,
    jsonb_build_object('cash_entry_id', v_cash.id, 'cash_log_amount', v_amount, 'cash_log_direction', 'out'));
end;
$$;

-- Linked payouts are evidence of payment; corrections need a separate reconciliation workflow.
create or replace function public.protect_loot_linked_cash_entry()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.buy_transaction_id is not null then
    if tg_op = 'DELETE' then raise exception 'Linked buy payouts cannot be deleted.'; end if;
    if new.buy_transaction_id is distinct from old.buy_transaction_id
      or new.amount is distinct from old.amount or new.direction is distinct from old.direction then
      raise exception 'Linked payout amount, direction and buy cannot be changed.';
    end if;
  end if;
  return new;
end;
$$;
create trigger protect_loot_linked_cash_entry
before update or delete on public.loot_safe_cash_entries
for each row execute function public.protect_loot_linked_cash_entry();

revoke all on function public.link_loot_buy_cash_entry(uuid, uuid) from public, anon;
grant execute on function public.link_loot_buy_cash_entry(uuid, uuid) to authenticated;
revoke all on function public.complete_loot_buy_pickup(uuid, text) from public, anon;
grant execute on function public.complete_loot_buy_pickup(uuid, text) to authenticated;
notify pgrst, 'reload schema';
