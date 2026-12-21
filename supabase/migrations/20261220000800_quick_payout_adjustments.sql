-- Preserve original withdrawals; record partial returns as separate cash-in entries.
alter table public.loot_safe_cash_entries add column cash_returned numeric(12,2) not null default 0
 check (cash_returned >= 0 and cash_returned <= amount);
create or replace function public.buy_cash_prepared(p_id uuid) returns numeric language sql stable security invoker set search_path=public as $$
 select coalesce(sum(amount-cash_returned),0) from public.loot_safe_cash_entries
 where buy_transaction_id=p_id and direction='out' and returned_at is null;
$$;

create or replace function public.guard_buy_payment_allocation() returns trigger language plpgsql security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype; allocated numeric; entry_amount numeric;
begin
 if new.buy_transaction_id is null then return new; end if;
 select * into b from public.loot_buy_transactions where id=new.buy_transaction_id for update;
 if tg_table_name='loot_safe_cash_entries' then
   if new.direction<>'out' or new.returned_at is not null then return new; end if;
   select coalesce(sum(amount-cash_returned),0) into allocated from public.loot_safe_cash_entries where buy_transaction_id=b.id and id<>new.id and direction='out' and returned_at is null;
   allocated:=allocated+public.buy_checks_prepared(b.id);
   entry_amount:=new.amount-new.cash_returned;
 else
   if new.status='returned' then return new; end if;
   select coalesce(sum(amount),0) into allocated from public.loot_check_entries where buy_transaction_id=b.id and id<>new.id and status<>'returned';
   allocated:=allocated+public.buy_cash_prepared(b.id);
   entry_amount:=new.amount;
 end if;
 if allocated+entry_amount>b.total_cash_offer then raise exception 'Payments exceed the agreed payout.'; end if;
 return new;
end;
$$;

-- Only the atomic adjustment RPC may bypass the prepared-payment offer guard.
-- A protected transaction-scoped row cannot be forged using a client session setting.
create table public.loot_buy_payment_adjustment_context (
 transaction_id bigint not null, buy_id uuid not null, primary key(transaction_id,buy_id)
);
alter table public.loot_buy_payment_adjustment_context enable row level security;
revoke all on public.loot_buy_payment_adjustment_context from public,anon,authenticated;
create or replace function public.guard_buy_lifecycle() returns trigger language plpgsql set search_path=public as $$
declare adjusting boolean:=false;
begin
 if tg_op='INSERT' then
   if current_user not in ('postgres','supabase_admin') and (new.is_in_progress or new.cash_ready or new.customer_decision is not null or new.contact_status='picked_up' or new.pricing_completed_at is not null) then
     raise exception 'New buys must start in Not Started.';
   end if;
   return new;
 end if;
 if current_user not in ('postgres','supabase_admin') then
   if public.loot_buy_stage(old) in ('completed','cancelled') then raise exception 'Reopen this buy before making changes.'; end if;
   if new.cash_ready is distinct from old.cash_ready or new.customer_decision is distinct from old.customer_decision
     or new.is_in_progress is distinct from old.is_in_progress or new.pricing_completed_at is distinct from old.pricing_completed_at
     or new.cards_returned_at is distinct from old.cards_returned_at
     or (new.contact_status='picked_up' and old.contact_status<>'picked_up') then
     raise exception 'Use the contextual buy workflow actions to change state.';
   end if;
 else
   select exists(select 1 from public.loot_buy_payment_adjustment_context where transaction_id=txid_current() and buy_id=old.id) into adjusting;
 end if;
 if new.cash_offer+new.bulk_cash_offer<>old.cash_offer+old.bulk_cash_offer
   and public.buy_cash_prepared(old.id)+public.buy_checks_prepared(old.id)>0 and not adjusting then
   raise exception 'Return or reconcile the prepared payment before changing the offer.';
 end if;
 return new;
end;
$$;

