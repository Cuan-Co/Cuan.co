-- Records needed for a balance sheet: opening balances, stock purchases, capital and debt
-- entries, fixed assets, and every change in inventory value. See docs/SRS-unduh-laporan-keuangan.md.
-- Apply before publishing the frontend that uses it. The previous frontend keeps working.
begin;

-- Tax type (FR-43 to FR-45). Null means the admin still has to choose one.
alter table public.business_settings
  add column tax_kind text check (tax_kind in ('none', 'ppn', 'pbjt'));
update public.business_settings set tax_kind = 'none' where tax_percent = 0;
alter table public.business_settings alter column tax_kind set default 'none';
alter table public.sales
  add column tax_kind text check (tax_kind in ('none', 'ppn', 'pbjt')),
  -- Set when a sale from a locked period is cancelled. It then stays on its own date and is returned on this one (AR-13).
  add column returned_on date;

alter table public.stock_movements
  add column unit_cost numeric(14,2) check (unit_cost >= 0),
  add column reason text check (reason in ('miscount', 'damaged', 'owner_capital'));
alter table public.stock_movements drop constraint if exists stock_movements_movement_type_check;
alter table public.stock_movements add constraint stock_movements_movement_type_check
  check (movement_type in ('sale', 'sale_cancelled', 'adjustment', 'purchase', 'purchase_cancelled'));

-- One row per business. Its existence means the balance sheet has started.
create table public.financial_openings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  activated_at timestamptz not null,
  cash numeric(14,0) not null check (cash >= 0),
  bank numeric(14,0) not null check (bank >= 0),
  receivable numeric(14,0) not null check (receivable >= 0),
  payable numeric(14,0) not null check (payable >= 0),
  loan numeric(14,0) not null check (loan >= 0),
  tax_payable numeric(14,0) not null check (tax_payable >= 0),
  inventory numeric(16,0) not null check (inventory >= 0),
  fixed_assets numeric(16,0) not null check (fixed_assets >= 0),
  capital numeric(18,0) generated always as
    (cash + bank + receivable + inventory + fixed_assets - payable - loan - tax_payable) stored,
  created_by uuid references auth.users(id) on delete set null
);

create table public.financial_opening_items (
  business_id uuid not null references public.financial_openings(business_id) on delete cascade,
  catalog_item_id uuid not null references public.catalog_items(id) on delete cascade,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  value numeric(16,0) not null check (value >= 0),
  primary key (business_id, catalog_item_id)
);

create table public.financial_opening_changes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.financial_openings(business_id) on delete cascade,
  old_values jsonb not null,
  new_values jsonb not null,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default clock_timestamp()
);

create table public.stock_purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  catalog_item_id uuid not null references public.catalog_items(id) on delete restrict,
  item_name text not null,
  unit text not null,
  purchase_number text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  total_cost numeric(14,0) not null check (total_cost >= 0),
  payment_method text not null check (payment_method in ('cash', 'non_cash', 'payable')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  cancelled_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  cancellation_reason text,
  unique (business_id, purchase_number)
);

create table public.financial_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  entry_number text not null,
  kind text not null check (kind in (
    'capital_in', 'owner_draw', 'transfer', 'pay_payable', 'receive_receivable', 'loan_in',
    'loan_repay', 'pay_tax', 'buy_asset', 'cash_over', 'cash_short'
  )),
  entry_date date not null,
  amount numeric(14,0) not null check (amount > 0),
  -- For a transfer this is the account the money leaves.
  account text not null check (account in ('cash', 'non_cash', 'payable')),
  purpose text check (purpose in ('stock', 'asset')),
  description text not null check (char_length(trim(description)) between 1 and 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  cancelled_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  cancellation_reason text,
  -- Same idea as sales.returned_on (AR-14).
  reversed_on date,
  unique (business_id, entry_number),
  check (account <> 'payable' or kind = 'buy_asset'),
  check ((kind = 'pay_payable') = (purpose is not null))
);

-- Assets owned at activation have no entry. The others follow the status of their entry.
create table public.fixed_assets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  entry_id uuid unique references public.financial_entries(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 200),
  asset_kind text not null check (asset_kind in ('group_1', 'group_2', 'group_3', 'building', 'temporary_building', 'land')),
  start_date date not null,
  cost numeric(14,0) not null check (cost > 0),
  useful_months integer not null check (useful_months between 0 and 600)
);

-- Inventory value that changes without a change in quantity (FR-14, AR-05, AR-11, and rounding).
create table public.inventory_value_changes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  catalog_item_id uuid not null references public.catalog_items(id) on delete restrict,
  kind text not null check (kind in ('cost_edited', 'sale_cancelled', 'purchase_rounding', 'purchase_cancelled')),
  amount numeric(16,2) not null check (amount <> 0),
  sale_id uuid references public.sales(id) on delete set null,
  purchase_id uuid references public.stock_purchases(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);

