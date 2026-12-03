alter table public.loot_buy_transactions add column buy_items jsonb not null default '[]'::jsonb
 check(jsonb_typeof(buy_items) = 'array');
create function public.validate_buy_game_selections()
returns trigger language plpgsql set search_path = public as $$
declare item jsonb; game public.loot_buy_categories%rowtype; labels text[] := '{}'; seen text[] := '{}'; identity text;
begin
 if jsonb_typeof(new.buy_items) <> 'array' then raise exception 'Game selections must be a list.'; end if;
 if tg_op = 'UPDATE' and new.buy_items = old.buy_items then
   if jsonb_array_length(new.buy_items) > 0 and new.buy_type is distinct from old.buy_type then
     raise exception 'Update the structured game selections rather than the buy-type label.';
   end if;
   return new;
 end if;
 if jsonb_array_length(new.buy_items) = 0 then return new; end if;
 for item in select value from jsonb_array_elements(new.buy_items) loop
   if item->>'format' not in ('singles', 'sealed') or item->>'format' is null then raise exception 'Invalid product type.'; end if;
   select * into game from public.loot_buy_categories where id = (item->>'category_id')::uuid and is_active and is_buying and slug <> 'sealed-product';
   if not found then raise exception 'Selected game is not currently available for buying.'; end if;
   identity := game.id::text || ':' || (item->>'format');
   if identity = any(seen) then raise exception 'Duplicate game selection.'; end if;
   seen := array_append(seen, identity);
   labels := array_append(labels, game.name || ' - ' || case when item->>'format' = 'singles' then 'Singles' else 'Sealed Product' end);
 end loop;
 new.buy_type := array_to_string(labels, ', ');
 return new;
end;
$$;
create trigger validate_buy_game_selections before insert or update of buy_items, buy_type
 on public.loot_buy_transactions for each row execute function public.validate_buy_game_selections();
notify pgrst, 'reload schema';
