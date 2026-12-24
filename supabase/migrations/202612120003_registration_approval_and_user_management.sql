-- Registration is open, but new accounts remain outside every business until an admin approves them.
create table public.registration_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 120),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index registration_requests_pending_created_idx
on public.registration_requests (created_at)
where status = 'pending';

alter table public.registration_requests enable row level security;
grant select on public.registration_requests to authenticated;
create policy registration_requests_read_own on public.registration_requests
for select to authenticated using (user_id = (select auth.uid()));

-- Helpers that the browser must not call directly live outside the exposed public schema.
-- Policies and the public wrapper functions below run them as the signed-in user.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.has_business_role(target_business_id uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = target_business_id
      and m.user_id = (select auth.uid())
      and m.role = any(allowed_roles)
  );
$$;

revoke all on function private.has_business_role(uuid, text[]) from public, anon;
grant execute on function private.has_business_role(uuid, text[]) to authenticated;

create or replace function private.capture_registration_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  requested_name text;
begin
  requested_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Pengguna baru'
  );
  insert into public.registration_requests (user_id, display_name)
  values (new.id, left(requested_name, 120))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.capture_registration_request() from public, anon, authenticated;
drop trigger if exists auth_user_registration_request on auth.users;
create trigger auth_user_registration_request after insert on auth.users
for each row execute function private.capture_registration_request();

-- A cashier cannot create a new business and thereby grant themselves admin access.
create or replace function private.create_business(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_business_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Silakan masuk terlebih dahulu.' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.business_members m
    where m.user_id = (select auth.uid()) and m.role = 'admin'
  ) then
    raise exception 'Hanya admin yang dapat membuat usaha baru.' using errcode = '42501';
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

