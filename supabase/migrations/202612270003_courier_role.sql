-- Courier accounts and the live position of whoever is delivering.
-- Requirements: docs/SRS-delivery-order.md, stage 2.
-- Existing sales, stock, reports, and deliveries are not changed. The previous frontend keeps working.
begin;

alter table public.business_members drop constraint business_members_role_check;
alter table public.business_members add constraint business_members_role_check check (role in ('admin', 'cashier', 'courier'));

-- These two were open to every member. They hold unit costs and the opening cash balance.
alter policy settings_read_members on public.business_settings
  using (private.has_business_role(business_id, array['admin', 'cashier']::text[]));
alter policy catalog_items_read_members on public.catalog_items
  using (private.has_business_role(business_id, array['admin', 'cashier']::text[]));

do $check$
begin
  -- Without this right, nobody could read the catalogue any more.
  if not has_schema_privilege('authenticated', 'private', 'usage')
    or not has_function_privilege('authenticated', 'private.has_business_role(uuid, text[])', 'execute') then
    raise exception 'Pengguna aplikasi belum boleh memakai private.has_business_role.';
  end if;
  if exists (
    select 1 from pg_policies p
    where p.schemaname = 'public' and p.tablename <> 'businesses' and coalesce(p.qual, '') like '%is_business_member%'
  ) then
    raise exception 'Masih ada aturan baca yang terbuka untuk semua anggota. Periksa pg_policies sebelum membuat akun kurir.';
  end if;
end;
$check$;

alter table public.delivery_orders add column live_location_url text check (char_length(live_location_url) <= 2048);

-- One row per courier: only the last position is kept, never the trip.
create table public.courier_positions (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  latitude numeric(9,6) not null check (latitude between -90 and 90),
  longitude numeric(9,6) not null check (longitude between -180 and 180),
  accuracy integer not null check (accuracy >= 0),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (business_id, user_id)
);
alter table public.courier_positions enable row level security;
revoke all on public.courier_positions from public, anon, authenticated;

-- What the caller may do with a delivery: 'manage' it, 'carry' it, or nothing (null).
create function private.delivery_access(p_delivery public.delivery_orders)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when m.role = 'admin' or (m.role = 'cashier' and p_delivery.created_by = m.user_id) then 'manage'
    when p_delivery.courier_id = m.user_id then 'carry'
  end
  from public.business_members m
  where m.business_id = p_delivery.business_id and m.user_id = (select auth.uid());
$$;

-- The age comes from this clock, so a phone with a wrong clock cannot make an old position look new.
create function private.delivery_position(p_delivery public.delivery_orders)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object(
    'latitude', c.latitude, 'longitude', c.longitude, 'accuracy', c.accuracy,
    'age', greatest(0, floor(extract(epoch from clock_timestamp() - c.recorded_at)))::integer
  )
  from public.courier_positions c
  where p_delivery.status = 'on_the_way' and c.business_id = p_delivery.business_id and c.user_id = p_delivery.courier_id
    and c.recorded_at > clock_timestamp() - interval '12 hours';
$$;

create or replace function private.open_delivery(p_delivery_id uuid, p_version integer)
returns public.delivery_orders language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders;
begin
  select * into v from public.delivery_orders d where d.id = p_delivery_id for update;
  -- The same answer for a missing delivery and for one that belongs to someone else.
  if not found or private.delivery_access(v) is null then
    raise exception 'Akses ke pengiriman ini ditolak.' using errcode = '42501';
  end if;
  if p_version is distinct from v.version then
    raise exception 'Status sudah berubah. Muat ulang untuk melihat yang terbaru.' using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function private.require_delivery_manager(p_delivery public.delivery_orders)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if private.delivery_access(p_delivery) is distinct from 'manage' then
    raise exception 'Hanya admin atau pembuat pengiriman yang dapat melakukan ini.' using errcode = '42501';
  end if;
  if p_delivery.status in ('delivered', 'cancelled') then
    raise exception 'Pengiriman ini sudah berakhir dan tidak dapat diubah.' using errcode = '22023';
  end if;
end;
$$;

