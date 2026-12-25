-- Langkah 3. Menyalin semua tabel aplikasi dan definisi fungsinya ke skema terpisah di database yang sama.
-- Data yang dipakai aplikasi tidak berubah. Salinan ini bukan pengganti file cadangan di luar Supabase.
begin transaction isolation level repeatable read;

create schema cadangan_laporan;
revoke all on schema cadangan_laporan from public, anon, authenticated;

create table cadangan_laporan.daftar (tabel text primary key, baris bigint not null, dibuat timestamptz not null default now());
create table cadangan_laporan.fungsi as
  select n.nspname as skema, p.proname as nama, pg_get_functiondef(p.oid) as definisi
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');

do $$
declare
  source record;
  copied bigint;
begin
  for source in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private') and c.relkind = 'r' order by 1, 2
  loop
    execute format('create table cadangan_laporan.%I as table %I.%I', source.nspname || '_' || source.relname, source.nspname, source.relname);
    get diagnostics copied = row_count;
    insert into cadangan_laporan.daftar (tabel, baris) values (source.nspname || '.' || source.relname, copied);
  end loop;
end;
$$;

revoke all on all tables in schema cadangan_laporan from public, anon, authenticated;
commit;

select tabel, baris, dibuat from cadangan_laporan.daftar order by tabel;
