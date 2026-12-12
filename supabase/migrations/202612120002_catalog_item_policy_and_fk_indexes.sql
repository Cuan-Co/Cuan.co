-- Harden catalog item write policies and index remaining foreign keys.
-- Keep this migration after 202612120001_initial_pos_backend.sql.

drop policy if exists catalog_items_write_admin on public.catalog_items;
drop policy if exists catalog_items_insert_admin on public.catalog_items;
create policy catalog_items_insert_admin on public.catalog_items
for insert to authenticated
with check (public.has_business_role(business_id, array['admin']::text[]));

drop policy if exists catalog_items_update_admin on public.catalog_items;
create policy catalog_items_update_admin on public.catalog_items
for update to authenticated
using (public.has_business_role(business_id, array['admin']::text[]))
with check (public.has_business_role(business_id, array['admin']::text[]));

drop policy if exists catalog_items_delete_admin on public.catalog_items;
create policy catalog_items_delete_admin on public.catalog_items
for delete to authenticated
using (public.has_business_role(business_id, array['admin']::text[]));

create index if not exists business_members_user_id_idx
  on public.business_members (user_id);
create index if not exists businesses_owner_id_idx
  on public.businesses (owner_id);
create index if not exists sales_created_by_idx
  on public.sales (created_by);
create index if not exists sales_cancelled_by_idx
  on public.sales (cancelled_by);
create index if not exists sale_items_business_id_idx
  on public.sale_items (business_id);
create index if not exists sale_items_catalog_item_id_idx
  on public.sale_items (catalog_item_id);
create index if not exists stock_movements_catalog_item_id_idx
  on public.stock_movements (catalog_item_id);
create index if not exists stock_movements_sale_id_idx
  on public.stock_movements (sale_id);
create index if not exists stock_movements_created_by_idx
  on public.stock_movements (created_by);
create index if not exists expenses_created_by_idx
  on public.expenses (created_by);
