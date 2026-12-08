-- Turn atomic record changes into explicit, staff-attributed buy milestones.
create function public.classify_buy_activity_steps()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  entity text := new.metadata->>'table';
  operation text := new.metadata->>'operation';
  fields jsonb := coalesce(new.metadata->'changed_fields', '[]'::jsonb);
  previous jsonb := coalesce(new.metadata->'before', '{}'::jsonb);
  next_values jsonb := coalesce(new.metadata->'after', '{}'::jsonb);
  actions text[] := '{}';
  descriptions text[] := '{}';
  i integer;
begin
  if new.metadata->>'source' is distinct from 'database' or new.buy_transaction_id is null then return new; end if;
  if entity = 'loot_buy_transactions' then
    if operation = 'INSERT' then
      actions := array_append(actions, 'buy_logged'); descriptions := array_append(descriptions, 'Buy logged at intake');
    elsif operation = 'UPDATE' then
      if fields ? 'is_in_progress' and next_values->>'is_in_progress' = 'true' then
        actions := array_append(actions, 'buy_pricing_started'); descriptions := array_append(descriptions, 'Buy pricing started');
      end if;
      if fields ? 'is_in_progress' and next_values->>'is_in_progress' = 'false' and not (fields ? 'pricing_completed_at') then
        actions := array_append(actions, 'buy_pricing_stopped'); descriptions := array_append(descriptions, 'Buy marked as no longer in progress');
      end if;
      if fields ?| array['appraised_value','cash_offer','bulk_appraised_value','bulk_cash_offer'] then
        if coalesce((previous->>'appraised_value')::numeric,0) + coalesce((previous->>'cash_offer')::numeric,0)
          + coalesce((previous->>'bulk_appraised_value')::numeric,0) + coalesce((previous->>'bulk_cash_offer')::numeric,0) > 0 then
          actions := array_append(actions, 'buy_price_adjusted'); descriptions := array_append(descriptions, 'Buy market value or offer adjusted');
        else
          actions := array_append(actions, 'buy_price_saved'); descriptions := array_append(descriptions, 'Buy pricing saved');
        end if;
      end if;
      if fields ?| array['priced_card_count','pricing_notes'] then
        actions := array_append(actions, 'buy_pricing_progress_saved'); descriptions := array_append(descriptions, 'Pricing progress saved');
      end if;
      if fields ? 'pricing_completed_at' then
        actions := array_append(actions, case when next_values->>'pricing_completed_at' is null then 'buy_pricing_reopened' else 'buy_pricing_completed' end);
        descriptions := array_append(descriptions, case when next_values->>'pricing_completed_at' is null then 'Buy pricing reopened' else 'Buy pricing completed' end);
      end if;
      if fields ? 'cash_ready' then
        actions := array_append(actions, case when next_values->>'cash_ready' = 'true' then 'buy_payment_prepared' else 'buy_payment_unprepared' end);
        descriptions := array_append(descriptions, case when next_values->>'cash_ready' = 'true' then 'Cash or check marked ready for this buy' else 'Cash or check readiness removed' end);
      end if;
      if fields ? 'contact_status' then
        actions := array_append(actions, case next_values->>'contact_status' when 'picked_up' then 'buy_handed_to_customer' when 'no_answer' then 'buy_customer_no_answer' else 'buy_customer_contact_updated' end);
        descriptions := array_append(descriptions, case next_values->>'contact_status' when 'picked_up' then 'Buy handed to customer' when 'no_answer' then 'Customer contact saved: no answer' when 'contacted_awaiting_pickup' then 'Customer marked as contacted' else 'Customer contact status reset' end);
      end if;
      if fields ? 'customer_decision' then
        actions := array_append(actions, case next_values->>'customer_decision' when 'accepted' then 'buy_completed' when 'declined' then 'buy_declined' else 'buy_decision_reopened' end);
        descriptions := array_append(descriptions, case next_values->>'customer_decision' when 'accepted' then 'Buy completed: customer accepted' when 'declined' then 'Buy declined by customer' else 'Buy decision reopened' end);
      end if;
      if exists(select 1 from jsonb_array_elements_text(fields) field where field not in (
        'is_in_progress','appraised_value','cash_offer','bulk_appraised_value','bulk_cash_offer',
        'total_appraised_value','total_cash_offer','payout_percentage','store_margin','priced_card_count',
        'pricing_notes','pricing_completed_at','cash_ready','contact_status','customer_decision','decision_recorded_at'
      )) then
        actions := array_append(actions, 'buy_details_edited'); descriptions := array_append(descriptions, 'Buy details edited and saved');
      end if;
    end if;
  elsif entity = 'loot_safe_cash_entries' then
    actions := array_append(actions, case when operation = 'DELETE' then 'buy_cash_removed' when operation = 'UPDATE' and previous->>'buy_transaction_id' is not null then 'buy_cash_adjusted' else 'buy_cash_added' end);
    descriptions := array_append(descriptions, case when operation = 'DELETE' then 'Linked buy cash removed' when operation = 'UPDATE' and previous->>'buy_transaction_id' is not null then 'Linked buy cash updated' else 'Cash added or linked to this buy' end);
  elsif entity = 'loot_check_entries' then
    actions := array_append(actions, case when operation = 'DELETE' then 'buy_check_removed' when next_values->>'status' = 'collected' then 'buy_check_handed_to_customer' else 'buy_check_prepared' end);
    descriptions := array_append(descriptions, case when operation = 'DELETE' then 'Linked buy check removed' when next_values->>'status' = 'collected' then 'Check handed to customer' else 'Check prepared or updated for this buy' end);
  elsif entity = 'loot_buy_transaction_staff' then
    actions := array_append(actions, 'buy_staff_assignment_changed'); descriptions := array_append(descriptions, case operation when 'INSERT' then 'Staff assigned to buy' when 'DELETE' then 'Staff removed from buy' else 'Buy staff assignment updated' end);
  elsif entity in ('loot_buy_photos','loot_buy_transaction_photos') then
    actions := array_append(actions, 'buy_photo_changed'); descriptions := array_append(descriptions, case operation when 'INSERT' then 'Photo added to buy' when 'DELETE' then 'Photo removed from buy' else 'Buy photo updated' end);
  end if;
  if cardinality(actions) = 0 then return new; end if;
  new.action := actions[1]; new.description := descriptions[1];
  new.metadata := new.metadata || jsonb_build_object('source', 'database_workflow');
  for i in 2..cardinality(actions) loop
    insert into public.loot_activity_events(action, description, customer_id, buy_transaction_id, metadata, created_at)
      values(actions[i], descriptions[i], new.customer_id, new.buy_transaction_id, new.metadata, clock_timestamp());
  end loop;
  return new;
end;
$$;
revoke all on function public.classify_buy_activity_steps() from public, anon, authenticated;
create trigger activity_buy_steps before insert on public.loot_activity_events
  for each row execute function public.classify_buy_activity_steps();
