-- Store each business's receipt branding and keep cashier names with sales.
alter table public.business_settings
  add column if not exists receipt_logo_path text,
  add column if not exists receipt_tagline text not null default '',
  add column if not exists receipt_address text not null default '',
  add column if not exists receipt_phone text not null default '',
  add column if not exists receipt_footer text not null default 'Terima kasih telah berbelanja!',
  add column if not exists receipt_show_cashier boolean not null default true,
  add column if not exists receipt_show_date boolean not null default true;

alter table public.business_settings
  drop constraint if exists business_settings_receipt_logo_path_business_check;
alter table public.business_settings
  add constraint business_settings_receipt_logo_path_business_check
  check (
    receipt_logo_path is null
    or receipt_logo_path like business_id::text || '/receipt/%'
  );

alter table public.business_settings
  drop constraint if exists business_settings_receipt_text_length_check;
alter table public.business_settings
  add constraint business_settings_receipt_text_length_check
  check (
    char_length(receipt_tagline) <= 120
    and char_length(receipt_address) <= 240
    and char_length(receipt_phone) <= 40
    and char_length(receipt_footer) <= 160
  );

alter table public.sales
  add column if not exists cashier_name text not null default 'Kasir';

update public.sales s
set cashier_name = coalesce(
  nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
  nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
  nullif(split_part(u.email::text, '@', 1), ''),
  'Kasir'
)
from auth.users u
where u.id = s.created_by and s.cashier_name = 'Kasir';

create or replace function private.set_sale_cashier_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(u.email::text, '@', 1), ''),
    'Kasir'
  ) into new.cashier_name
  from auth.users u
  where u.id = new.created_by;

  new.cashier_name := coalesce(nullif(trim(new.cashier_name), ''), 'Kasir');
  return new;
end;
$$;

revoke all on function private.set_sale_cashier_name() from public, anon, authenticated;
drop trigger if exists sales_set_cashier_name on public.sales;
create trigger sales_set_cashier_name
before insert on public.sales
for each row execute function private.set_sale_cashier_name();
