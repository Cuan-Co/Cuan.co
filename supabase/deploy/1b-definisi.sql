-- Hanya membaca. Mengumpulkan kode fungsi, izin, trigger, dan kebijakan akses dalam satu sel, tanpa data toko.
with f as (
  select p.oid, n.nspname || '.' || p.proname as name, p.prosecdef, p.proacl::text as acl, p.proname
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
)
select concat_ws(E'\n\n',
  '== FUNGSI', (select string_agg(pg_get_functiondef(oid), E';\n\n' order by name) from f
    where proname in ('adjust_stock', 'cancel_sale', 'has_business_role', 'is_business_member')),
  '== DAFTAR', (select string_agg(oid::regprocedure || ' | definer=' || prosecdef || ' | ' || coalesce(acl, 'bawaan'), E'\n' order by name) from f),
  '== TRIGGER', (select string_agg(pg_get_triggerdef(t.oid), E'\n' order by t.tgname) from pg_trigger t join pg_class c on c.oid = t.tgrelid
    where not t.tgisinternal and c.relnamespace = 'public'::regnamespace),
  '== KEBIJAKAN', (select string_agg(concat_ws(' | ', tablename, policyname, cmd, qual, with_check), E'\n' order by tablename, policyname)
    from pg_policies where schemaname = 'public')
) as salin_semua;
