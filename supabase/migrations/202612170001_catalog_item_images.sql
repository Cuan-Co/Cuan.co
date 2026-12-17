-- Store catalog images in Supabase Storage and keep only their object path in the catalog row.
alter table public.catalog_items
  add column if not exists image_path text;

grant update (image_path) on public.catalog_items to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'catalog-item-images',
  'catalog-item-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists catalog_item_images_business_read on storage.objects;
create policy catalog_item_images_business_read on storage.objects
for select to authenticated
using (
  bucket_id = 'catalog-item-images'
  and case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.has_business_role((storage.foldername(name))[1]::uuid, array['admin', 'cashier']::text[])
    else false
  end
);

drop policy if exists catalog_item_images_admin_upload on storage.objects;
create policy catalog_item_images_admin_upload on storage.objects
for insert to authenticated
with check (
  bucket_id = 'catalog-item-images'
  and case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.has_business_role((storage.foldername(name))[1]::uuid, array['admin']::text[])
    else false
  end
);

drop policy if exists catalog_item_images_admin_delete on storage.objects;
create policy catalog_item_images_admin_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'catalog-item-images'
  and case
    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.has_business_role((storage.foldername(name))[1]::uuid, array['admin']::text[])
    else false
  end
);
