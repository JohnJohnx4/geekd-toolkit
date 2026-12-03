create table public.loot_check_entries (
  id uuid primary key default gen_random_uuid(),
  buy_transaction_id uuid not null unique references public.loot_buy_transactions(id) on delete restrict,
  check_number text not null unique check (length(trim(check_number)) > 0),
  payee text not null check (length(trim(payee)) > 0),
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'prepared' check (status in ('prepared', 'collected')),
  prepared_by uuid references auth.users(id) on delete set null default auth.uid(),
  prepared_at timestamptz not null default now(),
  collected_by uuid references auth.users(id) on delete set null,
  collected_at timestamptz
);
alter table public.loot_check_entries enable row level security;
create policy "Authenticated users can read check entries" on public.loot_check_entries
  for select to authenticated using (true);
grant select on public.loot_check_entries to authenticated;

create function public.prepare_loot_buy_check(p_transaction_id uuid, p_check_number text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_buy public.loot_buy_transactions%rowtype;
  v_check public.loot_check_entries%rowtype;
  v_name text;
begin
  if auth.role() is distinct from 'authenticated' then raise exception 'Authentication is required.'; end if;
  if not exists (select 1 from public.loot_staff_profiles where user_id = auth.uid() and is_active) then
    raise exception 'Active employee access is required.';
  end if;
  if nullif(trim(p_check_number), '') is null then raise exception 'Check number is required.'; end if;
  select * into v_buy from public.loot_buy_transactions where id = p_transaction_id for update;
  if not found then raise exception 'Buy was not found.'; end if;
  select * into v_check from public.loot_check_entries where buy_transaction_id = p_transaction_id;
  if found then
    if v_check.check_number = trim(p_check_number) and v_check.amount = v_buy.total_cash_offer then return v_check.id; end if;
    raise exception 'A different check is already associated with this buy.';
  end if;
  if v_buy.contact_status = 'picked_up' or v_buy.customer_decision = 'declined' then
    raise exception 'Completed or declined buys cannot receive a check.';
  end if;
  if exists (select 1 from public.loot_safe_cash_entries where buy_transaction_id = p_transaction_id) then
    raise exception 'Buy already has a linked cash payment.';
  end if;
  select name into v_name from public.loot_customers where id = v_buy.customer_id;
  insert into public.loot_check_entries(buy_transaction_id, check_number, payee, amount)
    values(p_transaction_id, trim(p_check_number), v_name, v_buy.total_cash_offer) returning * into v_check;
  update public.loot_buy_transactions set check_number = trim(p_check_number) where id = p_transaction_id;
  insert into public.loot_activity_events(action, description, customer_id, buy_transaction_id, metadata)
    values('check_prepared', 'Check associated with buy', v_buy.customer_id, p_transaction_id,
      jsonb_build_object('check_entry_id', v_check.id, 'check_number', v_check.check_number, 'amount', v_check.amount));
  return v_check.id;
end;
$$;

alter function public.complete_loot_buy_pickup(uuid, text) rename to complete_loot_cash_buy_pickup;
create function public.complete_loot_buy_pickup(p_transaction_id uuid, p_actor_label text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_buy public.loot_buy_transactions%rowtype;
  v_check public.loot_check_entries%rowtype;
begin
  if auth.role() is distinct from 'authenticated' then raise exception 'Authentication is required.'; end if;
  if not exists (select 1 from public.loot_staff_profiles where user_id = auth.uid() and is_active) then
    raise exception 'Active employee access is required.';
  end if;
  select * into v_buy from public.loot_buy_transactions where id = p_transaction_id for update;
  if not found then raise exception 'Buy was not found.'; end if;
  select * into v_check from public.loot_check_entries where buy_transaction_id = p_transaction_id;
  if not found then
    if nullif(trim(v_buy.check_number), '') is not null then
      raise exception 'Prepare and link the check before completing pickup.';
    end if;
    perform public.complete_loot_cash_buy_pickup(p_transaction_id, p_actor_label);
    return;
  end if;
  if v_buy.customer_decision = 'declined' or v_check.amount <> v_buy.total_cash_offer
    or v_check.check_number is distinct from v_buy.check_number then
    raise exception 'Buy and check do not agree. Reconciliation is required.';
  end if;
  if v_check.status = 'collected' then return; end if;
  update public.loot_check_entries set status = 'collected', collected_at = now(), collected_by = auth.uid()
    where id = v_check.id;
  update public.loot_buy_transactions set contact_status = 'picked_up', customer_decision = 'accepted',
    is_in_progress = false, decision_recorded_at = coalesce(decision_recorded_at, now()) where id = p_transaction_id;
  insert into public.loot_activity_events(action, description, actor_label, customer_id, buy_transaction_id, metadata)
    values('pickup_completed', 'Customer collected check payment', p_actor_label, v_buy.customer_id, p_transaction_id,
      jsonb_build_object('payment_method', 'check', 'check_entry_id', v_check.id, 'amount', v_check.amount));
end;
$$;

create function public.prevent_cash_for_check_buy()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.buy_transaction_id is not null then
    perform 1 from public.loot_buy_transactions where id = new.buy_transaction_id for update;
    if exists (select 1 from public.loot_check_entries where buy_transaction_id = new.buy_transaction_id)
      or exists (select 1 from public.loot_buy_transactions where id = new.buy_transaction_id and nullif(trim(check_number), '') is not null) then
      raise exception 'A check buy cannot have a linked cash payout.';
    end if;
  end if;
  return new;
end;
$$;
create trigger prevent_cash_for_check_buy before insert or update on public.loot_safe_cash_entries
  for each row execute function public.prevent_cash_for_check_buy();

revoke all on function public.complete_loot_cash_buy_pickup(uuid, text) from public, anon, authenticated;
revoke all on function public.complete_loot_buy_pickup(uuid, text) from public, anon;
revoke all on function public.prepare_loot_buy_check(uuid, text) from public, anon;
grant execute on function public.complete_loot_buy_pickup(uuid, text) to authenticated;
grant execute on function public.prepare_loot_buy_check(uuid, text) to authenticated;
notify pgrst, 'reload schema';
