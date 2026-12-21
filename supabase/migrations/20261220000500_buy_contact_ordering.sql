alter table public.loot_buy_contact_attempts alter column contacted_at set default clock_timestamp();
alter table public.loot_buy_contact_attempts add column sequence bigint generated always as identity;
create or replace function public.loot_buy_contact_summary()
returns table(buy_transaction_id uuid,last_contact_at timestamptz,outcome text,staff_label text)
language sql stable security invoker set search_path = public as $$
 select distinct on(a.buy_transaction_id) a.buy_transaction_id,a.contacted_at,a.outcome,a.staff_label
 from public.loot_buy_contact_attempts a join public.loot_buy_transactions b on b.id=a.buy_transaction_id
 where a.contacted_at >= coalesce(b.pricing_completed_at,b.submitted_at)
 order by a.buy_transaction_id,a.contacted_at desc,a.sequence desc;
$$;
notify pgrst,'reload schema';
