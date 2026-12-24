-- Kasir Bersama POS: multi-business PostgreSQL backend for Supabase.
-- Run once in the Supabase SQL Editor, or apply as a Supabase migration.

create extension if not exists pgcrypto;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'cashier')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table public.business_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  tax_percent numeric(5,2) not null default 0 check (tax_percent between 0 and 100),
  max_discount_percent numeric(5,2) not null default 100 check (max_discount_percent between 0 and 100),
  opening_cash numeric(14,2) not null default 0 check (opening_cash >= 0),
  updated_at timestamptz not null default now()
);

create table public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null,
  name text not null check (char_length(trim(name)) between 1 and 120),
  item_type text not null check (item_type in ('product', 'service')),
  category text not null default 'Umum',
  unit text not null default 'unit',
  price numeric(14,2) not null default 0 check (price >= 0),
  unit_cost numeric(14,2) not null default 0 check (unit_cost >= 0),
  tracks_stock boolean not null default false,
  stock_qty numeric(14,3) not null default 0 check (stock_qty >= 0),
  minimum_stock numeric(14,3) not null default 0 check (minimum_stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_items_product_stock check (item_type = 'product' or not tracks_stock),
  constraint catalog_items_business_code_unique unique (business_id, code)
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_number text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  payment_method text not null check (payment_method in ('cash', 'non_cash')),
  subtotal numeric(14,2) not null check (subtotal >= 0),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  tax numeric(14,2) not null default 0 check (tax >= 0),
  total numeric(14,2) not null check (total >= 0),
  amount_received numeric(14,2) not null check (amount_received >= 0),
  change_due numeric(14,2) not null default 0 check (change_due >= 0),
  status text not null default 'completed' check (status in ('completed', 'cancelled')),
  cancelled_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  cancellation_reason text,
  created_at timestamptz not null default now(),
  constraint sales_business_number_unique unique (business_id, sale_number)
);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete restrict,
  catalog_item_id uuid references public.catalog_items(id) on delete set null,
  item_name text not null,
  item_type text not null check (item_type in ('product', 'service')),
  unit text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  unit_cost numeric(14,2) not null default 0 check (unit_cost >= 0),
  line_total numeric(14,2) not null check (line_total >= 0),
  tracks_stock boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  catalog_item_id uuid not null references public.catalog_items(id) on delete restrict,
  sale_id uuid references public.sales(id) on delete set null,
  movement_type text not null check (movement_type in ('sale', 'sale_cancelled', 'adjustment')),
  quantity_delta numeric(14,3) not null check (quantity_delta <> 0),
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict,
  category text not null default 'Operasional',
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'non_cash')),
  spent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index catalog_items_business_active_idx on public.catalog_items (business_id, is_active, name);
create index sales_business_created_idx on public.sales (business_id, created_at desc);
create index sale_items_sale_idx on public.sale_items (sale_id);
create index expenses_business_spent_idx on public.expenses (business_id, spent_at desc);
create index stock_movements_business_item_idx on public.stock_movements (business_id, catalog_item_id, created_at desc);

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger businesses_touch_updated_at before update on public.businesses
for each row execute function public.touch_updated_at();
create trigger catalog_items_touch_updated_at before update on public.catalog_items
for each row execute function public.touch_updated_at();
create trigger business_settings_touch_updated_at before update on public.business_settings
for each row execute function public.touch_updated_at();

