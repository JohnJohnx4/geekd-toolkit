alter table public.register_cash_sessions add column safe_rolls jsonb;

-- Keep the original register validation private; a shift and its roll count commit together.
alter function public.finish_register_cash_session(uuid,date,text,jsonb,text,jsonb) rename to finish_register_core;
revoke all on function public.finish_register_core(uuid,date,text,jsonb,text,jsonb) from authenticated,anon,public;

create function public.finish_register_cash_session(p_id uuid,p_day date,p_phase text,p_tills jsonb,p_notes text,p_buy jsonb,p_rolls jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare
  roll_id uuid:=gen_random_uuid();
  prior boolean;
  counted public.loot_cash_counts%rowtype;
begin
  perform pg_advisory_xact_lock(194621,1);
  prior:=exists(select from public.register_cash_sessions where id=p_id);
  perform public.finish_register_core(p_id,p_day,p_phase,p_tills,p_notes,p_buy);
  if prior then return; end if;
  if jsonb_typeof(p_rolls) is distinct from 'object' or not (p_rolls ?& array['1','5','10','25']) then
    raise exception 'Count all four coin roll denominations.';
  end if;
  perform public.save_safe_count(roll_id,p_day,'coins',p_phase,p_rolls,p_notes);
  select * into strict counted from public.loot_cash_counts where id=roll_id;
  update public.register_cash_sessions set safe_rolls=jsonb_build_object(
    'id',roll_id,'counts',p_rolls,'counted_cents',counted.counted_amount*100,'expected_cents',counted.expected_amount*100)
  where id=p_id;
end;
$$;
revoke all on function public.finish_register_cash_session(uuid,date,text,jsonb,text,jsonb,jsonb) from public,anon;
grant execute on function public.finish_register_cash_session(uuid,date,text,jsonb,text,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
