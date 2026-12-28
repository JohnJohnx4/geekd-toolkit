alter table public.loot_buy_contact_attempts drop constraint loot_buy_contact_attempts_outcome_check;
alter table public.loot_buy_contact_attempts add constraint loot_buy_contact_attempts_outcome_check
 check(outcome in ('answered','left_message','no_answer','in_person'));

create or replace function public.record_loot_buy_contact(p_transaction_id uuid,p_outcome text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; actor text;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 if p_outcome not in ('answered','left_message','no_answer','in_person') or p_outcome is null then raise exception 'Choose a contact outcome.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) <> 'ready_for_pickup' then raise exception 'Prepare the full payment before contacting the customer for pickup.'; end if;
 select display_name into actor from public.loot_staff_profiles where user_id=auth.uid();
 insert into public.loot_buy_contact_attempts(buy_transaction_id,outcome,staff_label)
 values(b.id,p_outcome,coalesce(actor,'Employee'));
 update public.loot_buy_transactions set contact_status=case when p_outcome='no_answer' then 'no_answer' else 'contacted_awaiting_pickup' end,updated_at=now() where id=b.id;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_contact_recorded',case p_outcome when 'in_person' then 'Offer discussed with customer in person' when 'answered' then 'Customer answered pickup call' when 'left_message' then 'Pickup message left for customer' else 'Customer did not answer; no message left' end,
 b.customer_id,b.id,jsonb_build_object('outcome',p_outcome,'contacted_at',now()));
end;
$$;
notify pgrst,'reload schema';