create or replace function public.is_business_member(target_business_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = target_business_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_business_role(target_business_id uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = target_business_id
      and m.user_id = (select auth.uid())
      and m.role = any(allowed_roles)
  );
$$;

revoke all on function public.is_business_member(uuid) from public, anon;
grant execute on function public.is_business_member(uuid) to authenticated;
revoke all on function public.has_business_role(uuid, text[]) from public, anon;
grant execute on function public.has_business_role(uuid, text[]) to authenticated;

create or replace function public.on_business_created()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.business_members (business_id, user_id, role)
  values (new.id, new.owner_id, 'admin');
  insert into public.business_settings (business_id)
  values (new.id);
  return new;
end;
$$;

revoke all on function public.on_business_created() from public, anon;
create trigger businesses_setup_after_insert after insert on public.businesses
for each row execute function public.on_business_created();

create or replace function public.create_business(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_business_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Silakan masuk terlebih dahulu.' using errcode = '28000';
  end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 120 then
    raise exception 'Nama usaha harus berisi 1 sampai 120 karakter.' using errcode = '22023';
  end if;
  insert into public.businesses (owner_id, name)
  values ((select auth.uid()), trim(p_name))
  returning id into new_business_id;
  return new_business_id;
end;
$$;

revoke all on function public.create_business(text) from public, anon;
grant execute on function public.create_business(text) to authenticated;

create or replace function public.add_business_cashier(p_business_id uuid, p_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  target_user_id uuid;
begin
  if not public.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat menambahkan kasir.' using errcode = '42501';
  end if;
  select u.id into target_user_id
  from auth.users u
  where lower(u.email) = lower(trim(p_email))
  limit 1;
  if target_user_id is null then
    raise exception 'Akun dengan email tersebut belum terdaftar.' using errcode = 'P0002';
  end if;
  insert into public.business_members (business_id, user_id, role)
  values (p_business_id, target_user_id, 'cashier')
  on conflict (business_id, user_id) do nothing;
  return target_user_id;
end;
$$;

revoke all on function public.add_business_cashier(uuid, text) from public, anon;
grant execute on function public.add_business_cashier(uuid, text) to authenticated;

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
  v_line_total numeric(14,2);
begin
  if not public.has_business_role(p_business_id, array['admin', 'cashier']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Keranjang transaksi kosong.' using errcode = '22023';
  end if;
  if p_payment_method not in ('cash', 'non_cash') then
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
  select s.tax_percent, s.max_discount_percent into v_tax_percent, v_max_discount
  from public.business_settings s where s.business_id = p_business_id;
  if not found then raise exception 'Pengaturan usaha belum tersedia.' using errcode = 'P0002'; end if;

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

create or replace function public.cancel_sale(p_sale_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sale public.sales%rowtype;
  v_line record;
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan.' using errcode = 'P0002'; end if;
  if not public.has_business_role(v_sale.business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat membatalkan transaksi.' using errcode = '42501';
  end if;
  if v_sale.status <> 'completed' then raise exception 'Transaksi sudah dibatalkan.' using errcode = '22023'; end if;
  if p_reason is null or char_length(trim(p_reason)) = 0 then
    raise exception 'Alasan pembatalan wajib diisi.' using errcode = '22023';
  end if;
  for v_line in
    select si.catalog_item_id, si.quantity, si.item_name
    from public.sale_items si
    where si.sale_id = v_sale.id and si.tracks_stock and si.catalog_item_id is not null
    order by si.catalog_item_id
  loop
    update public.catalog_items
      set stock_qty = stock_qty + v_line.quantity
      where id = v_line.catalog_item_id and business_id = v_sale.business_id;
    insert into public.stock_movements (
      business_id, catalog_item_id, sale_id, movement_type, quantity_delta, note, created_by
    ) values (
      v_sale.business_id, v_line.catalog_item_id, v_sale.id, 'sale_cancelled', v_line.quantity,
      'Pembatalan ' || v_sale.sale_number || ': ' || trim(p_reason), (select auth.uid())
    );
  end loop;
  update public.sales set
    status = 'cancelled', cancelled_by = (select auth.uid()), cancelled_at = now(), cancellation_reason = trim(p_reason)
  where id = v_sale.id;
  return jsonb_build_object('sale_id', v_sale.id, 'sale_number', v_sale.sale_number, 'status', 'cancelled');
end;
$$;

revoke all on function public.cancel_sale(uuid, text) from public, anon;
grant execute on function public.cancel_sale(uuid, text) to authenticated;

create or replace function public.adjust_stock(
  p_business_id uuid,
  p_item_id uuid,
  p_new_quantity numeric,
  p_note text default 'Penyesuaian stok'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_item public.catalog_items%rowtype;
  v_delta numeric(14,3);
begin
  if not public.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat menyesuaikan stok.' using errcode = '42501';
  end if;
  if p_new_quantity is null or p_new_quantity < 0 then
    raise exception 'Jumlah stok tidak valid.' using errcode = '22023';
  end if;
  select * into v_item from public.catalog_items i
  where i.id = p_item_id and i.business_id = p_business_id and i.is_active
  for update;
  if not found then raise exception 'Barang tidak ditemukan.' using errcode = 'P0002'; end if;
  if v_item.item_type <> 'product' or not v_item.tracks_stock then
    raise exception 'Pelacakan stok tidak aktif untuk barang ini.' using errcode = '22023';
  end if;
  v_delta := p_new_quantity - v_item.stock_qty;
  if v_delta = 0 then
    return jsonb_build_object('item_id', v_item.id, 'stock_qty', v_item.stock_qty, 'quantity_delta', 0);
  end if;
  update public.catalog_items set stock_qty = p_new_quantity where id = v_item.id;
  insert into public.stock_movements (
    business_id, catalog_item_id, movement_type, quantity_delta, note, created_by
  ) values (
    p_business_id, v_item.id, 'adjustment', v_delta,
    coalesce(nullif(trim(p_note), ''), 'Penyesuaian stok'), (select auth.uid())
  );
  return jsonb_build_object('item_id', v_item.id, 'stock_qty', p_new_quantity, 'quantity_delta', v_delta);
end;
$$;

revoke all on function public.adjust_stock(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.adjust_stock(uuid, uuid, numeric, text) to authenticated;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.business_settings enable row level security;
alter table public.catalog_items enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.expenses enable row level security;

grant select on public.businesses to authenticated;
grant update (name) on public.businesses to authenticated;
grant select on public.business_members to authenticated;
grant select, update on public.business_settings to authenticated;
grant select, insert on public.catalog_items to authenticated;
grant update (code, name, item_type, category, unit, price, unit_cost, tracks_stock, minimum_stock, is_active) on public.catalog_items to authenticated;
grant select on public.sales, public.sale_items, public.stock_movements to authenticated;
grant select, insert on public.expenses to authenticated;

revoke all on function public.touch_updated_at() from public, anon;
drop policy if exists businesses_read_members on public.businesses;
create policy businesses_read_members on public.businesses for select to authenticated
using (public.is_business_member(id));
drop policy if exists businesses_update_admin on public.businesses;
create policy businesses_update_admin on public.businesses for update to authenticated
using (public.has_business_role(id, array['admin']::text[]))
with check (public.has_business_role(id, array['admin']::text[]));

drop policy if exists business_members_read_members on public.business_members;
create policy business_members_read_members on public.business_members for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists settings_read_members on public.business_settings;
create policy settings_read_members on public.business_settings for select to authenticated
using (public.is_business_member(business_id));
drop policy if exists settings_update_admin on public.business_settings;
create policy settings_update_admin on public.business_settings for update to authenticated
using (public.has_business_role(business_id, array['admin']::text[]))
with check (public.has_business_role(business_id, array['admin']::text[]));

 drop policy if exists catalog_items_read_members on public.catalog_items;
create policy catalog_items_read_members on public.catalog_items for select to authenticated
using (public.is_business_member(business_id));
drop policy if exists catalog_items_write_admin on public.catalog_items;
create policy catalog_items_write_admin on public.catalog_items for all to authenticated
using (public.has_business_role(business_id, array['admin']::text[]))
with check (public.has_business_role(business_id, array['admin']::text[]));

drop policy if exists sales_read_members on public.sales;
create policy sales_read_members on public.sales for select to authenticated
using (public.is_business_member(business_id));
drop policy if exists sale_items_read_members on public.sale_items;
create policy sale_items_read_members on public.sale_items for select to authenticated
using (public.is_business_member(business_id));
drop policy if exists stock_movements_read_members on public.stock_movements;
create policy stock_movements_read_members on public.stock_movements for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists expenses_read_members on public.expenses;
create policy expenses_read_members on public.expenses for select to authenticated
using (public.is_business_member(business_id));
drop policy if exists expenses_write_admin on public.expenses;
drop policy if exists expenses_insert_admin on public.expenses;
create policy expenses_insert_admin on public.expenses for insert to authenticated
with check (
  public.has_business_role(business_id, array['admin']::text[])
  and created_by = (select auth.uid())
);



