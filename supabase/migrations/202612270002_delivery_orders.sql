-- Delivery orders: recipient, destination, status, and a delivery fee inside the sale.
-- Requirements: docs/SRS-delivery-order.md, stage 1.
-- Existing sales, stock, and reports are not changed. The previous frontend keeps working.
begin;

-- The shop's own point becomes the pickup point of new deliveries.
alter table public.business_settings
  add column shop_latitude numeric(9,6) check (shop_latitude between -90 and 90),
  add column shop_longitude numeric(9,6) check (shop_longitude between -180 and 180),
  add constraint business_settings_shop_point check ((shop_latitude is null) = (shop_longitude is null));

alter table public.sale_items add column is_delivery_fee boolean not null default false;

create table public.delivery_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  delivery_number text not null,
  sale_id uuid not null references public.sales(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  courier_id uuid references auth.users(id) on delete set null,
  status text not null default 'waiting' check (status in ('waiting', 'on_the_way', 'delivered', 'failed', 'cancelled')),
  recipient_name text not null check (char_length(recipient_name) between 1 and 120),
  recipient_phone text not null check (recipient_phone ~ '^\+?[0-9]{8,15}$'),
  address text not null check (char_length(address) between 1 and 300),
  landmark text check (char_length(landmark) <= 200),
  note text check (char_length(note) <= 300),
  contents text check (char_length(contents) <= 300),
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  map_url text,
  -- Without pickup_address the goods leave from the shop.
  pickup_address text check (char_length(pickup_address) <= 300),
  pickup_latitude numeric(9,6) check (pickup_latitude between -90 and 90),
  pickup_longitude numeric(9,6) check (pickup_longitude between -180 and 180),
  pickup_map_url text,
  reason text check (char_length(reason) <= 300),
  received_by text check (char_length(received_by) <= 120),
  delivered_latitude numeric(9,6) check (delivered_latitude between -90 and 90),
  delivered_longitude numeric(9,6) check (delivered_longitude between -180 and 180),
  created_at timestamptz not null default clock_timestamp(),
  status_at timestamptz not null default clock_timestamp(),
  -- Grows with every change, so a change based on an older view is refused.
  version integer not null default 1,
  constraint delivery_orders_number_unique unique (business_id, delivery_number),
  check ((latitude is null) = (longitude is null)),
  check ((pickup_latitude is null) = (pickup_longitude is null)),
  check ((delivered_latitude is null) = (delivered_longitude is null)),
  check (status <> 'delivered' or received_by is not null),
  check (status not in ('failed', 'cancelled') or reason is not null)
);
create unique index delivery_orders_active_sale_idx on public.delivery_orders (sale_id) where status <> 'cancelled';
create index delivery_orders_business_status_idx on public.delivery_orders (business_id, status, created_at);
create index delivery_orders_courier_idx on public.delivery_orders (courier_id);

create table public.delivery_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  delivery_id uuid not null references public.delivery_orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index delivery_events_delivery_idx on public.delivery_events (delivery_id, created_at);

-- Customer addresses are only reachable through the functions below, which check who asks.
alter table public.delivery_orders enable row level security;
alter table public.delivery_events enable row level security;
revoke all on public.delivery_orders, public.delivery_events from public, anon, authenticated;

create function private.member_name(p_user_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(u.email::text, '@', 1), ''),
    'Pengguna'
  ) from auth.users u where u.id = p_user_id;
$$;

create function private.is_maps_url(p_url text)
returns boolean language sql immutable set search_path = '' as $$
  select char_length(p_url) <= 2048
    and p_url ~ '^https://(maps\.app\.goo\.gl/|goo\.gl/maps/|maps\.google\.com/|(www\.)?google\.com/maps([/?]|$))[^[:space:]]*$';
$$;

-- Cleans and checks the form. The table constraints cover lengths and coordinate ranges.
create function private.read_delivery(p_business_id uuid, p_delivery jsonb)
returns public.delivery_orders language plpgsql stable security definer set search_path = '' as $$
declare
  v public.delivery_orders;
