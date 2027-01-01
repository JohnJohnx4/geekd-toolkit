alter table public.reservation_products
  add column if not exists quantity integer not null default 1;

alter table public.reservation_products
  add constraint reservation_products_quantity_positive check (quantity > 0);

notify pgrst, 'reload schema';
