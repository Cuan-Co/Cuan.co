-- Financial report, period locks, and account codes. See docs/SRS-unduh-laporan-keuangan.md.
-- Needs 202612250001_financial_records.sql. Apply before publishing the frontend that uses it.
begin;

alter table public.business_settings add column account_codes jsonb not null default '{}';

create function private.financial_accounts()
returns table (key text, code text, name text, kind text)
language sql immutable set search_path = '' as $$
  values
    ('cash', '1101', 'Kas tunai', 'asset'),
    ('bank', '1102', 'Bank dan QRIS', 'asset'),
    ('receivable', '1201', 'Piutang', 'asset'),
    ('inventory', '1301', 'Persediaan', 'asset'),
    ('fixed_assets', '1501', 'Aset tetap', 'asset'),
    ('accumulated_depreciation', '1502', 'Akumulasi penyusutan', 'asset'),
    ('payable', '2101', 'Utang usaha', 'liability'),
    ('tax_payable', '2201', 'Utang pajak', 'liability'),
    ('loan', '2301', 'Utang pinjaman', 'liability'),
    ('opening_capital', '3101', 'Modal awal', 'equity'),
    ('added_capital', '3102', 'Tambahan modal', 'equity'),
    ('owner_draw', '3201', 'Prive', 'equity'),
    ('prior_correction', '3301', 'Koreksi sebelum aktivasi', 'equity'),
    ('retained_earnings', '3401', 'Laba ditahan', 'equity'),
    ('current_earnings', '3402', 'Laba periode ini', 'equity'),
    ('sales', '4101', 'Penjualan', 'result'),
    ('discount', '4102', 'Diskon', 'result'),
    ('returns', '4103', 'Retur penjualan', 'result'),
    ('other_income', '4901', 'Pendapatan lain', 'result'),
    ('cost_of_sales', '5101', 'HPP', 'result'),
    ('expenses', '5201', 'Biaya operasional', 'result'),
    ('depreciation', '5301', 'Penyusutan', 'result'),
    ('inventory_difference', '5401', 'Selisih persediaan', 'result'),
    ('cash_difference', '5402', 'Selisih kas', 'result');
$$;

create function private.check_account_codes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  if jsonb_typeof(new.account_codes) <> 'object' or exists (
    select 1 from jsonb_each_text(new.account_codes) c
    where c.key not in (select a.key from private.financial_accounts() a)
      or c.value is null or c.value !~ '^[0-9A-Za-z][0-9A-Za-z.-]{0,19}$'
  ) then
    raise exception 'Kode akun hanya boleh berisi 1 sampai 20 huruf, angka, titik, atau tanda hubung.' using errcode = '22023';
  end if;
  select c.code into v_code from (
    select upper(coalesce(new.account_codes ->> a.key, a.code)) as code from private.financial_accounts() a
  ) c group by c.code having count(*) > 1 limit 1;
  if v_code is not null then
    raise exception 'Kode akun % dipakai lebih dari satu kali.', v_code using errcode = '23505';
  end if;
  return new;
end;
$$;
create trigger business_settings_check_account_codes before update of account_codes on public.business_settings
  for each row execute function private.check_account_codes();

