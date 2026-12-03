create function public.complete_loot_buy_payment_plan(
  p_transaction_id uuid, p_cash_amount numeric, p_checks jsonb, p_actor_label text
)
returns void language plpgsql security invoker set search_path = public as $$
declare
  b public.loot_buy_transactions%rowtype;
  item jsonb;
  check_total numeric;
begin
  select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
  if not found then raise exception 'Buy was not found.'; end if;
  if p_cash_amount is null or p_cash_amount < 0 or p_cash_amount <> round(p_cash_amount, 2)
    or jsonb_typeof(p_checks) is distinct from 'array' then
    raise exception 'A valid payment breakdown is required.';
  end if;
  for item in select value from jsonb_array_elements(p_checks) loop
    perform public.prepare_loot_buy_check(b.id, item->>'check_number', (item->>'amount')::numeric);
  end loop;
  select coalesce(sum(amount), 0) into check_total from public.loot_check_entries where buy_transaction_id = b.id;
  if p_cash_amount + check_total <> b.total_cash_offer then
    raise exception 'Cash and checks must equal the agreed payout.';
  end if;
  perform public.complete_loot_buy_pickup(b.id, p_actor_label);
end;
$$;
revoke all on function public.complete_loot_buy_payment_plan(uuid, numeric, jsonb, text) from public, anon;
grant execute on function public.complete_loot_buy_payment_plan(uuid, numeric, jsonb, text) to authenticated;
notify pgrst, 'reload schema';
