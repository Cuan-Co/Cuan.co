-- Store each business's static QRIS image path and record QRIS as a distinct sale method.
alter table public.business_settings
  add column if not exists qris_image_path text;

alter table public.business_settings
  drop constraint if exists business_settings_qris_image_path_business_check;
alter table public.business_settings
  add constraint business_settings_qris_image_path_business_check
  check (
    qris_image_path is null
    or qris_image_path like business_id::text || '/qris/%'
  );

alter table public.sales
  drop constraint if exists sales_payment_method_check;
alter table public.sales
  add constraint sales_payment_method_check
  check (payment_method in ('cash', 'non_cash', 'qris'));

create or replace function public.checkout_sale(
  p_business_id uuid,
  p_lines jsonb,
  p_discount numeric default 0,
  p_payment_method text default 'cash',
  p_amount_received numeric default 0
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_line record;
  v_item public.catalog_items%rowtype;
  v_sale_id uuid;
  v_sale_number text;
  v_subtotal numeric(14,2) := 0;
  v_discount numeric(14,2);
  v_tax numeric(14,2);
  v_total numeric(14,2);
  v_received numeric(14,2);
  v_change numeric(14,2);
  v_tax_percent numeric(5,2);
  v_max_discount numeric(5,2);
  v_qris_image_path text;
  v_line_total numeric(14,2);
begin
  if not private.has_business_role(p_business_id, array['admin', 'cashier']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Keranjang transaksi kosong.' using errcode = '22023';
  end if;
  if p_payment_method not in ('cash', 'non_cash', 'qris') then
    raise exception 'Metode pembayaran tidak valid.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_lines) as x(item_id uuid, quantity numeric)
    where x.item_id is null or x.quantity is null or x.quantity <= 0
  ) then
    raise exception 'Item atau jumlah pada keranjang tidak valid.' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_array_elements(p_lines)) <>
     (select count(distinct x.item_id) from jsonb_to_recordset(p_lines) as x(item_id uuid, quantity numeric)) then
    raise exception 'Setiap item hanya boleh muncul satu kali di keranjang.' using errcode = '22023';
  end if;
  select s.tax_percent, s.max_discount_percent, s.qris_image_path
    into v_tax_percent, v_max_discount, v_qris_image_path
  from public.business_settings s where s.business_id = p_business_id;
  if not found then raise exception 'Pengaturan usaha belum tersedia.' using errcode = 'P0002'; end if;
  if p_payment_method = 'qris' and nullif(trim(v_qris_image_path), '') is null then
    raise exception 'Gambar QRIS belum diatur untuk usaha ini.' using errcode = '22023';
  end if;

  -- Lock rows in a stable order so two cashiers cannot oversell tracked stock.
  for v_line in
    select x.item_id, x.quantity
    from jsonb_to_recordset(p_lines) as x(item_id uuid, quantity numeric)
    order by x.item_id
  loop
    select * into v_item
    from public.catalog_items i
    where i.id = v_line.item_id and i.business_id = p_business_id and i.is_active
    for update;
    if not found then raise exception 'Ada item yang tidak tersedia.' using errcode = 'P0002'; end if;
    if v_item.tracks_stock and v_item.stock_qty < v_line.quantity then
      raise exception 'Stok % tidak mencukupi.', v_item.name using errcode = '23514';
    end if;
    if v_item.tracks_stock and v_line.quantity <> trunc(v_line.quantity) then
      raise exception 'Jumlah barang yang dilacak stok harus bulat.' using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + round(v_item.price * v_line.quantity, 2);
  end loop;

  v_discount := round(coalesce(p_discount, 0), 2);
  if v_discount < 0 or v_discount > v_subtotal * v_max_discount / 100 then
    raise exception 'Diskon melewati batas pengaturan usaha.' using errcode = '22023';
  end if;
  v_tax := round((v_subtotal - v_discount) * v_tax_percent / 100, 2);
  v_total := v_subtotal - v_discount + v_tax;
  v_received := case when p_payment_method = 'cash' then round(coalesce(p_amount_received, 0), 2) else v_total end;
  if p_payment_method = 'cash' and v_received < v_total then
    raise exception 'Uang yang diterima kurang dari total transaksi.' using errcode = '22023';
  end if;
  v_change := case when p_payment_method = 'cash' then v_received - v_total else 0 end;
  v_sale_number := 'TRX-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.sales (
    business_id, sale_number, created_by, payment_method,
    subtotal, discount, tax, total, amount_received, change_due
  ) values (
    p_business_id, v_sale_number, (select auth.uid()), p_payment_method,
    v_subtotal, v_discount, v_tax, v_total, v_received, v_change
  ) returning id into v_sale_id;

  for v_line in
    select x.item_id, x.quantity
    from jsonb_to_recordset(p_lines) as x(item_id uuid, quantity numeric)
    order by x.item_id
  loop
    select * into v_item from public.catalog_items i
    where i.id = v_line.item_id and i.business_id = p_business_id;
    v_line_total := round(v_item.price * v_line.quantity, 2);
    insert into public.sale_items (
      business_id, sale_id, catalog_item_id, item_name, item_type, unit,
      quantity, unit_price, unit_cost, line_total, tracks_stock
    ) values (
      p_business_id, v_sale_id, v_item.id, v_item.name, v_item.item_type, v_item.unit,
      v_line.quantity, v_item.price, v_item.unit_cost, v_line_total, v_item.tracks_stock
    );
    if v_item.tracks_stock then
      update public.catalog_items set stock_qty = stock_qty - v_line.quantity where id = v_item.id;
      insert into public.stock_movements (
        business_id, catalog_item_id, sale_id, movement_type, quantity_delta, note, created_by
      ) values (
        p_business_id, v_item.id, v_sale_id, 'sale', -v_line.quantity, 'Penjualan ' || v_sale_number, (select auth.uid())
      );
    end if;
  end loop;

  return jsonb_build_object(
    'sale_id', v_sale_id, 'sale_number', v_sale_number,
    'subtotal', v_subtotal, 'discount', v_discount, 'tax', v_tax,
    'total', v_total, 'amount_received', v_received, 'change_due', v_change
  );
end;
$$;

revoke all on function public.checkout_sale(uuid, jsonb, numeric, text, numeric) from public, anon;
grant execute on function public.checkout_sale(uuid, jsonb, numeric, text, numeric) to authenticated;