create function public.list_financial_accounts(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_business_admin(p_business_id);
  return (
    select jsonb_agg(jsonb_build_object('key', a.key, 'name', a.name, 'code', coalesce(s.account_codes ->> a.key, a.code)) order by a.code)
    from private.financial_accounts() a, public.business_settings s where s.business_id = p_business_id
  );
end;
$$;

-- p_codes: { "cash": "1-1000", ... }. Accounts left out get their default code back.
create function public.set_account_codes(p_business_id uuid, p_codes jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_business_admin(p_business_id);
  update public.business_settings set account_codes = coalesce(p_codes, '{}') where business_id = p_business_id;
end;
$$;

-- Straight line, on the last day of each month, with the rounding remainder in the last month (AR-10).
create function private.asset_depreciation(p_business_id uuid)
returns table (asset_id uuid, day date, amount numeric)
language sql stable security definer set search_path = '' as $$
  select a.id, m.day, m.amount
  from public.fixed_assets a
  left join public.financial_entries e on e.id = a.entry_id
  cross join lateral (
    select (date_trunc('month', a.start_date::timestamp) + n * interval '1 month' - interval '1 day')::date as day,
      case when n < a.useful_months then trunc(a.cost / a.useful_months)
        else a.cost - trunc(a.cost / a.useful_months) * (a.useful_months - 1) end as amount
    from generate_series(1, a.useful_months) n
  ) m
  where a.business_id = p_business_id and m.amount <> 0
    and (e.cancelled_at is null or m.day < e.reversed_on)
    and m.day <= private.local_date(now());
$$;

-- Every event since the opening balance, as lines that add up to zero. Debit is positive.
-- The opening balance is dated one day before the start, so it never counts as a movement of a period.
-- `flow` groups cash and bank lines for the cash flow statement.
create function private.financial_journal(p_business_id uuid)
returns table (day date, at timestamptz, number text, description text, account text, amount numeric, flow text, category text)
language sql stable security definer set search_path = '' as $$
  with opening as materialized (
    select o.*, private.local_date(o.activated_at) as start
    from public.financial_openings o where o.business_id = p_business_id
  ), sale as materialized (
    select s.sale_number, s.created_at, s.cancelled_at, s.returned_on, s.status,
      s.subtotal, s.discount, round(s.tax) as tax, round(s.total) as total,
      s.created_at <= o.activated_at as before_start,
      case when s.payment_method = 'cash' then 'cash' else 'bank' end as money,
      coalesce(c.cost, 0) as cost
    from opening o
    join public.sales s on s.business_id = o.business_id and (s.created_at > o.activated_at or s.cancelled_at > o.activated_at)
    left join (
      select l.sale_id, sum(round(l.quantity * l.unit_cost)) as cost
      from public.sale_items l where l.business_id = p_business_id and l.tracks_stock group by l.sale_id
    ) c on c.sale_id = s.id
  ), entry as materialized (
    select e.*, case e.account when 'cash' then 'cash' when 'non_cash' then 'bank' else 'payable' end as money
    from public.financial_entries e
    where e.business_id = p_business_id and (e.cancelled_at is null or e.reversed_on is not null)
  ), entry_line as (
    select e.id, e.entry_date, e.created_at, e.cancelled_at, e.reversed_on, e.entry_number, e.description, l.account, l.amount,
      case when e.kind = 'pay_payable' then 'pay_' || e.purpose || '_debt' else e.kind end as flow
    from entry e cross join lateral (
      select case e.kind
          when 'capital_in' then 'added_capital' when 'owner_draw' then 'owner_draw'
          when 'transfer' then case e.money when 'cash' then 'bank' else 'cash' end
          when 'pay_payable' then 'payable' when 'receive_receivable' then 'receivable'
          when 'loan_in' then 'loan' when 'loan_repay' then 'loan' when 'pay_tax' then 'tax_payable'
          when 'buy_asset' then 'fixed_assets' when 'cash_over' then 'other_income' when 'cash_short' then 'cash_difference'
        end as other,
        case when e.kind in ('capital_in', 'receive_receivable', 'loan_in', 'cash_over') then 1 else -1 end as sign
    ) k
    cross join lateral (values (e.money, e.amount * k.sign), (k.other, -e.amount * k.sign)) l(account, amount)
  ), purchase as (
    select p.*, case p.payment_method when 'cash' then 'cash' when 'non_cash' then 'bank' else 'payable' end as money,
      'Pembelian ' || p.item_name as title
    from opening o join public.stock_purchases p on p.business_id = o.business_id and p.created_at > o.activated_at
  ), line as (
    select o.start - 1, o.activated_at, 'SALDO-AWAL', 'Saldo awal', l.account, l.amount, null, null
    from opening o cross join lateral (values
      ('cash', o.cash), ('bank', o.bank), ('receivable', o.receivable), ('inventory', o.inventory), ('fixed_assets', o.fixed_assets),
      ('payable', -o.payable), ('loan', -o.loan), ('tax_payable', -o.tax_payable), ('opening_capital', -o.capital)
    ) l(account, amount)

    union all
    select private.local_date(s.created_at), s.created_at, s.sale_number, 'Penjualan', l.account, l.amount, 'customers', null
    from sale s cross join lateral (values
      (s.money, s.total), ('discount', s.discount), ('sales', -s.subtotal), ('tax_payable', -s.tax),
      ('cost_of_sales', s.cost), ('inventory', -s.cost)
    ) l(account, amount)
    where not s.before_start and (s.status = 'completed' or s.returned_on is not null)

    union all
    select s.returned_on, s.cancelled_at, s.sale_number, 'Retur penjualan', l.account, l.amount, 'returns', null
    from sale s cross join lateral (values
      ('returns', s.subtotal - s.discount), ('tax_payable', s.tax), (s.money, -s.total),
      ('inventory', s.cost), ('cost_of_sales', -s.cost)
    ) l(account, amount)
    where s.returned_on is not null

    union all
    select private.local_date(s.cancelled_at), s.cancelled_at, s.sale_number, 'Pembatalan penjualan sebelum saldo awal', l.account, l.amount, 'prior_refunds', null
    from sale s cross join lateral (values
      (s.money, -s.total), ('inventory', s.cost), ('tax_payable', s.tax), ('prior_correction', s.total - s.cost - s.tax)
    ) l(account, amount)
    where s.before_start and s.status = 'cancelled'

    union all
    select private.local_date(x.spent_at), x.created_at, 'BYA-' || upper(left(x.id::text, 8)), x.description, l.account, l.amount, 'expenses', l.category
    from opening o
    join public.expenses x on x.business_id = o.business_id and x.created_at > o.activated_at and private.local_date(x.spent_at) >= o.start
    cross join lateral (values
      ('expenses', round(x.amount), x.category), (case x.payment_method when 'cash' then 'cash' else 'bank' end, -round(x.amount), null)
    ) l(account, amount, category)

    union all
    select private.local_date(p.created_at), p.created_at, p.purchase_number, p.title, l.account, l.amount, 'stock_purchases', null
    from purchase p cross join lateral (values ('inventory', p.total_cost), (p.money, -p.total_cost)) l(account, amount)
    union all
    select private.local_date(p.cancelled_at), p.cancelled_at, p.purchase_number, 'Pembatalan ' || p.title, l.account, l.amount, 'stock_purchases', null
    from purchase p cross join lateral (values ('inventory', -p.total_cost), (p.money, p.total_cost)) l(account, amount)
    where p.cancelled_at is not null

    union all
    select private.local_date(m.created_at), m.created_at, 'STK-' || upper(left(m.id::text, 8)),
      case m.reason when 'damaged' then 'Stok rusak atau hilang: ' when 'owner_capital' then 'Tambahan modal berupa stok: ' else 'Koreksi stok: ' end || i.name,
      l.account, l.amount, null, null
    from opening o
    join public.stock_movements m on m.business_id = o.business_id and m.created_at > o.activated_at and m.movement_type = 'adjustment'
    join public.catalog_items i on i.id = m.catalog_item_id
    cross join lateral (values
      ('inventory', round(m.quantity_delta * m.unit_cost)),
      (case m.reason when 'owner_capital' then 'added_capital' else 'inventory_difference' end, -round(m.quantity_delta * m.unit_cost))
    ) l(account, amount)

    union all
    select private.local_date(c.created_at), c.created_at, 'NIL-' || upper(left(c.id::text, 8)),
      case c.kind when 'cost_edited' then 'Modal per unit diubah: ' when 'purchase_rounding' then 'Pembulatan modal rata-rata: '
        else 'Selisih modal saat pembatalan: ' end || i.name,
      l.account, l.amount, null, null
    from public.inventory_value_changes c join public.catalog_items i on i.id = c.catalog_item_id
    cross join lateral (values ('inventory', round(c.amount)), ('inventory_difference', -round(c.amount))) l(account, amount)
    where c.business_id = p_business_id

    union all
    select e.entry_date, e.created_at, e.entry_number, e.description, e.account, e.amount, e.flow, null from entry_line e
    union all
    select e.reversed_on, e.cancelled_at, e.entry_number, 'Pembatalan ' || e.description, e.account, -e.amount, e.flow, null
    from entry_line e where e.reversed_on is not null

    union all
    select x.day, (x.day + time '23:59') at time zone 'Asia/Jakarta', 'SUS-' || to_char(x.day, 'YYYY-MM'), 'Penyusutan ' || a.name, l.account, l.amount, null, null
    from private.asset_depreciation(p_business_id) x join public.fixed_assets a on a.id = x.asset_id
    cross join lateral (values ('depreciation', x.amount), ('accumulated_depreciation', -x.amount)) l(account, amount)
    union all
    select e.reversed_on, e.cancelled_at, e.entry_number, 'Pembatalan penyusutan ' || a.name, l.account, l.amount, null, null
    from entry e join public.fixed_assets a on a.entry_id = e.id
    cross join lateral (select sum(x.amount) as total from private.asset_depreciation(p_business_id) x where x.asset_id = a.id) t
    cross join lateral (values ('accumulated_depreciation', t.total), ('depreciation', -t.total)) l(account, amount)
    where e.reversed_on is not null
  )
  select * from line as l(day, at, number, description, account, amount, flow, category) where l.amount <> 0;
$$;

create function private.require_report_period(p_business_id uuid, p_from date, p_to date)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_start date := private.local_date(private.financial_activated_at(p_business_id));
begin
  if v_start is null then raise exception 'Isi saldo awal neraca dulu di Pengaturan.' using errcode = 'P0002'; end if;
  if p_from is null or p_to is null or p_from > p_to or p_to > private.local_date(now()) then
    raise exception 'Periode laporan tidak valid. Tanggal akhir paling lambat hari ini.' using errcode = '22023';
  end if;
  if p_from < v_start then
    raise exception 'Laporan keuangan dimulai dari %.', private.long_date(v_start) using errcode = '22023';
  end if;
end;
$$;

-- STABLE, so every query below reads the same snapshot (NFR-02).
create function public.get_financial_report(p_business_id uuid, p_from date, p_to date, p_rows boolean default true)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_opening public.financial_openings%rowtype;
  v_locked date;
  v_year date := date_trunc('year', p_to::timestamp)::date;
  v_result jsonb;
begin
  perform private.require_business_admin(p_business_id);
  perform private.require_report_period(p_business_id, p_from, p_to);
  select * into v_opening from public.financial_openings where business_id = p_business_id;
  v_locked := private.locked_through(p_business_id);

  with journal_all as materialized (
    select * from private.financial_journal(p_business_id)
  ), journal as (
    select * from journal_all where day <= p_to
  ), period as (
    select * from journal where day >= p_from
  ), total as (
    select account, sum(amount) as closing,
      coalesce(sum(amount) filter (where day < p_from), 0) as opening,
      coalesce(sum(amount) filter (where day >= p_from and amount > 0), 0) as debit,
      coalesce(-sum(amount) filter (where day >= p_from and amount < 0), 0) as credit
    from journal group by account
  ), account as (
    select a.key, a.name, a.kind, a.code as default_code, coalesce(s.account_codes ->> a.key, a.code) as code,
      coalesce(t.debit, 0) as debit, coalesce(t.credit, 0) as credit,
      -- A period starts with empty income and expense accounts. Earlier results are in retained earnings.
      case when a.kind = 'result' then 0
        when a.key = 'retained_earnings' then coalesce((
          select sum(p.opening) from total p join private.financial_accounts() r on r.key = p.account and r.kind = 'result'), 0)
        else coalesce(t.opening, 0) end as opening
    from private.financial_accounts() a
    join public.business_settings s on s.business_id = p_business_id
    left join total t on t.account = a.key
  ), side as (
    select coalesce(sum(opening + debit - credit) filter (where kind = 'asset'), 0) as assets,
      coalesce(-sum(opening + debit - credit) filter (where kind <> 'asset'), 0) as claims,
      coalesce(-sum(debit - credit) filter (where kind = 'result'), 0) as profit
    from account
  ), saved as (
    select l.balances from public.period_locks l
    where l.business_id = p_business_id and l.unlocked_at is null and l.through = p_to
  ), changed as (
    select a.code, a.name, coalesce((v.balances ->> a.key)::numeric, 0) as saved, coalesce(t.closing, 0) as current
    from saved v cross join account a left join total t on t.account = a.key
    where coalesce((v.balances ->> a.key)::numeric, 0) <> coalesce(t.closing, 0)
  ), shelf as (
    select coalesce((select sum(amount) from journal_all where account = 'inventory'), 0)
        - coalesce((select sum(i.stock_qty * i.unit_cost) from public.catalog_items i where i.business_id = p_business_id), 0) as difference,
      (select count(*) from public.stock_movements m where m.business_id = p_business_id and m.created_at > v_opening.activated_at)
        + (select count(*) from public.inventory_value_changes c where c.business_id = p_business_id)
        + (select count(*) from public.financial_opening_items i where i.business_id = p_business_id) as tolerance
  ), sale_cost as materialized (
    select l.sale_id, sum(l.quantity * l.unit_cost) as total,
      coalesce(sum(l.quantity * l.unit_cost) filter (where not l.tracks_stock), 0) as unstocked,
      coalesce(sum(round(l.quantity * l.unit_cost)) filter (where l.tracks_stock), 0) as stocked
    from public.sale_items l where l.business_id = p_business_id group by l.sale_id
  ), sold as materialized (
    -- One row per sale, and one with the opposite sign for a return from a locked period.
    select v.day, v.sign, v.at, s.sale_number, private.local_date(s.created_at) as sold_on, s.cashier_name, s.payment_method, s.tax_kind,
      s.subtotal * v.sign as subtotal, s.discount * v.sign as discount, s.tax * v.sign as tax, s.total * v.sign as total,
      coalesce(c.total, 0) * v.sign as cost, coalesce(c.unstocked, 0) * v.sign as unstocked, coalesce(c.stocked, 0) * v.sign as stocked,
      s.created_at <= v_opening.activated_at as before_start
    from public.sales s
    left join sale_cost c on c.sale_id = s.id
    cross join lateral (values
      (private.local_date(s.created_at), 1, s.created_at), (s.returned_on, -1, s.cancelled_at)
    ) v(day, sign, at)
    where s.business_id = p_business_id and (s.status = 'completed' or s.returned_on is not null)
      and v.day between least(p_from, v_year) and p_to
  ), sold_period as (
    select * from sold where day >= p_from
  ), spent as (
    select x.*, private.local_date(x.spent_at) as day, x.created_at <= v_opening.activated_at as before_start
    from public.expenses x
    where x.business_id = p_business_id and private.local_date(x.spent_at) between p_from and p_to
  ), estimate as (
    select (select coalesce(sum(subtotal - discount - cost), 0) from sold_period) - (select coalesce(sum(amount), 0) from spent) as profit,
      (select coalesce(sum(unstocked), 0) from sold_period where not before_start) as unstocked_cost,
      (select coalesce(sum(subtotal - discount - cost), 0) from sold_period where before_start)
        - (select coalesce(sum(amount), 0) from spent where before_start) as before_start
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'generated_at', now(), 'activated_at', v_opening.activated_at,
    'generated_by', (select coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), u.email) from auth.users u where u.id = (select auth.uid())),
    'business', (select jsonb_build_object('name', b.name, 'address', s.receipt_address, 'phone', s.receipt_phone)
      from public.businesses b join public.business_settings s on s.business_id = b.id where b.id = p_business_id),
    'final', coalesce(p_to <= v_locked, false), 'locked_through', v_locked,
    'assets_total', s.assets, 'claims_total', s.claims, 'net_profit', s.profit,
    'balances', (select coalesce(jsonb_object_agg(account, closing), '{}') from total),
    'checks', jsonb_build_object(
      'difference', s.assets - s.claims,
      'changed_accounts', (select coalesce(jsonb_agg(to_jsonb(c) order by c.code), '[]') from changed c),
      'inventory_difference', h.difference, 'inventory_tolerance', h.tolerance),
    'accounts', (select jsonb_agg(jsonb_build_object('key', a.key, 'code', a.code, 'name', a.name, 'kind', a.kind,
      'opening', a.opening, 'debit', a.debit, 'credit', a.credit, 'closing', a.opening + a.debit - a.credit) order by a.default_code) from account a),
    'expense_categories', (select coalesce(jsonb_agg(jsonb_build_object('name', e.category, 'amount', e.amount) order by e.amount desc, e.category), '[]')
      from (select category, sum(amount) as amount from period where account = 'expenses' group by category) e),
    'cash_flow', (select coalesce(jsonb_object_agg(f.flow, f.amount), '{}')
      from (select flow, sum(amount) as amount from period where account in ('cash', 'bank') group by flow having sum(amount) <> 0) f),
    'estimate', jsonb_build_object('profit', e.profit, 'unstocked_cost', e.unstocked_cost, 'before_start', e.before_start),
    'assets', (select coalesce(jsonb_agg(jsonb_build_object('name', a.name, 'date', a.start_date, 'cost', a.cost, 'months', a.useful_months,
        'depreciation', coalesce(x.total, 0)) order by a.start_date, a.name), '[]')
      from public.fixed_assets a left join public.financial_entries n on n.id = a.entry_id
      left join (select asset_id, sum(amount) as total from private.asset_depreciation(p_business_id) where day <= p_to group by asset_id) x on x.asset_id = a.id
      where a.business_id = p_business_id and a.start_date <= p_to and (n.cancelled_at is null or n.reversed_on > p_to)),
    'returns', (select coalesce(jsonb_agg(jsonb_build_object('date', r.day, 'number', r.sale_number, 'sold_on', r.sold_on, 'total', -r.total) order by r.at), '[]')
      from sold_period r where r.sign < 0),
    'months', (select jsonb_agg(m order by m.month) from (
      select to_char(g, 'YYYY-MM') as month,
        coalesce(sum(r.subtotal) filter (where r.sign > 0), 0) as gross,
        coalesce(sum(r.discount) filter (where r.sign > 0), 0) as discount,
        coalesce(-sum(r.subtotal - r.discount) filter (where r.sign < 0), 0) as returns,
        coalesce(sum(r.tax) filter (where r.tax_kind = 'ppn'), 0) as ppn,
        coalesce(sum(r.tax) filter (where r.tax_kind = 'pbjt'), 0) as pbjt,
        coalesce(sum(r.tax) filter (where coalesce(r.tax_kind, 'none') = 'none'), 0) as other_tax,
        coalesce(sum(r.subtotal) filter (where r.before_start), 0) as before_start
      from generate_series(v_year::timestamp, p_to::timestamp, interval '1 month') g
      left join sold r on r.day >= greatest(g::date, v_year) and r.day < (g + interval '1 month')::date
      group by g) m)
  ) || case when not p_rows then '{}' else jsonb_build_object(
    -- [date, number, description, account key, amount], debit positive. Arrays keep a year of sales small.
    'journal', (select coalesce(jsonb_agg(jsonb_build_array(j.day, j.number, j.description, j.account, j.amount)
      order by j.day, j.at, j.number, j.amount < 0, j.account), '[]') from period j),
    'sales', (select coalesce(jsonb_agg(jsonb_build_object('at', r.at, 'number', r.sale_number, 'return', r.sign < 0, 'cashier', r.cashier_name,
      'method', r.payment_method, 'subtotal', r.subtotal, 'discount', r.discount, 'tax', r.tax, 'total', r.total, 'cost', r.stocked) order by r.at), '[]')
      from sold_period r where not r.before_start),
    'expenses', (select coalesce(jsonb_agg(jsonb_build_object('date', x.day, 'number', 'BYA-' || upper(left(x.id::text, 8)), 'category', x.category,
      'description', x.description, 'method', x.payment_method, 'amount', round(x.amount)) order by x.day, x.created_at), '[]')
      from spent x where not x.before_start),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('date', v.day, 'number', n.entry_number, 'kind', n.kind, 'reversal', v.sign < 0,
      'description', n.description, 'account', n.account, 'amount', n.amount * v.sign) order by v.day, n.created_at), '[]')
      from public.financial_entries n cross join lateral (values (n.entry_date, 1), (n.reversed_on, -1)) v(day, sign)
      where n.business_id = p_business_id and (n.cancelled_at is null or n.reversed_on is not null) and v.day between p_from and p_to)
  ) end into v_result
  from side s, shelf h, estimate e;
  return v_result;
