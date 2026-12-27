-- One-time links for the customer's location, erasing recipient data, a default delivery fee,
-- and deliveries for sales that are already paid.
-- Requirements: docs/SRS-delivery-order.md, stage 3.
-- Existing sales, stock, reports, and deliveries are not changed. The previous frontend keeps working.
begin;

alter table public.business_settings
  add column default_delivery_fee numeric(12,0) check (default_delivery_fee >= 0);

-- A finished delivery stays in the history after its recipient is erased.
alter table public.delivery_orders
  add column recipient_erased_at timestamptz,
  alter column recipient_name drop not null,
  alter column recipient_phone drop not null,
  alter column address drop not null,
  -- The old rule that a delivered order names who received it. It is replaced below.
  drop constraint delivery_orders_check3,
  add constraint delivery_orders_recipient_check check (
    recipient_erased_at is not null
    or (recipient_name is not null and recipient_phone is not null and address is not null and (status <> 'delivered' or received_by is not null))
  );

-- One link per delivery, so a new link replaces the old one. The token itself is never stored.
create table public.delivery_location_links (
  delivery_id uuid primary key references public.delivery_orders(id) on delete cascade,
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  accuracy integer check (accuracy >= 0)
);
alter table public.delivery_location_links enable row level security;
revoke all on public.delivery_location_links from public, anon, authenticated;

-- Wrong tokens per caller in the last hour. The address of the caller is only kept as a hash.
create table private.location_link_attempts (
  client bytea primary key,
  failures integer not null default 1,
  since timestamptz not null default clock_timestamp()
);
alter table private.location_link_attempts enable row level security;
revoke all on private.location_link_attempts from public, anon, authenticated;

create function private.location_link_client()
returns bytea language sql stable set search_path = '' as $$
  -- Callers can write their own x-forwarded-for, but not the address that Cloudflare adds.
  select sha256(convert_to(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1), ''), 'UTF8'))
  from (select nullif(current_setting('request.headers', true), '')::jsonb as h) r;
$$;

-- Locks and returns the delivery of a link that can still be used, or null.
-- A wrong token must not raise an error, because that would also undo the count.
create function private.open_location_link(p_token text)
returns public.delivery_orders language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders;
  v_client bytea := private.location_link_client();
  v_hash bytea := sha256(convert_to(coalesce(p_token, ''), 'UTF8'));
begin
  if exists (
    select 1 from private.location_link_attempts a
    where a.client = v_client and a.failures >= 20 and a.since > clock_timestamp() - interval '1 hour'
  ) then
    return null;
  end if;
  select d.* into v
  from public.delivery_orders d join public.delivery_location_links l on l.delivery_id = d.id
  where l.token_hash = v_hash for update of d;
  if not found then
    delete from private.location_link_attempts a where a.since <= clock_timestamp() - interval '1 hour';
    insert into private.location_link_attempts as a (client) values (v_client)
    on conflict (client) do update set failures = a.failures + 1;
    return null;
  end if;
  -- Read after the lock, so of two submissions at once only the first is accepted.
  if v.status not in ('waiting', 'failed') or not exists (
    select 1 from public.delivery_location_links l
    where l.token_hash = v_hash and l.used_at is null and l.expires_at > clock_timestamp()
  ) then
    return null;
  end if;
  return v;
end;
$$;