begin
  v.recipient_name := nullif(trim(p_delivery ->> 'recipient_name'), '');
  v.recipient_phone := regexp_replace(coalesce(p_delivery ->> 'recipient_phone', ''), '[^0-9+]', '', 'g');
  v.address := nullif(trim(p_delivery ->> 'address'), '');
  v.landmark := nullif(trim(p_delivery ->> 'landmark'), '');
  v.note := nullif(trim(p_delivery ->> 'note'), '');
  v.contents := nullif(trim(p_delivery ->> 'contents'), '');
  v.latitude := (p_delivery ->> 'latitude')::numeric;
  v.longitude := (p_delivery ->> 'longitude')::numeric;
  v.map_url := nullif(trim(p_delivery ->> 'map_url'), '');
  v.pickup_address := nullif(trim(p_delivery ->> 'pickup_address'), '');
  if v.recipient_name is null then raise exception 'Nama penerima wajib diisi.' using errcode = '22023'; end if;
  if v.recipient_phone !~ '^\+?[0-9]{8,15}$' then
    raise exception 'Nomor telepon perlu 8 sampai 15 angka.' using errcode = '22023';
  end if;
  if v.address is null then raise exception 'Alamat tujuan wajib diisi.' using errcode = '22023'; end if;
  if v.pickup_address is null then
    select s.shop_latitude, s.shop_longitude into v.pickup_latitude, v.pickup_longitude
    from public.business_settings s where s.business_id = p_business_id;
  else
    v.pickup_latitude := (p_delivery ->> 'pickup_latitude')::numeric;
    v.pickup_longitude := (p_delivery ->> 'pickup_longitude')::numeric;
    v.pickup_map_url := nullif(trim(p_delivery ->> 'pickup_map_url'), '');
  end if;
  if not coalesce(private.is_maps_url(v.map_url), true) or not coalesce(private.is_maps_url(v.pickup_map_url), true) then
    raise exception 'Tempel tautan dari Google Maps.' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- Locks one delivery for a change and says who is asking.
create function private.open_delivery(p_delivery_id uuid, p_version integer)
returns public.delivery_orders language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders;
begin
  select * into v from public.delivery_orders d where d.id = p_delivery_id for update;
  -- The same answer for a missing delivery and for one that belongs to someone else.
  if not found or not private.has_business_role(v.business_id, array['admin', 'cashier']::text[]) or not (
    private.has_business_role(v.business_id, array['admin']::text[])
    or coalesce(v.created_by = (select auth.uid()), false) or coalesce(v.courier_id = (select auth.uid()), false)
  ) then
    raise exception 'Akses ke pengiriman ini ditolak.' using errcode = '42501';
  end if;
  if p_version is distinct from v.version then
    raise exception 'Status sudah berubah. Muat ulang untuk melihat yang terbaru.' using errcode = '22023';
  end if;
  return v;
end;
$$;

create function private.require_delivery_manager(p_delivery public.delivery_orders)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_delivery.business_id, array['admin']::text[])
    and p_delivery.created_by is distinct from (select auth.uid()) then
    raise exception 'Hanya admin atau pembuat pengiriman yang dapat melakukan ini.' using errcode = '42501';
  end if;
  if p_delivery.status in ('delivered', 'cancelled') then
    raise exception 'Pengiriman ini sudah berakhir dan tidak dapat diubah.' using errcode = '22023';
  end if;
end;
$$;

