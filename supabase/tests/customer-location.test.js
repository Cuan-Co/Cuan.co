import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './database.js';

const MIGRATION = '202612270004_customer_location.sql';
let d;
let admin;
let cashier;
let courier;
let other;
let shop;
let item;

const user = async (db, name) => (await db.rows('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [`${name}@example.test`, { full_name: name }]))[0].id;
const business = async (db, owner) => (await db.rows('insert into public.businesses (owner_id, name) values ($1, $2) returning id', [owner, 'Toko']))[0].id;
const join = (db, id, person, role) => db.rows('insert into public.business_members (business_id, user_id, role) values ($1, $2, $3)', [id, person, role]);
const to = { recipient_name: 'Budi', recipient_phone: '081234567890', address: 'Jl. Contoh 5', landmark: 'Pagar hijau', note: 'Telepon dulu', map_url: 'https://maps.app.goo.gl/x' };
const order = async ({ who = cashier, lines, delivery } = {}) => (await d.rpc(who, 'checkout_delivery_sale', {
  p_business_id: shop, p_lines: JSON.stringify(lines || [{ item_id: item, quantity: 1 }]), p_discount: 0, p_payment_method: 'cash', p_amount_received: 999999,
  p_delivery_fee: 10000, p_delivery: JSON.stringify({ ...to, ...delivery })
})).delivery_id;
const sell = async (who = cashier) => (await d.rpc(who, 'checkout_sale', { p_business_id: shop, p_lines: JSON.stringify([{ item_id: item, quantity: 1 }]), p_amount_received: 25000 })).sale_id;
const row = async id => (await d.rows('select *, latitude::float, longitude::float from public.delivery_orders where id = $1', [id]))[0];
const versioned = async (id, who, name, values = {}) => d.rpc(who, name, { p_delivery_id: id, p_version: (await row(id)).version, ...values });
const status = (id, next, values = {}, who = admin) => versioned(id, who, 'set_delivery_status', { p_status: next, ...values });
const send = async id => { await versioned(id, admin, 'assign_delivery', { p_courier_id: courier }); await status(id, 'on_the_way'); };
const finish = async id => { await send(id); await status(id, 'delivered', { p_received_by: 'Ani', p_latitude: -6.2, p_longitude: 106.8 }); };
const link = (id, who = cashier) => versioned(id, who, 'create_location_link');
const links = id => d.rows('select * from public.delivery_location_links where delivery_id = $1', [id]);
const shown = async (id, who = cashier, range = {}) => (await d.rpc(who, 'list_deliveries', { p_business_id: shop, ...range })).find(entry => entry.id === id);

/** Calls a function without an account, from the given address. */
const visit = async (name, args, headers = { 'cf-connecting-ip': '198.51.100.1' }) => {
  await d.rows("select set_config('request.jwt.sub', '', false), set_config('request.headers', $1, false)", [JSON.stringify(headers)]);
  await d.db.exec('set role anon');
  const keys = Object.keys(args);
  try {
    return (await d.rows(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as result`, Object.values(args)))[0].result;
  } finally { await d.db.exec('reset role'); }
};
const read = (token, headers) => visit('read_location_link', { p_token: token }, headers);
const submit = (token, values = {}, headers) => visit('submit_customer_location', { p_token: token, p_latitude: -6.1754, p_longitude: 106.8272, p_accuracy: 14.6, ...values }, headers);

beforeAll(async () => {
  d = await openDatabase();
  [admin, cashier, courier, other] = [await user(d, 'admin'), await user(d, 'kasir'), await user(d, 'kurir'), await user(d, 'lain')];
  await business(d, other);
}, 60000);
afterAll(() => d.db.close());
beforeEach(async () => {
  await d.rows('delete from private.location_link_attempts');
  shop = await business(d, admin);
  await join(d, shop, cashier, 'cashier');
  await join(d, shop, courier, 'courier');
  item = (await d.as(admin, "insert into public.catalog_items (business_id, code, name, item_type, price) values ($1, 'A', 'Setrika', 'service', 25000) returning id", [shop]))[0].id;
});

it('NFR-09: the migration leaves existing records unchanged', async () => {
  const old = await openDatabase({ before: MIGRATION });
  const owner = await user(old, 'a');
  const id = await business(old, owner);
  const pay = async () => (await old.rpc(owner, 'checkout_delivery_sale', { p_business_id: id, p_lines: '[]', p_discount: 0, p_payment_method: 'cash', p_amount_received: 20000, p_delivery_fee: 5000, p_delivery: JSON.stringify({ ...to, contents: '1 dus' }) })).delivery_id;
  await pay();
  const ended = await pay();
  await old.rpc(owner, 'assign_delivery', { p_delivery_id: ended, p_version: 1, p_courier_id: owner });
  await old.rpc(owner, 'set_delivery_status', { p_delivery_id: ended, p_version: 2, p_status: 'on_the_way' });
  await old.rpc(owner, 'set_delivery_status', { p_delivery_id: ended, p_version: 3, p_status: 'delivered', p_received_by: 'Ani' });
  const everything = () => old.rows("select (select jsonb_agg(to_jsonb(s) order by s.id) from public.sales s) as sales, (select jsonb_agg(to_jsonb(l) order by l.id) from public.sale_items l) as lines, (select jsonb_agg(to_jsonb(o) - 'recipient_erased_at' order by o.id) from public.delivery_orders o) as deliveries, (select jsonb_agg(to_jsonb(e) order by e.id) from public.delivery_events e) as events, (select jsonb_agg(to_jsonb(b) - 'default_delivery_fee') from public.business_settings b) as settings");
  const before = await everything();
  await old.apply(MIGRATION);
  expect(await everything()).toEqual(before);
  await old.db.close();
}, 60000);

describe('the link for the customer', () => {
  it('FR-16, FR-17: shows only the shop and the number, then puts the point into the delivery', async () => {
    const id = await order();
    const token = await link(id);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const { delivery_number: number, version } = await row(id);
    expect(await read(token)).toEqual({ business_name: 'Toko', delivery_number: number });
    expect((await shown(id)).location_link).toMatchObject({ used_at: null, accuracy: null });
    expect(await submit(token)).toBe(true);
    expect(await row(id)).toMatchObject({ latitude: -6.1754, longitude: 106.8272, map_url: null, version: version + 1, address: to.address });
    expect((await shown(id)).location_link).toMatchObject({ used_at: expect.any(String), accuracy: 15 });
  });
  it('NFR-04: keeps only a hash of the token', async () => {
    const id = await order();
    const token = await link(id);
    expect(await d.rows("select encode(token_hash, 'hex') = encode(sha256(convert_to($1, 'UTF8')), 'hex') as same from public.delivery_location_links where delivery_id = $2", [token, id])).toEqual([{ same: true }]);
    expect(JSON.stringify([await links(id), await row(id), await shown(id, admin)])).not.toContain(token);
  });
  it('AT-15: accepts the first use only', async () => {
    const id = await order();
    const token = await link(id);
    expect(await submit(token)).toBe(true);
    expect(await submit(token, { p_latitude: 1 })).toBe(false);
    expect(await read(token)).toBeNull();
    expect((await row(id)).latitude).toBe(-6.1754);
  });
  it('AT-15: ends after 24 hours', async () => {
    const id = await order();
    const token = await link(id);
    expect(await d.rows("select expires_at - clock_timestamp() between interval '23 hours 59 minutes' and interval '24 hours' as day from public.delivery_location_links where delivery_id = $1", [id])).toEqual([{ day: true }]);
    await d.rows("update public.delivery_location_links set expires_at = clock_timestamp() - interval '1 second' where delivery_id = $1", [id]);
    expect(await read(token)).toBeNull();
    expect(await submit(token)).toBe(false);
    expect((await row(id)).latitude).toBeNull();
  });
  it('AT-15: ends for good when the goods leave', async () => {
    const id = await order();
    const token = await link(id);
    await send(id);
    expect(await submit(token)).toBe(false);
    await expect(link(id)).rejects.toThrow('sebelum kiriman berangkat');
    await status(id, 'failed', { p_reason: 'Alamat tidak ditemukan' });
    expect(await submit(token)).toBe(false);
    expect(await submit(await link(id))).toBe(true);
  });
  it('keeps the source of the point for the courier, and drops it when the delivery ends', async () => {
    const id = await order();
    await submit(await link(id), { p_accuracy: 900 });
    await send(id);
    expect((await shown(id, courier)).location_link).toMatchObject({ accuracy: 900 });
    await status(id, 'delivered', { p_received_by: 'Ani' });
    expect(await links(id)).toEqual([]);
  });
  it('replaces the previous link', async () => {
    const id = await order();
    const first = await link(id);
    const second = await link(id);
    expect(await submit(first)).toBe(false);
    expect(await submit(second)).toBe(true);
    const third = await link(id);
    expect((await links(id))[0]).toMatchObject({ used_at: null, accuracy: null });
    expect(await submit(third)).toBe(true);
  });
  it('is made by the admin or whoever made the delivery', async () => {
    const id = await order();
    await versioned(id, admin, 'assign_delivery', { p_courier_id: courier });
    await expect(link(id, courier)).rejects.toMatchObject({ code: '42501' });
    await expect(link(id, other)).rejects.toMatchObject({ code: '42501' });
    await expect(link(await order({ who: admin }))).rejects.toMatchObject({ code: '42501' });
    expect(await link(id, admin)).toBeTruthy();
    await expect(d.rpc(cashier, 'create_location_link', { p_delivery_id: id, p_version: 1 })).rejects.toThrow('Status sudah berubah');
    await expect(visit('create_location_link', { p_delivery_id: id, p_version: 2 })).rejects.toMatchObject({ code: '42501' });
  });
  it('refuses a point that is missing or impossible, and stays usable', async () => {
    const token = await link(await order());
    for (const values of [{ p_latitude: null }, { p_latitude: 91 }, { p_longitude: 181 }, { p_accuracy: null }, { p_accuracy: -1 }]) {
      await expect(submit(token, values), JSON.stringify(values)).rejects.toMatchObject({ code: '22023' });
    }
    expect(await submit(token)).toBe(true);
  });
  it('NFR-04: stops an address after 20 wrong tokens in an hour, and no other address', async () => {
    const token = await link(await order());
    const guesser = { 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '192.0.2.1' };
    for (let n = 0; n < 20; n += 1) expect(await read(n.toString(16).repeat(8), guesser)).toBeNull();
    expect(await read(token, guesser)).toBeNull();
    expect(await submit(token, {}, { ...guesser, 'x-forwarded-for': '192.0.2.2' })).toBe(false);
    expect(await read(token)).toMatchObject({ business_name: 'Toko' });
    await d.rows("update private.location_link_attempts set since = since - interval '1 hour'");
    expect(await read(token, guesser)).toMatchObject({ business_name: 'Toko' });
    await read('salah', guesser);
    expect(await d.rows('select failures from private.location_link_attempts')).toEqual([{ failures: 1 }]);
    expect(await submit(token, {}, guesser)).toBe(true);
  });
  it('opens nothing else without an account', async () => {
    await link(await order());
    for (const table of ['public.delivery_location_links', 'private.location_link_attempts', 'public.delivery_orders']) {
      for (const role of ['anon', 'authenticated']) {
        await d.db.exec(`set role ${role}`);
        await expect(d.rows(`select * from ${table}`), `${role} ${table}`).rejects.toMatchObject({ code: '42501' }).finally(() => d.db.exec('reset role'));
      }
    }
    const open = await d.rows("select p.proname as name from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ 'deliver|location|position|courier' and has_function_privilege('anon', p.oid, 'execute') order by 1");
    expect(open.map(entry => entry.name)).toEqual(['read_location_link', 'submit_customer_location']);
  });
});

describe('FR-09: a delivery for a paid sale', () => {
  const create = (sale, who = cashier, delivery = {}) => d.rpc(who, 'create_delivery_order', { p_sale_id: sale, p_delivery: JSON.stringify({ ...to, ...delivery }) });
  const find = (sale, who = cashier) => d.rpc(who, 'get_sale_delivery', { p_sale_id: sale });
  it('adds one active delivery and leaves the sale alone', async () => {
    const sale = await sell();
    const read = () => d.rows('select to_jsonb(s) as sale, (select jsonb_agg(to_jsonb(l)) from public.sale_items l where l.sale_id = s.id) as lines from public.sales s where s.id = $1', [sale]);
    const before = await read();
    expect(await find(sale)).toBeNull();
    const number = await create(sale, cashier, { contents: 'tidak dipakai' });
    expect(number).toMatch(/^DO-\d{6}-[0-9A-F]{6}$/);
    expect(await read()).toEqual(before);
    expect(await find(sale)).toEqual({ delivery_number: number, status: 'waiting', can_open: true });
    const [entry] = await d.rpc(cashier, 'list_deliveries', { p_business_id: shop });
    expect(entry).toMatchObject({ delivery_number: number, contents: null, recipient_name: 'Budi', items: [{ name: 'Setrika' }] });
    expect(await d.rows('select to_status from public.delivery_events where delivery_id = $1', [entry.id])).toEqual([{ to_status: 'waiting' }]);
    await expect(create(sale)).rejects.toThrow('sudah punya pengiriman');
    await status(entry.id, 'cancelled', { p_reason: 'Salah alamat' });
    expect(await find(sale)).toBeNull();
    expect(await create(sale)).toBeTruthy();
  });
  it('asks for the contents when the sale holds only a delivery fee', async () => {
    const id = await order({ lines: [], delivery: { contents: '1 dus' } });
    await status(id, 'cancelled', { p_reason: 'Salah alamat' });
    const { sale_id: sale } = await row(id);
    await expect(create(sale)).rejects.toThrow('Isi kiriman');
    expect(await create(sale, cashier, { contents: '1 dus' })).toBeTruthy();
  });
  it('refuses a cancelled sale, a wrong form, and sales of others', async () => {
    const sale = await sell();
    const theirs = await sell(admin);
    for (const call of [() => create(theirs), () => find(theirs), () => create(sale, courier), () => find(sale, courier), () => create(sale, other), () => create('00000000-0000-4000-8000-000000000000')]) {
      await expect(call(), call.toString()).rejects.toMatchObject({ code: '42501' });
    }
    await expect(create(sale, cashier, { address: '' })).rejects.toThrow('Alamat tujuan');
    expect(await create(sale, admin)).toBeTruthy();
    expect(await find(sale)).toMatchObject({ can_open: false });
    expect(await find(sale, admin)).toMatchObject({ can_open: true });
    await d.rpc(admin, 'cancel_sale', { p_sale_id: theirs, p_reason: 'Salah' });
    await expect(create(theirs, admin)).rejects.toThrow('sudah dibatalkan');
  });
});

describe('NFR-05: erasing the recipient', () => {
  const erase = (id, who = admin) => versioned(id, who, 'erase_delivery_recipient');
  it('removes who and where, and keeps the sale, the contents, and the history', async () => {
    const id = await order();
    await finish(id);
    const { sale_id: sale } = await row(id);
    const rest = () => d.rows('select to_jsonb(s) as sale, (select jsonb_agg(to_jsonb(e) order by e.created_at) from public.delivery_events e where e.delivery_id = $2) as events from public.sales s where s.id = $1', [sale, id]);
    const before = await rest();
    await erase(id);
    const after = await row(id);
    expect(after).toMatchObject({
      recipient_name: null, recipient_phone: null, address: null, landmark: null, note: null, latitude: null, longitude: null, map_url: null,
      received_by: null, delivered_latitude: null, delivered_longitude: null, recipient_erased_at: expect.any(Date), status: 'delivered', courier_id: courier
    });
    expect(await rest()).toEqual(before);
    expect(JSON.stringify(after)).not.toMatch(/Budi|Ani|0812|Contoh|Pagar/);
    const [{ day }] = await d.rows("select (clock_timestamp() at time zone 'Asia/Jakarta')::date::text as day");
    expect(await shown(id, admin, { p_from: day, p_to: day })).toMatchObject({ items: [{ name: 'Setrika' }], recipient_name: null });
    await erase(id);
    expect((await row(id)).recipient_erased_at).toEqual(after.recipient_erased_at);
  });
  it('is only for an admin, and only after the end', async () => {
    const id = await order();
    await expect(erase(id)).rejects.toThrow('setelah pengiriman berakhir');
    await status(id, 'cancelled', { p_reason: 'Batal' });
    await expect(erase(id, cashier)).rejects.toMatchObject({ code: '42501' });
    await expect(erase(id, other)).rejects.toMatchObject({ code: '42501' });
    await erase(id);
    expect((await row(id)).recipient_name).toBeNull();
  });
  it('still requires a recipient on every other delivery', async () => {
    const id = await order();
    await expect(d.rows('update public.delivery_orders set address = null where id = $1', [id])).rejects.toMatchObject({ code: '23514' });
    await send(id);
    await expect(d.rows("update public.delivery_orders set status = 'delivered' where id = $1", [id])).rejects.toMatchObject({ code: '23514' });
  });
});

it('FR-08: the default fee is optional, and only an admin sets it', async () => {
  const set = (who, fee) => d.as(who, 'update public.business_settings set default_delivery_fee = $1 where business_id = $2 returning default_delivery_fee::float as fee', [fee, shop]);
  expect(await set(admin, 12000)).toEqual([{ fee: 12000 }]);
  expect(await set(cashier, 1)).toEqual([]);
  expect(await set(admin, null)).toEqual([{ fee: null }]);
  await expect(set(admin, -1)).rejects.toMatchObject({ code: '23514' });
});
