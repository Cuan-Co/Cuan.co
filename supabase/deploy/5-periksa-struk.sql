-- Hanya membaca, tidak mengubah apa pun. Jalankan sebelum dan sesudah 202612270005_sale_receipts.sql.
-- Sebelum: PRASYARAT harus OK dan MIGRASI boleh BELUM. Sesudah: semua PRASYARAT dan MIGRASI harus OK.
with bucket as (
  select * from storage.buckets where id = 'sale-receipts'
), rules as (
  select policyname, cmd, roles, coalesce(qual, '') || ' ' || coalesce(with_check, '') as body
  from pg_policies where schemaname = 'storage' and tablename = 'objects' and permissive = 'PERMISSIVE'
), needed(name, command) as (
  values ('sale_receipts_read', 'SELECT'), ('sale_receipts_upload', 'INSERT'), ('sale_receipts_replace', 'UPDATE'), ('sale_receipts_delete', 'DELETE')
), functions(name) as (
  values ('private.is_own_receipt(text)'), ('public.list_expired_receipts()')
), found as (
  select f.name, p.oid is not null as ada,
    not p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') as benar
  from functions f left join pg_proc p on p.oid = to_regprocedure(f.name)
), checks(urutan, bagian, pemeriksaan, status, keterangan) as (
  select 1, 'PRASYARAT', 'Row Level Security ' || t.name, case when coalesce(c.relrowsecurity, false) then 'OK' else 'BERHENTI' end,
    case when coalesce(c.relrowsecurity, false) then 'Aktif.' else 'Mati, sehingga struk dapat dibuka akun lain.' end
  from (values ('public.sales'), ('storage.objects')) t(name) left join pg_class c on c.oid = to_regclass(t.name)

  union all
  select 2, 'PRASYARAT', 'Kasir membaca transaksinya sendiri', case when count(*) = 1 then 'OK' else 'BERHENTI' end,
    case when count(*) = 1 then 'Aturannya ada.' else 'Migrasi 202612160001_cashier_own_sale_receipts belum diterapkan.' end
  from pg_policies where schemaname = 'public' and tablename = 'sales' and policyname = 'sales_read_cashier_own'

  union all
  select 3, 'PRASYARAT', 'Akses skema private', case when coalesce(has_schema_privilege('authenticated', to_regnamespace('private')::oid, 'usage'), false) then 'OK' else 'BERHENTI' end,
    'Dipakai aturan akses struk.'

  union all
  select 4, 'PRASYARAT', 'Aturan file lain', case when count(*) = 0 then 'OK' else 'BERHENTI' end,
    case when count(*) = 0 then 'Semua aturan dibatasi per bucket.' else 'Berlaku untuk semua bucket, termasuk struk: ' || string_agg(policyname, ', ') end
  from rules where body not like '%bucket_id%'

  union all
  select 5, 'PRASYARAT', 'Waktu file diperbarui', case when count(*) > 0 then 'OK' else 'PERIKSA' end,
    case when count(*) > 0 then 'Dicatat saat struk dikirim ulang.' else 'Pemicu updated_at tidak ditemukan. Struk yang dikirim ulang bisa terhapus sebelum 30 hari.' end
  from pg_trigger g join pg_proc p on p.oid = g.tgfoid
  where g.tgrelid = to_regclass('storage.objects') and not g.tgisinternal and g.tgenabled <> 'D' and p.prosrc ilike '%updated_at%'

  union all
  select 6, 'MIGRASI', 'Bucket sale-receipts', case when count(*) = 0 then 'BELUM' when bool_and(not public and file_size_limit = 1048576 and allowed_mime_types = array['application/pdf']) then 'OK' else 'GAGAL' end,
    case when count(*) = 0 then 'Belum ada.' when bool_and(not public) then 'Privat.' else 'Terbuka untuk umum.' end
  from bucket

  union all
  select 7, 'MIGRASI', 'Aturan ' || n.name, case when r.policyname is null then 'BELUM' when r.cmd = n.command and r.roles = array['authenticated']::name[] and r.body like '%sale-receipts%' and r.body like '%is_own_receipt%' then 'OK' else 'GAGAL' end,
    case when r.policyname is null then 'Belum ada.' else 'Perintah ' || r.cmd || ' untuk ' || array_to_string(r.roles, ', ') || '.' end
  from needed n left join rules r on r.policyname = n.name

  union all
  select 8, 'MIGRASI', 'Fungsi ' || name, case when not ada then 'BELUM' when benar then 'OK' else 'GAGAL' end,
    case when not ada then 'Belum ada.' when benar then 'Hanya untuk pengguna yang sudah masuk.' else 'Izinnya salah.' end
  from found

  union all
  select 9, 'ISI', 'Struk tersimpan', 'INFO',
    count(*) || ' file' || coalesce(', terakhir ' || to_char(max(updated_at) at time zone 'Asia/Jakarta', 'DD-MM-YYYY HH24:MI') || ' WIB', '') || '.'
  from storage.objects where bucket_id = 'sale-receipts'
)
select bagian, pemeriksaan, status, keterangan from checks order by urutan, pemeriksaan;
