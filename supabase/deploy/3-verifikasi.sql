-- Langkah 5. Hanya membaca, tidak mengubah apa pun. Semua baris harus OK.
with tables(name) as (
  values ('financial_openings'), ('financial_opening_items'), ('financial_opening_changes'), ('stock_purchases'),
    ('financial_entries'), ('fixed_assets'), ('inventory_value_changes'), ('period_locks')
), functions(name) as (
  values ('activate_financial_report'), ('update_financial_opening'), ('record_stock_purchase'), ('cancel_stock_purchase'),
    ('record_financial_entry'), ('cancel_financial_entry'), ('adjust_stock'), ('cancel_sale'), ('list_financial_accounts'),
    ('set_account_codes'), ('get_financial_report'), ('get_cash_summary'), ('lock_period'), ('unlock_period')
), changed(name, total) as (
  -- Baris dari cadangan yang hilang atau berubah. Kolom baru tidak dihitung sebagai perubahan.
  select 'sales', count(*) from cadangan_laporan.public_sales b left join public.sales c on c.id = b.id where not coalesce(to_jsonb(c) @> to_jsonb(b), false)
  union all select 'sale_items', count(*) from cadangan_laporan.public_sale_items b left join public.sale_items c on c.id = b.id where not coalesce(to_jsonb(c) @> to_jsonb(b), false)
  union all select 'expenses', count(*) from cadangan_laporan.public_expenses b left join public.expenses c on c.id = b.id where not coalesce(to_jsonb(c) @> to_jsonb(b), false)
  union all select 'catalog_items', count(*) from cadangan_laporan.public_catalog_items b left join public.catalog_items c on c.id = b.id where not coalesce(to_jsonb(c) @> to_jsonb(b), false)
  union all select 'stock_movements', count(*) from cadangan_laporan.public_stock_movements b left join public.stock_movements c on c.id = b.id where not coalesce(to_jsonb(c) @> to_jsonb(b), false)
  union all select 'business_members', count(*) from cadangan_laporan.public_business_members b left join public.business_members c on c.business_id = b.business_id and c.user_id = b.user_id where not coalesce(to_jsonb(c) @> to_jsonb(b), false)
  -- Migrasi mengisi tax_kind, sehingga updated_at pada pengaturan ikut berubah.
  union all select 'business_settings', count(*) from cadangan_laporan.public_business_settings b left join public.business_settings c on c.business_id = b.business_id where not coalesce(to_jsonb(c) @> (to_jsonb(b) - 'updated_at'), false)
), checks(urutan, pemeriksaan, status, keterangan) as (
  select 1, 'Tabel ' || t.name, case when coalesce(c.relrowsecurity, false) then 'OK' else 'GAGAL' end,
    case when c.oid is null then 'Tabel tidak ada.' when c.relrowsecurity then 'Ada, dengan Row Level Security.' else 'Row Level Security mati.' end
  from tables t left join pg_class c on c.oid = to_regclass('public.' || t.name)
  union all
  select 2, 'Fungsi ' || f.name, case when count(p.oid) = 1 and bool_and(p.member and not p.visitor) then 'OK' else 'GAGAL' end,
    case when count(p.oid) = 1 and bool_and(p.member and not p.visitor) then 'Hanya untuk pengguna yang sudah masuk.' else 'Fungsi tidak ada, ganda, atau izinnya salah.' end
  from functions f left join (
    select oid, proname, has_function_privilege('authenticated', oid, 'execute') as member, has_function_privilege('anon', oid, 'execute') as visitor
    from pg_proc where pronamespace = 'public'::regnamespace
  ) p on p.proname = f.name group by f.name
  union all
  select 2, 'Fungsi lama di private', case when count(*) = 0 then 'OK' else 'GAGAL' end,
    case when count(*) = 0 then 'Sudah dihapus.' else 'Versi lama adjust_stock atau cancel_sale masih ada.' end
  from pg_proc where pronamespace = 'private'::regnamespace and proname in ('adjust_stock', 'cancel_sale')
  union all
  select 3, 'Data lama ' || name, case when total = 0 then 'OK' else 'PERIKSA' end,
    case when total = 0 then 'Sama dengan cadangan.' else total || ' baris berbeda. Wajar hanya jika aplikasi dipakai setelah cadangan dibuat.' end
  from changed
)
select pemeriksaan, status, keterangan from checks order by urutan, pemeriksaan;
