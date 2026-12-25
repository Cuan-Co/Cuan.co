-- Mengisi saldo awal neraca per 1 Desember 2026, dihitung mundur dari catatan yang sudah ada.
-- Kas tunai memakai Saldo kas awal di Pengaturan. Bank dan utang usaha berasal dari pemilik: bank Rp 500.000 pada
-- 25 Desember dikurangi penjualan nontunai Rp 427.625, dan utang usaha Rp 1.000.000 yang dianggap sudah ada sejak awal.
-- Piutang, pinjaman, dan aset tetap diisi 0 karena tidak ada catatannya. Stok yang dimasukkan tanpa catatan pembelian dianggap sudah ada pada tanggal itu.
-- Berhenti tanpa mengubah apa pun jika saldo awal sudah diisi atau ada lebih dari satu usaha.
begin;
lock table public.catalog_items in exclusive mode;
lock table public.sales in share row exclusive mode;
lock table public.expenses in share row exclusive mode;

do $$
declare
  v_start constant timestamptz := '2026-12-01 00:00:00+07';
  v_business uuid;
  v_owner uuid;
begin
  if (select count(*) from public.businesses) <> 1 then raise exception 'Harus ada tepat satu usaha.'; end if;
  select id, owner_id into v_business, v_owner from public.businesses;
  if exists (select 1 from public.financial_openings) then raise exception 'Saldo awal sudah diisi.'; end if;
  if exists (select 1 from public.sales where created_at <= v_start) or exists (select 1 from public.expenses where spent_at < v_start) then
    raise exception 'Ada penjualan atau biaya sebelum tanggal mulai.';
  end if;

  -- The trial activation wrote off stock of deleted items. That stock is not in this opening, so its write-off has no value.
  update public.stock_movements set unit_cost = 0
  where business_id = v_business and movement_type = 'adjustment' and note = 'Sisa stok barang yang tidak dilacak';

  create temporary table opening_item on commit drop as
  select i.id,
    i.stock_qty + coalesce(s.quantity, 0) - coalesce(p.quantity, 0) - coalesce(m.quantity, 0) as quantity,
    round(i.stock_qty * i.unit_cost + coalesce(s.value, 0) - coalesce(p.value, 0) - coalesce(m.value, 0)) as value
  from public.catalog_items i
  left join (
    select l.catalog_item_id as id, sum(l.quantity) as quantity, sum(round(l.quantity * l.unit_cost)) as value
    from public.sale_items l join public.sales x on x.id = l.sale_id
    where l.tracks_stock and x.status = 'completed' group by 1
  ) s on s.id = i.id
  left join (
    select catalog_item_id as id, sum(quantity) as quantity, sum(total_cost) as value
    from public.stock_purchases where cancelled_at is null group by 1
  ) p on p.id = i.id
  left join (
    -- Changes made before the financial migration have no cost and count as stock that was already there.
    select catalog_item_id as id, sum(quantity_delta) as quantity, sum(round(quantity_delta * unit_cost)) as value
    from public.stock_movements where movement_type = 'adjustment' and unit_cost > 0 group by 1
  ) m on m.id = i.id
  where i.business_id = v_business;
  if exists (select 1 from opening_item where quantity < 0 or value < 0 or (quantity = 0 and value <> 0)) then
    raise exception 'Stok awal tidak bisa dihitung dari catatan.';
  end if;

  insert into public.financial_openings (
    business_id, activated_at, cash, bank, receivable, payable, loan, tax_payable, inventory, fixed_assets, created_by
  ) select v_business, v_start, round(s.opening_cash), 72375, 0, 1000000, 0, 0, (select coalesce(sum(value), 0) from opening_item), 0, v_owner
  from public.business_settings s where s.business_id = v_business;
  insert into public.financial_opening_items (business_id, catalog_item_id, quantity, unit_cost, value)
  select v_business, id, quantity, round(value / quantity, 2), value from opening_item where quantity > 0;
end;
$$;
commit;

select cash as kas, bank, payable as utang, inventory as persediaan, capital as modal_awal,
  (select count(*) from public.financial_opening_items) as barang from public.financial_openings;
