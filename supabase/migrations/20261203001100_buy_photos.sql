insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('buy-transaction-images', 'buy-transaction-images', false, 10485760, array['image/jpeg'])
on conflict (id) do nothing;

create table public.loot_buy_photos (
  id uuid primary key,
  transaction_id uuid not null references public.loot_buy_transactions(id) on delete cascade,
  image_path text not null unique,
  thumbnail_path text not null unique,
  uploaded_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  check (image_path = transaction_id::text || '/' || id::text || '/image.jpg'),
  check (thumbnail_path = transaction_id::text || '/' || id::text || '/thumbnail.jpg')
);
create index loot_buy_photos_transaction_idx on public.loot_buy_photos(transaction_id, created_at);
alter table public.loot_buy_photos enable row level security;
grant select, insert on public.loot_buy_photos to authenticated;
create policy employee_read_buy_photos on public.loot_buy_photos for select to authenticated
using (public.employee_can_use_tools());
create policy employee_attach_buy_photos on public.loot_buy_photos for insert to authenticated
with check (public.employee_can_use_tools() and uploaded_by = auth.uid());

create policy employee_buy_photo_storage on storage.objects for all to authenticated
using (bucket_id = 'buy-transaction-images' and public.employee_can_use_tools())
with check (bucket_id = 'buy-transaction-images' and public.employee_can_use_tools()
  and exists (select 1 from public.loot_buy_transactions b where b.id::text = (storage.foldername(name))[1]));