-- Pays for an order and creates its delivery together. The goods go through checkout_sale,
-- so stock, prices, and the discount limit follow the same rules as any other sale.
create function public.checkout_delivery_sale(
  p_business_id uuid, p_lines jsonb, p_discount numeric, p_payment_method text,
  p_amount_received numeric, p_delivery_fee numeric, p_delivery jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_delivery public.delivery_orders;
  v_sale public.sales%rowtype;
  v_sale_id uuid;
  v_fee numeric := round(coalesce(p_delivery_fee, 0));
  v_has_goods boolean := coalesce(jsonb_array_length(p_lines), 0) > 0;
  v_tax_percent numeric;
  v_qris text;
begin
  if not private.has_business_role(p_business_id, array['admin', 'cashier']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
  if v_fee < 0 or v_fee > 999999999999 then raise exception 'Ongkir tidak valid.' using errcode = '22023'; end if;
  v_delivery := private.read_delivery(p_business_id, p_delivery);
  select s.tax_percent, nullif(trim(s.qris_image_path), '') into v_tax_percent, v_qris
  from public.business_settings s where s.business_id = p_business_id;

  if v_has_goods then
    v_delivery.contents := null;
    v_sale_id := (public.checkout_sale(p_business_id, p_lines, p_discount, p_payment_method, p_amount_received) ->> 'sale_id')::uuid;
  else
    if v_fee = 0 then raise exception 'Isi ongkir untuk pengiriman tanpa barang.' using errcode = '22023'; end if;
    if v_delivery.contents is null then raise exception 'Isi kiriman wajib diterangkan.' using errcode = '22023'; end if;
    if coalesce(p_payment_method, '') not in ('cash', 'non_cash', 'qris') then
      raise exception 'Metode pembayaran tidak valid.' using errcode = '22023';
    end if;
    if p_payment_method = 'qris' and v_qris is null then
      raise exception 'Gambar QRIS belum diatur untuk usaha ini.' using errcode = '22023';
    end if;
    insert into public.sales (business_id, sale_number, created_by, payment_method, subtotal, total, amount_received)
    values (p_business_id, private.new_record_number('TRX'), (select auth.uid()), p_payment_method, 0, 0, 0)
    returning id into v_sale_id;
  end if;

  select * into v_sale from public.sales s where s.id = v_sale_id for update;
  if v_fee > 0 then
    insert into public.sale_items (
      business_id, sale_id, item_name, item_type, unit, quantity, unit_price, line_total, is_delivery_fee
    ) values (p_business_id, v_sale_id, 'Ongkos kirim', 'service', 'kali', 1, v_fee, v_fee, true);
    v_sale.subtotal := v_sale.subtotal + v_fee;
    v_sale.tax := round((v_sale.subtotal - v_sale.discount) * v_tax_percent / 100);
    v_sale.total := v_sale.subtotal - v_sale.discount + v_sale.tax;
    v_sale.amount_received := case when p_payment_method = 'cash' then round(coalesce(p_amount_received, 0)) else v_sale.total end;
    if v_sale.amount_received < v_sale.total then
      raise exception 'Uang yang diterima kurang dari total transaksi.' using errcode = '22023';
    end if;
    v_sale.change_due := v_sale.amount_received - v_sale.total;
    update public.sales set subtotal = v_sale.subtotal, tax = v_sale.tax, total = v_sale.total,
      amount_received = v_sale.amount_received, change_due = v_sale.change_due
    where id = v_sale_id;
  end if;

  v_delivery.id := gen_random_uuid();
  v_delivery.business_id := p_business_id;
  v_delivery.delivery_number := private.new_record_number('DO');
  v_delivery.sale_id := v_sale_id;
  v_delivery.created_by := (select auth.uid());
  v_delivery.status := 'waiting';
  v_delivery.created_at := clock_timestamp();
  v_delivery.status_at := v_delivery.created_at;
  v_delivery.version := 1;
  insert into public.delivery_orders select (v_delivery).*;
  insert into public.delivery_events (business_id, delivery_id, to_status, created_by)
  values (p_business_id, v_delivery.id, 'waiting', (select auth.uid()));

  return jsonb_build_object(
    'sale_id', v_sale_id, 'sale_number', v_sale.sale_number,
    'subtotal', v_sale.subtotal, 'discount', v_sale.discount, 'tax', v_sale.tax, 'total', v_sale.total,
    'amount_received', v_sale.amount_received, 'change_due', v_sale.change_due,
    'delivery_id', v_delivery.id, 'delivery_number', v_delivery.delivery_number
  );
end;
$$;

-- Active deliveries, oldest first, or finished ones by the day they ended. No prices.
create function public.list_deliveries(p_business_id uuid, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_admin boolean := private.has_business_role(p_business_id, array['admin']::text[]);
  v_finished boolean := p_from is not null or p_to is not null;
begin
  if not private.has_business_role(p_business_id, array['admin', 'cashier']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(
      to_jsonb(d) - 'business_id' || jsonb_build_object(
        'sale_number', s.sale_number,
        'creator_name', private.member_name(d.created_by),
        'courier_name', private.member_name(d.courier_id),
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object('name', l.item_name, 'quantity', l.quantity, 'unit', l.unit) order by l.created_at, l.id), '[]')
          from public.sale_items l where l.sale_id = d.sale_id and not l.is_delivery_fee
        )
      ) order by case when v_finished then d.status_at end desc, d.created_at, d.id
    ), '[]')
    from public.delivery_orders d join public.sales s on s.id = d.sale_id
    where d.business_id = p_business_id
      and (v_admin or d.created_by = (select auth.uid()) or d.courier_id = (select auth.uid()))
      and case when v_finished
        then d.status in ('delivered', 'cancelled')
          and private.local_date(d.status_at) between coalesce(p_from, '-infinity') and coalesce(p_to, 'infinity')
        else d.status in ('waiting', 'on_the_way', 'failed') end
  );
