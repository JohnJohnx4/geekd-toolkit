create table public.loot_customer_accounts (
  customer_id uuid primary key references public.loot_customers(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  linked_by uuid references auth.users(id),
  linked_at timestamptz not null default now()
);
create index loot_customer_accounts_user_idx on public.loot_customer_accounts(user_id);
alter table public.loot_customer_accounts enable row level security;
create policy own_customer_links on public.loot_customer_accounts for select to authenticated
 using(user_id = auth.uid() or public.employee_can_use_tools());
grant select on public.loot_customer_accounts to authenticated;

create function public.link_loot_customer_account(p_customer_id uuid, p_email text)
returns void language plpgsql security definer set search_path = public as $$
declare target uuid; previous uuid;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 perform 1 from public.loot_customers where id = p_customer_id for update;
 if not found then raise exception 'Customer was not found.'; end if;
 select id into target from auth.users where lower(email) = lower(trim(p_email)) and email_confirmed_at is not null;
 if target is null then raise exception 'Customer must sign in and verify this email first.'; end if;
 select user_id into previous from public.loot_customer_accounts where customer_id = p_customer_id;
 if previous = target then return; end if;
 if previous is not null then raise exception 'Customer is already linked to another account. Admin review is required.'; end if;
 insert into public.loot_customer_accounts(customer_id, user_id, linked_by) values(p_customer_id, target, auth.uid());
 insert into public.loot_activity_events(action, description, customer_id, metadata)
 values('customer_account_linked', 'Verified account linked to seller record', p_customer_id, jsonb_build_object('user_id', target));
end;
$$;

-- A narrow projection intentionally excludes government ID, internal notes, photos and other customers.
create function public.customer_buy_portal()
returns jsonb language plpgsql security definer set search_path = public as $$
declare result jsonb; queued bigint; sample_count bigint; median_minutes numeric;
begin
 if auth.uid() is null then raise exception 'Sign in to view your buys.'; end if;
 select count(*) into queued from public.loot_buy_transactions where pricing_completed_at is null
   and contact_status <> 'picked_up' and customer_decision is distinct from 'declined';
 select count(*), percentile_cont(0.5) within group(order by extract(epoch from (pricing_completed_at - submitted_at))/60)
 into sample_count, median_minutes from public.loot_buy_transactions
 where pricing_completed_at >= now() - interval '30 days' and pricing_completed_at >= submitted_at;
 select jsonb_build_object(
   'customers', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone))
     from public.loot_customers c join public.loot_customer_accounts a on a.customer_id = c.id where a.user_id = auth.uid()), '[]'::jsonb),
   'buys', coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'submitted_at', b.submitted_at,
     'buy_type', b.buy_type, 'market_value', b.total_appraised_value, 'offer_amount', b.total_cash_offer,
     'status', case when b.customer_decision = 'declined' then 'Declined' when b.contact_status = 'picked_up' then 'Completed'
       when b.pricing_completed_at is not null then 'Offer ready' when b.is_in_progress then 'Pricing' else 'Queued' end,
     'queue_position', case when b.pricing_completed_at is null and not b.is_in_progress and b.contact_status <> 'picked_up'
       and b.customer_decision is distinct from 'declined' then
       (select count(*) + 1 from public.loot_buy_transactions q where q.pricing_completed_at is null and not q.is_in_progress
         and q.contact_status <> 'picked_up' and q.customer_decision is distinct from 'declined'
         and (q.submitted_at, q.id) < (b.submitted_at, b.id)) else null end)
     order by b.submitted_at desc), '[]'::jsonb),
   'queue_count', queued, 'turnaround_sample_count', sample_count,
   'recent_median_minutes', case when sample_count >= 5 then round(median_minutes) else null end)
 into result from public.loot_buy_transactions b join public.loot_customer_accounts a on a.customer_id = b.customer_id
 where a.user_id = auth.uid();
 return result;
end;
$$;
revoke all on function public.customer_buy_portal() from public, anon;
revoke all on function public.link_loot_customer_account(uuid, text) from public, anon;
grant execute on function public.customer_buy_portal() to authenticated;
grant execute on function public.link_loot_customer_account(uuid, text) to authenticated;
notify pgrst, 'reload schema';
