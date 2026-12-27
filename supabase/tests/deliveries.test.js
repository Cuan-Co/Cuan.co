import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './database.js';

const MIGRATION = '202612270002_delivery_orders.sql';
let d;
let admin;
let cashier;
let second;
let other;
let shop;
let rice;

const user = async (db, name) => (await db.rows('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [`${name}@example.test`, { full_name: name }]))[0].id;
const business = async (db, owner) => (await db.rows('insert into public.businesses (owner_id, name) values ($1, $2) returning id', [owner, 'Toko']))[0].id;
const to = { recipient_name: 'Budi', recipient_phone: '0812-3456-7890', address: 'Jl. Contoh 5', latitude: -6.2, longitude: 106.816666 };
const order = ({ who = cashier, lines, fee = 10000, discount = 0, method = 'cash', received = 9999999, delivery = {} } = {}) => d.rpc(who, 'checkout_delivery_sale', {
  p_business_id: shop, p_lines: JSON.stringify(lines || [{ item_id: rice, quantity: 2 }]), p_discount: discount, p_payment_method: method,
  p_amount_received: received, p_delivery_fee: fee, p_delivery: JSON.stringify({ ...to, ...delivery })
});
const list = (who = admin, range = {}) => d.rpc(who, 'list_deliveries', { p_business_id: shop, ...range });
const row = async id => (await d.rows('select *, latitude::float, longitude::float, pickup_latitude::float, pickup_longitude::float from public.delivery_orders where id = $1', [id]))[0];
const status = async (id, next, values = {}, who = admin) => d.rpc(who, 'set_delivery_status', { p_delivery_id: id, p_version: (await row(id)).version, p_status: next, ...values });
const assign = async (id, courier, who = admin) => d.rpc(who, 'assign_delivery', { p_delivery_id: id, p_version: (await row(id)).version, p_courier_id: courier });
const update = async (id, delivery, who = admin) => d.rpc(who, 'update_delivery_order', { p_delivery_id: id, p_version: (await row(id)).version, p_delivery: JSON.stringify({ ...to, ...delivery }) });
const send = async (id, courier = second) => { await assign(id, courier); await status(id, 'on_the_way'); };
const cancelSale = id => d.rpc(admin, 'cancel_sale', { p_sale_id: id, p_reason: 'Salah' });
const stock = async () => (await d.rows('select stock_qty::float as stock from public.catalog_items where id = $1', [rice]))[0].stock;
const counts = async () => (await d.rows('select (select count(*)::int from public.sales where business_id = $1) as sales, (select count(*)::int from public.delivery_orders where business_id = $1) as deliveries', [shop]))[0];

beforeAll(async () => {
  d = await openDatabase();
  [admin, cashier, second, other] = [await user(d, 'admin'), await user(d, 'kasir'), await user(d, 'kasir2'), await user(d, 'lain')];
  await business(d, other);
}, 60000);
afterAll(() => d.db.close());
beforeEach(async () => {
  shop = await business(d, admin);
  await d.rows("insert into public.business_members (business_id, user_id, role) values ($1, $2, 'cashier'), ($1, $3, 'cashier')", [shop, cashier, second]);
  rice = (await d.as(admin, "insert into public.catalog_items (business_id, code, name, item_type, price, unit_cost, tracks_stock) values ($1, 'B', 'Beras', 'product', 78000, 69000, true) returning id", [shop]))[0].id;
  await d.rpc(admin, 'adjust_stock', { p_business_id: shop, p_item_id: rice, p_new_quantity: 10 });
});

it('NFR-09: the migration leaves existing sales, stock, and settings unchanged', async () => {
  const old = await openDatabase({ before: MIGRATION });
  const owner = await user(old, 'a');
  const id = await business(old, owner);
  const item = (await old.as(owner, "insert into public.catalog_items (business_id, code, name, item_type, price) values ($1, 'A', 'Setrika', 'service', 5000) returning id", [id]))[0].id;
  await old.rpc(owner, 'checkout_sale', { p_business_id: id, p_lines: JSON.stringify([{ item_id: item, quantity: 2 }]), p_amount_received: 10000 });
  const read = () => old.rows("select (select to_jsonb(s) from public.sales s) as sale, (select to_jsonb(l) - 'is_delivery_fee' from public.sale_items l) as line, (select to_jsonb(b) - 'shop_latitude' - 'shop_longitude' from public.business_settings b) as settings");
  const before = await read();
  await old.apply(MIGRATION);
  expect(await read()).toEqual(before);
  await old.db.close();
}, 60000);

describe('checkout', () => {
  it('AT-01: keeps the discount off the delivery fee and stores the example totals', async () => {
    const result = await order({ discount: 15600, received: 151000 });
    expect(result).toMatchObject({ subtotal: 166000, discount: 15600, tax: 0, total: 150400, amount_received: 151000, change_due: 600 });
    expect(result.delivery_number).toMatch(/^DO-\d{6}-[0-9A-F]{6}$/);
    expect(await d.rows('select item_name, line_total::float as total, is_delivery_fee as fee from public.sale_items where sale_id = $1 order by created_at, line_total desc', [result.sale_id]))
      .toEqual([{ item_name: 'Beras', total: 156000, fee: false }, { item_name: 'Ongkos kirim', total: 10000, fee: true }]);
    expect(await d.rows('select total::float, amount_received::float as received, change_due::float as change from public.sales where id = $1', [result.sale_id])).toEqual([{ total: 150400, received: 151000, change: 600 }]);
    expect(await stock()).toBe(8);
    await expect(order({ discount: 156001 })).rejects.toThrow('Diskon');
  });
  it('KR-02: the financial report balances and counts the fee as sales', async () => {
    await d.rpc(admin, 'activate_financial_report', { p_business_id: shop, p_cash: 0, p_bank: 0, p_receivable: 0, p_payable: 0, p_loan: 0, p_tax_payable: 0 });
    await order({ discount: 15600 });
    const [{ day }] = await d.rows("select (clock_timestamp() at time zone 'Asia/Jakarta')::date::text as day");
    const report = await d.rpc(admin, 'get_financial_report', { p_business_id: shop, p_from: day, p_to: day });
    expect(report.checks.difference).toBe(0);
    const closing = Object.fromEntries(report.accounts.map(account => [account.key, Math.abs(account.closing)]));
    expect(closing).toMatchObject({ cash: 150400, sales: 166000, discount: 15600, cost_of_sales: 138000 });
  });
  it('KR-04: taxes the fee together with the goods', async () => {
    await d.rows("update public.business_settings set tax_percent = 10, tax_kind = 'ppn' where business_id = $1", [shop]);
    expect(await order({ discount: 15600 })).toMatchObject({ tax: 15040, total: 165440 });
  });
  it('AT-04: sells a delivery without goods', async () => {
    const result = await order({ lines: [], fee: 15000, received: 20000, delivery: { contents: '1 dus dokumen' } });
    expect(result).toMatchObject({ subtotal: 15000, total: 15000, change_due: 5000 });
    expect(await stock()).toBe(10);
    expect((await list())[0]).toMatchObject({ contents: '1 dus dokumen', items: [] });
    await expect(order({ lines: [], fee: 0, delivery: { contents: 'x' } })).rejects.toThrow('ongkir');
    await expect(order({ lines: [], fee: 15000 })).rejects.toThrow('Isi kiriman');
    await expect(order({ lines: [], fee: 15000, method: 'qris', delivery: { contents: 'x' } })).rejects.toThrow('QRIS');
    await expect(order({ lines: [], fee: 15000, received: 14999, delivery: { contents: 'x' } })).rejects.toThrow('kurang');
  });
  it('FR-03: allows free delivery without a fee line', async () => {
    const result = await order({ fee: 0 });
    expect(result.total).toBe(156000);
    expect(await d.rows('select 1 from public.sale_items where sale_id = $1', [result.sale_id])).toHaveLength(1);
  });
  it('AT-03: stores nothing when the delivery or the payment is refused', async () => {
    await expect(order({ delivery: { address: ' ' } })).rejects.toThrow('Alamat');
    await expect(order({ delivery: { recipient_phone: '123' } })).rejects.toThrow('telepon');
    await expect(order({ delivery: { note: 'x'.repeat(301) } })).rejects.toMatchObject({ code: '23514' });
    await expect(order({ delivery: { latitude: 106.8, longitude: -6.2 } })).rejects.toMatchObject({ code: '23514' });
    await expect(order({ received: 160000 })).rejects.toThrow('kurang');
    expect(await counts()).toEqual({ sales: 0, deliveries: 0 });
    expect(await stock()).toBe(10);
  });
  it('AT-05: accepts Google Maps links only', async () => {
    const link = map_url => order({ delivery: { latitude: null, longitude: null, map_url } });
    for (const good of ['https://maps.app.goo.gl/AbC1', 'https://goo.gl/maps/x', 'https://maps.google.com/?q=1', 'https://www.google.com/maps/place/x', 'https://google.com/maps?q=1']) {
      expect((await row((await link(good)).delivery_id)).map_url).toBe(good);
    }
    for (const bad of ['javascript:alert(1)', 'http://maps.google.com/', 'https://maps.google.com.evil.test/', 'https://maps.google.com@evil.test/', 'https://evil.test/maps.google.com/', 'https://www.google.com/url?q=https://evil.test', 'https://www.google.com/mapsx', 'https://maps.app.goo.gl/a b']) {
      await expect(link(bad), bad).rejects.toThrow('Google Maps');
    }
  });
  it('FR-14: starts from the shop point, or from the pickup point of the order', async () => {
    await d.as(admin, 'update public.business_settings set shop_latitude = -6.1, shop_longitude = 106.7 where business_id = $1', [shop]);
    expect(await row((await order()).delivery_id)).toMatchObject({ pickup_address: null, pickup_latitude: -6.1, pickup_longitude: 106.7 });
    expect(await row((await order({ delivery: { pickup_address: 'Gudang', pickup_latitude: -7, pickup_longitude: 110 } })).delivery_id)).toMatchObject({ pickup_address: 'Gudang', pickup_latitude: -7 });
    await expect(d.as(admin, 'update public.business_settings set shop_latitude = null where business_id = $1', [shop])).rejects.toMatchObject({ code: '23514' });
  });
});

describe('access', () => {
  it('refuses outsiders and signed-out callers, and keeps the tables closed', async () => {
    const id = (await order()).delivery_id;
    const calls = [() => order({ who: other }), () => list(other), () => d.rpc(other, 'list_delivery_people', { p_business_id: shop }), () => update(id, {}, other), () => assign(id, other, other), () => status(id, 'cancelled', { p_reason: 'x' }, other)];
    for (const call of calls) await expect(call()).rejects.toMatchObject({ code: '42501' });
    for (const table of ['delivery_orders', 'delivery_events']) {
      for (const sql of [`select * from public.${table}`, `delete from public.${table}`]) await expect(d.as(admin, sql)).rejects.toMatchObject({ code: '42501' });
    }
    await expect(d.as(cashier, 'select private.member_name($1)', [admin])).rejects.toMatchObject({ code: '42501' });
    await d.db.exec('set role anon');
    await expect(d.rows('select public.list_deliveries($1)', [shop])).rejects.toMatchObject({ code: '42501' });
    await d.db.exec('reset role');
  });
  it('shows a cashier the deliveries they created or carry', async () => {
    const mine = (await order()).delivery_id;
    const theirs = (await order({ who: second })).delivery_id;
    expect((await list()).map(entry => entry.id)).toEqual([mine, theirs]);
    expect((await list(cashier)).map(entry => entry.id)).toEqual([mine]);
    await expect(status(theirs, 'on_the_way', {}, cashier)).rejects.toMatchObject({ code: '42501' });
    await assign(theirs, cashier);
    expect((await list(cashier)).map(entry => entry.id)).toEqual([mine, theirs]);
    await assign(theirs, second);
    expect(await list(cashier)).toHaveLength(1);
  });
  it('lets the person who delivers change the status but not the order', async () => {
    const id = (await order({ who: second })).delivery_id;
    await assign(id, cashier);
    await expect(update(id, {}, cashier)).rejects.toMatchObject({ code: '42501' });
    await expect(assign(id, second, cashier)).rejects.toMatchObject({ code: '42501' });
    await status(id, 'on_the_way', {}, cashier);
    await status(id, 'failed', { p_reason: 'Penerima tidak ada' }, cashier);
    await expect(status(id, 'waiting', {}, cashier)).rejects.toMatchObject({ code: '42501' });
    await expect(status(id, 'cancelled', { p_reason: 'x' }, second)).rejects.toMatchObject({ code: '42501' });
    await status(id, 'waiting', {}, second);
  });
  it('lists contents without prices, and people by name', async () => {
    await order();
    const [entry] = await list(cashier);
    expect(entry).toMatchObject({ recipient_phone: '081234567890', creator_name: 'kasir', courier_name: null, items: [{ name: 'Beras', quantity: 2 }] });
    expect(JSON.stringify(entry)).not.toMatch(/price|cost|total|78000/);
    expect((await d.rpc(cashier, 'list_delivery_people', { p_business_id: shop })).map(person => person.name)).toEqual(['admin', 'kasir', 'kasir2']);
    await expect(assign(entry.id, other)).rejects.toThrow('anggota');
  });
});

describe('status', () => {
  const ALL = ['waiting', 'on_the_way', 'delivered', 'failed', 'cancelled'];
  const ALLOWED = ['waiting>on_the_way', 'on_the_way>delivered', 'on_the_way>failed', 'failed>waiting', 'waiting>cancelled', 'failed>cancelled'];
  it('AT-09: allows only the listed changes', async () => {
    const { delivery_id: id } = await order();
    await assign(id, second);
    for (const from of ALL) {
      for (const next of [...ALL, 'x', null]) {
        await d.rows("update public.delivery_orders set status = $2, reason = 'x', received_by = 'x' where id = $1", [id, from]);
        const change = status(id, next, { p_reason: 'x', p_received_by: 'Budi' });
        if (ALLOWED.includes(`${from}>${next}`)) await change; else await expect(change, `${from}>${next}`).rejects.toMatchObject({ code: '22023' });
      }
    }
  });
  it('asks for a courier, a reason, and a receiver, and keeps the history', async () => {
    const { delivery_id: id } = await order();
    await expect(status(id, 'on_the_way')).rejects.toThrow('pengantar');
    await send(id);
    await expect(status(id, 'failed')).rejects.toThrow('Alasan');
    await expect(status(id, 'delivered', { p_received_by: ' ' })).rejects.toThrow('penerima');
    await status(id, 'delivered', { p_received_by: 'Satpam', p_latitude: -6.2, p_longitude: 106.8 });
    expect(await row(id)).toMatchObject({ status: 'delivered', received_by: 'Satpam', delivered_latitude: '-6.200000' });
    expect(await d.rows('select from_status, to_status from public.delivery_events where delivery_id = $1 order by created_at', [id]))
      .toEqual([{ from_status: null, to_status: 'waiting' }, { from_status: 'waiting', to_status: 'on_the_way' }, { from_status: 'on_the_way', to_status: 'delivered' }]);
    await expect(update(id, {})).rejects.toThrow('berakhir');
    await expect(assign(id, cashier)).rejects.toThrow('berakhir');
    expect(await list()).toHaveLength(0);
    const [{ day }] = await d.rows("select (clock_timestamp() at time zone 'Asia/Jakarta')::date::text as day");
    expect(await list(admin, { p_from: day, p_to: day })).toHaveLength(1);
    expect(await list(admin, { p_from: '2020-01-01', p_to: '2020-01-02' })).toHaveLength(0);
  });
  it('AT-10: refuses a change based on an older view', async () => {
    const { delivery_id: id } = await order();
    await send(id);
    const { version } = await row(id);
    const change = values => d.rpc(admin, 'set_delivery_status', { p_delivery_id: id, p_version: version, ...values });
    await change({ p_status: 'delivered', p_received_by: 'Budi' });
    await expect(change({ p_status: 'failed', p_reason: 'x' })).rejects.toThrow('Status sudah berubah');
  });
  it('AT-11: follows a cancelled sale unless the order is on its way or done', async () => {
    const waiting = await order();
    await cancelSale(waiting.sale_id);
    expect(await row(waiting.delivery_id)).toMatchObject({ status: 'cancelled', reason: 'Transaksi dibatalkan: Salah' });

    const sent = await order();
    await send(sent.delivery_id);
    const before = await stock();
    await expect(cancelSale(sent.sale_id)).rejects.toThrow('sedang diantar');
    expect(await stock()).toBe(before);
    await status(sent.delivery_id, 'delivered', { p_received_by: 'Budi' });
    await cancelSale(sent.sale_id);
    expect((await row(sent.delivery_id)).status).toBe('delivered');
    expect(await stock()).toBe(before + 2);
  });
  it('edits the destination and keeps the described contents', async () => {
    const { delivery_id: id } = await order({ lines: [], fee: 5000, delivery: { contents: 'Dokumen' } });
    await update(id, { address: 'Jl. Baru 1', latitude: null, longitude: null, map_url: 'https://maps.app.goo.gl/x', contents: 'Surat' }, cashier);
    expect(await row(id)).toMatchObject({ address: 'Jl. Baru 1', latitude: null, map_url: 'https://maps.app.goo.gl/x', contents: 'Surat', version: 2 });
    await expect(update(id, {})).rejects.toThrow('Isi kiriman');
  });
});
