create function public.redact_activity_metadata(value jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare result jsonb; item record;
begin
  if jsonb_typeof(value) = 'object' then
    result := '{}'::jsonb;
    for item in select * from jsonb_each(value) loop
      result := result || jsonb_build_object(item.key, case when lower(item.key) = any(array[
        'government_id_number','government_id_issuing_state','government_id_type','customer_id_number',
        'phone','customer_phone','email','contact','employee_contact','password','old_password','new_password',
        'access_token','refresh_token','secret','secret_key','image_path','thumbnail_path','public_url',
        'object_path','content_html','notes','pricing_notes'
      ]) then to_jsonb('[redacted]'::text) else public.redact_activity_metadata(item.value) end);
    end loop;
    return result;
  elsif jsonb_typeof(value) = 'array' then
    select coalesce(jsonb_agg(public.redact_activity_metadata(element)), '[]'::jsonb) into result
      from jsonb_array_elements(value) element;
    return result;
  end if;
  return value;
end;
$$;
revoke all on function public.redact_activity_metadata(jsonb) from public, anon, authenticated;

create function public.sanitize_activity_metadata()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.metadata := public.redact_activity_metadata(new.metadata);
  return new;
end;
$$;
revoke all on function public.sanitize_activity_metadata() from public, anon, authenticated;
create trigger activity_metadata before insert on public.loot_activity_events
  for each row execute function public.sanitize_activity_metadata();