-- Active deliveries, oldest first, or finished ones by the day they ended. No prices.
-- A courier sees the finished ones of the last 30 days only.
create or replace function public.list_deliveries(p_business_id uuid, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_finished boolean := p_from is not null or p_to is not null;
  v_from date := coalesce(p_from, '-infinity');
begin
  if not private.has_business_role(p_business_id, array['admin', 'cashier', 'courier']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
  if private.has_business_role(p_business_id, array['courier']::text[]) then
    v_from := greatest(v_from, private.local_date(clock_timestamp()) - 30);
  end if;
  return (
    select coalesce(jsonb_agg(
      to_jsonb(d) - 'business_id' || jsonb_build_object(
        'sale_number', s.sale_number,
        'creator_name', private.member_name(d.created_by),
        'courier_name', private.member_name(d.courier_id),
        'position', private.delivery_position(d),
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object('name', l.item_name, 'quantity', l.quantity, 'unit', l.unit) order by l.created_at, l.id), '[]')
          from public.sale_items l where l.sale_id = d.sale_id and not l.is_delivery_fee
        )
      ) order by case when v_finished then d.status_at end desc, d.created_at, d.id
    ), '[]')
    from public.delivery_orders d join public.sales s on s.id = d.sale_id
    where d.business_id = p_business_id
      and case when v_finished
        then d.status in ('delivered', 'cancelled')
          and private.local_date(d.status_at) between v_from and coalesce(p_to, 'infinity')
        else d.status in ('waiting', 'on_the_way', 'failed') end
      and private.delivery_access(d) is not null
  );
end;
$$;

-- What an open page asks every few seconds: the positions, and the versions that show a list is out of date.
create function public.check_deliveries(p_business_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin', 'cashier', 'courier']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id, 'version', d.version, 'live_location_url', d.live_location_url, 'position', private.delivery_position(d)
    )), '[]')
    from public.delivery_orders d
    where d.business_id = p_business_id and d.status in ('waiting', 'on_the_way', 'failed')
      and private.delivery_access(d) is not null
  );
end;
$$;

-- Couriers come first, because they are chosen most.
create or replace function public.list_delivery_people(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin', 'cashier']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', private.member_name(m.user_id), 'role', m.role)
      order by m.role <> 'courier', private.member_name(m.user_id), m.user_id), '[]')
    from public.business_members m where m.business_id = p_business_id
  );
end;
$$;

-- Returns false when the caller has nothing on the way, so the phone stops sending.
create function public.report_courier_position(p_business_id uuid, p_latitude numeric, p_longitude numeric, p_accuracy numeric)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin', 'cashier', 'courier']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
  -- Waits for a delivery that is being finished right now, so no position is stored after its end.
  perform 1 from public.delivery_orders d
  where d.business_id = p_business_id and d.courier_id = (select auth.uid()) and d.status = 'on_the_way'
  order by d.id for share;
  if not found then return false; end if;
  insert into public.courier_positions as c (business_id, user_id, latitude, longitude, accuracy)
  values (p_business_id, (select auth.uid()), p_latitude, p_longitude, case when p_accuracy > 1000000 then 1000000 else round(p_accuracy) end)
  on conflict (business_id, user_id) do update set
    latitude = excluded.latitude, longitude = excluded.longitude, accuracy = excluded.accuracy, recorded_at = excluded.recorded_at;
  return true;
end;
$$;

