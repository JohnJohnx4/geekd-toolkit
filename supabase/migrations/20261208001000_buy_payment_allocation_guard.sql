create function public.guard_buy_payment_allocation() returns trigger language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; allocated numeric;
begin
 if new.buy_transaction_id is null then return new; end if;
 select * into b from public.loot_buy_transactions where id=new.buy_transaction_id for update;
 if tg_table_name='loot_safe_cash_entries' then
   if new.direction <> 'out' or new.returned_at is not null then return new; end if;
   select coalesce(sum(amount),0) into allocated from public.loot_safe_cash_entries where buy_transaction_id=b.id and id<>new.id and direction='out' and returned_at is null;
   allocated:=allocated+public.buy_checks_prepared(b.id);
 else
   if new.status='returned' then return new; end if;
   select coalesce(sum(amount),0) into allocated from public.loot_check_entries where buy_transaction_id=b.id and id<>new.id and status <> 'returned';
   allocated:=allocated+public.buy_cash_prepared(b.id);
 end if;
 if allocated+new.amount>b.total_cash_offer then raise exception 'Payments exceed the agreed payout.'; end if;
 return new;
end;
$$;
revoke all on function public.guard_buy_payment_allocation() from public,anon,authenticated;
create trigger guard_buy_cash_allocation before insert or update on public.loot_safe_cash_entries for each row execute function public.guard_buy_payment_allocation();
create trigger guard_buy_check_allocation before insert or update on public.loot_check_entries for each row execute function public.guard_buy_payment_allocation();
