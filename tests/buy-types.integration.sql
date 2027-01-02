begin;
-- Simulate a record created before the structured selection requirement.
alter table public.loot_buy_transactions disable trigger validate_buy_game_selections;
insert into public.loot_customers(id, name) values ('00000000-0000-0000-0000-000000000811', 'Legacy type test');
insert into public.loot_buy_transactions(id, customer_id, buy_type)
values ('00000000-0000-0000-0000-000000000812','00000000-0000-0000-0000-000000000811','Pokemon');
alter table public.loot_buy_transactions enable trigger validate_buy_game_selections;

do $$
declare
  seller uuid := '00000000-0000-0000-0000-000000000811';
  buy uuid := '00000000-0000-0000-0000-000000000812';
  game uuid := (select id from public.loot_buy_categories where slug='pokemon');
  unknown_items jsonb := jsonb_build_array(jsonb_build_object('category_id',game,'format','unspecified'));
  singles jsonb := jsonb_build_array(jsonb_build_object('category_id',game,'format','singles'));
  sealed jsonb := jsonb_build_array(jsonb_build_object('category_id',game,'format','sealed'));
  fingerprint text;
  stored public.loot_buy_transactions%rowtype;
begin
  if public.legacy_buy_items('Pokemon') <> unknown_items or
     public.legacy_buy_items('Pokemon - Sealed Product, Pokemon - Singles, Pokemon') <> sealed || singles or
     public.legacy_buy_items('Pokemon, unrecognized') <> '[]' then
    raise exception 'Legacy type resolution is incorrect';
  end if;
  select public.buy_authorization_fingerprint(b) into fingerprint from public.loot_buy_transactions b where id=buy;
  update public.loot_buy_transactions set buy_items=public.legacy_buy_items(buy_type) where id=buy returning * into stored;
  if stored.buy_items <> unknown_items or public.buy_authorization_fingerprint(stored) <> fingerprint then
    raise exception 'Normalization lost the game or changed the approval fingerprint';
  end if;

  begin
    insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(seller,'Pokemon',unknown_items);
    raise exception 'New buy accepted an unrecorded format';
  exception when raise_exception then if sqlerrm <> 'Invalid product type.' then raise; end if;
  end;
  begin
    insert into public.loot_buy_transactions(customer_id,buy_type) values(seller,'Pokemon');
    raise exception 'New buy accepted text only';
  exception when raise_exception then if sqlerrm <> 'Select at least one buy type.' then raise; end if;
  end;
  begin
    update public.loot_buy_transactions set buy_items=unknown_items || sealed where id=buy;
    raise exception 'Unrecorded format was retained alongside a recorded format';
  exception when raise_exception then if sqlerrm <> 'Replace the unrecorded format with the actual product type.' then raise; end if;
  end;
  update public.loot_buy_transactions set notes='Still editable',buy_type='Pokemon' where id=buy;
  update public.loot_buy_categories set is_buying=false where id=game;
  update public.loot_buy_transactions set buy_items=sealed,buy_type='not trusted' where id=buy returning * into stored;
  if stored.buy_type <> 'Pokemon - Sealed Product' or stored.buy_items <> sealed then
    raise exception 'Confirmation did not synchronize structured selection and display label';
  end if;
end $$;
rollback;
