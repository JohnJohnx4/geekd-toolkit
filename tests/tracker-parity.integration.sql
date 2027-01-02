-- All writes roll back. Requires an active local manager profile.
begin;
with customer as (insert into public.loot_customers(name) values('Fixture Parity') returning id)
select set_config('test.parity_customer',id::text,true) from customer;
select set_config('request.jwt.claims',jsonb_build_object('sub',user_id,'role','authenticated')::text,true)
 from public.loot_staff_profiles where role='super_admin' and is_active and user_id is not null limit 1;
set local role authenticated;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); drop_id uuid:=gen_random_uuid();
 today date:=((now() at time zone 'America/New_York')-interval '6 hours')::date;
 report jsonb; person uuid; buy uuid; pending integer; group_cards jsonb; item public.loot_buy_categories;
begin
 if not public.tracker_manager() then raise exception 'Need active test manager'; end if;
 insert into public.loot_consignments(id,employee_name,tcg,card_name,approved_by,date_consigned,asking_price)
 values(a,'Fixture','A','A','Fixture',today,100),(b,'Fixture','A','B','Fixture',today,100);
 group_cards:=jsonb_build_array(jsonb_build_object('id',a,'price',100,'percent',70),jsonb_build_object('id',b,'price',100,'percent',80));
 perform public.process_consignment('sell',group_cards,today);
 begin
   perform public.process_consignment('pay',group_cards,today,'check',null,2.5);
   raise exception 'Missing check accepted';
 exception when others then if sqlerrm not like 'Check payout%' then raise; end if; end;
 perform public.process_consignment('pay',group_cards,today,'check','123',2.5);
 if (select sum(payout_amount) from public.loot_consignments where id in(a,b))<>146.25 then raise exception 'Split wrong'; end if;
 begin
   perform public.process_consignment('pay',group_cards,today,'cash');
   raise exception 'Paid twice';
 exception when others then if sqlerrm not like 'Card status changed%' then raise; end if; end;
 insert into public.loot_employee_trades(transaction_date,employee_name,priced_by,approved_by,received_description,given_description,received_value,given_value)
 values(today,'Test','Test','Test','A','B',100,95);
 begin
   insert into public.loot_employee_trades(transaction_date,employee_name,priced_by,approved_by,received_description,given_description,received_value,given_value)
   values(today,'Test','Test','Test','A','B',100,94.99);
   raise exception 'Excess difference accepted';
 exception when check_violation then null;end;
 insert into public.loot_singles_adjustments(transaction_date,label,entry_type,amount) values(today,'Fixture','sale',25);
 select * into strict item from public.loot_buy_categories where is_active and is_buying and slug<>'sealed-product' order by sort_order,id limit 1;
 person:=current_setting('test.parity_customer')::uuid;
 insert into public.loot_buy_transactions(customer_id,buy_type,buy_items) values(person,item.name||' - Singles',
 jsonb_build_array(jsonb_build_object('category_id',item.id,'format','singles'))) returning id into buy;
 perform public.transition_loot_buy(buy,'start','','needs_pricing');
 perform public.pass_loot_buy(buy,false);
 if not exists(select from public.loot_buy_transaction_summary where id=buy and passed_on and cash_ready) then raise exception 'Pass failed';end if;
 perform public.record_loot_buy_contact(buy,'answered');
 perform public.pass_loot_buy(buy,true);
 if not exists(select from public.loot_buy_transaction_summary where id=buy and customer_decision='declined') then raise exception 'Return failed';end if;
 report:=public.safe_history(true,null,null,null,null,0);
 pending:=(report->>'pending')::int;
 perform public.record_cash_movement(drop_id,'external','register',105,'Deposit');
 if jsonb_array_length(public.register_cash_workspace()->'pending')<>pending+1 then raise exception 'Deposit missing';end if;
 perform public.deposit_register_batch(array[drop_id],'test batch');
 perform public.deposit_register_batch(array[drop_id],'test batch');
 if (public.safe_history(true,null,null,null,null,0)->>'pending')::int<>pending then raise exception 'Deposit did not clear';end if;
 perform public.record_cash_count(gen_random_uuid(),today,'buy','opening','{"10000":3}');
 perform public.record_cash_movement(gen_random_uuid(),'external','buy',20,'Cash for Safe');
 perform public.record_cash_movement(gen_random_uuid(),'buy','external',15,'Buy');
 report:=public.cash_ledger_day();
 if (report#>>'{totals,buy,closing}')::numeric is distinct from 305 or (report#>>'{totals,buy,expected}')::numeric is distinct from 285 then
   raise exception 'Count anchor or chain incorrect: %',report#>'{totals,buy}';end if;
 if public.tracker_daily_summary()->>'poster' is null then raise exception 'Missing author';end if;
 group_cards:=jsonb_build_array(jsonb_build_object('customer','Receipt Fixture','phone','2025550198','date',today-1,'market',30,'paid',20,'type',item.name||' - Singles'));
 select count(*) into pending from public.loot_safe_cash_entries;
 if public.import_buy_receipts(group_cards)<>1 then raise exception 'Missing receipt';end if;
 begin
   perform public.import_buy_receipts(group_cards);
   raise exception 'Duplicate receipt accepted';
 exception when others then if sqlerrm not like '%duplicate%' then raise; end if;end;
 if (select count(*) from public.loot_safe_cash_entries)<>pending then raise exception 'Receipt debited the safe';end if;
end $$;
rollback;
