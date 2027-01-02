-- Older rows stored only display text. Keep the original label (part of payout
-- approvals), and recover only games and formats actually supported by that text.
create function public.legacy_buy_items(p_label text) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  label text;
  game_key text;
  game_id uuid;
  product_format text;
  item jsonb;
  selections jsonb := '[]';
begin
  foreach label in array regexp_split_to_array(coalesce(p_label, ''), ',') loop
    label := trim(label);
    product_format := case
      when label ~* '-[[:space:]]*singles$' then 'singles'
      when label ~* '-[[:space:]]*sealed([[:space:]]+product)?$' then 'sealed'
      else 'unspecified'
    end;
    game_key := regexp_replace(translate(lower(regexp_replace(label,
      '-[[:space:]]*(singles|sealed([[:space:]]+product)?)$', '', 'i')), chr(233), 'e'),
      '[^a-z0-9]', '', 'g');
    game_key := case game_key
      when 'magic' then 'magicthegathering'
      when 'mtg' then 'magicthegathering'
      when 'disneylorcana' then 'lorcana'
      else game_key end;

    select (array_agg(id))[1] into game_id
    from public.loot_buy_categories
    where slug <> 'sealed-product' and game_key in (
      regexp_replace(slug, '[^a-z0-9]', '', 'g'),
      regexp_replace(translate(lower(name), chr(233), 'e'), '[^a-z0-9]', '', 'g'))
    having count(*) = 1;
    -- Do not silently drop unrecognized or ambiguous games from a mixed buy.
    if game_id is null then return '[]'; end if;
    item := jsonb_build_object('category_id', game_id, 'format', product_format);
    if not selections @> jsonb_build_array(item) then selections := selections || jsonb_build_array(item); end if;
  end loop;

  return coalesce((
    select jsonb_agg(entry order by position)
    from jsonb_array_elements(selections) with ordinality as s(entry, position)
    where entry->>'format' <> 'unspecified' or not exists (
      select from jsonb_array_elements(selections) explicit
      where explicit->>'category_id' = entry->>'category_id' and explicit->>'format' <> 'unspecified')
  ), '[]');
end;
$$;
revoke all on function public.legacy_buy_items(text) from public, anon, authenticated;

create or replace function public.validate_buy_game_selections()
returns trigger language plpgsql set search_path = public as $$
declare
  item jsonb;
  game public.loot_buy_categories%rowtype;
  labels text[] := '{}';
  seen text[] := '{}';
  identity text;
  product_format text;
  retained boolean;
begin
  if jsonb_typeof(new.buy_items) is distinct from 'array' then raise exception 'Game selections must be a list.'; end if;
  if tg_op = 'UPDATE' then
    if new.buy_items = old.buy_items then
      if new.buy_type is distinct from old.buy_type then
        raise exception 'Update the structured game selections rather than the buy-type label.';
      end if;
      return new;
    end if;
    if current_user in ('postgres', 'supabase_admin') and old.buy_items = '[]' and new.buy_type = old.buy_type then
      if new.buy_items = public.legacy_buy_items(old.buy_type) then return new; end if;
    end if;
  end if;
  if new.buy_items = '[]' then raise exception 'Select at least one buy type.'; end if;

  for item in select value from jsonb_array_elements(new.buy_items) loop
    product_format := item->>'format';
    retained := tg_op = 'UPDATE' and old.buy_items @> jsonb_build_array(item);
    if product_format is null or product_format not in ('singles', 'sealed', 'unspecified')
      or (product_format = 'unspecified' and not retained) then
      raise exception 'Invalid product type.';
    end if;
    select * into game from public.loot_buy_categories where id = (item->>'category_id')::uuid
      and slug <> 'sealed-product' and ((is_active and is_buying) or retained
        or (tg_op = 'UPDATE' and old.buy_items @> jsonb_build_array(
          jsonb_build_object('category_id', id, 'format', 'unspecified'))));
    if not found then raise exception 'Selected game is not currently available for buying.'; end if;
    identity := game.id::text || ':' || product_format;
    if identity = any(seen) then raise exception 'Duplicate game selection.'; end if;
    seen := array_append(seen, identity);
    if product_format = 'unspecified' and exists (
      select from jsonb_array_elements(new.buy_items) other
      where other->>'category_id' = game.id::text and other->>'format' in ('singles', 'sealed')
    ) then raise exception 'Replace the unrecorded format with the actual product type.'; end if;
    labels := array_append(labels, game.name || case product_format
      when 'singles' then ' - Singles' when 'sealed' then ' - Sealed Product' else '' end);
  end loop;
  new.buy_type := array_to_string(labels, ', ');
  return new;
end;
$$;

with recoverable as materialized (
  select id, public.legacy_buy_items(buy_type) as items
  from public.loot_buy_transactions where buy_items = '[]'
)
update public.loot_buy_transactions buy set buy_items = r.items
from recoverable r where buy.id = r.id and r.items <> '[]';

notify pgrst, 'reload schema';
