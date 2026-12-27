// The parts of Supabase the migrations rely on, including its habit of granting
// everything on new public tables and functions to anon and authenticated.
export const SUPABASE = `
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  grant usage on schema auth, public, storage to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, updated_at timestamptz default now(), unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
`;

/** Migration file names in README order, which lists 20261220072342 between 202612200001 and 202612220001. */
export function inOrder(names) {
  const day = name => (name.startsWith('20261220072342') ? '202612200002' : name.slice(0, 12));
  return names.filter(name => name.endsWith('.sql')).sort((a, b) => day(a).localeCompare(day(b)));
}
