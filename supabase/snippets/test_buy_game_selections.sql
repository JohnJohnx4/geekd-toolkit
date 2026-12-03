begin;
do $$
declare game uuid; seller uuid; buy uuid; selections jsonb; label text;
begin
 insert into public.loot_buy_categories(name,slug,is_active,is_buying) values('Test game','test-game-selection',true,true) returning id into game;
 insert into public.loot_customers(name) values('Game selection test') returning id into seller;
 selections := jsonb_build_array(jsonb_build_object('category_id',game,'format','singles'), jsonb_build_object('category_id',game,'format','sealed'));
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(seller,'placeholder',selections) returning id,buy_type into buy,label;
 if label <> 'Test game - Singles, Test game - Sealed Product' then raise exception 'Incorrect game label'; end if;
 begin
   insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(seller,'placeholder', selections || jsonb_build_array(selections->0));
   raise exception 'Duplicate selection accepted';
 exception when raise_exception then if sqlerrm <> 'Duplicate game selection.' then raise; end if; end;
 update public.loot_buy_categories set is_buying = false where id = game;
 update public.loot_buy_transactions set notes = 'Existing records remain editable' where id = buy;
 begin
   insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(seller,'placeholder',selections);
   raise exception 'Unavailable game accepted';
 exception when raise_exception then if sqlerrm <> 'Selected game is not currently available for buying.' then raise; end if; end;
end;
$$;
rollback;
