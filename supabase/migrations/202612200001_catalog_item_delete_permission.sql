-- Allow catalog deletion only for admins of the business that owns the item.
do $migration$
declare
  role_schema text;
begin
  -- The hosted project uses private; the initial schema uses public.
  role_schema := case
    when to_regprocedure('private.has_business_role(uuid,text[])') is not null then 'private'
    else 'public'
  end;

  drop policy if exists catalog_items_delete_admin on public.catalog_items;
  execute format($policy$
    create policy catalog_items_delete_admin on public.catalog_items
    for delete to authenticated
    using (%I.has_business_role(business_id, array['admin']::text[]))
  $policy$, role_schema);

  grant delete on public.catalog_items to authenticated;
end;
$migration$;
