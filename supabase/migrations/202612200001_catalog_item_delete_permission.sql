-- Grant DELETE to authenticated users; the existing admin-only RLS policy controls rows.
grant delete on public.catalog_items to authenticated;