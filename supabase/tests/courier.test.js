import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './database.js';

const MIGRATION = '202612270003_courier_role.sql';
let d;
let admin;
let cashier;
let courier;
let second;
let other;
let shop;
let item;

const user = async (db, name) => (await db.rows('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [`${name}@example.test`, { full_name: name }]))[0].id;
const business = async (db, owner) => (await db.rows('insert into public.businesses (owner_id, name) values ($1, $2) returning id', [owner, 'Toko']))[0].id;
const join = (db, id, person, role) => db.rows('insert into public.business_members (business_id, user_id, role) values ($1, $2, $3)', [id, person, role]);
const order = async (who = cashier) => (await d.rpc(who, 'checkout_delivery_sale', {
  p_business_id: shop, p_lines: JSON.stringify([{ item_id: item, quantity: 1 }]), p_discount: 0, p_payment_method: 'cash', p_amount_received: 999999,
  p_delivery_fee: 10000, p_delivery: JSON.stringify({ recipient_name: 'Budi', recipient_phone: '081234567890', address: 'Jl. Contoh 5' })
})).delivery_id;
const row = async id => (await d.rows('select * from public.delivery_orders where id = $1', [id]))[0];
const list = (who, range = {}) => d.rpc(who, 'list_deliveries', { p_business_id: shop, ...range });
const ids = async (who, range) => (await list(who, range)).map(entry => entry.id);
const status = async (id, next, values = {}, who = courier) => d.rpc(who, 'set_delivery_status', { p_delivery_id: id, p_version: (await row(id)).version, p_status: next, ...values });
const assign = async (id, person, who = admin) => d.rpc(who, 'assign_delivery', { p_delivery_id: id, p_version: (await row(id)).version, p_courier_id: person });
const send = async (person = courier, who = cashier) => { const id = await order(who); await assign(id, person); await status(id, 'on_the_way', {}, person); return id; };
const report = (who = courier, values = {}) => d.rpc(who, 'report_courier_position', { p_business_id: shop, p_latitude: -6.2, p_longitude: 106.8, p_accuracy: 12.4, ...values });
const positions = () => d.rows('select user_id, latitude::float as lat, accuracy from public.courier_positions where business_id = $1', [shop]);
const check = async (who, id) => (await d.rpc(who, 'check_deliveries', { p_business_id: shop })).find(entry => entry.id === id);
const link = (id, url, who = courier) => d.rpc(who, 'set_live_location', { p_delivery_id: id, p_url: url });
const role = (person, next, who = admin) => d.rpc(who, 'set_business_member_role', { p_business_id: shop, p_user_id: person, p_role: next });

beforeAll(async () => {
  d = await openDatabase();
  [admin, cashier, courier, second, other] = [await user(d, 'admin'), await user(d, 'kasir'), await user(d, 'kurir'), await user(d, 'kurir2'), await user(d, 'lain')];
  await business(d, other);
}, 60000);
afterAll(() => d.db.close());
beforeEach(async () => {
  shop = await business(d, admin);
  await join(d, shop, cashier, 'cashier');
  await join(d, shop, courier, 'courier');
  await join(d, shop, second, 'courier');
  item = (await d.as(admin, "insert into public.catalog_items (business_id, code, name, item_type, price, unit_cost) values ($1, 'A', 'Setrika', 'service', 25000, 4000) returning id", [shop]))[0].id;
});

it('NFR-09: the migration leaves existing records unchanged, and the previous frontend still approves cashiers', async () => {
  const old = await openDatabase({ before: MIGRATION });
  const owner = await user(old, 'a');
  const id = await business(old, owner);
  const code = await old.rpc(owner, 'admin_get_registration_code', { p_business_id: id });
  const applicant = (await old.rows('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', ['b@example.test', { business_code: code }]))[0].id;
  const service = (await old.as(owner, "insert into public.catalog_items (business_id, code, name, item_type, price) values ($1, 'A', 'Setrika', 'service', 5000) returning id", [id]))[0].id;
  await old.rpc(owner, 'checkout_delivery_sale', { p_business_id: id, p_lines: JSON.stringify([{ item_id: service, quantity: 2 }]), p_discount: 0, p_payment_method: 'cash', p_amount_received: 20000, p_delivery_fee: 5000, p_delivery: JSON.stringify({ recipient_name: 'Budi', recipient_phone: '081234567890', address: 'Jl. 1' }) });
  const read = () => old.rows("select (select jsonb_agg(to_jsonb(s)) from public.sales s) as sales, (select jsonb_agg(to_jsonb(l) order by l.id) from public.sale_items l) as lines, (select jsonb_agg(to_jsonb(o) - 'live_location_url') from public.delivery_orders o) as deliveries, (select jsonb_agg(to_jsonb(b)) from public.business_settings b) as settings, (select jsonb_agg(to_jsonb(m)) from public.business_members m) as members, (select jsonb_agg(to_jsonb(c)) from public.catalog_items c) as items");
  const before = await read();
  await old.apply(MIGRATION);
  expect(await read()).toEqual(before);
  await old.rpc(owner, 'approve_registration', { p_business_id: id, p_user_id: applicant });
  expect(await old.rows('select role from public.business_members where user_id = $1', [applicant])).toEqual([{ role: 'cashier' }]);
  await old.db.close();
}, 60000);

describe('AT-08: what a courier can reach', () => {
  it('hides prices, costs, settings, sales, and members', async () => {
    await send();
    for (const table of ['business_settings', 'catalog_items', 'sales', 'sale_items', 'stock_movements', 'expenses', 'financial_openings', 'stock_purchases', 'financial_entries', 'period_locks']) {
      expect(await d.as(courier, `select * from public.${table}`), table).toEqual([]);
    }
    expect(await d.as(courier, 'select id from public.businesses where id = $1', [shop])).toEqual([{ id: shop }]);
    expect((await d.as(courier, 'select user_id from public.business_members where business_id = $1', [shop])).map(entry => entry.user_id)).toEqual([courier]);
    expect(await d.as(cashier, 'select unit_cost::float as cost from public.catalog_items where business_id = $1', [shop])).toEqual([{ cost: 4000 }]);
    expect(await d.as(cashier, 'select business_id from public.business_settings where business_id = $1', [shop])).toHaveLength(1);
    for (const table of ['delivery_orders', 'delivery_events', 'courier_positions']) {
      for (const who of [courier, admin]) await expect(d.as(who, `select * from public.${table}`), table).rejects.toMatchObject({ code: '42501' });
    }
    expect(JSON.stringify(await list(courier))).not.toMatch(/price|cost|total|25000|10000/);
  });
  it('refuses selling, managing, and the pages of an admin', async () => {
    const id = await order();
    await assign(id, courier);
    const [from, to] = ['2026-01-01', '2026-01-31'];
    const calls = [
      () => order(courier), () => d.rpc(courier, 'list_delivery_people', { p_business_id: shop }), () => assign(id, courier, courier), () => role(courier, 'admin', courier),
      () => d.rpc(courier, 'checkout_sale', { p_business_id: shop, p_lines: JSON.stringify([{ item_id: item, quantity: 1 }]), p_amount_received: 25000 }),
      () => d.rpc(courier, 'get_financial_report', { p_business_id: shop, p_from: from, p_to: to }), () => d.rpc(courier, 'admin_list_business_users', { p_business_id: shop }),
      () => status(id, 'cancelled', { p_reason: 'x' })
    ];
    for (const call of calls) await expect(call(), call.toString()).rejects.toMatchObject({ code: '42501' });
  });
  it('shows only assigned deliveries, and none that the courier created before', async () => {
    const mine = await order();
    const theirs = await order();
    await assign(mine, courier);
    await assign(theirs, second);
    expect(await ids(courier)).toEqual([mine]);
    await expect(status(theirs, 'on_the_way')).rejects.toMatchObject({ code: '42501' });
    await role(cashier, 'courier');
    expect(await ids(cashier)).toEqual([]);
    await expect(assign(mine, second, cashier)).rejects.toMatchObject({ code: '42501' });
  });
  it('AT-16: takes a delivery away as soon as it is assigned to someone else', async () => {
    const id = await send();
    await report();
    await link(id, 'https://maps.app.goo.gl/x');
    await assign(id, second);
    expect(await ids(courier)).toEqual([]);
    expect(await check(courier, id)).toBeUndefined();
    await expect(status(id, 'delivered', { p_received_by: 'Budi' })).rejects.toMatchObject({ code: '42501' });
    expect(await report()).toBe(false);
    expect(await positions()).toEqual([]);
    expect(await row(id)).toMatchObject({ status: 'on_the_way', live_location_url: null });
    expect(await ids(second)).toEqual([id]);
  });
  it('FR-39: lists finished deliveries of the last 30 days only', async () => {
    const [recent, old] = [await send(), await send()];
    for (const id of [recent, old]) await status(id, 'delivered', { p_received_by: 'Budi' });
    await d.rows("update public.delivery_orders set status_at = clock_timestamp() - interval '32 days' where id = $1", [old]);
    const all = { p_from: '2020-01-01' };
    expect(await ids(courier, all)).toEqual([recent]);
    expect(await ids(admin, all)).toEqual([recent, old]);
    expect(await ids(courier, { p_to: '2099-01-01' })).toEqual([recent]);
  });
});

describe('position', () => {
  it('is visible to the admin, the creator, and the courier, and keeps the last one only', async () => {
    const id = await send();
    const theirs = await order(admin);
    expect((await list(admin)).find(entry => entry.id === id).position).toBeNull();
    expect(await report()).toBe(true);
    expect(await report(courier, { p_latitude: -6.3 })).toBe(true);
    expect(await positions()).toEqual([{ user_id: courier, lat: -6.3, accuracy: 12 }]);
    for (const who of [admin, cashier, courier]) {
      const { position } = await check(who, id);
      expect(position).toMatchObject({ latitude: -6.3, longitude: 106.8, accuracy: 12 });
      expect(position.age).toBeLessThan(5);
      expect((await list(who)).find(entry => entry.id === id).position.latitude).toBe(-6.3);
    }
    expect(await check(cashier, theirs)).toBeUndefined();
    expect((await check(admin, theirs)).position).toBeNull();
    await expect(d.rpc(other, 'check_deliveries', { p_business_id: shop })).rejects.toMatchObject({ code: '42501' });
  });
  it('is refused from outsiders, without a delivery on the way, and outside the map', async () => {
    await expect(report(other)).rejects.toMatchObject({ code: '42501' });
    const id = await order();
    await assign(id, courier);
    expect(await report()).toBe(false);
    await status(id, 'on_the_way');
    await expect(report(courier, { p_latitude: 91 })).rejects.toMatchObject({ code: '23514' });
    await expect(report(courier, { p_accuracy: null })).rejects.toMatchObject({ code: '23502' });
    expect(await report(cashier)).toBe(false);
    expect(await positions()).toEqual([]);
  });
  it('NFR-03: reports the age and hides a position older than 12 hours', async () => {
    const id = await send();
    await report();
    const age = value => d.rows('update public.courier_positions set recorded_at = clock_timestamp() - $1::interval where business_id = $2', [value, shop]);
    await age('8 minutes');
    expect((await check(admin, id)).position.age).toBeGreaterThanOrEqual(480);
    await age('12 hours 1 minute');
    expect((await check(admin, id)).position).toBeNull();
  });
  it.each([['delivered', { p_received_by: 'Budi' }], ['failed', { p_reason: 'Penerima tidak ada' }]])('AT-14: disappears when the last trip is %s', async (end, values) => {
    const [first, last] = [await send(), await send()];
    await report();
    await link(last, 'https://maps.app.goo.gl/x');
    await status(first, end, values);
    expect(await positions()).toHaveLength(1);
    expect((await row(last)).live_location_url).toBe('https://maps.app.goo.gl/x');
    await status(last, end, values);
    expect(await positions()).toEqual([]);
    expect((await row(last)).live_location_url).toBeNull();
    expect(await report()).toBe(false);
  });
  it('FR-36: stops for the caller only', async () => {
    await send();
    await send(second);
    await report();
    await report(second);
    await d.rpc(courier, 'stop_sharing_position', { p_business_id: shop });
    expect((await positions()).map(entry => entry.user_id)).toEqual([second]);
  });
  it('AT-13: is not needed to finish a delivery', async () => {
    const id = await send();
    await status(id, 'delivered', { p_received_by: 'Budi' });
    expect((await row(id)).status).toBe('delivered');
  });
  it('FR-34: takes a Google Maps link from the courier while on the way', async () => {
    const id = await send();
    const { version } = await row(id);
    await link(id, ' https://maps.app.goo.gl/AbC ');
    expect((await check(cashier, id)).live_location_url).toBe('https://maps.app.goo.gl/AbC');
    expect((await row(id)).version).toBe(version);
    await expect(link(id, 'javascript:alert(1)')).rejects.toThrow('Google Maps');
    for (const who of [admin, cashier, second]) await expect(link(id, 'https://maps.app.goo.gl/x', who)).rejects.toMatchObject({ code: '42501' });
    await link(id, '');
    expect((await row(id)).live_location_url).toBeNull();
    const waiting = await order();
    await assign(waiting, courier);
    await expect(link(waiting, 'https://maps.app.goo.gl/x')).rejects.toThrow('sedang diantar');
  });
});

describe('role', () => {
  it('FR-38: approves an applicant as a cashier or a courier, never as an admin', async () => {
    const code = await d.rpc(admin, 'admin_get_registration_code', { p_business_id: shop });
    const apply = async name => (await d.rows('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [`${name}-${shop}@example.test`, { full_name: name, business_code: code }]))[0].id;
    const approve = (person, values = {}, who = admin) => d.rpc(who, 'approve_registration', { p_business_id: shop, p_user_id: person, ...values });
    const [a, b] = [await apply('a'), await apply('b')];
    await expect(approve(a, { p_role: 'admin' })).rejects.toMatchObject({ code: '22023' });
    await expect(approve(a, { p_role: 'courier' }, courier)).rejects.toMatchObject({ code: '42501' });
    await approve(a, { p_role: 'courier' });
    await approve(b);
    expect(await d.rows('select user_id, role from public.business_members where user_id = any($1) order by role', [[a, b]])).toEqual([{ user_id: b, role: 'cashier' }, { user_id: a, role: 'courier' }]);
    await expect(approve(a, { p_role: 'courier' })).rejects.toMatchObject({ code: 'P0002' });
  });
  it('FR-41: does not change while the person is delivering', async () => {
    const id = await send();
    await expect(role(courier, 'cashier')).rejects.toMatchObject({ code: '55006' });
    await status(id, 'failed', { p_reason: 'x' });
    await role(courier, 'cashier');
    await role(courier, 'courier');
  });
  it('keeps at least one admin', async () => {
    await expect(role(admin, 'courier')).rejects.toMatchObject({ code: '23514' });
    await expect(role(courier, 'owner')).rejects.toMatchObject({ code: '22023' });
  });
  it('lists couriers first when choosing who delivers', async () => {
    expect((await d.rpc(cashier, 'list_delivery_people', { p_business_id: shop })).map(person => person.name)).toEqual(['kurir', 'kurir2', 'admin', 'kasir']);
  });
  it('keeps the new functions away from signed-out callers', async () => {
    await d.db.exec('set role anon');
    for (const call of ['check_deliveries($1)', 'stop_sharing_position($1)', 'report_courier_position($1, 0, 0, 0)', "set_live_location($1, '')", 'approve_registration($1, $1)']) {
      await expect(d.rows(`select public.${call}`, [shop]), call).rejects.toMatchObject({ code: '42501' });
    }
    await d.db.exec('reset role');
    await expect(d.as(admin, 'select private.delivery_access(null)')).rejects.toMatchObject({ code: '42501' });
  });
});
