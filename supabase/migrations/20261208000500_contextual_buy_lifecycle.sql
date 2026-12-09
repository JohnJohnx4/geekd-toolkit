alter table public.loot_buy_transactions add column cards_returned_at timestamptz;
alter table public.loot_safe_cash_entries add column returned_at timestamptz, add column returned_by uuid references auth.users(id);
drop index public.loot_safe_cash_entries_buy_transaction_id_idx;
create unique index loot_buy_active_cash_idx on public.loot_safe_cash_entries(buy_transaction_id)
  where buy_transaction_id is not null and direction = 'out' and returned_at is null;
alter table public.loot_check_entries drop constraint loot_check_entries_status_check;
alter table public.loot_check_entries add constraint loot_check_entries_status_check check(status in ('prepared','collected','returned'));
alter table public.loot_check_entries add column returned_at timestamptz, add column returned_by uuid references auth.users(id);

create function public.can_manage_buy_workflow() returns boolean language sql stable security definer set search_path = public as $$
 select exists(select 1 from public.loot_staff_profiles where user_id = auth.uid() and is_active and role in ('card_supervisor','manager','super_admin'));
$$;
revoke all on function public.can_manage_buy_workflow() from public, anon;
grant execute on function public.can_manage_buy_workflow() to authenticated;

create function public.loot_buy_stage(b public.loot_buy_transactions) returns text language sql stable as $$
 select case when b.customer_decision = 'declined' then 'cancelled'
 when b.contact_status = 'picked_up' or b.customer_decision = 'accepted' then 'completed'
 when b.is_in_progress then 'in_progress' when b.cash_ready then 'ready_for_pickup'
 when b.pricing_completed_at is not null or b.total_appraised_value > 0 then 'needs_payment' else 'needs_pricing' end;
$$;

create function public.buy_cash_prepared(p_id uuid) returns numeric language sql stable security invoker set search_path = public as $$
 select coalesce(sum(amount),0) from public.loot_safe_cash_entries where buy_transaction_id = p_id and direction = 'out' and returned_at is null;
$$;
create function public.buy_checks_prepared(p_id uuid) returns numeric language sql stable security invoker set search_path = public as $$
 select coalesce(sum(amount),0) from public.loot_check_entries where buy_transaction_id = p_id and status <> 'returned';
$$;

create function public.guard_buy_lifecycle() returns trigger language plpgsql set search_path = public as $$
begin
 if current_user not in ('postgres','supabase_admin') then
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
create trigger guard_buy_lifecycle before update on public.loot_buy_transactions for each row execute function public.guard_buy_lifecycle();

create function public.guard_linked_buy_payment() returns trigger language plpgsql set search_path = public as $$
begin
 if current_user not in ('postgres','supabase_admin') and (new.buy_transaction_id is not null or (tg_op = 'UPDATE' and old.buy_transaction_id is not null)) then
   raise exception 'Use the buy payment actions to prepare or reconcile payment.';
 end if;
 return new;
end;
$$;
create trigger guard_linked_buy_cash before insert or update on public.loot_safe_cash_entries for each row execute function public.guard_linked_buy_payment();

create function public.transition_loot_buy(p_transaction_id uuid, p_action text, p_reason text default '', p_expected_stage text default null)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; stage text; staff uuid;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 stage := public.loot_buy_stage(b);
 if p_expected_stage is not null and stage <> p_expected_stage then raise exception 'This buy changed. Refresh before continuing.'; end if;
 if p_action in ('cancel','reopen','resume') and nullif(trim(p_reason),'') is null then raise exception 'Enter a reason for this action.'; end if;
 if p_action in ('start','resume','reopen') then
   if p_action = 'start' and stage <> 'needs_pricing' then raise exception 'Only unstarted buys can be started.'; end if;
   if p_action = 'resume' and stage not in ('needs_payment','ready_for_pickup') then raise exception 'This buy cannot resume pricing.'; end if;
   if p_action = 'reopen' and stage not in ('completed','cancelled') then raise exception 'Only finalized buys can be reopened.'; end if;
   update public.loot_buy_transactions set is_in_progress = true, pricing_completed_at = null, cash_ready = false,
     customer_decision = null, contact_status = 'not_contacted', decision_recorded_at = null, cards_returned_at = null, updated_at = now() where id = b.id;
   select id into staff from public.loot_staff_profiles where user_id = auth.uid() and is_active;
   insert into public.loot_buy_transaction_staff(transaction_id,staff_id,role,sort_order)
     select b.id,staff,'priced_by',0 where not exists(select 1 from public.loot_buy_transaction_staff where transaction_id = b.id and staff_id = staff and role = 'priced_by');
 elsif p_action = 'finish_pricing' then
   if stage <> 'in_progress' or b.total_appraised_value <= 0 or b.total_cash_offer <= 0 then raise exception 'Finish pricing requires an in-progress buy with market value and offer totals.'; end if;
   update public.loot_buy_transactions set is_in_progress = false, pricing_completed_at = now(), cash_ready = false, updated_at = now() where id = b.id;
 elsif p_action = 'cancel' then
   if stage in ('completed','cancelled') then raise exception 'Reopen the buy before changing its final outcome.'; end if;
   update public.loot_buy_transactions set is_in_progress = false, cash_ready = false, customer_decision = 'declined', decision_recorded_at = now(), updated_at = now() where id = b.id;
 elsif p_action = 'cards_returned' then
   if stage <> 'cancelled' then raise exception 'Only cancelled buys can record returned cards.'; end if;
   if b.cards_returned_at is not null then return; end if;
   update public.loot_buy_transactions set cards_returned_at = now(), updated_at = now() where id = b.id;
 else raise exception 'Unknown buy action.';
 end if;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_' || p_action,'Buy action: ' || replace(p_action,'_',' '),b.customer_id,b.id,
   jsonb_build_object('reason',trim(p_reason),'previous_state',stage,'new_state',(select public.loot_buy_stage(t) from public.loot_buy_transactions t where id = b.id)));