-- Returns the token once. It cannot be read again, only replaced.
create function public.create_location_link(p_delivery_id uuid, p_version integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders := private.open_delivery(p_delivery_id, p_version);
  -- Two random UUIDs hold 244 random bits.
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  perform private.require_delivery_manager(v);
  if v.status not in ('waiting', 'failed') then
    raise exception 'Tautan lokasi hanya bisa dibuat sebelum kiriman berangkat.' using errcode = '22023';
  end if;
  insert into public.delivery_location_links (delivery_id, token_hash, expires_at)
  values (v.id, sha256(convert_to(v_token, 'UTF8')), clock_timestamp() + interval '24 hours')
  on conflict (delivery_id) do update set
    token_hash = excluded.token_hash, expires_at = excluded.expires_at, used_at = null, accuracy = null;
  return v_token;
end;
$$;

-- What a customer sees without an account. Null when the link can no longer be used.
create function public.read_location_link(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders := private.open_location_link(p_token);
begin
  if v.id is null then return null; end if;
  return (
    select jsonb_build_object('business_name', b.name, 'delivery_number', v.delivery_number)
    from public.businesses b where b.id = v.business_id
  );
end;
$$;

-- Returns false when the link can no longer be used.
create function public.submit_customer_location(p_token text, p_latitude numeric, p_longitude numeric, p_accuracy numeric)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders := private.open_location_link(p_token);
begin
  if v.id is null then return false; end if;
  if not coalesce(p_latitude between -90 and 90 and p_longitude between -180 and 180 and p_accuracy >= 0, false) then
    raise exception 'Titik lokasi tidak valid.' using errcode = '22023';
  end if;
  update public.delivery_orders set latitude = p_latitude, longitude = p_longitude, map_url = null, version = version + 1 where id = v.id;
  update public.delivery_location_links
  set used_at = clock_timestamp(), accuracy = case when p_accuracy > 1000000 then 1000000 else round(p_accuracy) end
  where delivery_id = v.id;
  return true;
end;
$$;

-- An unused link ends when the goods leave. A used one stays until the delivery ends, to show where the point came from.
create function private.end_location_link()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.delivery_location_links l
  where l.delivery_id = new.id and (l.used_at is null or new.status <> 'on_the_way');
  return null;
end;
$$;
create trigger delivery_orders_end_link after update of status on public.delivery_orders
  for each row when (old.status is distinct from new.status and new.status in ('on_the_way', 'delivered', 'cancelled'))
  execute function private.end_location_link();

-- Same as before, with the state of the customer's link.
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
        'location_link', (
          select jsonb_build_object('expires_at', k.expires_at, 'used_at', k.used_at, 'accuracy', k.accuracy)
          from public.delivery_location_links k where k.delivery_id = d.id
        ),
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

-- Locks a sale that the caller may see: any sale for an admin, their own for a cashier.
create function private.open_sale(p_sale_id uuid)
returns public.sales language plpgsql security definer set search_path = '' as $$
declare
  v public.sales;
begin
  select * into v from public.sales s where s.id = p_sale_id for update;
  if not found or not (
    private.has_business_role(v.business_id, array['admin']::text[])
    or (private.has_business_role(v.business_id, array['cashier']::text[]) and coalesce(v.created_by = (select auth.uid()), false))
  ) then
    raise exception 'Akses ke transaksi ini ditolak.' using errcode = '42501';
  end if;
  return v;
end;
$$;

-- The delivery that a sale already has, or null. A cancelled one does not count.
-- can_open is false when the caller would not find it in their list of active deliveries.
create function public.get_sale_delivery(p_sale_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.sales := private.open_sale(p_sale_id);
begin
  return (
    select jsonb_build_object(
      'delivery_number', d.delivery_number, 'status', d.status,
      'can_open', d.status <> 'delivered' and private.delivery_access(d) is not null
    )
    from public.delivery_orders d where d.sale_id = v.id and d.status <> 'cancelled'
  );
end;
$$;

-- A delivery for a sale that is already paid. The sale itself does not change, so there is no fee.
create function public.create_delivery_order(p_sale_id uuid, p_delivery jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_sale public.sales := private.open_sale(p_sale_id);
  v_delivery public.delivery_orders;
begin
  if v_sale.status <> 'completed' then
    raise exception 'Transaksi ini sudah dibatalkan.' using errcode = '22023';
  end if;
  if exists (select 1 from public.delivery_orders d where d.sale_id = v_sale.id and d.status <> 'cancelled') then
    raise exception 'Transaksi ini sudah punya pengiriman.' using errcode = '22023';
  end if;
  v_delivery := private.read_delivery(v_sale.business_id, p_delivery);
  if exists (select 1 from public.sale_items l where l.sale_id = v_sale.id and not l.is_delivery_fee) then
    v_delivery.contents := null;
  elsif v_delivery.contents is null then
    raise exception 'Isi kiriman wajib diterangkan.' using errcode = '22023';
  end if;
  v_delivery.id := gen_random_uuid();
  v_delivery.business_id := v_sale.business_id;
  v_delivery.delivery_number := private.new_record_number('DO');
  v_delivery.sale_id := v_sale.id;
  v_delivery.created_by := (select auth.uid());
  v_delivery.status := 'waiting';
  v_delivery.created_at := clock_timestamp();
  v_delivery.status_at := v_delivery.created_at;
  v_delivery.version := 1;
  insert into public.delivery_orders select (v_delivery).*;
  insert into public.delivery_events (business_id, delivery_id, to_status, created_by)
  values (v_delivery.business_id, v_delivery.id, 'waiting', (select auth.uid()));
  return v_delivery.delivery_number;
end;
$$;

-- Removes who the customer is and where they live. The sale, the contents, and the history of the delivery stay.
create function public.erase_delivery_recipient(p_delivery_id uuid, p_version integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.delivery_orders := private.open_delivery(p_delivery_id, p_version);
begin
  if not private.has_business_role(v.business_id, array['admin']::text[]) then
    raise exception 'Hanya admin yang dapat menghapus data penerima.' using errcode = '42501';
  end if;
  if v.status not in ('delivered', 'cancelled') then
    raise exception 'Data penerima baru bisa dihapus setelah pengiriman berakhir.' using errcode = '22023';
  end if;
  if v.recipient_erased_at is not null then return; end if;
  update public.delivery_orders set
    recipient_erased_at = clock_timestamp(), recipient_name = null, recipient_phone = null, address = null,
    landmark = null, note = null, latitude = null, longitude = null, map_url = null,
    received_by = null, delivered_latitude = null, delivered_longitude = null, version = version + 1
  where id = v.id;
end;
$$;

do $grants$
declare
  target regprocedure;
begin
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.proname in (
      'location_link_client', 'open_location_link', 'end_location_link', 'open_sale'
    )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', target);
  end loop;
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'create_location_link', 'get_sale_delivery', 'create_delivery_order', 'erase_delivery_recipient'
    )
  loop
    execute format('revoke all on function %s from public, anon', target);
    execute format('grant execute on function %s to authenticated', target);
  end loop;
  -- The customer has no account. The token decides what these two can reach.
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('read_location_link', 'submit_customer_location')
  loop
    execute format('revoke all on function %s from public', target);
    execute format('grant execute on function %s to anon, authenticated', target);
  end loop;
end;
$grants$;

notify pgrst, 'reload schema';

commit;
