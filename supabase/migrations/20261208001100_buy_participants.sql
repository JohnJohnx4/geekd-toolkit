create function public.loot_buy_participants(p_transaction_id uuid)
returns table(participant_id text, display_name text)
language plpgsql security definer set search_path = public as $$
begin
 if not public.employee_can_use_tools() then raise exception 'Employee access is required.'; end if;
 if not exists(select 1 from public.loot_buy_transactions where id=p_transaction_id) then raise exception 'Buy was not found.'; end if;
 return query
 with touches as (
   select e.actor_user_id as user_id, e.actor_user_id::text as key, e.actor_label as label, e.created_at as touched_at
   from public.loot_activity_events e where e.buy_transaction_id=p_transaction_id and e.actor_user_id is not null
   union all
   select s.user_id, coalesce(s.user_id::text,'staff:'||s.id::text),s.display_name,a.created_at
   from public.loot_buy_transaction_staff a join public.loot_staff_profiles s on s.id=a.staff_id where a.transaction_id=p_transaction_id
   union all
   select b.created_by,b.created_by::text,null,b.created_at from public.loot_buy_transactions b where b.id=p_transaction_id and b.created_by is not null
   union all
   select c.created_by,c.created_by::text,c.staff_label,c.created_at from public.loot_safe_cash_entries c where c.buy_transaction_id=p_transaction_id and c.created_by is not null
   union all
   select c.returned_by,c.returned_by::text,null,c.returned_at from public.loot_safe_cash_entries c where c.buy_transaction_id=p_transaction_id and c.returned_by is not null
   union all
   select c.prepared_by,c.prepared_by::text,null,c.prepared_at from public.loot_check_entries c where c.buy_transaction_id=p_transaction_id and c.prepared_by is not null
   union all
   select c.collected_by,c.collected_by::text,null,c.collected_at from public.loot_check_entries c where c.buy_transaction_id=p_transaction_id and c.collected_by is not null
   union all
   select c.returned_by,c.returned_by::text,null,c.returned_at from public.loot_check_entries c where c.buy_transaction_id=p_transaction_id and c.returned_by is not null
   union all
   select p.uploaded_by,p.uploaded_by::text,null,p.created_at from public.loot_buy_photos p where p.transaction_id=p_transaction_id and p.uploaded_by is not null
 ), people as (
   select t.key,min(t.touched_at) as first_touch,
     coalesce(max(s.display_name),max(r.display_name),(array_agg(t.label order by t.touched_at desc) filter(where t.label is not null))[1],'Former employee') as name
   from touches t left join public.loot_staff_profiles s on s.user_id=t.user_id
   left join public.reservation_profiles r on r.id=t.user_id group by t.key
 ) select p.key,p.name from people p order by p.first_touch,p.name,p.key;
end;
$$;
revoke all on function public.loot_buy_participants(uuid) from public,anon;
grant execute on function public.loot_buy_participants(uuid) to authenticated;
notify pgrst,'reload schema';
