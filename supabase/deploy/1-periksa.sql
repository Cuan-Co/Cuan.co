-- Langkah 1. Hanya membaca, tidak mengubah apa pun.
-- BERHENTI: jangan lanjut dulu. BELUM: jalankan migrasi itu di langkah 4, sebelum migrasi laporan.
with body(name, expected) as (
  -- Logikanya boleh ada di public, atau di private dengan versi public yang hanya meneruskan panggilan.
  values
    ('public.adjust_stock', '40fbcc0bef5e3b83545c4c906452b929'),
    ('public.adjust_stock', md5('select private.adjust_stock(p_business_id, p_item_id, p_new_quantity, p_note);')),
    ('private.adjust_stock', '40fbcc0bef5e3b83545c4c906452b929'),
    ('public.cancel_sale', '127603091f08b43a919a7f8360dcf241'),
    ('public.cancel_sale', md5('select private.cancel_sale(p_sale_id, p_reason);')),
    ('private.cancel_sale', '127603091f08b43a919a7f8360dcf241'),
    ('private.archive_catalog_item_with_stock_history', '92f2e7bb12edb9718377eb4ac8f5d6aa')
), found as (
  select n.nspname || '.' || p.proname as name, p.oid,
    md5(trim(regexp_replace(replace(p.prosrc, 'private.has_business_role', 'public.has_business_role'), '\s+', ' ', 'g'))) as hash
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
), has_column(migration, relation, name) as (
  values
    ('20261220072342_custom_receipt_settings', 'public.business_settings', 'receipt_show_cashier'),
    ('202612220001_archive_catalog_items_with_stock_history', 'public.catalog_items', 'archived_at'),
    ('202612240002_scope_registrations_to_business', 'public.registration_requests', 'business_id')
), checks(urutan, pemeriksaan, status, keterangan) as (
  select 1, 'Migrasi ' || c.migration, case when a.attname is null then 'BELUM' else 'OK' end,
    case when a.attname is null then 'Jalankan migrasi ini dulu, sesuai urutan di supabase/README.md.' else 'Sudah diterapkan.' end
  from has_column c
  left join pg_attribute a on a.attrelid = to_regclass(c.relation) and a.attname = c.name and not a.attisdropped

  union all
  select 1, 'Migrasi 202612240001_checkout_whole_rupiah', case when whole then 'OK' else 'BELUM' end,
    case when whole then 'Sudah diterapkan.' else 'Jalankan migrasi ini dulu, sesuai urutan di supabase/README.md.' end
  from (select exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.proname like 'checkout_sale%' and position('round(v_item.price * v_line.quantity)' in p.prosrc) > 0
  ) as whole) w

  union all
  select 2, 'Migrasi laporan keuangan', case when to_regclass('public.financial_openings') is null then 'OK' else 'BERHENTI' end,
    case when to_regclass('public.financial_openings') is null then 'Belum diterapkan, siap dijalankan.'
      else '202612250001 sudah pernah dijalankan. Jangan jalankan lagi.' end

  union all
  select 3, 'Fungsi ' || b.name,
    case when count(distinct f.oid) = 0 then 'BELUM' when count(distinct f.oid) = 1 and bool_or(f.hash = b.expected) then 'OK' else 'BERHENTI' end,
    case when count(distinct f.oid) = 0 then 'Fungsi tidak ditemukan. Periksa migrasi yang belum diterapkan.'
      when count(distinct f.oid) > 1 then 'Ada lebih dari satu versi fungsi ini.'
      when bool_or(f.hash = b.expected) then 'Logikanya sama dengan repositori, aman diganti.'
      else 'Berbeda dari repositori. Migrasi akan menghapus perbedaannya, jadi bandingkan dulu.' end
  from body b left join found f on f.name = b.name
  group by b.name having count(f.oid) > 0 or b.name not in ('private.adjust_stock', 'private.cancel_sale')

  union all
  select 4, 'Jenis pergerakan stok', case when count(*) = 0 then 'OK' else 'BERHENTI' end,
    case when count(*) = 0 then 'Semua jenis dikenal.' else count(*) || ' baris memakai jenis yang tidak dikenal migrasi.' end
  from public.stock_movements where movement_type not in ('sale', 'sale_cancelled', 'adjustment')

  union all
  select 5, 'Pajak usaha ' || b.name, 'INFO',
    case when s.tax_percent = 0 then 'Pajak 0%, akan menjadi "Tidak memungut".'
      else 'Pajak ' || s.tax_percent || '%. Setelah terbit, admin harus memilih jenisnya di Pengaturan.' end
  from public.business_settings s join public.businesses b on b.id = s.business_id

  union all
  select 6, 'Ukuran database', 'INFO', pg_size_pretty(pg_database_size(current_database())) || '. Salinan di langkah 3 menambah paling banyak sebesar ini.'
)
select pemeriksaan, status, keterangan from checks order by urutan, pemeriksaan;