end;
$$;

create or replace function public.prepare_loot_buy_check(p_transaction_id uuid, p_check_number text, p_amount numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; c public.loot_check_entries%rowtype; payee_name text;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) not in ('needs_payment','ready_for_pickup') then raise exception 'Finish pricing before preparing payment.'; end if;
 if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount,2) or nullif(trim(p_check_number),'') is null then raise exception 'A check number and positive amount in cents are required.'; end if;
 select * into c from public.loot_check_entries where check_number = trim(p_check_number);
 if found then
   if c.buy_transaction_id = b.id and c.amount = p_amount and c.status <> 'returned' then return c.id; end if;
   raise exception 'Check number is already in use.';
 end if;
 if public.buy_cash_prepared(b.id) + public.buy_checks_prepared(b.id) + p_amount > b.total_cash_offer then raise exception 'Payments exceed the agreed payout.'; end if;
 select name into payee_name from public.loot_customers where id = b.customer_id;
 insert into public.loot_check_entries(buy_transaction_id,check_number,payee,amount) values(b.id,trim(p_check_number),payee_name,p_amount) returning * into c;
 update public.loot_buy_transactions set check_number = coalesce(check_number,c.check_number), cash_ready = (public.buy_cash_prepared(b.id) + public.buy_checks_prepared(b.id) = b.total_cash_offer), updated_at = now() where id = b.id;
 return c.id;
end;
$$;

create function public.prepare_loot_buy_payment_plan(p_transaction_id uuid,p_cash_amount numeric,p_checks jsonb,p_actor_label text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; item jsonb; cash_total numeric;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) not in ('needs_payment','ready_for_pickup') then raise exception 'Finish pricing before preparing payment.'; end if;
 if p_cash_amount is null or p_cash_amount < 0 or p_cash_amount <> round(p_cash_amount,2) or jsonb_typeof(p_checks) is distinct from 'array' then raise exception 'A valid payment breakdown is required.'; end if;
 for item in select value from jsonb_array_elements(p_checks) loop
   perform public.prepare_loot_buy_check(b.id,item->>'check_number',(item->>'amount')::numeric);
 end loop;
 cash_total := public.buy_cash_prepared(b.id);
 if cash_total > 0 and cash_total <> p_cash_amount then raise exception 'Return the existing cash before changing its amount.'; end if;
 if p_cash_amount + public.buy_checks_prepared(b.id) > b.total_cash_offer then raise exception 'Payments exceed the agreed payout.'; end if;
 if p_cash_amount > 0 and cash_total = 0 then
   insert into public.loot_safe_cash_entries(staff_label,direction,amount,reason,notes,buy_transaction_id)
   values((select display_name from public.loot_staff_profiles where user_id = auth.uid()),'out',p_cash_amount,'Buy','Cash pulled from safe for buy bag',b.id);
 end if;
 update public.loot_buy_transactions set cash_ready = (public.buy_cash_prepared(b.id) + public.buy_checks_prepared(b.id) = b.total_cash_offer and b.total_cash_offer > 0), updated_at = now() where id = b.id;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_funding_saved','Cash/check payment prepared for buy bag',b.customer_id,b.id,jsonb_build_object('cash_amount',p_cash_amount,'check_amount',public.buy_checks_prepared(b.id)));
end;
$$;