end;
$$;

-- Cashiers cannot read the member list, but they do choose who delivers.
create function public.list_delivery_people(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin', 'cashier']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', private.member_name(m.user_id), 'role', m.role)
      order by private.member_name(m.user_id), m.user_id), '[]')
    from public.business_members m where m.business_id = p_business_id
  );
end;
$$;

create function public.update_delivery_order(p_delivery_id uuid, p_version integer, p_delivery jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old public.delivery_orders := private.open_delivery(p_delivery_id, p_version);
  v_new public.delivery_orders;
begin
  perform private.require_delivery_manager(v_old);
  v_new := private.read_delivery(v_old.business_id, p_delivery);
  if v_old.contents is not null and v_new.contents is null then
    raise exception 'Isi kiriman wajib diterangkan.' using errcode = '22023';
  end if;
  -- Saving an order that still leaves from the shop keeps the shop point it was created with.
  if v_old.pickup_address is null and v_new.pickup_address is null then
    v_new.pickup_latitude := v_old.pickup_latitude;
    v_new.pickup_longitude := v_old.pickup_longitude;
  end if;
  update public.delivery_orders set
    recipient_name = v_new.recipient_name, recipient_phone = v_new.recipient_phone, address = v_new.address,
    landmark = v_new.landmark, note = v_new.note,
    contents = case when v_old.contents is null then null else v_new.contents end,
    latitude = v_new.latitude, longitude = v_new.longitude, map_url = v_new.map_url,
    pickup_address = v_new.pickup_address, pickup_latitude = v_new.pickup_latitude,
    pickup_longitude = v_new.pickup_longitude, pickup_map_url = v_new.pickup_map_url,
    version = version + 1
  where id = v_old.id;
end;
$$;

create function public.assign_delivery(p_delivery_id uuid, p_version integer, p_courier_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders := private.open_delivery(p_delivery_id, p_version);
begin
  perform private.require_delivery_manager(v);
  if not exists (
    select 1 from public.business_members m where m.business_id = v.business_id and m.user_id = p_courier_id
  ) then
    raise exception 'Pilih pengantar dari anggota usaha ini.' using errcode = '22023';
  end if;
  update public.delivery_orders set courier_id = p_courier_id, version = version + 1 where id = v.id;
end;
$$;

create function public.set_delivery_status(
  p_delivery_id uuid, p_version integer, p_status text, p_reason text default null,
  p_received_by text default null, p_latitude numeric default null, p_longitude numeric default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders := private.open_delivery(p_delivery_id, p_version);
  v_reason text := nullif(trim(p_reason), '');
  v_received_by text := nullif(trim(p_received_by), '');
begin
  if (v.status, p_status) not in (
    ('waiting', 'on_the_way'), ('on_the_way', 'delivered'), ('on_the_way', 'failed'),
    ('failed', 'waiting'), ('waiting', 'cancelled'), ('failed', 'cancelled')
  ) or p_status is null then
    raise exception 'Status pengiriman tidak dapat diubah seperti itu.' using errcode = '22023';
  end if;
  if p_status = 'waiting' then perform private.require_delivery_manager(v); end if;
  if p_status = 'cancelled' and not private.has_business_role(v.business_id, array['admin']::text[]) then
    raise exception 'Hanya admin yang dapat membatalkan pengiriman.' using errcode = '42501';
  end if;
  if p_status = 'on_the_way' and v.courier_id is null then
    raise exception 'Pilih pengantar dulu.' using errcode = '22023';
  end if;
  if p_status = 'delivered' and v_received_by is null then
    raise exception 'Nama penerima barang wajib diisi.' using errcode = '22023';
  end if;
  if p_status in ('failed', 'cancelled') and v_reason is null then
    raise exception 'Alasan wajib diisi.' using errcode = '22023';
  end if;
  v_reason := case when p_status in ('failed', 'cancelled') then v_reason end;
  update public.delivery_orders set
    status = p_status, status_at = clock_timestamp(), reason = v_reason, version = version + 1,
    received_by = case when p_status = 'delivered' then v_received_by end,
    delivered_latitude = case when p_status = 'delivered' then p_latitude end,
    delivered_longitude = case when p_status = 'delivered' then p_longitude end
  where id = v.id;
  insert into public.delivery_events (business_id, delivery_id, from_status, to_status, reason, created_by)
  values (v.business_id, v.id, v.status, p_status, v_reason, (select auth.uid()));
end;
$$;

-- A cancelled sale takes its unsent delivery along. A trigger keeps cancel_sale itself unchanged.
create function private.cancel_sale_delivery()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders;
  v_reason text := left('Transaksi dibatalkan: ' || coalesce(new.cancellation_reason, ''), 300);
begin
  select * into v from public.delivery_orders d
  where d.sale_id = new.id and d.status in ('waiting', 'on_the_way', 'failed') for update;
  if not found then return new; end if;
  if v.status = 'on_the_way' then
    raise exception 'Pesanan sedang diantar. Tandai gagal dulu, lalu batalkan.' using errcode = '22023';
  end if;
  update public.delivery_orders
  set status = 'cancelled', status_at = clock_timestamp(), reason = v_reason, version = version + 1 where id = v.id;
  insert into public.delivery_events (business_id, delivery_id, from_status, to_status, reason, created_by)
  values (v.business_id, v.id, v.status, 'cancelled', v_reason, (select auth.uid()));
  return new;
end;
$$;
create trigger sales_cancel_delivery after update of status on public.sales
  for each row when (old.status = 'completed' and new.status = 'cancelled')
  execute function private.cancel_sale_delivery();

do $grants$
declare
  target regprocedure;
begin
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.proname in (
      'member_name', 'is_maps_url', 'read_delivery', 'open_delivery', 'require_delivery_manager', 'cancel_sale_delivery'
    )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', target);
  end loop;
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'checkout_delivery_sale', 'list_deliveries', 'list_delivery_people',
      'update_delivery_order', 'assign_delivery', 'set_delivery_status'
    )
  loop
    execute format('revoke all on function %s from public, anon', target);
    execute format('grant execute on function %s to authenticated', target);
  end loop;
end;
$grants$;

notify pgrst, 'reload schema';

commit;