-- Every month up to `through` is final while the row has no unlocked_at.
create table public.period_locks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.financial_openings(business_id) on delete cascade,
  through date not null,
  -- Total of every account from the opening balance to `through`, to notice later changes (FR-39).
  balances jsonb not null,
  locked_by uuid references auth.users(id) on delete set null,
  locked_at timestamptz not null default clock_timestamp(),
  unlocked_by uuid references auth.users(id) on delete set null,
  unlocked_at timestamptz,
  unlock_reason text
);
create unique index period_locks_active_idx on public.period_locks (business_id, through) where unlocked_at is null;

create index financial_opening_items_item_idx on public.financial_opening_items (catalog_item_id);
create index financial_opening_changes_business_idx on public.financial_opening_changes (business_id, changed_at desc);
create index stock_purchases_business_created_idx on public.stock_purchases (business_id, created_at desc);
create index stock_purchases_item_idx on public.stock_purchases (catalog_item_id);
create index financial_entries_business_date_idx on public.financial_entries (business_id, entry_date desc);
create index fixed_assets_business_idx on public.fixed_assets (business_id);
create index inventory_value_changes_business_idx on public.inventory_value_changes (business_id, created_at);
create index inventory_value_changes_item_idx on public.inventory_value_changes (catalog_item_id);

-- Admins read these tables. Only the functions below write to them.
do $access$
declare
  table_name text;
