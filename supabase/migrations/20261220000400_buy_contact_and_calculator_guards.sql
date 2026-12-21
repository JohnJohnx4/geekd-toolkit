create function public.guard_buy_pickup_contact() returns trigger language plpgsql set search_path = public as $$
begin
 if new.contact_status='picked_up' and old.contact_status<>'picked_up'
 and old.contact_status<>'contacted_awaiting_pickup' and not old.payment_reconciliation_required then
  raise exception 'Confirm customer contact before completing pickup.';
 end if;
 return new;
end;
$$;
create trigger guard_buy_pickup_contact before update on public.loot_buy_transactions for each row execute function public.guard_buy_pickup_contact();

create or replace function public.save_loot_buy_workspace(p_values jsonb,p_worksheet jsonb,p_expected_revision integer)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; current_revision integer; single_total numeric; bulk_total numeric; previous_worksheet jsonb;
begin
 if not public.can_manage_buy_workflow() then raise exception 'Card Supervisor access is required.'; end if;
 select * into b from public.loot_buy_transactions where id=(p_values->>'p_transaction_id')::uuid for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b)<>'in_progress' then raise exception 'Resume pricing before editing the card calculator.'; end if;
 select revision,to_jsonb(w) into current_revision,previous_worksheet from public.loot_buy_pricing_worksheets w where buy_transaction_id=b.id;
 if coalesce(current_revision,0) is distinct from p_expected_revision then raise exception 'Another employee saved this calculator. Reopen the buy before saving.'; end if;
 single_total:=public.buy_worksheet_total(p_worksheet->'singles'); bulk_total:=public.buy_worksheet_total(p_worksheet->'bulk');
 if single_total is distinct from (p_values->>'p_appraised_value')::numeric or bulk_total is distinct from (p_values->>'p_bulk_appraised_value')::numeric then raise exception 'Pricing totals must match the saved calculator.'; end if;
 -- Save rows first so the transaction's market-value guard sees the same revision.
 -- All changes roll back together if pricing or payment validation fails.
 insert into public.loot_buy_pricing_worksheets(buy_transaction_id,singles,bulk,updated_by)
 values(b.id,p_worksheet->'singles',p_worksheet->'bulk',auth.uid())
 on conflict(buy_transaction_id) do update set singles=excluded.singles,bulk=excluded.bulk,revision=loot_buy_pricing_worksheets.revision+1,updated_at=now(),updated_by=auth.uid();
 perform public.update_loot_buy_transaction_with_event(
  b.id,p_values->>'p_customer_name',p_values->>'p_customer_phone',(p_values->>'p_transaction_date')::date,p_values->>'p_buy_type',
  single_total,(p_values->>'p_cash_offer')::numeric,bulk_total,(p_values->>'p_bulk_cash_offer')::numeric,
  p_values->>'p_notes',(p_values->>'p_is_in_progress')::boolean,(p_values->>'p_cash_ready')::boolean,p_values->>'p_contact_status',p_values->>'p_customer_decision',
  p_values->>'p_edit_reason',p_values->>'p_actor_label',p_values->'p_buy_items',coalesce((p_values->>'p_complete_pricing')::boolean,false),p_values->'p_intake_details');
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_calculator_saved','Singles and bulk pricing calculator saved',b.customer_id,b.id,jsonb_build_object('before',previous_worksheet,'after',p_worksheet,'singles_market',single_total,'bulk_market',bulk_total,'revision',coalesce(current_revision,0)+1));
end;
$$;
create function public.guard_buy_calculator_totals() returns trigger language plpgsql security definer set search_path = public as $$
declare worksheet public.loot_buy_pricing_worksheets%rowtype;
begin
 if new.appraised_value is not distinct from old.appraised_value and new.bulk_appraised_value is not distinct from old.bulk_appraised_value then return new; end if;
 select * into worksheet from public.loot_buy_pricing_worksheets where buy_transaction_id=new.id;
 if found and (new.appraised_value<>public.buy_worksheet_total(worksheet.singles) or new.bulk_appraised_value<>public.buy_worksheet_total(worksheet.bulk)) then
  raise exception 'Update the saved card calculator to change market values for this buy.';
 end if;
 return new;
end;
$$;
revoke all on function public.guard_buy_calculator_totals() from public,anon,authenticated;
create trigger guard_buy_calculator_totals before update on public.loot_buy_transactions for each row execute function public.guard_buy_calculator_totals();
notify pgrst,'reload schema';
