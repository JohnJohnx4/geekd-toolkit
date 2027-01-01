-- Transfer one or more denominations as one retryable transaction.
create function public.record_safe_rolls(p_id uuid,p_incoming boolean,p_rolls jsonb,p_notes text)
returns void language plpgsql security definer set search_path=public as $$
declare
  item record;
  movement_id uuid:=p_id;
begin
  if not public.employee_can_use_tools() then raise exception 'Employee access required.'; end if;
  if p_id is null or p_incoming is null or jsonb_typeof(p_rolls) is distinct from 'object' or p_rolls='{}'::jsonb then
    raise exception 'Enter at least one roll.';
  end if;
  perform pg_advisory_xact_lock(194621,1);
  -- The first transfer has the request ID. Its presence means the entire batch committed.
  if exists(select from public.loot_safe_cash_entries where id=p_id and created_by=auth.uid()
    and transfer_id=p_id and reason='Coins') then return; end if;
  if exists(select from public.loot_safe_cash_entries where id=p_id) then raise exception 'Request ID already used.'; end if;
  for item in select key,value from jsonb_each_text(p_rolls) order by key loop
    if item.key not in ('1','5','10','25') or item.value is null or item.value !~ '^([1-9][0-9]{0,3}|10000)$' then
      raise exception 'Invalid coin denomination or roll count.';
    end if;
    perform public.record_cash_movement(movement_id,
      case when p_incoming then 'register' else 'coins' end,
      case when p_incoming then 'coins' else 'register' end,
      null,'Coins',p_notes,item.key::integer,item.value::integer);
    movement_id:=gen_random_uuid();
  end loop;
end;
$$;
revoke all on function public.record_safe_rolls(uuid,boolean,jsonb,text) from public,anon;
grant execute on function public.record_safe_rolls(uuid,boolean,jsonb,text) to authenticated;
notify pgrst,'reload schema';
