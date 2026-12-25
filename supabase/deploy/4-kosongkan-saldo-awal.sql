-- Mengosongkan saldo awal neraca yang diisi sebagai percobaan, supaya bisa diisi ulang dari awal.
-- Penjualan, biaya, pembelian, dan stok tidak diubah. Isi lama disimpan di cadangan_laporan.saldo_awal_lama.
-- Berhenti tanpa mengubah apa pun jika ada catatan Dana & Utang, bulan terkunci, atau lebih dari satu usaha yang sudah mengisi.
begin;
lock table public.financial_openings in access exclusive mode;

create table if not exists cadangan_laporan.saldo_awal_lama (tabel text not null, isi jsonb not null, dihapus timestamptz not null default now());
alter table cadangan_laporan.saldo_awal_lama enable row level security;
revoke all on cadangan_laporan.saldo_awal_lama from public, anon, authenticated;

do $$
declare
  v_business uuid;
  v_table text;
begin
  if (select count(*) from public.financial_openings) <> 1 then
    raise exception 'Harus ada tepat satu saldo awal.';
  end if;
  select business_id into v_business from public.financial_openings;
  if exists (select 1 from public.financial_entries where business_id = v_business) then
    raise exception 'Sudah ada catatan Dana & Utang. Saldo awal tidak dikosongkan.';
  end if;
  if exists (select 1 from public.period_locks where business_id = v_business) then
    raise exception 'Sudah pernah ada bulan yang dikunci. Saldo awal tidak dikosongkan.';
  end if;
  -- The opening row goes last because its items and changes point to it.
  foreach v_table in array array['inventory_value_changes', 'fixed_assets', 'financial_opening_items', 'financial_opening_changes', 'financial_openings'] loop
    execute format('insert into cadangan_laporan.saldo_awal_lama (tabel, isi) select %L, to_jsonb(t) from public.%I t where t.business_id = $1', v_table, v_table) using v_business;
    execute format('delete from public.%I where business_id = $1', v_table) using v_business;
  end loop;
end;
$$;
commit;

select tabel, count(*) as disimpan from cadangan_laporan.saldo_awal_lama group by tabel order by tabel;