begin
  foreach table_name in array array[
    'financial_openings', 'financial_opening_items', 'financial_opening_changes', 'stock_purchases',
    'financial_entries', 'fixed_assets', 'inventory_value_changes', 'period_locks'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    execute format($policy$
      create policy %I on public.%I for select to authenticated
      using (private.has_business_role(business_id, array['admin']::text[]))
    $policy$, table_name || '_read_admin', table_name);
  end loop;
end;
$access$;

create function private.financial_activated_at(p_business_id uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select o.activated_at from public.financial_openings o where o.business_id = p_business_id;
$$;

create function private.locked_through(p_business_id uuid)
returns date language sql stable security definer set search_path = '' as $$
  select max(l.through) from public.period_locks l where l.business_id = p_business_id and l.unlocked_at is null;
$$;

create function private.local_date(p_at timestamptz)
returns date language sql immutable set search_path = '' as $$
  select (p_at at time zone 'Asia/Jakarta')::date;
$$;

create function private.long_date(p_date date)
returns text language sql immutable set search_path = '' as $$
  select extract(day from p_date) || ' ' || (array['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
    'Agustus', 'September', 'Oktober', 'November', 'Desember'])[extract(month from p_date)::integer] || ' ' || extract(year from p_date);
$$;

-- Callers hold a lock on the opening row, so lock_period waits for them and they wait for it (NFR-10).
create function private.require_open_period(p_business_id uuid, p_date date)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_locked date := private.locked_through(p_business_id);
begin
  if p_date <= v_locked then
    raise exception 'Periode ini sudah dikunci. Pilih tanggal setelah %.', private.long_date(v_locked) using errcode = '22023';
  end if;
end;
$$;

create function private.require_business_admin(p_business_id uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Akses ke usaha ini ditolak.' using errcode = '42501';
  end if;
end;
$$;

create function private.new_record_number(p_prefix text)
returns text language sql volatile set search_path = '' as $$
  select p_prefix || '-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD') || '-'
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
$$;

-- What is still owed (payable, loan) or still to be received (receivable).
create function private.outstanding_balance(p_business_id uuid, p_account text)
returns numeric language sql stable security definer set search_path = '' as $$
  select case p_account when 'payable' then o.payable when 'loan' then o.loan else o.receivable end
    + coalesce((
      select sum(p.total_cost) from public.stock_purchases p
      where p_account = 'payable' and p.business_id = o.business_id and p.payment_method = 'payable'
        and p.cancelled_at is null and p.created_at > o.activated_at
    ), 0)
    + coalesce((
      select sum(case
        when p_account = 'payable' and e.kind = 'buy_asset' and e.account = 'payable' then e.amount
        when p_account = 'payable' and e.kind = 'pay_payable' then -e.amount
        when p_account = 'loan' and e.kind = 'loan_in' then e.amount
        when p_account = 'loan' and e.kind = 'loan_repay' then -e.amount
        when p_account = 'receivable' and e.kind = 'receive_receivable' then -e.amount
        else 0 end)
      from public.financial_entries e
      where e.business_id = o.business_id and e.cancelled_at is null
    ), 0)
  from public.financial_openings o where o.business_id = p_business_id;
$$;

-- now() is when a transaction started. A checkout that waited for the activation to finish
-- would carry a time from before it and be left out of the books, so use the time of writing.
create function private.stamp_created_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.created_at = now() or current_user = 'authenticated' then
    new.created_at := clock_timestamp();
  end if;
  return new;
end;
$$;
create trigger sales_stamp_created_at before insert on public.sales
  for each row execute function private.stamp_created_at();
create trigger stock_movements_stamp_created_at before insert on public.stock_movements
  for each row execute function private.stamp_created_at();
create trigger expenses_stamp_created_at before insert on public.expenses
  for each row execute function private.stamp_created_at();

create function private.set_sale_tax_kind()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select s.tax_kind into new.tax_kind from public.business_settings s where s.business_id = new.business_id;
  return new;
end;
$$;
create trigger sales_set_tax_kind before insert on public.sales
  for each row execute function private.set_sale_tax_kind();

create function private.set_movement_unit_cost()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.unit_cost is null then
    select i.unit_cost into new.unit_cost from public.catalog_items i where i.id = new.catalog_item_id;
  end if;
  return new;
end;
$$;
create trigger stock_movements_set_unit_cost before insert on public.stock_movements
  for each row execute function private.set_movement_unit_cost();

create function private.check_business_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.tax_kind = 'none' and new.tax_percent > 0 then
    if old.tax_kind is distinct from 'none' then
      new.tax_percent := 0;
    else
      -- The previous frontend sets a percentage without a type, so ask for the type.
      new.tax_kind := null;
    end if;
  end if;
  if new.opening_cash <> old.opening_cash and private.financial_activated_at(new.business_id) is not null then
    raise exception 'Saldo kas awal sekarang diatur di Saldo awal neraca.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger business_settings_check before update on public.business_settings
  for each row execute function private.check_business_settings();

create function private.check_expense_date()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_start date;
begin
  select private.local_date(o.activated_at) into v_start
  from public.financial_openings o where o.business_id = new.business_id for share;
  perform private.require_open_period(new.business_id, private.local_date(new.spent_at));
  if private.local_date(new.spent_at) < v_start then
    raise exception 'Tanggal biaya tidak boleh sebelum saldo awal neraca diisi (%).', to_char(v_start, 'DD-MM-YYYY')
      using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger expenses_check_date before insert on public.expenses
  for each row execute function private.check_expense_date();

-- Admins write to catalog_items directly, so these rules cannot live in the forms alone.
create function private.check_catalog_stock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.financial_activated_at(new.business_id) is null then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'Stok awal harus dicatat lewat pembelian atau penyesuaian stok.' using errcode = '22023';
  end if;
  raise exception 'Stok masih ada. Sesuaikan stok menjadi 0 dulu, lalu matikan pelacakan.' using errcode = '23514';
end;
$$;
create trigger catalog_items_check_new_stock before insert on public.catalog_items
  for each row when (current_user = 'authenticated' and new.stock_qty <> 0)
  execute function private.check_catalog_stock();
create trigger catalog_items_check_untracked_stock before update of tracks_stock on public.catalog_items
  for each row when (old.tracks_stock and not new.tracks_stock and new.stock_qty <> 0)
  execute function private.check_catalog_stock();

-- Functions that change quantity and cost together record the difference themselves.
create function private.record_cost_edit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.financial_activated_at(new.business_id) is not null then
    insert into public.inventory_value_changes (business_id, catalog_item_id, kind, amount, created_by)
    values (new.business_id, new.id, 'cost_edited', new.stock_qty * (new.unit_cost - old.unit_cost), (select auth.uid()));
  end if;
  return null;
end;
$$;
create trigger catalog_items_record_cost_edit after update of unit_cost on public.catalog_items
  for each row when (new.unit_cost <> old.unit_cost and new.stock_qty = old.stock_qty and new.stock_qty <> 0)
  execute function private.record_cost_edit();

create or replace function private.archive_catalog_item_with_stock_history()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.stock_qty <> 0 and private.financial_activated_at(old.business_id) is not null then
    raise exception 'Stok masih ada. Sesuaikan stok menjadi 0 dulu, lalu hapus barang.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.stock_movements where catalog_item_id = old.id
  ) then
    update public.catalog_items
      set archived_at = now(), is_active = false
      where id = old.id;
    return null;
  end if;

  return old;
end;
$$;

create function public.activate_financial_report(
  p_business_id uuid,
  p_cash numeric, p_bank numeric, p_receivable numeric,
  p_payable numeric, p_loan numeric, p_tax_payable numeric,
  -- [{ "name", "kind", "value", "months" }]
  p_assets jsonb default '[]',
  -- [{ "item_id", "unit_cost" }] for stocked items without a cost. Zero confirms that it is zero.
  p_item_costs jsonb default '[]'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz;
  v_today date;
  v_amount numeric;
  v_missing text;
  v_inventory numeric;
  v_assets numeric;
  v_capital numeric;
begin
  perform private.require_business_admin(p_business_id);
  foreach v_amount in array array[p_cash, p_bank, p_receivable, p_payable, p_loan, p_tax_payable] loop
    if v_amount is null or v_amount < 0 or v_amount <> trunc(v_amount) then
      raise exception 'Setiap saldo awal harus berupa rupiah bulat, nol atau lebih.' using errcode = '22023';
    end if;
  end loop;

  -- Wait for running sales, stock changes, and expenses, and hold new ones until the snapshot is saved.
  -- Checkout takes its first lock on catalog_items, so this order cannot deadlock with it.
  lock table public.catalog_items in exclusive mode;
  lock table public.sales in share row exclusive mode;
  lock table public.expenses in share row exclusive mode;
  if private.financial_activated_at(p_business_id) is not null then
    raise exception 'Saldo awal neraca sudah pernah diisi.' using errcode = '23505';
  end if;

  update public.catalog_items i set unit_cost = x.unit_cost
  from jsonb_to_recordset(coalesce(p_item_costs, '[]')) as x(item_id uuid, unit_cost numeric)
  where i.id = x.item_id and i.business_id = p_business_id and i.unit_cost = 0 and x.unit_cost > 0;
  select string_agg(i.name, ', ' order by i.name) into v_missing
  from public.catalog_items i
  where i.business_id = p_business_id and i.tracks_stock and i.archived_at is null
    and i.stock_qty > 0 and i.unit_cost = 0
    and not exists (
      select 1 from jsonb_to_recordset(coalesce(p_item_costs, '[]')) as x(item_id uuid, unit_cost numeric)
      where x.item_id = i.id and x.unit_cost = 0
    );
  if v_missing is not null then
    raise exception 'Isi modal per unit untuk: %.', v_missing using errcode = '22023';
  end if;

  -- Stock left on deleted or untracked items cannot be sold or seen, so it does not enter the books.
  insert into public.stock_movements (business_id, catalog_item_id, movement_type, quantity_delta, reason, note, created_by)
  select i.business_id, i.id, 'adjustment', -i.stock_qty, 'miscount', 'Sisa stok barang yang tidak dilacak', (select auth.uid())
  from public.catalog_items i
  where i.business_id = p_business_id and i.stock_qty > 0 and (i.archived_at is not null or not i.tracks_stock);
  update public.catalog_items i set stock_qty = 0
  where i.business_id = p_business_id and i.stock_qty > 0 and (i.archived_at is not null or not i.tracks_stock);

  select coalesce(sum(round(i.stock_qty * i.unit_cost)), 0) into v_inventory
  from public.catalog_items i where i.business_id = p_business_id and i.stock_qty > 0;
  select coalesce(sum(x.value), 0) into v_assets
  from jsonb_to_recordset(coalesce(p_assets, '[]')) as x(value numeric);

  v_at := clock_timestamp();
  v_today := (v_at at time zone 'Asia/Jakarta')::date;
  insert into public.financial_openings (
    business_id, activated_at, cash, bank, receivable, payable, loan, tax_payable, inventory, fixed_assets, created_by
  ) values (
    p_business_id, v_at, p_cash, p_bank, p_receivable, p_payable, p_loan, p_tax_payable, v_inventory, v_assets, (select auth.uid())
  ) returning capital into v_capital;
  insert into public.financial_opening_items (business_id, catalog_item_id, quantity, unit_cost, value)
  select i.business_id, i.id, i.stock_qty, i.unit_cost, round(i.stock_qty * i.unit_cost)
  from public.catalog_items i where i.business_id = p_business_id and i.stock_qty > 0;
  perform private.add_fixed_asset(p_business_id, null, x.name, x.kind, v_today, x.value, x.months)
  from jsonb_to_recordset(coalesce(p_assets, '[]')) as x(name text, kind text, value numeric, months integer);

  return jsonb_build_object('activated_at', v_at, 'inventory', v_inventory, 'capital', v_capital);
end;
$$;

create function private.add_fixed_asset(
  p_business_id uuid, p_entry_id uuid, p_name text, p_kind text, p_start date, p_cost numeric, p_months integer
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_name is null or char_length(trim(p_name)) not between 1 and 200 then
    raise exception 'Nama aset harus berisi 1 sampai 200 karakter.' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('group_1', 'group_2', 'group_3', 'building', 'temporary_building', 'land') then
    raise exception 'Pilih jenis aset.' using errcode = '22023';
  end if;
  if p_cost is null or p_cost <= 0 or p_cost <> trunc(p_cost) then
    raise exception 'Nilai aset harus berupa rupiah bulat di atas nol.' using errcode = '22023';
  end if;
  if p_months is null or p_months not between 0 and 600 then
    raise exception 'Masa manfaat aset harus 0 sampai 600 bulan.' using errcode = '22023';
  end if;
  insert into public.fixed_assets (business_id, entry_id, name, asset_kind, start_date, cost, useful_months)
  values (p_business_id, p_entry_id, trim(p_name), p_kind, p_start, p_cost, p_months);
end;
$$;

create function public.update_financial_opening(
  p_business_id uuid,
  p_cash numeric, p_bank numeric, p_receivable numeric,
  p_payable numeric, p_loan numeric, p_tax_payable numeric
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old public.financial_openings%rowtype;
  v_amount numeric;
begin
  perform private.require_business_admin(p_business_id);
  foreach v_amount in array array[p_cash, p_bank, p_receivable, p_payable, p_loan, p_tax_payable] loop
    if v_amount is null or v_amount < 0 or v_amount <> trunc(v_amount) then
      raise exception 'Setiap saldo awal harus berupa rupiah bulat, nol atau lebih.' using errcode = '22023';
    end if;
  end loop;
  select * into v_old from public.financial_openings where business_id = p_business_id for update;
  if not found then raise exception 'Isi saldo awal neraca dulu di Pengaturan.' using errcode = 'P0002'; end if;
  if private.locked_through(p_business_id) is not null then
    raise exception 'Saldo awal tidak bisa diperbaiki karena ada periode yang terkunci. Buka kuncinya dulu di Laporan.' using errcode = '22023';
  end if;
  update public.financial_openings set
    cash = p_cash, bank = p_bank, receivable = p_receivable,
    payable = p_payable, loan = p_loan, tax_payable = p_tax_payable
  where business_id = p_business_id;
  if (p_payable < v_old.payable and private.outstanding_balance(p_business_id, 'payable') < 0)
    or (p_loan < v_old.loan and private.outstanding_balance(p_business_id, 'loan') < 0)
    or (p_receivable < v_old.receivable and private.outstanding_balance(p_business_id, 'receivable') < 0) then
    raise exception 'Saldo awal tidak boleh lebih kecil dari pembayaran yang sudah dicatat.' using errcode = '23514';
  end if;
  insert into public.financial_opening_changes (business_id, old_values, new_values, changed_by)
  values (
    p_business_id,
    jsonb_build_object('cash', v_old.cash, 'bank', v_old.bank, 'receivable', v_old.receivable,
      'payable', v_old.payable, 'loan', v_old.loan, 'tax_payable', v_old.tax_payable),
    jsonb_build_object('cash', p_cash, 'bank', p_bank, 'receivable', p_receivable,
      'payable', p_payable, 'loan', p_loan, 'tax_payable', p_tax_payable),
    (select auth.uid())
  );
end;
$$;

create function public.record_stock_purchase(
  p_business_id uuid, p_item_id uuid, p_quantity numeric, p_total_cost numeric, p_payment_method text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_item public.catalog_items%rowtype;
  v_purchase public.stock_purchases%rowtype;
  v_stock numeric(14,3);
  v_cost numeric(14,2);
  v_rounding numeric;
begin
  perform private.require_business_admin(p_business_id);
  if p_quantity is null or p_quantity <= 0 or p_quantity <> trunc(p_quantity) then
    raise exception 'Jumlah pembelian harus berupa angka bulat di atas nol.' using errcode = '22023';
  end if;
  if p_total_cost is null or p_total_cost < 0 or p_total_cost <> trunc(p_total_cost) then
    raise exception 'Harga total harus berupa rupiah bulat, nol atau lebih.' using errcode = '22023';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'non_cash', 'payable') then
    raise exception 'Pilih sumber pembayaran.' using errcode = '22023';
  end if;
  select * into v_item from public.catalog_items i
  where i.id = p_item_id and i.business_id = p_business_id and i.is_active
  for update;
  if not found then raise exception 'Barang tidak ditemukan atau tidak aktif.' using errcode = 'P0002'; end if;
  if not v_item.tracks_stock then
    raise exception 'Pelacakan stok tidak aktif untuk barang ini.' using errcode = '22023';
  end if;

  v_stock := v_item.stock_qty + p_quantity;
  v_cost := round((v_item.stock_qty * v_item.unit_cost + p_total_cost) / v_stock, 2);
  update public.catalog_items set stock_qty = v_stock, unit_cost = v_cost where id = v_item.id;
  insert into public.stock_purchases (
    business_id, catalog_item_id, item_name, unit, purchase_number, quantity, total_cost, payment_method, created_by
  ) values (
    p_business_id, v_item.id, v_item.name, v_item.unit, private.new_record_number('PB'),
    p_quantity, p_total_cost, p_payment_method, (select auth.uid())
  ) returning * into v_purchase;
  insert into public.stock_movements (business_id, catalog_item_id, movement_type, quantity_delta, unit_cost, note, created_by)
  values (p_business_id, v_item.id, 'purchase', p_quantity, round(p_total_cost / p_quantity, 2),
    'Pembelian ' || v_purchase.purchase_number, (select auth.uid()));

  v_rounding := v_stock * v_cost - v_item.stock_qty * v_item.unit_cost - p_total_cost;
  if round(v_rounding, 2) <> 0 and private.financial_activated_at(p_business_id) is not null then
    insert into public.inventory_value_changes (business_id, catalog_item_id, kind, amount, purchase_id, created_by)
    values (p_business_id, v_item.id, 'purchase_rounding', v_rounding, v_purchase.id, (select auth.uid()));
  end if;
  return jsonb_build_object('purchase_id', v_purchase.id, 'purchase_number', v_purchase.purchase_number,
    'stock_qty', v_stock, 'unit_cost', v_cost);
end;
$$;

create function public.cancel_stock_purchase(p_purchase_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_purchase public.stock_purchases%rowtype;
  v_item public.catalog_items%rowtype;
  v_activated_at timestamptz;
  v_difference numeric;
begin
  select * into v_purchase from public.stock_purchases where id = p_purchase_id;
  -- One message for a missing purchase and another business's purchase.
  perform private.require_business_admin(v_purchase.business_id);
  if p_reason is null or char_length(trim(p_reason)) not between 1 and 200 then
    raise exception 'Alasan pembatalan wajib diisi.' using errcode = '22023';
  end if;
  -- The item is locked first, in the same order as a purchase or a sale.
  select * into v_item from public.catalog_items where id = v_purchase.catalog_item_id for update;
  select * into v_purchase from public.stock_purchases where id = p_purchase_id for update;
  if v_purchase.cancelled_at is not null then
    raise exception 'Pembelian sudah dibatalkan.' using errcode = '22023';
  end if;
  v_activated_at := private.financial_activated_at(v_purchase.business_id);
  if v_purchase.created_at <= v_activated_at then
    raise exception 'Pembelian ini sudah termasuk dalam saldo awal neraca, jadi tidak bisa dibatalkan.' using errcode = '22023';
  end if;
  if v_item.stock_qty < v_purchase.quantity then
    raise exception 'Stok tersisa kurang dari jumlah yang dibeli, jadi pembelian tidak bisa dibatalkan.' using errcode = '23514';
  end if;

  update public.catalog_items set stock_qty = stock_qty - v_purchase.quantity where id = v_item.id;
  insert into public.stock_movements (business_id, catalog_item_id, movement_type, quantity_delta, note, created_by)
  values (v_purchase.business_id, v_item.id, 'purchase_cancelled', -v_purchase.quantity,
    'Pembatalan ' || v_purchase.purchase_number || ': ' || trim(p_reason), (select auth.uid()));
  v_difference := v_purchase.total_cost - v_purchase.quantity * v_item.unit_cost;
  if v_activated_at is not null and v_difference <> 0 then
    insert into public.inventory_value_changes (business_id, catalog_item_id, kind, amount, purchase_id, created_by)
    values (v_purchase.business_id, v_item.id, 'purchase_cancelled', v_difference, v_purchase.id, (select auth.uid()));
  end if;
  update public.stock_purchases set
    cancelled_by = (select auth.uid()), cancelled_at = clock_timestamp(), cancellation_reason = trim(p_reason)
  where id = v_purchase.id;
end;
$$;

create function public.record_financial_entry(
  p_business_id uuid, p_kind text, p_entry_date date, p_amount numeric, p_account text, p_description text,
  p_purpose text default null,
  -- { "kind", "months" } for buy_asset. The description is the asset's name.
  p_asset jsonb default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_opening public.financial_openings%rowtype;
  v_start date;
  v_limit_account text;
  v_label text;
  v_outstanding numeric;
  v_entry public.financial_entries%rowtype;
begin
  perform private.require_business_admin(p_business_id);
  -- This lock keeps two payments from both fitting in the same remaining debt.
  select * into v_opening from public.financial_openings where business_id = p_business_id for update;
  if not found then raise exception 'Isi saldo awal neraca dulu di Pengaturan.' using errcode = 'P0002'; end if;
  if p_kind is null or p_kind not in (
    'capital_in', 'owner_draw', 'transfer', 'pay_payable', 'receive_receivable', 'loan_in',
    'loan_repay', 'pay_tax', 'buy_asset', 'cash_over', 'cash_short'
  ) then
    raise exception 'Pilih jenis catatan.' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> trunc(p_amount) then
    raise exception 'Nominal harus berupa rupiah bulat di atas nol.' using errcode = '22023';
  end if;
  if p_account is null or not (p_account in ('cash', 'non_cash') or (p_account = 'payable' and p_kind = 'buy_asset')) then
    raise exception 'Pilih akun uang.' using errcode = '22023';
  end if;
  if p_description is null or char_length(trim(p_description)) not between 1 and 200 then
    raise exception 'Keterangan harus berisi 1 sampai 200 karakter.' using errcode = '22023';
  end if;
  if p_kind = 'pay_payable' and (p_purpose is null or p_purpose not in ('stock', 'asset')) then
    raise exception 'Pilih utang yang dibayar: stok atau aset tetap.' using errcode = '22023';
  end if;
  v_start := (v_opening.activated_at at time zone 'Asia/Jakarta')::date;
  if p_entry_date is null or p_entry_date < v_start or p_entry_date > (clock_timestamp() at time zone 'Asia/Jakarta')::date then
    raise exception 'Tanggal harus di antara % dan hari ini.', to_char(v_start, 'DD-MM-YYYY') using errcode = '22023';
  end if;

  perform private.require_open_period(p_business_id, p_entry_date);

  v_limit_account := case p_kind when 'pay_payable' then 'payable' when 'loan_repay' then 'loan'
    when 'receive_receivable' then 'receivable' end;
  if v_limit_account is not null then
    v_outstanding := private.outstanding_balance(p_business_id, v_limit_account);
    if p_amount > v_outstanding then
      v_label := case v_limit_account when 'payable' then 'utang usaha' when 'loan' then 'pinjaman' else 'piutang' end;
      raise exception 'Nominal melebihi sisa %, yaitu Rp %.', v_label,
        replace(to_char(greatest(v_outstanding, 0), 'FM999,999,999,999,999,990'), ',', '.') using errcode = '23514';
    end if;
  end if;

  insert into public.financial_entries (
    business_id, entry_number, kind, entry_date, amount, account, purpose, description, created_by
  ) values (
    p_business_id, private.new_record_number('DN'), p_kind, p_entry_date, p_amount, p_account,
    case when p_kind = 'pay_payable' then p_purpose end, trim(p_description), (select auth.uid())
  ) returning * into v_entry;
  if p_kind = 'buy_asset' then
    perform private.add_fixed_asset(p_business_id, v_entry.id, p_description,
      p_asset ->> 'kind', p_entry_date, p_amount, (p_asset ->> 'months')::integer);
  end if;
  return jsonb_build_object('entry_id', v_entry.id, 'entry_number', v_entry.entry_number);
end;
$$;

create function public.cancel_financial_entry(p_entry_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_entry public.financial_entries%rowtype;
begin
  select * into v_entry from public.financial_entries where id = p_entry_id;
  perform private.require_business_admin(v_entry.business_id);
  if p_reason is null or char_length(trim(p_reason)) not between 1 and 200 then
    raise exception 'Alasan pembatalan wajib diisi.' using errcode = '22023';
  end if;
  perform 1 from public.financial_openings where business_id = v_entry.business_id for update;
  update public.financial_entries set
    cancelled_by = (select auth.uid()), cancelled_at = clock_timestamp(), cancellation_reason = trim(p_reason),
    reversed_on = case when entry_date <= private.locked_through(business_id) then private.local_date(clock_timestamp()) end
  where id = p_entry_id and cancelled_at is null;
  if not found then raise exception 'Catatan sudah dibatalkan.' using errcode = '22023'; end if;
end;
$$;

-- The old four-argument version has to go, otherwise a call without a reason is ambiguous.
drop function public.adjust_stock(uuid, uuid, numeric, text);
create function public.adjust_stock(
  p_business_id uuid,
  p_item_id uuid,
  p_new_quantity numeric,
  p_note text default 'Penyesuaian stok',
  p_reason text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_item public.catalog_items%rowtype;
  v_delta numeric(14,3);
  -- Tabs opened before this change send no reason.
  v_reason text := coalesce(p_reason, 'miscount');
begin
  if not private.has_business_role(p_business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat menyesuaikan stok.' using errcode = '42501';
  end if;
  if p_new_quantity is null or p_new_quantity < 0 then
    raise exception 'Jumlah stok tidak valid.' using errcode = '22023';
  end if;
  if v_reason not in ('miscount', 'damaged', 'owner_capital') then
    raise exception 'Alasan perubahan stok tidak valid.' using errcode = '22023';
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
  if v_delta < 0 and v_reason = 'owner_capital' then
    raise exception 'Tambahan modal pemilik hanya berlaku untuk penambahan stok.' using errcode = '22023';
  end if;
  if v_delta > 0 and v_reason = 'damaged' then
    raise exception 'Rusak atau hilang hanya berlaku untuk pengurangan stok.' using errcode = '22023';
  end if;
  update public.catalog_items set stock_qty = p_new_quantity where id = v_item.id;
  insert into public.stock_movements (
    business_id, catalog_item_id, movement_type, quantity_delta, reason, note, created_by
  ) values (
    p_business_id, v_item.id, 'adjustment', v_delta, v_reason,
    coalesce(nullif(trim(p_note), ''), 'Penyesuaian stok'), (select auth.uid())
  );
  return jsonb_build_object('item_id', v_item.id, 'stock_qty', p_new_quantity, 'quantity_delta', v_delta);
end;
$$;

create or replace function public.cancel_sale(p_sale_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sale public.sales%rowtype;
  v_line record;
  v_item public.catalog_items%rowtype;
  v_activated boolean;
  v_difference numeric;
begin
  -- Before the sale, in the same order as lock_period.
  perform 1 from public.financial_openings o
  where o.business_id = (select s.business_id from public.sales s where s.id = p_sale_id) for share;
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan.' using errcode = 'P0002'; end if;
  if not private.has_business_role(v_sale.business_id, array['admin']::text[]) then
    raise exception 'Hanya admin usaha yang dapat membatalkan transaksi.' using errcode = '42501';
  end if;
  if v_sale.status <> 'completed' then raise exception 'Transaksi sudah dibatalkan.' using errcode = '22023'; end if;
  if p_reason is null or char_length(trim(p_reason)) = 0 then
    raise exception 'Alasan pembatalan wajib diisi.' using errcode = '22023';
  end if;
  for v_line in
    select si.catalog_item_id, si.quantity, si.item_name, si.unit_cost
    from public.sale_items si
    where si.sale_id = v_sale.id and si.tracks_stock and si.catalog_item_id is not null
    order by si.catalog_item_id
  loop
    update public.catalog_items
      set stock_qty = stock_qty + v_line.quantity
      where id = v_line.catalog_item_id and business_id = v_sale.business_id
      returning * into v_item;
    -- Read after the item lock: an activation may have finished while this waited.
    v_activated := private.financial_activated_at(v_sale.business_id) is not null;
    insert into public.stock_movements (
      business_id, catalog_item_id, sale_id, movement_type, quantity_delta, note, created_by
    ) values (
      v_sale.business_id, v_line.catalog_item_id, v_sale.id, 'sale_cancelled', v_line.quantity,
      'Pembatalan ' || v_sale.sale_number || ': ' || trim(p_reason), (select auth.uid())
    );
    -- The goods come back at today's cost, which may differ from the cost at the time of sale.
    v_difference := v_line.quantity * (v_item.unit_cost - v_line.unit_cost);
    if v_activated and v_difference <> 0 then
      insert into public.inventory_value_changes (business_id, catalog_item_id, kind, amount, sale_id, created_by)
      values (v_sale.business_id, v_item.id, 'sale_cancelled', v_difference, v_sale.id, (select auth.uid()));
    end if;
    -- Deleted or untracked items cannot be sold again, so their returned stock is written off.
    if v_activated and (v_item.archived_at is not null or not v_item.tracks_stock) then
      update public.catalog_items set stock_qty = stock_qty - v_line.quantity where id = v_item.id;
      insert into public.stock_movements (
        business_id, catalog_item_id, movement_type, quantity_delta, reason, note, created_by
      ) values (
        v_sale.business_id, v_item.id, 'adjustment', -v_line.quantity, 'miscount',
        'Barang dari ' || v_sale.sale_number || ' sudah tidak dilacak', (select auth.uid())
      );
    end if;
  end loop;
  update public.sales set
    status = 'cancelled', cancelled_by = (select auth.uid()), cancelled_at = clock_timestamp(), cancellation_reason = trim(p_reason),
    returned_on = case when created_at > private.financial_activated_at(business_id)
      and private.local_date(created_at) <= private.locked_through(business_id) then private.local_date(clock_timestamp()) end
  where id = v_sale.id;
  return jsonb_build_object('sale_id', v_sale.id, 'sale_number', v_sale.sale_number, 'status', 'cancelled');
end;
$$;

-- The hosted project had its own copies in the private schema, called by the public ones replaced above.
-- They skip the period lock and the stock reasons, so remove them.
drop function if exists private.adjust_stock(uuid, uuid, numeric, text);
drop function if exists private.cancel_sale(uuid, text);

do $grants$
declare
  target regprocedure;
begin
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.proname in (
      'financial_activated_at', 'locked_through', 'local_date', 'long_date', 'require_open_period', 'require_business_admin', 'new_record_number', 'outstanding_balance', 'stamp_created_at',
      'set_sale_tax_kind', 'set_movement_unit_cost', 'check_business_settings', 'check_expense_date',
      'check_catalog_stock', 'record_cost_edit', 'add_fixed_asset'
    )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', target);
  end loop;
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'activate_financial_report', 'update_financial_opening', 'record_stock_purchase', 'cancel_stock_purchase',
      'record_financial_entry', 'cancel_financial_entry', 'adjust_stock', 'cancel_sale'
    )
  loop
    execute format('revoke all on function %s from public, anon', target);
    execute format('grant execute on function %s to authenticated', target);
  end loop;
end;
$grants$;

-- Make the API see the new functions and columns right away.
notify pgrst, 'reload schema';

commit;
