create or replace function public.redact_activity_metadata(value jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare result jsonb; item record;
begin
  if jsonb_typeof(value) = 'object' then
    result := '{}'::jsonb;
    for item in select * from jsonb_each(value) loop
      result := result || jsonb_build_object(item.key, case when lower(item.key) = any(array[
        'government_id_number','government_id_issuing_state','government_id_type','customer_id_number',
        'phone','customer_phone','email','contact','employee_contact','password','old_password','new_password',
        'access_token','refresh_token','secret','secret_key','image_path','thumbnail_path','public_url','photo_urls','legacy_photo_urls',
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

-- Older buy snapshots could have included public links in arrays.
update public.loot_activity_events set metadata=public.redact_activity_metadata(metadata)
where metadata::text ~ '"(photo_urls|legacy_photo_urls)"[[:space:]]*:'
  and metadata is distinct from public.redact_activity_metadata(metadata);
