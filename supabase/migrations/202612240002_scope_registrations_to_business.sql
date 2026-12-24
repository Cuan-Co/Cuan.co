-- Tie each pending registration to one business through a code its admins share.
-- Until a registration is tied to a business, no admin can see or review it.
alter table public.registration_requests
  add column if not exists business_id uuid references public.businesses(id) on delete set null;

create index if not exists registration_requests_business_idx
on public.registration_requests (business_id);

-- Codes live in the private schema and are only reachable through the functions below.
create table if not exists private.business_registration_codes (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table private.business_registration_codes enable row level security;
revoke all on private.business_registration_codes from public, anon, authenticated;

-- With a single business there is no doubt which one existing registrations are for.
-- With several, applicants are asked for the code the next time they check their status.
update public.registration_requests
set business_id = (select b.id from public.businesses b)
where status = 'pending'
  and business_id is null
  and (select count(*) from public.businesses) = 1;

create or replace function private.find_business_by_registration_code(p_code text)
returns uuid language sql stable security definer set search_path = '' as $$
  select c.business_id
  from private.business_registration_codes c
  where c.code = upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
$$;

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
  -- An unknown code leaves business_id empty; the applicant can enter it again after signing in.
  insert into public.registration_requests (user_id, display_name, business_id)
  values (
    new.id,
    left(requested_name, 120),
    private.find_business_by_registration_code(new.raw_user_meta_data ->> 'business_code')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create or replace function private.admin_get_registration_code(p_business_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat melihat kode pendaftaran.' using errcode = '42501';
  end if;
  loop
    select c.code into v_code
    from private.business_registration_codes c
    where c.business_id = p_business_id;
    if found then
      return v_code;
    end if;
    -- The first 8 characters of a random UUID are all random. Retry on a rare clash.
    insert into private.business_registration_codes (business_id, code)
    values (p_business_id, upper(left(gen_random_uuid()::text, 8)))
    on conflict do nothing;
  end loop;
end;
$$;

create or replace function private.submit_registration_code(p_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_business_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Silakan masuk terlebih dahulu.' using errcode = '28000';
  end if;
  v_business_id := private.find_business_by_registration_code(p_code);
  if v_business_id is null then
    raise exception 'Kode usaha tidak ditemukan.' using errcode = '22023';
  end if;
  update public.registration_requests
  set business_id = v_business_id
  where user_id = (select auth.uid()) and status = 'pending';
  if not found then
    raise exception 'Pendaftaran tidak ditemukan atau sudah ditinjau.' using errcode = 'P0002';
  end if;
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
    where r.status = 'pending' and r.business_id = p_business_id
    order by r.created_at asc;
end;
$$;

create or replace function private.approve_registration(p_business_id uuid, p_user_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat menyetujui pendaftaran.' using errcode = '42501';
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
  values (p_business_id, p_user_id, 'cashier');
  return p_user_id;
end;
$$;

create or replace function private.reject_registration(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Same answer whether the registration is missing or belongs to another business.
  update public.registration_requests r
  set status = 'rejected', reviewed_by = (select auth.uid()), reviewed_at = now()
  where r.user_id = p_user_id and r.status = 'pending'
    and private.has_business_role(r.business_id, array['admin']::text[]);
  if not found then
    raise exception 'Pendaftaran tidak ditemukan atau sudah ditinjau.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function private.find_business_by_registration_code(text) from public, anon, authenticated;
revoke all on function private.admin_get_registration_code(uuid) from public, anon, authenticated;
revoke all on function private.submit_registration_code(text) from public, anon, authenticated;
grant execute on function private.admin_get_registration_code(uuid) to authenticated;
grant execute on function private.submit_registration_code(text) to authenticated;

create or replace function public.admin_get_registration_code(p_business_id uuid)
returns text language sql security invoker set search_path = '' as $$
  select private.admin_get_registration_code(p_business_id);
$$;
create or replace function public.submit_registration_code(p_code text)
returns void language sql security invoker set search_path = '' as $$
  select private.submit_registration_code(p_code);
$$;

revoke all on function public.admin_get_registration_code(uuid) from public, anon, authenticated;
revoke all on function public.submit_registration_code(text) from public, anon, authenticated;
grant execute on function public.admin_get_registration_code(uuid) to authenticated;
grant execute on function public.submit_registration_code(text) to authenticated;
