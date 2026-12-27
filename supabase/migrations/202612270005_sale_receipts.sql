-- Private storage for receipt PDFs that customers open through a signed link.
-- Tables, sales, and the images bucket are not changed. The previous frontend keeps working.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sale-receipts', 'sale-receipts', false, 1048576, array['application/pdf'])
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- One fixed name per sale, so a resent receipt replaces the old file.
-- Runs as the caller: the policies on public.sales decide which sales they may use.
create or replace function private.is_own_receipt(object_name text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case
    when split_part(object_name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then exists (
      select 1 from public.sales s
      where s.id = split_part(object_name, '/', 2)::uuid
        and object_name = s.business_id || '/' || s.id || '/struk-' || s.sale_number || '.pdf'
    )
    else false
  end;
$$;

revoke all on function private.is_own_receipt(text) from public, anon;
grant execute on function private.is_own_receipt(text) to authenticated;

drop policy if exists sale_receipts_read on storage.objects;
create policy sale_receipts_read on storage.objects
for select to authenticated
using (bucket_id = 'sale-receipts' and private.is_own_receipt(name));

drop policy if exists sale_receipts_upload on storage.objects;
create policy sale_receipts_upload on storage.objects
for insert to authenticated
with check (bucket_id = 'sale-receipts' and private.is_own_receipt(name));

drop policy if exists sale_receipts_replace on storage.objects;
create policy sale_receipts_replace on storage.objects
for update to authenticated
using (bucket_id = 'sale-receipts' and private.is_own_receipt(name))
with check (bucket_id = 'sale-receipts' and private.is_own_receipt(name));

drop policy if exists sale_receipts_delete on storage.objects;
create policy sale_receipts_delete on storage.objects
for delete to authenticated
using (bucket_id = 'sale-receipts' and private.is_own_receipt(name));

-- Links last 30 days, so older files cannot be opened by anyone. Only the names are returned:
-- the app removes them through the Storage API, because deleting the row here would keep the file.
create or replace function public.list_expired_receipts()
returns setof text language sql stable security invoker set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'sale-receipts' and o.updated_at < now() - interval '30 days'
  order by o.updated_at
  limit 100;
$$;

revoke all on function public.list_expired_receipts() from public, anon;
grant execute on function public.list_expired_receipts() to authenticated;

notify pgrst, 'reload schema';

commit;
