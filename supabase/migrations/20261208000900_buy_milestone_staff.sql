create function public.record_buy_milestone_staff() returns trigger language plpgsql security definer set search_path = public as $$
declare employee uuid; milestone_role text;
begin
 select id into employee from public.loot_staff_profiles where user_id=auth.uid() and is_active;
 if employee is null then return new; end if;
 if new.contact_status='picked_up' and old.contact_status <> 'picked_up' and not old.payment_reconciliation_required then milestone_role:='purchaser';
 elsif new.pricing_completed_at is not null and new.pricing_completed_at is distinct from old.pricing_completed_at then milestone_role:='priced_by';
 else return new; end if;
 insert into public.loot_buy_transaction_staff(transaction_id,staff_id,role,sort_order)
 select new.id,employee,milestone_role,0 where not exists(select 1 from public.loot_buy_transaction_staff where transaction_id=new.id and staff_id=employee and role=milestone_role);
 return new;
end;
$$;
revoke all on function public.record_buy_milestone_staff() from public,anon,authenticated;
create trigger record_buy_milestone_staff after update on public.loot_buy_transactions for each row execute function public.record_buy_milestone_staff();
