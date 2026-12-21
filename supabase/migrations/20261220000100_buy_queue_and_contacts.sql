create table public.loot_buy_workflow_settings (
 id boolean primary key default true check(id),
 warning_days integer not null default 2 check(warning_days between 1 and 365),
 severe_days integer not null default 5 check(severe_days between 2 and 365),
 follow_up_days integer not null default 5 check(follow_up_days between 1 and 365),
 check(severe_days > warning_days)
);
insert into public.loot_buy_workflow_settings(id) values(true);
alter table public.loot_buy_workflow_settings enable row level security;
grant select, update on public.loot_buy_workflow_settings to authenticated;
create policy employee_read_buy_settings on public.loot_buy_workflow_settings for select to authenticated using(public.employee_can_use_tools());
create policy admin_update_buy_settings on public.loot_buy_workflow_settings for update to authenticated
 using(public.has_employee_permission('admin_access')) with check(public.has_employee_permission('admin_access'));
create trigger app_record_audit after update on public.loot_buy_workflow_settings for each row execute function public.audit_app_record_change();

create table public.loot_buy_contact_attempts (
 id uuid primary key default gen_random_uuid(),
 buy_transaction_id uuid not null references public.loot_buy_transactions(id) on delete cascade,
 outcome text not null check(outcome in ('answered','left_message','no_answer')),
 contacted_at timestamptz not null default now(),
 contacted_by uuid references auth.users(id) on delete set null default auth.uid(),
 staff_label text not null
);
create index buy_contact_latest_idx on public.loot_buy_contact_attempts(buy_transaction_id,contacted_at desc);
alter table public.loot_buy_contact_attempts enable row level security;
grant select on public.loot_buy_contact_attempts to authenticated;
create policy employee_read_buy_contacts on public.loot_buy_contact_attempts for select to authenticated using(public.employee_can_use_tools());

create function public.record_loot_buy_contact(p_transaction_id uuid,p_outcome text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.loot_buy_transactions%rowtype; actor text;
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 if p_outcome not in ('answered','left_message','no_answer') or p_outcome is null then raise exception 'Choose a contact outcome.'; end if;
 select * into b from public.loot_buy_transactions where id=p_transaction_id for update;
 if not found then raise exception 'Buy was not found.'; end if;
 if public.loot_buy_stage(b) <> 'ready_for_pickup' then raise exception 'Prepare the full payment before contacting the customer for pickup.'; end if;
 select display_name into actor from public.loot_staff_profiles where user_id=auth.uid();
 insert into public.loot_buy_contact_attempts(buy_transaction_id,outcome,staff_label)
 values(b.id,p_outcome,coalesce(actor,'Employee'));
 update public.loot_buy_transactions set contact_status=case when p_outcome='no_answer' then 'no_answer' else 'contacted_awaiting_pickup' end,updated_at=now() where id=b.id;
 insert into public.loot_activity_events(action,description,customer_id,buy_transaction_id,metadata)
 values('buy_contact_recorded',case p_outcome when 'answered' then 'Customer answered pickup call' when 'left_message' then 'Pickup message left for customer' else 'Customer did not answer; no message left' end,
 b.customer_id,b.id,jsonb_build_object('outcome',p_outcome,'contacted_at',now()));
end;
$$;
revoke all on function public.record_loot_buy_contact(uuid,text) from public,anon;
grant execute on function public.record_loot_buy_contact(uuid,text) to authenticated;

create function public.loot_buy_contact_summary()
returns table(buy_transaction_id uuid,last_contact_at timestamptz,outcome text,staff_label text)
language sql stable security invoker set search_path = public as $$
 select distinct on(a.buy_transaction_id) a.buy_transaction_id,a.contacted_at,a.outcome,a.staff_label
 from public.loot_buy_contact_attempts a join public.loot_buy_transactions b on b.id=a.buy_transaction_id
 where a.contacted_at >= coalesce(b.pricing_completed_at,b.submitted_at)
 order by a.buy_transaction_id,a.contacted_at desc,a.id desc;
$$;
revoke all on function public.loot_buy_contact_summary() from public,anon;
grant execute on function public.loot_buy_contact_summary() to authenticated;
notify pgrst,'reload schema';
