alter table public.loot_buy_transactions add column payment_reconciliation_required boolean not null default false;
create function public.guard_collected_buy_payment() returns trigger language plpgsql set search_path = public as $$
begin
 if current_user not in ('postgres','supabase_admin') and new.payment_reconciliation_required is distinct from old.payment_reconciliation_required then
   raise exception 'Use the payment reconciliation actions.';
 end if;
 if old.contact_status='picked_up' and new.contact_status <> 'picked_up' then
   new.payment_reconciliation_required := public.buy_cash_prepared(old.id)+public.buy_checks_prepared(old.id)>0;
 elsif old.payment_reconciliation_required and public.buy_cash_prepared(old.id)+public.buy_checks_prepared(old.id)=0 then
   new.payment_reconciliation_required := false;
 end if;
 if new.payment_reconciliation_required and (new.cash_ready or new.contact_status='picked_up') then
   raise exception 'Reconcile the previously collected payment, or finalize an unchanged-payout correction without a new payment.';
 end if;
 return new;
end;
$$;
create trigger guard_collected_buy_payment before update on public.loot_buy_transactions for each row execute function public.guard_collected_buy_payment();

create or replace function public.loot_buy_payment_summary(p_transaction_id uuid) returns jsonb language plpgsql security invoker set search_path = public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id;
 if not found then raise exception 'Buy was not found.'; end if;
 return jsonb_build_object('cash_amount',public.buy_cash_prepared(b.id),'checks',coalesce((select jsonb_agg(to_jsonb(c) order by prepared_at) from public.loot_check_entries c where buy_transaction_id=b.id and status <> 'returned'),'[]'::jsonb),
 'cards_returned_at',b.cards_returned_at,'reconciliation_required',b.payment_reconciliation_required);
end;
$$;
create function public.finalize_loot_buy_correction(p_transaction_id uuid,p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 if nullif(trim(p_reason),'') is null then raise exception 'Explain the correction.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if not b.payment_reconciliation_required or b.is_in_progress or b.pricing_completed_at is null or b.customer_decision='declined'
   or b.total_cash_offer <> public.buy_cash_prepared(b.id)+public.buy_checks_prepared(b.id) then raise exception 'Only a priced, unchanged-payout correction can retain the previous payment.'; end if;
 update public.loot_buy_transactions set payment_reconciliation_required=false,cash_ready=true,contact_status='picked_up',customer_decision='accepted',decision_recorded_at=now(),updated_at=now() where id=b.id;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_correction_finalized','Correction finalized with the original collected payment; no additional money paid',b.customer_id,b.id,jsonb_build_object('reason',trim(p_reason),'payout',b.total_cash_offer));
end;
$$;
revoke all on function public.finalize_loot_buy_correction(uuid,text) from public,anon;
grant execute on function public.finalize_loot_buy_correction(uuid,text) to authenticated;
notify pgrst,'reload schema';