end;
$$;

-- For the cash section of the Reports page (FR-34).
create function public.get_cash_summary(p_business_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_business_admin(p_business_id);
  perform private.require_report_period(p_business_id, p_from, p_to);
  return (
    select jsonb_build_object(
      'opening', coalesce(sum(j.amount) filter (where j.day < p_from), 0),
      'received', coalesce(sum(j.amount) filter (where j.day >= p_from and j.amount > 0), 0),
      'spent', coalesce(-sum(j.amount) filter (where j.day >= p_from and j.amount < 0), 0))
    from private.financial_journal(p_business_id) j where j.account = 'cash' and j.day <= p_to
  );
end;
$$;

create function public.lock_period(p_business_id uuid, p_through date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_start date;
  v_locked date;
  v_report jsonb;
begin
  perform private.require_business_admin(p_business_id);
  select private.local_date(o.activated_at) into v_start
  from public.financial_openings o where o.business_id = p_business_id for update;
  if v_start is null then raise exception 'Isi saldo awal neraca dulu di Pengaturan.' using errcode = 'P0002'; end if;
  if p_through is null or p_through <> (date_trunc('month', p_through::timestamp) + interval '1 month' - interval '1 day')::date then
    raise exception 'Periode dikunci sampai akhir bulan.' using errcode = '22023';
  end if;
  -- Sales and stock changes do not wait for this lock. One started just before midnight ends within a minute.
  if p_through >= private.local_date(clock_timestamp() - interval '1 minute') then
    raise exception 'Bulan ini belum berakhir, jadi belum bisa dikunci.' using errcode = '22023';
  end if;
  if p_through < v_start then
    raise exception 'Bulan sebelum saldo awal tidak bisa dikunci.' using errcode = '22023';
  end if;
  v_locked := private.locked_through(p_business_id);
  if p_through <= v_locked then
    raise exception 'Periode sampai % sudah dikunci.', private.long_date(v_locked) using errcode = '22023';
  end if;
  v_report := public.get_financial_report(p_business_id, greatest(v_start, date_trunc('month', p_through::timestamp)::date), p_through, false);
  if (v_report -> 'checks' ->> 'difference')::numeric <> 0 then
    raise exception 'Neraca tidak seimbang, jadi periode belum bisa dikunci.' using errcode = '23514';
  end if;
  insert into public.period_locks (business_id, through, balances, locked_by)
  values (p_business_id, p_through, v_report -> 'balances', (select auth.uid()));
end;
$$;

create function public.unlock_period(p_business_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_business_admin(p_business_id);
  if p_reason is null or char_length(trim(p_reason)) not between 1 and 200 then
    raise exception 'Alasan membuka kunci wajib diisi.' using errcode = '22023';
  end if;
  perform 1 from public.financial_openings where business_id = p_business_id for update;
  update public.period_locks set unlocked_by = (select auth.uid()), unlocked_at = clock_timestamp(), unlock_reason = trim(p_reason)
  where business_id = p_business_id and unlocked_at is null and through = private.locked_through(p_business_id);
  if not found then raise exception 'Tidak ada periode yang terkunci.' using errcode = 'P0002'; end if;
end;
$$;

do $grants$
declare
  target regprocedure;
begin
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.proname in (
      'financial_accounts', 'check_account_codes', 'asset_depreciation', 'financial_journal', 'require_report_period'
    )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', target);
  end loop;
  for target in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'list_financial_accounts', 'set_account_codes', 'get_financial_report', 'get_cash_summary', 'lock_period', 'unlock_period'
    )
  loop
    execute format('revoke all on function %s from public, anon', target);
    execute format('grant execute on function %s to authenticated', target);
  end loop;
end;
$grants$;

notify pgrst, 'reload schema';

commit;
