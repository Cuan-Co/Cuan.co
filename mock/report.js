// Runs the report functions of the real migrations in a PostgreSQL inside the browser, on the sample data.
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGlite } from '@electric-sql/pglite';
import { inOrder, SUPABASE } from '../supabase/tests/schema.js';

const files = import.meta.glob('../supabase/migrations/*.sql', { query: '?raw', import: 'default' });
const byName = Object.fromEntries(Object.entries(files).map(([path, load]) => [path.split('/').pop(), load]));

let database;
const open = () => {
  database ??= (async () => {
    const db = await PGlite.create({ extensions: { pgcrypto } });
    await db.exec(SUPABASE);
    for (const name of inOrder(Object.keys(byName))) await db.exec(await byName[name]());
    return db;
  })();
  return database;
};

// The sample data uses short ids such as "p1".
const uuid = id => (/^[0-9a-f-]{36}$/.test(id) ? id
  : `00000000-0000-4000-8000-${[...id].slice(-6).map(char => char.charCodeAt(0).toString(16).padStart(2, '0')).join('').padStart(12, '0')}`);
const SHOP = uuid('b1');
const METHODS = { Tunai: 'cash', QRIS: 'qris', 'Non-tunai': 'non_cash' };

async function fill(db, state) {
  const add = async (table, rows) => {
    if (!rows.length) return;
    const columns = Object.keys(rows[0]).join(', ');
    await db.query(`insert into ${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::${table}, $1)`, [JSON.stringify(rows)]);
  };
  const shop = rows => rows.map(row => ({ business_id: SHOP, ...row }));
  const { items, sales, expenses, books, codes, settings, users } = state;
  const { opening } = books;
  await db.exec('truncate auth.users, public.businesses cascade');
  await add('auth.users', users.map(user => ({ id: uuid(user.id), email: user.email, raw_user_meta_data: user.user_metadata })));
  await add('public.businesses', [{ id: SHOP, owner_id: uuid('u-admin'), name: settings.name }]);
  await add('public.business_members', shop([{ user_id: uuid('u-admin'), role: 'admin' }]));
  await add('public.business_settings', shop([{ tax_percent: settings.tax, tax_kind: settings.taxKind || null, receipt_address: settings.receiptAddress, receipt_phone: settings.receiptPhone, account_codes: codes }]));
  await add('public.catalog_items', shop(items.map(row => ({ id: uuid(row.id), code: row.code, name: row.name, item_type: row.type === 'Barang' ? 'product' : 'service', price: row.price, unit_cost: row.cost, tracks_stock: row.track, stock_qty: row.stock }))));
  await add('public.sales', shop(sales.map(row => ({
    id: row.dbId, sale_number: row.id, created_by: uuid(row.createdBy), cashier_name: row.cashierName, payment_method: METHODS[row.method], subtotal: row.subtotal, discount: row.discount, tax: row.tax, total: row.total,
    amount_received: row.received, change_due: row.change, tax_kind: row.taxKind || null, created_at: row.date, cancelled_at: row.cancelledAt, returned_on: row.returnedOn || null,
    status: row.status === 'Selesai' ? 'completed' : 'cancelled', cancellation_reason: row.reason || null
  }))));
  await add('public.sale_items', shop(sales.flatMap(sale => sale.items.map(line => ({
    id: crypto.randomUUID(), sale_id: sale.dbId, item_name: line.name, item_type: line.type === 'Barang' ? 'product' : 'service', unit: line.unit, quantity: line.qty,
    unit_price: line.price, unit_cost: line.cost, line_total: line.line, tracks_stock: line.track
  })))));
  await add('public.expenses', shop(expenses.map(row => ({ id: row.id, created_by: uuid('u-admin'), category: row.category, description: row.description, amount: row.amount, payment_method: METHODS[row.method], spent_at: row.date, created_at: row.createdAt || new Date().toISOString() }))));
  if (!opening) return;
  await add('public.financial_openings', shop([{ activated_at: opening.date, cash: opening.cash, bank: opening.bank, receivable: opening.receivable, payable: opening.payable, loan: opening.loan, tax_payable: opening.tax, inventory: opening.inventory, fixed_assets: opening.assets }]));
  await add('public.stock_purchases', shop(books.purchases.map(row => ({ id: row.id, purchase_number: row.number, catalog_item_id: uuid(row.itemId), item_name: row.name, unit: row.unit, quantity: row.quantity, total_cost: row.total, payment_method: row.method, created_at: row.date, cancelled_at: row.cancelledAt, cancellation_reason: row.reason || null }))));
  await add('public.financial_entries', shop(books.entries.map(row => ({ id: row.id, entry_number: row.number, kind: row.kind, entry_date: row.date, amount: row.amount, account: row.account, purpose: row.kind === 'pay_payable' ? row.purpose : null, description: row.description, created_at: row.createdAt, cancelled_at: row.cancelledAt, cancellation_reason: row.reason || null, reversed_on: row.reversedOn || null }))));
  const bought = books.entries.filter(row => row.kind === 'buy_asset').map(row => ({ id: row.id, entry_id: row.id, name: row.description, asset_kind: row.assetKind, start_date: row.date, cost: row.amount, useful_months: row.months }));
  await add('public.fixed_assets', shop([...books.assets.map(row => ({ id: row.id, entry_id: null, name: row.name, asset_kind: row.kind, start_date: row.date, cost: row.cost, useful_months: row.months })), ...bought]));
  await add('public.stock_movements', shop(books.movements.map(row => ({ id: crypto.randomUUID(), catalog_item_id: uuid(row.itemId), movement_type: 'adjustment', quantity_delta: row.delta, unit_cost: row.cost, reason: row.reason, created_at: row.date }))));
  await add('public.inventory_value_changes', shop(books.changes.map(row => ({ id: crypto.randomUUID(), catalog_item_id: uuid(row.itemId), kind: 'cost_edited', amount: row.amount, created_at: row.date }))));
  await add('public.period_locks', books.locks);
}

let queue = Promise.resolve();
/** Runs one report function as the signed-in user. Locks it made are kept in `state.books.locks`. */
export function runReport(state, name, args) {
  const work = async () => {
    const db = await open();
    try {
      await db.exec('set session_replication_role = replica');
      await fill(db, state);
      await db.exec(`set session_replication_role = origin; select set_config('request.jwt.sub', '${uuid(state.userId)}', false); set role authenticated`);
      const all = { p_business_id: SHOP, ...args };
      const { rows } = await db.query(`select public.${name}(${Object.keys(all).map((key, index) => `${key} => $${index + 1}`).join(', ')}) as result`, Object.values(all));
      await db.exec('reset role');
      state.books.locks = (await db.query("select coalesce(jsonb_agg(to_jsonb(l)), '[]') as rows from public.period_locks l")).rows[0].rows;
      return rows[0].result;
    } finally {
      await db.exec('reset role; set session_replication_role = origin');
    }
  };
  const run = queue.then(work);
  queue = run.catch(() => {});
  return run;
}