create function public.adjust_loot_buy_payout(
 p_transaction_id uuid,p_payout numeric,p_expected_offer numeric,p_expected_cash numeric,p_return_confirmed boolean default false
) returns jsonb language plpgsql security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype; c public.loot_safe_cash_entries%rowtype;
 cash_before numeric; checks_total numeric; cash_after numeric; to_return numeric; part numeric;
 singles numeric; bulk numeric; approval_threshold numeric;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required to adjust a payout.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) not in ('needs_payment','ready_for_pickup') or b.payment_reconciliation_required then
   raise exception 'Only an uncollected, priced buy can have its payout adjusted.';
 end if;
 if p_payout is null or p_payout::text in ('NaN','Infinity','-Infinity') or p_payout<=0 or p_payout>9999999999.99 or p_payout<>round(p_payout,2) then
   raise exception 'Enter a positive payout with no more than two decimal places.';
 end if;
 cash_before:=public.buy_cash_prepared(b.id);
 checks_total:=public.buy_checks_prepared(b.id);
 if p_expected_offer is distinct from b.total_cash_offer or p_expected_cash is distinct from cash_before then
   raise exception 'Payment changed on another device. Close and reopen this payment before adjusting it.';
 end if;
 if p_payout<checks_total then raise exception 'Return or void linked checks before reducing the payout below their total.'; end if;
 if p_payout=b.total_cash_offer then return jsonb_build_object('payout',p_payout); end if;
 select threshold into strict approval_threshold from public.employee_approval_rules where action='buy_payout';
 if p_payout>approval_threshold and not public.has_employee_permission('high_value_approval') then
   raise exception 'An authorized approver must make this high-value payout adjustment.';
 end if;
 cash_after:=least(cash_before,p_payout-checks_total);
 to_return:=cash_before-cash_after;
 if to_return>0 and p_return_confirmed is distinct from true then raise exception 'Confirm the excess cash was returned to the safe.'; end if;
 -- Preserve the singles/bulk offer allocation, rounding once and assigning the remainder.
 bulk:=case when b.total_cash_offer>0 then round(p_payout*b.bulk_cash_offer/b.total_cash_offer,2) else 0 end;
 singles:=p_payout-bulk;
 if to_return>0 then
   for c in select * from public.loot_safe_cash_entries where buy_transaction_id=b.id and direction='out' and returned_at is null and cash_returned<amount order by created_at desc,id for update loop
     part:=least(to_return,c.amount-c.cash_returned);
     update public.loot_safe_cash_entries set cash_returned=cash_returned+part where id=c.id;
     to_return:=to_return-part;
     exit when to_return=0;
   end loop;
   insert into public.loot_safe_cash_entries(staff_label,direction,amount,reason,notes,buy_transaction_id,returned_at,returned_by)
   values((select display_name from public.loot_staff_profiles where user_id=auth.uid()),'in',cash_before-cash_after,'Buy change','Excess buy cash returned after payout adjustment',b.id,now(),auth.uid());
 end if;
 insert into public.loot_buy_payment_adjustment_context values(txid_current(),b.id);
 update public.loot_buy_transactions set cash_offer=singles,bulk_cash_offer=bulk,cash_ready=false,updated_at=now() where id=b.id;
 delete from public.loot_buy_payment_adjustment_context where transaction_id=txid_current() and buy_id=b.id;
 if p_payout>approval_threshold then perform public.authorize_loot_buy(b.id); end if;
 update public.loot_buy_transactions set cash_ready=(cash_after+checks_total=p_payout),updated_at=now() where id=b.id;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_payout_adjusted','Cash payout and offer percentage adjusted',b.customer_id,b.id,
 jsonb_build_object('before',jsonb_build_object('total_cash_offer',b.total_cash_offer,'cash_offer',b.cash_offer,'bulk_cash_offer',b.bulk_cash_offer,'payout_percentage',b.payout_percentage,'cash_prepared',cash_before),
 'after',jsonb_build_object('total_cash_offer',p_payout,'cash_offer',singles,'bulk_cash_offer',bulk,'payout_percentage',case when b.total_appraised_value>0 then round(p_payout/b.total_appraised_value*100,2) else 0 end,'cash_prepared',cash_after),
 'previous_offer',b.total_cash_offer,'new_offer',p_payout,'previous_singles_offer',b.cash_offer,'singles_offer',singles,
 'previous_bulk_offer',b.bulk_cash_offer,'bulk_offer',bulk,'market_value',b.total_appraised_value,
 'previous_percentage',b.payout_percentage,'new_percentage',case when b.total_appraised_value>0 then round(p_payout/b.total_appraised_value*100,2) else 0 end,
 'cash_returned',cash_before-cash_after,'adjusted_by',auth.uid()));
 return jsonb_build_object('payout',p_payout);
end;
$$;
revoke all on function public.adjust_loot_buy_payout(uuid,numeric,numeric,numeric,boolean) from public,anon;
grant execute on function public.adjust_loot_buy_payout(uuid,numeric,numeric,numeric,boolean) to authenticated;
create or replace function public.loot_buy_approval_status(p_transaction_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare b public.loot_buy_transactions%rowtype; approval_threshold numeric; approved boolean;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id;
 if not found then raise exception 'Buy was not found.'; end if;
 select threshold into strict approval_threshold from public.employee_approval_rules where action='buy_payout';
 select exists(select 1 from public.loot_buy_authorizations a
   join public.loot_staff_profiles s on s.user_id=a.approved_by and s.is_active
   join public.employee_role_permissions r on r.role=s.role and r.high_value_approval
   where a.buy_transaction_id=b.id and a.fingerprint=public.buy_authorization_fingerprint(b)) into approved;
 return jsonb_build_object('threshold',approval_threshold,'required',b.total_cash_offer>approval_threshold,'approved',approved,
   'can_approve',public.has_employee_permission('high_value_approval'),'can_adjust',public.can_manage_buy_workflow());
end;
$$;
notify pgrst,'reload schema';