create function public.stop_sharing_position(p_business_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.courier_positions c where c.business_id = p_business_id and c.user_id = (select auth.uid());
$$;

-- A location sharing link from Google Maps keeps working while the phone shows Google Maps. Empty removes it.
create function public.set_live_location(p_delivery_id uuid, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders;
  v_url text := nullif(trim(p_url), '');
begin
  select * into v from public.delivery_orders d where d.id = p_delivery_id for update;
  if not found or private.delivery_access(v) is null or v.courier_id is distinct from (select auth.uid()) then
    raise exception 'Hanya pengantar kiriman ini yang dapat menempelkan tautan lokasi.' using errcode = '42501';
  end if;
  if v.status <> 'on_the_way' then
    raise exception 'Tautan lokasi hanya untuk kiriman yang sedang diantar.' using errcode = '22023';
  end if;
  if not coalesce(private.is_maps_url(v_url), true) then
    raise exception 'Tempel tautan dari Google Maps.' using errcode = '22023';
  end if;
  update public.delivery_orders set live_location_url = v_url where id = v.id;
end;
$$;

-- When a trip ends or moves to someone else, its link goes, and so does the position of a courier with nothing left to deliver.
create function private.end_courier_trip()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.live_location_url := null;
  -- Two trips of one courier can end at the same moment. The second waits here and then sees the first one ended.
  perform 1 from public.courier_positions c where c.business_id = old.business_id and c.user_id = old.courier_id for update;
  delete from public.courier_positions c
  where c.business_id = old.business_id and c.user_id = old.courier_id and not exists (
    select 1 from public.delivery_orders d
    where d.business_id = old.business_id and d.courier_id = old.courier_id and d.status = 'on_the_way' and d.id <> old.id
  );
  return new;
end;
$$;
create trigger delivery_orders_end_trip before update on public.delivery_orders
  for each row when (old.status = 'on_the_way' and (new.status <> 'on_the_way' or new.courier_id is distinct from old.courier_id))
  execute function private.end_courier_trip();

-- The role gets a default, so the previous frontend still approves cashiers.
drop function public.approve_registration(uuid, uuid);
drop function private.approve_registration(uuid, uuid);
create function private.approve_registration(p_business_id uuid, p_user_id uuid, p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat menyetujui pendaftaran.' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('cashier', 'courier') then
    raise exception 'Pendaftar hanya dapat disetujui sebagai cashier atau courier.' using errcode = '22023';
  end if;
  update public.registration_requests r
  set status = 'approved', reviewed_by = (select auth.uid()), reviewed_at = now()
  where r.user_id = p_user_id and r.status = 'pending' and r.business_id = p_business_id;
  if not found then
    raise exception 'Pendaftaran tidak ditemukan atau sudah ditinjau.' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id and m.user_id = p_user_id
  ) then
    raise exception 'Pengguna sudah menjadi anggota usaha ini.' using errcode = '23505';
  end if;
  insert into public.business_members (business_id, user_id, role)
  values (p_business_id, p_user_id, p_role);
  return p_user_id;
end;
$$;
create function public.approve_registration(p_business_id uuid, p_user_id uuid, p_role text default 'cashier')
returns uuid language sql security invoker set search_path = '' as $$
  select private.approve_registration(p_business_id, p_user_id, p_role);
$$;

create or replace function private.set_business_member_role(p_business_id uuid, p_user_id uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_current_role text;
  admin_count integer;
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat mengubah role.' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('admin', 'cashier', 'courier') then
    raise exception 'Role hanya boleh admin, cashier, atau courier.' using errcode = '22023';
  end if;
  select m.role into v_current_role
  from public.business_members m
  where m.business_id = p_business_id and m.user_id = p_user_id
  for update;
  if not found then
    raise exception 'Pengguna bukan anggota usaha ini.' using errcode = 'P0002';
  end if;
  if v_current_role <> p_role and exists (
    select 1 from public.delivery_orders d
    where d.business_id = p_business_id and d.courier_id = p_user_id and d.status = 'on_the_way'
  ) then
    raise exception 'Pengguna ini sedang mengantar kiriman.' using errcode = '55006';
  end if;
  if v_current_role = 'admin' and p_role <> 'admin' then
    select count(*) into admin_count
    from public.business_members m
    where m.business_id = p_business_id and m.role = 'admin';
    if admin_count <= 1 then
      raise exception 'Usaha harus memiliki setidaknya satu admin.' using errcode = '23514';
    end if;
  end if;
  update public.business_members
  set role = p_role
  where business_id = p_business_id and user_id = p_user_id;
end;
$$;

do $grants$
declare
  target regprocedure;
begin
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.proname in ('delivery_access', 'delivery_position', 'end_courier_trip', 'approve_registration')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', target);
  end loop;
  -- The public version runs as the caller and passes the call on.
  grant execute on function private.approve_registration(uuid, uuid, text) to authenticated;
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'check_deliveries', 'report_courier_position', 'stop_sharing_position', 'set_live_location', 'approve_registration'
    )
  loop
    execute format('revoke all on function %s from public, anon', target);
    execute format('grant execute on function %s to authenticated', target);
  end loop;
end;
$grants$;

notify pgrst, 'reload schema';

commit;