create function public.return_loot_buy_payment(p_transaction_id uuid,p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; cash_total numeric;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 if nullif(trim(p_reason),'') is null then raise exception 'Explain the payment reconciliation.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) = 'completed' then raise exception 'Reopen the completed buy before reconciling payment.'; end if;
 cash_total := public.buy_cash_prepared(b.id);
 update public.loot_safe_cash_entries set returned_at = now(), returned_by = auth.uid() where buy_transaction_id = b.id and direction = 'out' and returned_at is null;
 if cash_total > 0 then
   insert into public.loot_safe_cash_entries(staff_label,direction,amount,reason,notes,buy_transaction_id,returned_at,returned_by)
   values((select display_name from public.loot_staff_profiles where user_id = auth.uid()),'in',cash_total,'Buy return',trim(p_reason),b.id,now(),auth.uid());
 end if;
 update public.loot_check_entries set status = 'returned', returned_at = now(), returned_by = auth.uid() where buy_transaction_id = b.id and status <> 'returned';
 update public.loot_buy_transactions set cash_ready = false, check_number = null, updated_at = now() where id = b.id;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_payment_reconciled','Cash physically returned to safe; checks returned or voided',b.customer_id,b.id,jsonb_build_object('reason',trim(p_reason),'cash_returned',cash_total));
end;
$$;

create or replace function public.complete_loot_buy_pickup(p_transaction_id uuid,p_actor_label text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) = 'completed' then return; end if;
 if public.loot_buy_stage(b) <> 'ready_for_pickup' or b.total_cash_offer <= 0
   or public.buy_cash_prepared(b.id) + public.buy_checks_prepared(b.id) <> b.total_cash_offer then raise exception 'Prepare the full payment before completing pickup.'; end if;
 update public.loot_check_entries set status = 'collected', collected_at = coalesce(collected_at,now()), collected_by = coalesce(collected_by,auth.uid()) where buy_transaction_id = b.id and status = 'prepared';
 update public.loot_buy_transactions set contact_status = 'picked_up', customer_decision = 'accepted', is_in_progress = false, decision_recorded_at = now(), updated_at = now() where id = b.id;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('pickup_completed','Customer accepted the offer, received payment, and store retained the purchased cards',b.customer_id,b.id,jsonb_build_object('cash_amount',public.buy_cash_prepared(b.id),'check_amount',public.buy_checks_prepared(b.id)));
end;
$$;

create or replace function public.complete_loot_buy_payment_plan(p_transaction_id uuid,p_cash_amount numeric,p_checks jsonb,p_actor_label text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) = 'completed' then return; end if;
 if not public.can_manage_buy_workflow() then
   if p_cash_amount <> public.buy_cash_prepared(b.id) or p_checks <> '[]'::jsonb then raise exception 'Card Supervisor access is required to prepare payment.'; end if;
 else
   perform public.prepare_loot_buy_payment_plan(b.id,p_cash_amount,p_checks,p_actor_label);
 end if;
 perform public.complete_loot_buy_pickup(b.id,p_actor_label);
end;
$$;

create function public.loot_buy_payment_summary(p_transaction_id uuid) returns jsonb language plpgsql security invoker set search_path = public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id;
 if not found then raise exception 'Buy was not found.'; end if;
 return jsonb_build_object('cash_amount',public.buy_cash_prepared(b.id),'checks',coalesce((select jsonb_agg(to_jsonb(c) order by prepared_at) from public.loot_check_entries c where buy_transaction_id = b.id and status <> 'returned'),'[]'::jsonb), 'cards_returned_at',b.cards_returned_at);
end;
$$;

-- Keep the existing atomic detail/audit implementation, but make lifecycle changes contextual.
alter function public.update_loot_buy_transaction_with_event(uuid,text,text,date,text,numeric,numeric,numeric,numeric,text,boolean,boolean,text,text,text,text,jsonb,boolean) rename to save_loot_buy_details_internal;
revoke all on function public.save_loot_buy_details_internal(uuid,text,text,date,text,numeric,numeric,numeric,numeric,text,boolean,boolean,text,text,text,text,jsonb,boolean) from public,anon,authenticated;
create function public.update_loot_buy_transaction_with_event(
 p_transaction_id uuid,p_customer_name text,p_customer_phone text,p_transaction_date date,p_buy_type text,
 p_appraised_value numeric,p_cash_offer numeric,p_bulk_appraised_value numeric,p_bulk_cash_offer numeric,
 p_notes text,p_is_in_progress boolean,p_cash_ready boolean,p_contact_status text,p_customer_decision text,
 p_edit_reason text,p_actor_label text,p_buy_items jsonb default null,p_complete_pricing boolean default false
) returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 select * into b from public.loot_buy_transactions where id = p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) in ('completed','cancelled') then raise exception 'Reopen this buy before making changes.'; end if;
 if p_cash_ready is distinct from b.cash_ready or p_customer_decision is distinct from b.customer_decision
   or p_contact_status = 'picked_up' or (p_is_in_progress is distinct from b.is_in_progress and not p_complete_pricing) then
   raise exception 'Use the contextual buy workflow actions to change state.';
 end if;
 perform public.save_loot_buy_details_internal(p_transaction_id,p_customer_name,p_customer_phone,p_transaction_date,p_buy_type,p_appraised_value,p_cash_offer,p_bulk_appraised_value,p_bulk_cash_offer,p_notes,p_is_in_progress,p_cash_ready,p_contact_status,p_customer_decision,p_edit_reason,p_actor_label,p_buy_items,p_complete_pricing);
end;
$$;

do $$ declare signature regprocedure; begin
 for signature in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in
 ('transition_loot_buy','prepare_loot_buy_payment_plan','return_loot_buy_payment','loot_buy_payment_summary','update_loot_buy_transaction_with_event') loop
 execute format('revoke all on function %s from public, anon',signature);
 execute format('grant execute on function %s to authenticated',signature);
 end loop;
end $$;
notify pgrst,'reload schema';
