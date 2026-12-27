import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './database.js';

const MIGRATION = '202612250001_financial_records.sql';
let d;
let admin;
let cashier;
let other;
let shop;
let otherShop;

const user = async name => (await d.rows('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [`${name}@example.test`, { full_name: name }]))[0].id;
const business = async owner => (await d.rows('insert into public.businesses (owner_id, name) values ($1, $2) returning id', [owner, 'Toko']))[0].id;
let serial = 0;
const addItem = async (values = {}) => {
  const row = { code: `B${++serial}`, name: 'Teh', item_type: 'product', price: 20000, unit_cost: 10000, tracks_stock: true, ...values };
  const keys = Object.keys(row);
  return (await d.as(admin, `insert into public.catalog_items (business_id, ${keys}) values ($1, ${keys.map((_key, index) => `$${index + 2}`)}) returning id`, [shop, ...Object.values(row)]))[0].id;
};
const stock = (item, quantity, reason) => d.rpc(admin, 'adjust_stock', { p_business_id: shop, p_item_id: item, p_new_quantity: quantity, ...(reason && { p_reason: reason }) });
const buy = (item, quantity, total, method = 'cash', who = admin) => d.rpc(who, 'record_stock_purchase', { p_business_id: shop, p_item_id: item, p_quantity: quantity, p_total_cost: total, p_payment_method: method });
const sell = (item, quantity, { discount = 0, method = 'cash', who = admin } = {}) => d.rpc(who, 'checkout_sale', { p_business_id: shop, p_lines: JSON.stringify([{ item_id: item, quantity }]), p_discount: discount, p_payment_method: method, p_amount_received: 9999999 });
const cancelSale = id => d.rpc(admin, 'cancel_sale', { p_sale_id: id, p_reason: 'Salah' });
const amounts = { p_cash: 0, p_bank: 0, p_receivable: 0, p_payable: 0, p_loan: 0, p_tax_payable: 0 };
const activate = (values = {}, who = admin) => d.rpc(who, 'activate_financial_report', { p_business_id: shop, ...amounts, ...values });
const today = async () => (await d.rows("select (clock_timestamp() at time zone 'Asia/Jakarta')::date::text as day"))[0].day;
const entry = async (kind, amount, values = {}, who = admin) => d.rpc(who, 'record_financial_entry', { p_business_id: shop, p_kind: kind, p_entry_date: await today(), p_amount: amount, p_account: 'cash', p_description: 'Catatan', ...values });
const itemRow = async id => (await d.rows('select stock_qty::float as stock, unit_cost::float as cost, archived_at from public.catalog_items where id = $1', [id]))[0];
const changes = async () => (await d.rows('select kind, amount::float as amount from public.inventory_value_changes where business_id = $1 order by created_at', [shop]));

/** Inventory account rebuilt from the records, next to stock times cost. */
const inventory = async () => (await d.rows(`
  select o.inventory::float
    + coalesce((select sum(total_cost) from public.stock_purchases p where p.business_id = o.business_id and p.created_at > o.activated_at), 0)::float
    - coalesce((select sum(total_cost) from public.stock_purchases p where p.business_id = o.business_id and p.cancelled_at > o.activated_at), 0)::float
    + coalesce((select sum(m.quantity_delta * m.unit_cost) from public.stock_movements m where m.business_id = o.business_id and m.movement_type = 'adjustment' and m.created_at > o.activated_at), 0)::float
    - coalesce((select sum(l.quantity * l.unit_cost) from public.sale_items l join public.sales s on s.id = l.sale_id where s.business_id = o.business_id and l.tracks_stock and s.status = 'completed' and s.created_at > o.activated_at), 0)::float
    + coalesce((select sum(l.quantity * l.unit_cost) from public.sale_items l join public.sales s on s.id = l.sale_id where s.business_id = o.business_id and l.tracks_stock and s.created_at <= o.activated_at and s.cancelled_at > o.activated_at), 0)::float
    + coalesce((select sum(amount) from public.inventory_value_changes c where c.business_id = o.business_id), 0)::float as books,
    (select sum(stock_qty * unit_cost) from public.catalog_items i where i.business_id = o.business_id)::float as shelf
  from public.financial_openings o where o.business_id = $1`, [shop]))[0];
const expectInventoryToMatch = async () => { const { books, shelf } = await inventory(); expect(books).toBeCloseTo(shelf, 2); };

beforeAll(async () => {
  d = await openDatabase();
  admin = await user('admin'); cashier = await user('kasir'); other = await user('lain');
  otherShop = await business(other);
}, 60000);
afterAll(() => d.db.close());
beforeEach(async () => {
  shop = await business(admin);
  await d.rows("insert into public.business_members (business_id, user_id, role) values ($1, $2, 'cashier')", [shop, cashier]);
});

describe('migration', () => {
  it('leaves existing sales, expenses, and stock unchanged', async () => {
    const old = await openDatabase({ before: MIGRATION });
    const owner = (await old.rows("insert into auth.users (email) values ('a@example.test') returning id"))[0].id;
    const id = (await old.rows("insert into public.businesses (owner_id, name) values ($1, 'Toko') returning id", [owner]))[0].id;
    const item = (await old.as(owner, "insert into public.catalog_items (business_id, code, name, item_type, price, unit_cost, tracks_stock) values ($1, 'A', 'Teh', 'product', 5000, 3000, true) returning id", [id]))[0].id;
    await old.rpc(owner, 'adjust_stock', { p_business_id: id, p_item_id: item, p_new_quantity: 9 });
    await old.rpc(owner, 'checkout_sale', { p_business_id: id, p_lines: JSON.stringify([{ item_id: item, quantity: 2 }]), p_amount_received: 10000 });
    await old.as(owner, "insert into public.expenses (business_id, created_by, description, amount, payment_method, spent_at) values ($1, $2, 'x', 10, 'cash', '2026-12-01')", [id, owner]);
    await old.rows('update public.business_settings set tax_percent = 10');
    const read = async () => old.rows(`select (select to_jsonb(s) - 'tax_kind' - 'returned_on' from public.sales s) as sale, (select to_jsonb(e) from public.expenses e) as expense, (select to_jsonb(i) from public.catalog_items i) as item, (select jsonb_agg(to_jsonb(m) - 'unit_cost' - 'reason' order by created_at) from public.stock_movements m) as movements`);
    const before = await read();
    await old.apply(MIGRATION);
    expect(await read()).toEqual(before);
    // A percentage that is already in use keeps working, and the type is asked for later.
    expect(await old.rows('select tax_percent::float, tax_kind from public.business_settings')).toEqual([{ tax_percent: 10, tax_kind: null }]);
    await old.db.close();
  }, 60000);
});

describe('access', () => {
  it('refuses cashiers, admins of another business, and signed-out callers', async () => {
    const item = await addItem();
    await activate();
    const purchase = (await buy(item, 1, 1000)).purchase_id;
    const record = (await entry('capital_in', 5)).entry_id;
    for (const who of [cashier, other]) {
      const calls = [
        () => activate({}, who),
        () => d.rpc(who, 'update_financial_opening', { p_business_id: shop, ...amounts }),
        () => buy(item, 1, 1000, 'cash', who),
        () => d.rpc(who, 'cancel_stock_purchase', { p_purchase_id: purchase, p_reason: 'x' }),
        () => entry('capital_in', 5, {}, who),
        () => d.rpc(who, 'cancel_financial_entry', { p_entry_id: record, p_reason: 'x' }),
        () => d.rpc(who, 'adjust_stock', { p_business_id: shop, p_item_id: item, p_new_quantity: 5 })
      ];
      for (const call of calls) await expect(call()).rejects.toMatchObject({ code: '42501' });
    }
    await d.db.exec('set role anon');
    await expect(d.rows("select public.cancel_financial_entry($1, 'x')", [record])).rejects.toMatchObject({ code: '42501' });
    await d.db.exec('reset role');
  });
  it('shows the new tables to admins of the business only, and lets nobody write to them', async () => {
    const item = await addItem();
    await stock(item, 2);
    await activate({ p_assets: JSON.stringify([{ name: 'Rak', kind: 'group_1', value: 100, months: 48 }]) });
    await buy(item, 4, 10001);
    await entry('capital_in', 5);
    await d.rpc(admin, 'update_financial_opening', { p_business_id: shop, ...amounts, p_cash: 5 });
    await d.rows("insert into public.period_locks (business_id, through, balances) values ($1, '2026-01-31', '{}')", [shop]);
    for (const table of ['financial_openings', 'financial_opening_items', 'financial_opening_changes', 'stock_purchases', 'financial_entries', 'fixed_assets', 'inventory_value_changes', 'period_locks']) {
      expect(await d.as(admin, `select 1 from public.${table} where business_id = $1`, [shop]), table).not.toHaveLength(0);
      expect(await d.as(cashier, `select 1 from public.${table}`), table).toHaveLength(0);
      expect(await d.as(other, `select 1 from public.${table}`), table).toHaveLength(0);
      await expect(d.as(admin, `delete from public.${table}`), table).rejects.toMatchObject({ code: '42501' });
      await expect(d.as(admin, `update public.${table} set business_id = business_id`), table).rejects.toMatchObject({ code: '42501' });
    }
  });
  it('keeps the private helpers out of reach', async () => {
    await expect(d.as(cashier, "select private.outstanding_balance($1, 'loan')", [shop])).rejects.toMatchObject({ code: '42501' });
    await expect(d.as(cashier, 'select private.financial_activated_at($1)', [shop])).rejects.toMatchObject({ code: '42501' });
  });
});

describe('opening balance', () => {
  it('counts stock and assets, and works out the capital', async () => {
    const item = await addItem();
    await stock(item, 20);
    const result = await activate({ p_cash: 1000000, p_bank: 2000000, p_payable: 50000, p_assets: JSON.stringify([{ name: 'Rak', kind: 'group_1', value: 400000, months: 40 }]) });
    expect(result).toMatchObject({ inventory: 200000, capital: 3550000 });
    expect(await d.rows('select quantity::float, unit_cost::float, value::float from public.financial_opening_items where business_id = $1', [shop])).toEqual([{ quantity: 20, unit_cost: 10000, value: 200000 }]);
    await expect(activate()).rejects.toMatchObject({ code: '23505' });
    await expectInventoryToMatch();
  });
  it('allows a negative capital and rejects negative or fractional amounts', async () => {
    await expect(activate({ p_cash: -1 })).rejects.toMatchObject({ code: '22023' });
    await expect(activate({ p_cash: 1.5 })).rejects.toMatchObject({ code: '22023' });
    expect((await activate({ p_loan: 700 })).capital).toBe(-700);
  });
  it('asks for the cost of stock without one, and accepts a confirmed zero', async () => {
    const free = await addItem({ name: 'Brosur', unit_cost: 0 });
    const missing = await addItem({ name: 'Gula', unit_cost: 0 });
    await stock(free, 5); await stock(missing, 2);
    await expect(activate({ p_item_costs: JSON.stringify([{ item_id: free, unit_cost: 0 }]) })).rejects.toThrow('Isi modal per unit untuk: Gula.');
    const result = await activate({ p_item_costs: JSON.stringify([{ item_id: free, unit_cost: 0 }, { item_id: missing, unit_cost: 15000 }]) });
    expect(result.inventory).toBe(30000);
    expect(await changes()).toEqual([]);
  });
  it('leaves out stock on deleted items', async () => {
    const item = await addItem();
    await stock(item, 4);
    await d.as(admin, 'delete from public.catalog_items where id = $1', [item]);
    expect((await activate()).inventory).toBe(0);
    await expectInventoryToMatch();
  });
  it('corrects amounts, keeps the history, and respects payments already recorded', async () => {
    await activate({ p_cash: 100, p_payable: 500 });
    await entry('pay_payable', 300, { p_purpose: 'stock' });
    const fix = values => d.rpc(admin, 'update_financial_opening', { p_business_id: shop, ...amounts, ...values });
    await expect(fix({ p_payable: 200 })).rejects.toMatchObject({ code: '23514' });
    await fix({ p_cash: 250, p_payable: 400 });
    expect(await d.rows('select capital::float from public.financial_openings where business_id = $1', [shop])).toEqual([{ capital: -150 }]);
    const [log] = await d.rows('select old_values, new_values, changed_by from public.financial_opening_changes where business_id = $1', [shop]);
    expect(log).toMatchObject({ old_values: { cash: 100, payable: 500 }, new_values: { cash: 250, payable: 400 }, changed_by: admin });
  });
  it('locks the old opening cash and earlier expense dates', async () => {
    await activate();
    await expect(d.as(admin, 'update public.business_settings set opening_cash = 5 where business_id = $1', [shop])).rejects.toMatchObject({ code: '22023' });
    await d.as(admin, 'update public.business_settings set opening_cash = 0, max_discount_percent = 5 where business_id = $1', [shop]);
    const spend = days => d.as(admin, `insert into public.expenses (business_id, created_by, description, amount, payment_method, spent_at) values ($1, $2, 'x', 10, 'cash', now() - $3::int * interval '1 day')`, [shop, admin, days]);
    await expect(spend(1)).rejects.toMatchObject({ code: '22023' });
    await spend(0);
  });
});

describe('stock', () => {
  it('follows the January example in the SRS', async () => {
    const item = await addItem();
    await stock(item, 20);
    await activate({ p_cash: 1000000, p_bank: 2000000 });
    expect(await buy(item, 10, 130000)).toMatchObject({ stock_qty: 30, unit_cost: 11000 });
    await d.rows("update public.business_settings set qris_image_path = business_id || '/qris/x.png' where business_id = $1", [shop]);
    await sell(item, 12, { discount: 10000 });
    await sell(item, 4, { method: 'qris' });
    await cancelSale((await sell(item, 1)).sale_id);
    await stock(item, 13, 'damaged');
    expect(await inventory()).toEqual({ books: 143000, shelf: 143000 });
  });
  it('records the rounding of an average cost', async () => {
    const item = await addItem({ unit_cost: 0 });
    await activate();
    await buy(item, 3, 10000);
    expect(await itemRow(item)).toMatchObject({ stock: 3, cost: 3333.33 });
    expect(await changes()).toEqual([{ kind: 'purchase_rounding', amount: -0.01 }]);
    await expectInventoryToMatch();
  });
  it('cancels a purchase at the current cost, only while enough stock is left', async () => {
    const item = await addItem();
    await stock(item, 10);
    await activate();
    const { purchase_id: id } = await buy(item, 10, 200000, 'payable');
    const cancel = () => d.rpc(admin, 'cancel_stock_purchase', { p_purchase_id: id, p_reason: 'Salah barang' });
    await sell(item, 11);
    await expect(cancel()).rejects.toMatchObject({ code: '23514' });
    await stock(item, 10);
    await cancel();
    expect(await itemRow(item)).toMatchObject({ stock: 0, cost: 15000 });
    await expectInventoryToMatch();
    await expect(cancel()).rejects.toMatchObject({ code: '22023' });
  });
  it('does not cancel a purchase that the opening balance already includes', async () => {
    const item = await addItem();
    const { purchase_id: id } = await buy(item, 1, 100);
    await activate();
    await expect(d.rpc(admin, 'cancel_stock_purchase', { p_purchase_id: id, p_reason: 'x' })).rejects.toMatchObject({ code: '22023' });
  });
  it('keeps the books equal to the shelf when the cost changes between a sale and its cancellation', async () => {
    const item = await addItem();
    await stock(item, 10);
    const before = await sell(item, 1);
    await activate();
    const after = await sell(item, 2);
    await buy(item, 5, 90000);
    await cancelSale(after.sale_id);
    await expectInventoryToMatch();
    await cancelSale(before.sale_id);
    await expectInventoryToMatch();
  });
  it('writes off returned stock of an item that was deleted', async () => {
    const item = await addItem();
    await stock(item, 1);
    await activate();
    const { sale_id: id } = await sell(item, 1);
    await d.as(admin, 'delete from public.catalog_items where id = $1', [item]);
    expect((await itemRow(item)).archived_at).not.toBeNull();
    await cancelSale(id);
    expect((await itemRow(item)).stock).toBe(0);
    await expectInventoryToMatch();
  });
  it('records a cost edited in the catalogue, but only once the books have started', async () => {
    const item = await addItem();
    await stock(item, 4);
    const edit = cost => d.as(admin, 'update public.catalog_items set unit_cost = $1 where id = $2', [cost, item]);
    await edit(11000);
    await activate();
    await edit(12500);
    expect(await changes()).toEqual([{ kind: 'cost_edited', amount: 6000 }]);
    await expectInventoryToMatch();
  });
  it('refuses to delete, untrack, or insert stock around the books', async () => {
    const item = await addItem();
    await stock(item, 4);
    await activate();
    await expect(d.as(admin, 'delete from public.catalog_items where id = $1', [item])).rejects.toThrow('Stok masih ada. Sesuaikan stok menjadi 0 dulu, lalu hapus barang.');
    await expect(d.as(admin, 'update public.catalog_items set tracks_stock = false where id = $1', [item])).rejects.toMatchObject({ code: '23514' });
    await expect(addItem({ stock_qty: 5 })).rejects.toMatchObject({ code: '22023' });
    await stock(item, 0);
    await d.as(admin, 'delete from public.catalog_items where id = $1', [item]);
  });
  it('checks reasons, and treats a call without one as a miscount', async () => {
    const item = await addItem();
    await d.rpc(admin, 'adjust_stock', { p_business_id: shop, p_item_id: item, p_new_quantity: 5, p_note: 'Stok awal' });
    await expect(stock(item, 3, 'owner_capital')).rejects.toMatchObject({ code: '22023' });
    await expect(stock(item, 8, 'damaged')).rejects.toMatchObject({ code: '22023' });
    await expect(stock(item, 8, 'lain')).rejects.toMatchObject({ code: '22023' });
    await stock(item, 8, 'owner_capital');
    expect(await d.rows('select reason, unit_cost::float from public.stock_movements where catalog_item_id = $1 order by created_at', [item])).toEqual([{ reason: 'miscount', unit_cost: 10000 }, { reason: 'owner_capital', unit_cost: 10000 }]);
  });
  it('rejects invalid purchases', async () => {
    const item = await addItem();
    const service = await addItem({ item_type: 'service', tracks_stock: false });
    for (const [args, code] of [[[item, 0, 1], '22023'], [[item, 1.5, 1], '22023'], [[item, 1, -1], '22023'], [[item, 1, 1, 'qris'], '22023'], [[service, 1, 1], '22023']]) {
      await expect(buy(...args)).rejects.toMatchObject({ code });
    }
  });
});

describe('financial entries', () => {
  it('needs an opening balance and a date from then until today', async () => {
    await expect(entry('capital_in', 5)).rejects.toMatchObject({ code: 'P0002' });
    await activate();
    const day = offset => d.rows("select ((clock_timestamp() at time zone 'Asia/Jakarta')::date + $1::int)::text as day", [offset]).then(rows => rows[0].day);
    await expect(entry('capital_in', 5, { p_entry_date: await day(-1) })).rejects.toMatchObject({ code: '22023' });
    await expect(entry('capital_in', 5, { p_entry_date: await day(1) })).rejects.toMatchObject({ code: '22023' });
  });
  it('accepts every kind', async () => {
    await activate({ p_receivable: 10, p_payable: 10, p_loan: 10 });
    for (const kind of ['capital_in', 'owner_draw', 'transfer', 'receive_receivable', 'loan_in', 'loan_repay', 'pay_tax', 'cash_over', 'cash_short']) await entry(kind, 10);
    await entry('pay_payable', 10, { p_purpose: 'asset' });
    await entry('buy_asset', 10, { p_account: 'payable', p_description: 'Rak', p_asset: { kind: 'group_1', months: 48 } });
    expect(await d.rows('select count(*)::int as n from public.financial_entries where business_id = $1', [shop])).toEqual([{ n: 11 }]);
    expect(await d.rows('select name, cost::float, useful_months from public.fixed_assets where business_id = $1', [shop])).toEqual([{ name: 'Rak', cost: 10, useful_months: 48 }]);
  });
  it('limits payments to what is left, counting credit purchases and cancellations', async () => {
    const item = await addItem();
    await activate({ p_payable: 100 });
    const { purchase_id: id } = await buy(item, 1, 1500000, 'payable');
    await expect(entry('pay_payable', 1500101, { p_purpose: 'stock' })).rejects.toThrow('Nominal melebihi sisa utang usaha, yaitu Rp 1.500.100.');
    await entry('pay_payable', 40, { p_purpose: 'stock' });
    await d.rpc(admin, 'cancel_stock_purchase', { p_purchase_id: id, p_reason: 'x' });
    await expect(entry('pay_payable', 61, { p_purpose: 'stock' })).rejects.toMatchObject({ code: '23514' });
    const { entry_id: paid } = await entry('pay_payable', 60, { p_purpose: 'stock' });
    await d.rpc(admin, 'cancel_financial_entry', { p_entry_id: paid, p_reason: 'Salah' });
    await entry('pay_payable', 60, { p_purpose: 'stock' });
    await expect(entry('loan_repay', 1)).rejects.toMatchObject({ code: '23514' });
    await expect(entry('receive_receivable', 1)).rejects.toMatchObject({ code: '23514' });
  });
  it('rejects incomplete entries', async () => {
    await activate({ p_payable: 100 });
    await expect(entry('pay_payable', 10)).rejects.toMatchObject({ code: '22023' });
    await expect(entry('capital_in', 10, { p_account: 'payable' })).rejects.toMatchObject({ code: '22023' });
    await expect(entry('capital_in', 10, { p_description: ' ' })).rejects.toMatchObject({ code: '22023' });
    await expect(entry('buy_asset', 10)).rejects.toMatchObject({ code: '22023' });
    expect(await d.rows('select 1 from public.financial_entries where business_id = $1', [shop])).toHaveLength(0);
  });
});

describe('tax type', () => {
  it('saves the type with each sale and keeps percentage and type consistent', async () => {
    const item = await addItem();
    await stock(item, 5);
    const set = async (columns) => { await d.as(admin, `update public.business_settings set ${columns} where business_id = $1`, [shop]); return (await d.rows('select tax_percent::float, tax_kind from public.business_settings where business_id = $1', [shop]))[0]; };
    const kindOf = async sale => (await d.rows('select tax_kind from public.sales where id = $1', [sale.sale_id]))[0].tax_kind;
    expect(await kindOf(await sell(item, 1, { who: cashier }))).toBe('none');
    expect(await set("tax_kind = 'ppn', tax_percent = 11")).toEqual({ tax_percent: 11, tax_kind: 'ppn' });
    expect(await kindOf(await sell(item, 1))).toBe('ppn');
    expect(await set("tax_kind = 'none'")).toEqual({ tax_percent: 0, tax_kind: 'none' });
    expect(await set('tax_percent = 10')).toEqual({ tax_percent: 10, tax_kind: null });
    expect(await kindOf(await sell(item, 1))).toBeNull();
  });
});

describe('discount', () => {
  it('is no longer held back by a maximum saved before it left Settings', async () => {
    const item = await addItem();
    await stock(item, 5);
    await d.rows('update public.business_settings set max_discount_percent = 5 where business_id = $1', [shop]);
    const { subtotal } = await sell(item, 1);
    const half = () => sell(item, 1, { discount: subtotal / 2, who: cashier });
    await expect(half()).rejects.toMatchObject({ code: '22023' });
    await d.apply('202612270001_remove_discount_cap.sql');
    expect(await half()).toMatchObject({ discount: subtotal / 2, total: subtotal / 2 });
    await expect(sell(item, 1, { discount: subtotal + 1 })).rejects.toMatchObject({ code: '22023' });
  });
});