create or replace function private.admin_list_pending_registrations(p_business_id uuid)
returns table (user_id uuid, email text, display_name text, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat melihat pendaftaran.' using errcode = '42501';
  end if;
  return query
    select r.user_id, u.email::text, r.display_name, r.created_at
    from public.registration_requests r
    join auth.users u on u.id = r.user_id
    where r.status = 'pending'
    order by r.created_at asc;
end;
$$;

create or replace function private.admin_list_business_users(p_business_id uuid)
returns table (user_id uuid, email text, display_name text, role text, joined_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat melihat daftar pengguna.' using errcode = '42501';
  end if;
  return query
    select m.user_id, u.email::text,
      coalesce(
        nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
        nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
        nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
        'Pengguna'
      )::text,
      m.role, m.created_at
    from public.business_members m
    join auth.users u on u.id = m.user_id
    where m.business_id = p_business_id
    order by case m.role when 'admin' then 0 else 1 end, m.created_at;
end;
$$;

create or replace function private.approve_registration(p_business_id uuid, p_user_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat menyetujui pendaftaran.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.registration_requests r
    where r.user_id = p_user_id and r.status = 'pending'
  ) then
    raise exception 'Pendaftaran tidak ditemukan atau sudah ditinjau.' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id and m.user_id = p_user_id
  ) then
    raise exception 'Pengguna sudah menjadi anggota usaha ini.' using errcode = '23505';
  end if;
  insert into public.business_members (business_id, user_id, role)
  values (p_business_id, p_user_id, 'cashier');
  update public.registration_requests
  set status = 'approved', reviewed_by = (select auth.uid()), reviewed_at = now()
  where user_id = p_user_id;
  return p_user_id;
end;
$$;

create or replace function private.reject_registration(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.business_members m
    where m.user_id = (select auth.uid()) and m.role = 'admin'
  ) then
    raise exception 'Hanya admin yang dapat menolak pendaftaran.' using errcode = '42501';
  end if;
  update public.registration_requests
  set status = 'rejected', reviewed_by = (select auth.uid()), reviewed_at = now()
  where user_id = p_user_id and status = 'pending';
  if not found then
    raise exception 'Pendaftaran tidak ditemukan atau sudah ditinjau.' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function private.set_business_member_role(
  p_business_id uuid, p_user_id uuid, p_role text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_current_role text;
  admin_count integer;
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat mengubah role.' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('admin', 'cashier') then
    raise exception 'Role hanya boleh admin atau cashier.' using errcode = '22023';
  end if;
  select m.role into v_current_role
  from public.business_members m
  where m.business_id = p_business_id and m.user_id = p_user_id
  for update;
  if not found then
    raise exception 'Pengguna bukan anggota usaha ini.' using errcode = 'P0002';
  end if;
  if v_current_role = 'admin' and p_role = 'cashier' then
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

revoke all on function private.create_business(text) from public, anon, authenticated;
revoke all on function private.admin_list_pending_registrations(uuid) from public, anon, authenticated;
revoke all on function private.admin_list_business_users(uuid) from public, anon, authenticated;
revoke all on function private.approve_registration(uuid, uuid) from public, anon, authenticated;
revoke all on function private.reject_registration(uuid) from public, anon, authenticated;
revoke all on function private.set_business_member_role(uuid, uuid, text) from public, anon, authenticated;
grant execute on function private.create_business(text) to authenticated;
grant execute on function private.admin_list_pending_registrations(uuid) to authenticated;
grant execute on function private.admin_list_business_users(uuid) to authenticated;
grant execute on function private.approve_registration(uuid, uuid) to authenticated;
grant execute on function private.reject_registration(uuid) to authenticated;
grant execute on function private.set_business_member_role(uuid, uuid, text) to authenticated;

-- Replaces the first version, which let any signed-in user create a business.
create or replace function public.create_business(p_name text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_business(p_name);
$$;
create or replace function public.admin_list_pending_registrations(p_business_id uuid)
returns table (user_id uuid, email text, display_name text, created_at timestamptz)
language sql security invoker set search_path = '' as $$
  select * from private.admin_list_pending_registrations(p_business_id);
$$;
create or replace function public.admin_list_business_users(p_business_id uuid)
returns table (user_id uuid, email text, display_name text, role text, joined_at timestamptz)
language sql security invoker set search_path = '' as $$
  select * from private.admin_list_business_users(p_business_id);
$$;
create or replace function public.approve_registration(p_business_id uuid, p_user_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select private.approve_registration(p_business_id, p_user_id);
$$;
create or replace function public.reject_registration(p_user_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.reject_registration(p_user_id);
$$;
create or replace function public.set_business_member_role(p_business_id uuid, p_user_id uuid, p_role text)
returns void language sql security invoker set search_path = '' as $$
  select private.set_business_member_role(p_business_id, p_user_id, p_role);
$$;

revoke all on function public.create_business(text) from public, anon, authenticated;
revoke all on function public.admin_list_pending_registrations(uuid) from public, anon, authenticated;
revoke all on function public.admin_list_business_users(uuid) from public, anon, authenticated;
revoke all on function public.approve_registration(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reject_registration(uuid) from public, anon, authenticated;
revoke all on function public.set_business_member_role(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.create_business(text) to authenticated;
grant execute on function public.admin_list_pending_registrations(uuid) to authenticated;
grant execute on function public.admin_list_business_users(uuid) to authenticated;
grant execute on function public.approve_registration(uuid, uuid) to authenticated;
grant execute on function public.reject_registration(uuid) to authenticated;
grant execute on function public.set_business_member_role(uuid, uuid, text) to authenticated;

-- Cashiers need catalog and settings data for checkout, but operational management views are admin-only.
drop policy if exists business_members_read_members on public.business_members;
create policy business_members_read_self_or_admin on public.business_members
for select to authenticated
using (
  user_id = (select auth.uid())
  or private.has_business_role(business_id, array['admin']::text[])
);

drop policy if exists sales_read_members on public.sales;
create policy sales_read_admin on public.sales for select to authenticated
using (private.has_business_role(business_id, array['admin']::text[]));

drop policy if exists sale_items_read_members on public.sale_items;
create policy sale_items_read_admin on public.sale_items for select to authenticated
using (private.has_business_role(business_id, array['admin']::text[]));

drop policy if exists stock_movements_read_members on public.stock_movements;
create policy stock_movements_read_admin on public.stock_movements for select to authenticated
using (private.has_business_role(business_id, array['admin']::text[]));

drop policy if exists expenses_read_members on public.expenses;
create policy expenses_read_admin on public.expenses for select to authenticated
using (private.has_business_role(business_id, array['admin']::text[]));
