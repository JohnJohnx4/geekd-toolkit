-- Historic priced records remain in their queue; new drafts require explicit completion.
update public.loot_buy_transactions set pricing_completed_at = updated_at
where pricing_completed_at is null and not is_in_progress and total_appraised_value > 0;
create or replace function public.loot_buy_stage(b public.loot_buy_transactions) returns text language sql stable as $$
 select case when b.customer_decision = 'declined' then 'cancelled'
 when b.contact_status = 'picked_up' or b.customer_decision = 'accepted' then 'completed'
 when b.is_in_progress then 'in_progress' when b.cash_ready then 'ready_for_pickup'
 when b.pricing_completed_at is not null then 'needs_payment' else 'needs_pricing' end;
$$;
create or replace function public.guard_buy_lifecycle() returns trigger language plpgsql set search_path = public as $$
begin
 if tg_op = 'INSERT' then
   if current_user not in ('postgres','supabase_admin') and (new.is_in_progress or new.cash_ready or new.customer_decision is not null or new.contact_status = 'picked_up' or new.pricing_completed_at is not null) then
     raise exception 'New buys must start in Not Started.';
   end if;
   return new;
 end if;
 if current_user not in ('postgres','supabase_admin') then
   if public.loot_buy_stage(old) in ('completed','cancelled') then raise exception 'Reopen this buy before making changes.'; end if;
   if new.cash_ready is distinct from old.cash_ready or new.customer_decision is distinct from old.customer_decision
     or new.is_in_progress is distinct from old.is_in_progress or new.pricing_completed_at is distinct from old.pricing_completed_at
     or new.cards_returned_at is distinct from old.cards_returned_at
     or (new.contact_status = 'picked_up' and old.contact_status <> 'picked_up') then
     raise exception 'Use the contextual buy workflow actions to change state.';
   end if;
 end if;
 if new.cash_offer + new.bulk_cash_offer <> old.cash_offer + old.bulk_cash_offer
   and (public.buy_cash_prepared(old.id) + public.buy_checks_prepared(old.id)) > 0 then
   raise exception 'Return or reconcile the prepared payment before changing the offer.';
 end if;
 return new;
end;
$$;
drop trigger guard_buy_lifecycle on public.loot_buy_transactions;
create trigger guard_buy_lifecycle before insert or update on public.loot_buy_transactions for each row execute function public.guard_buy_lifecycle();

create function public.assert_buy_funding_approval() returns trigger language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if new.buy_transaction_id is null then return new; end if;
 select * into b from public.loot_buy_transactions where id = new.buy_transaction_id for update;
 if b.total_cash_offer > (select threshold from public.employee_approval_rules where action = 'buy_payout') and not exists (
   select 1 from public.loot_buy_authorizations a join public.loot_staff_profiles s on s.user_id = a.approved_by and s.is_active
   join public.employee_role_permissions r on r.role=s.role and r.high_value_approval
   where a.buy_transaction_id=b.id and a.fingerprint=public.buy_authorization_fingerprint(b)
 ) then raise exception 'High-value payout approval is required before preparing payment.'; end if;
 return new;
end;
$$;
create trigger assert_buy_cash_approval before insert on public.loot_safe_cash_entries for each row when (new.direction = 'out') execute function public.assert_buy_funding_approval();
create trigger assert_buy_check_approval before insert on public.loot_check_entries for each row execute function public.assert_buy_funding_approval();

create or replace function public.link_loot_buy_cash_entry(p_transaction_id uuid,p_cash_entry_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; c public.loot_safe_cash_entries%rowtype;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 select * into c from public.loot_safe_cash_entries where id=p_cash_entry_id for update;
 if not found then raise exception 'Cash entry was not found.'; end if;
 if c.buy_transaction_id=b.id then return; end if;
 if public.loot_buy_stage(b) not in ('needs_payment','ready_for_pickup') then raise exception 'Finish pricing before linking cash.'; end if;
 if c.buy_transaction_id is not null or c.returned_at is not null or c.direction <> 'out' or c.amount + public.buy_checks_prepared(b.id) > b.total_cash_offer then raise exception 'Cash cannot be linked to this buy.'; end if;
 update public.loot_safe_cash_entries set buy_transaction_id=b.id where id=c.id;
 update public.loot_buy_transactions set cash_ready=(public.buy_cash_prepared(b.id)+public.buy_checks_prepared(b.id)=b.total_cash_offer),updated_at=now() where id=b.id;
end;
$$;

create function public.finish_loot_buy_workspace(p_transaction_id uuid,p_values jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) <> 'in_progress' then raise exception 'This buy is not in progress.'; end if;
 update public.loot_buy_transactions set priced_card_count=(p_values->>'priced_card_count')::integer,
   pricing_notes=nullif(trim(p_values->>'pricing_notes'),''),appraised_value=(p_values->>'appraised_value')::numeric,
   cash_offer=(p_values->>'cash_offer')::numeric,bulk_appraised_value=(p_values->>'bulk_appraised_value')::numeric,
   bulk_cash_offer=(p_values->>'bulk_cash_offer')::numeric where id=b.id;
 perform public.transition_loot_buy(b.id,'finish_pricing','','in_progress');
end;
$$;
revoke all on function public.finish_loot_buy_workspace(uuid,jsonb) from public,anon;
grant execute on function public.finish_loot_buy_workspace(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
