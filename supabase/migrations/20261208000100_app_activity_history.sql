-- Preserve existing semantic events and add an atomic audit trail for saved changes.
create index if not exists loot_activity_events_buy_history_idx
  on public.loot_activity_events (buy_transaction_id, created_at desc, id desc);
create index if not exists loot_activity_events_customer_history_idx
  on public.loot_activity_events (customer_id, created_at desc, id desc)
  where buy_transaction_id is null;

drop policy if exists "Authenticated users can manage loot activity events" on public.loot_activity_events;
create policy employee_read_activity on public.loot_activity_events for select to authenticated
  using (public.employee_can_use_tools());
create policy employee_append_activity on public.loot_activity_events for insert to authenticated
  with check (public.employee_can_use_tools() and actor_user_id = auth.uid());
revoke update, delete, truncate on public.loot_activity_events from authenticated, anon;
grant select, insert on public.loot_activity_events to authenticated;

create function public.set_activity_actor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.actor_user_id := auth.uid();
    select display_name into new.actor_label from public.loot_staff_profiles where user_id = auth.uid();
    if new.actor_label is null then
      select display_name into new.actor_label from public.reservation_profiles where id = auth.uid();
    end if;
    new.actor_label := coalesce(new.actor_label, 'Signed-in user');
  else
    new.actor_label := coalesce(new.actor_label, 'System');
  end if;
  return new;
end;
$$;
revoke all on function public.set_activity_actor() from public, anon, authenticated;
create trigger activity_actor before insert on public.loot_activity_events
  for each row execute function public.set_activity_actor();

create function public.audit_app_record_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  previous jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  current_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  record_data jsonb;
  changed text[];
  safe_fields text[] := array[
    'id','customer_id','transaction_id','buy_transaction_id','card_show_transaction_id',
    'reservation_id','release_id','product_id','category_id','staff_id','role','sort_order',
    'name','title','game','label','buy_type','buy_items','format','quantity','status',
    'transaction_date','submitted_at','appraised_value','cash_offer','bulk_appraised_value',
    'bulk_cash_offer','total_appraised_value','total_cash_offer','payout_percentage','store_margin',
    'priced_card_count','is_in_progress','cash_ready','contact_status','customer_decision',
    'intake_completed_at','pricing_completed_at','decision_recorded_at','direction','amount',
    'entry_at','entry_date','payment_method','transaction_type','release_date','is_active',
    'is_buying','is_published','is_admin','admin_access','manage_authority','high_value_approval',
    'threshold','prepared_at','collected_at','action','source'
  ];
  safe_before jsonb;
  safe_after jsonb;
  buy_id uuid;
  old_buy_id uuid;
  customer uuid;
  verb text := case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end;
  event_metadata jsonb;
begin
  select array_agg(key order by key) into changed
  from (select jsonb_object_keys(previous || current_row) as key) fields
  where key not in ('updated_at', 'customer_lookup')
    and previous->key is distinct from current_row->key;
  if changed is null then return null; end if;

  record_data := case when tg_op = 'DELETE' then previous else current_row end;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into safe_before
    from jsonb_each(previous) where key = any(safe_fields) and key = any(changed);
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into safe_after
    from jsonb_each(current_row) where key = any(safe_fields) and key = any(changed);
  -- Sensitive fields are recorded by name only, never by value.
  event_metadata := jsonb_build_object('source', 'database', 'table', tg_table_name,
    'record_id', record_data->>'id', 'operation', tg_op, 'changed_fields', changed,
    'before', safe_before, 'after', safe_after);

  if tg_table_name = 'loot_buy_transactions' then
    buy_id := (record_data->>'id')::uuid;
  elsif tg_table_name in ('loot_buy_transaction_staff', 'loot_buy_transaction_photos', 'loot_buy_photos') then
    buy_id := (record_data->>'transaction_id')::uuid;
    old_buy_id := (previous->>'transaction_id')::uuid;
  else
    buy_id := (record_data->>'buy_transaction_id')::uuid;
    old_buy_id := (previous->>'buy_transaction_id')::uuid;
  end if;
  event_metadata := event_metadata || jsonb_build_object('buy_transaction_id', buy_id);
  customer := (record_data->>'customer_id')::uuid;
  if tg_table_name = 'loot_customers' then customer := (record_data->>'id')::uuid; end if;
  if buy_id is not null then
    select customer_id into customer from public.loot_buy_transactions where id = buy_id;
    if not found then buy_id := null; end if;
  end if;
  if customer is not null and not exists(select 1 from public.loot_customers where id = customer) then customer := null; end if;

  insert into public.loot_activity_events(action, description, customer_id, buy_transaction_id, metadata)
  values(tg_table_name || '_' || verb,
    initcap(replace(regexp_replace(tg_table_name, '^loot_', ''), '_', ' ')) || ' ' || verb,
    customer, buy_id, event_metadata);
  if old_buy_id is not null and old_buy_id is distinct from buy_id then
    insert into public.loot_activity_events(action, description, customer_id, buy_transaction_id, metadata)
    select tg_table_name || '_' || verb, 'Linked buy record ' || verb, b.customer_id, b.id, event_metadata
    from public.loot_buy_transactions b where b.id = old_buy_id;
  end if;
  return null;
end;
$$;
revoke all on function public.audit_app_record_change() from public, anon, authenticated;

do $$
declare entity record;
begin
  for entity in select tablename from pg_tables where schemaname = 'public'
    and tablename <> 'loot_activity_events' loop
    execute format('create trigger app_record_audit after insert or update or delete on public.%I for each row execute function public.audit_app_record_change()', entity.tablename);
  end loop;
end;
$$;
notify pgrst, 'reload schema';
