-- Acceptance frees the tablet slot regardless of the resulting buy's stage.
create or replace function public.has_open_seller_request(p_phone text) returns boolean
language sql stable set search_path=public as $$
  select exists (
    select from public.loot_customer_buy_submissions
    where phone=p_phone and tablet_id is not null and status='submitted'
  );
$$;
