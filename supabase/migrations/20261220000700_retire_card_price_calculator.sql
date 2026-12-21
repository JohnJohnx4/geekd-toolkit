-- Retain historical worksheet rows and audit records, but return pricing to
-- manually entered totals. Do not change any existing values or payment guards.
drop trigger if exists guard_buy_calculator_totals on public.loot_buy_transactions;
revoke all on function public.save_loot_buy_workspace(jsonb,jsonb,integer) from public,anon,authenticated;
notify pgrst,'reload schema';
