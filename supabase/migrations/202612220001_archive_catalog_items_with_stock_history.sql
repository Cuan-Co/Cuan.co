begin;

create schema if not exists private;

alter table public.catalog_items
  add column archived_at timestamptz,
  add constraint catalog_items_archived_inactive check (archived_at is null or not is_active);

create unique index catalog_items_unarchived_business_code_idx
  on public.catalog_items (business_id, code) where archived_at is null;

alter table public.catalog_items drop constraint catalog_items_business_code_unique;

create policy catalog_items_read_unarchived on public.catalog_items
  as restrictive for select to authenticated
  using (archived_at is null);

-- Keep the row available to stock history and transaction cancellation.
create function private.archive_catalog_item_with_stock_history()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.stock_movements where catalog_item_id = old.id
  ) then
    update public.catalog_items
      set archived_at = now(), is_active = false
      where id = old.id;
    return null;
  end if;

  return old;
end;
$$;

revoke all on function private.archive_catalog_item_with_stock_history() from public, anon, authenticated;

-- The existing admin-only DELETE policy authorizes the target row first.
create trigger catalog_items_archive_with_stock_history
  before delete on public.catalog_items
  for each row when (current_user = 'authenticated')
  execute function private.archive_catalog_item_with_stock_history();

commit;
