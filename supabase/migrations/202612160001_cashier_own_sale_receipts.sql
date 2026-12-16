-- A cashier can read only their own sale rows so checkout can render
-- the receipt. Admin access to the full sales history remains unchanged.
create policy sales_read_cashier_own
on public.sales
for select
to authenticated
using (
  created_by = (select auth.uid())
  and private.has_business_role(business_id, array['cashier']::text[])
);

create policy sale_items_read_cashier_own
on public.sale_items
for select
to authenticated
using (
  private.has_business_role(business_id, array['cashier']::text[])
  and exists (
    select 1
    from public.sales s
    where s.id = sale_items.sale_id
      and s.business_id = sale_items.business_id
      and s.created_by = (select auth.uid())
  )
);
