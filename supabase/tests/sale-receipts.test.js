import { afterAll, beforeAll, expect, it } from 'vitest';
import { openDatabase } from './database.js';

let d;
let admin;
let cashier;
let colleague;
let courier;
let other;
let shop;
let item;

const user = async name => (await d.rows('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [`${name}@example.test`, { full_name: name }]))[0].id;
const business = async owner => (await d.rows('insert into public.businesses (owner_id, name) values ($1, $2) returning id', [owner, 'Toko']))[0].id;
const sell = async who => {
  const { sale_id: id, sale_number: number } = await d.rpc(who, 'checkout_sale', { p_business_id: shop, p_lines: JSON.stringify([{ item_id: item, quantity: 1 }]), p_amount_received: 25000 });
  return { id, number, path: `${shop}/${id}/struk-${number}.pdf` };
};
// The Storage API runs these statements as the signed-in user. An upload with upsert replaces the row of the same name.
const upload = (who, name, bucket = 'sale-receipts') => d.as(who, 'insert into storage.objects (bucket_id, name) values ($1, $2) on conflict (bucket_id, name) do update set updated_at = now() returning name', [bucket, name]);
const read = (who, name) => d.as(who, "select name from storage.objects where bucket_id = 'sale-receipts' and name = $1", [name]);
const remove = (who, name) => d.as(who, "delete from storage.objects where bucket_id = 'sale-receipts' and name = $1 returning name", [name]);
const expired = async who => (await d.as(who, 'select * from public.list_expired_receipts() as name')).map(row => row.name);
const age = (name, days) => d.rows("update storage.objects set updated_at = now() - $2 * interval '1 day' where name = $1", [name, days]);
const REFUSED = /row-level security/;

beforeAll(async () => {
  d = await openDatabase();
  [admin, cashier, colleague, courier, other] = [await user('admin'), await user('kasir'), await user('rekan'), await user('kurir'), await user('lain')];
  shop = await business(admin);
  await business(other);
  for (const [person, role] of [[cashier, 'cashier'], [colleague, 'cashier'], [courier, 'courier']]) {
    await d.rows('insert into public.business_members (business_id, user_id, role) values ($1, $2, $3)', [shop, person, role]);
  }
  item = (await d.as(admin, "insert into public.catalog_items (business_id, code, name, item_type, price) values ($1, 'A', 'Setrika', 'service', 25000) returning id", [shop]))[0].id;
}, 60000);
afterAll(() => d.db.close());

it('keeps the bucket private, for PDF files up to 1 MB', async () => {
  expect(await d.rows("select public, file_size_limit::int, allowed_mime_types from storage.buckets where id = 'sale-receipts'")).toEqual([{ public: false, file_size_limit: 1048576, allowed_mime_types: ['application/pdf'] }]);
});

it('FR-11: a cashier stores, replaces, and reads the receipt of their own sale', async () => {
  const { path } = await sell(cashier);
  await upload(cashier, path);
  await age(path, 20);
  await upload(cashier, path);
  expect(await d.rows('select updated_at > now() - interval \'1 minute\' as fresh from storage.objects where name = $1', [path])).toEqual([{ fresh: true }]);
  expect(await read(cashier, path)).toHaveLength(1);
});

it('an admin handles the receipt of any sale of the business', async () => {
  const { path } = await sell(cashier);
  await upload(admin, path);
  await upload(cashier, path);
  expect(await remove(admin, path)).toHaveLength(1);
});

it('AT-11: refuses a colleague, a courier, and another business', async () => {
  const { path } = await sell(cashier);
  for (const person of [colleague, courier, other]) await expect(upload(person, path)).rejects.toThrow(REFUSED);
  expect(await d.rows('select 1 from storage.objects where name = $1', [path])).toHaveLength(0);
  await upload(cashier, path);
  for (const person of [colleague, courier, other]) {
    await expect(upload(person, path)).rejects.toThrow(REFUSED);
    expect(await read(person, path)).toHaveLength(0);
    expect(await remove(person, path)).toHaveLength(0);
  }
});

it('AT-11: refuses any name but the one that belongs to the sale', async () => {
  const mine = await sell(cashier);
  const theirs = await sell(colleague);
  const names = [
    `${shop}/${mine.id}/struk-${theirs.number}.pdf`, `${shop}/${mine.id}/lain.pdf`, `${shop}/${mine.id}/struk-${mine.number}.pdf/x`,
    `${crypto.randomUUID()}/${mine.id}/struk-${mine.number}.pdf`, `${shop}/bukan-id/struk-${mine.number}.pdf`, 'struk.pdf', ''
  ];
  for (const name of names) await expect(upload(cashier, name)).rejects.toThrow(REFUSED);
  await expect(upload(cashier, mine.path, 'catalog-item-images')).rejects.toThrow(REFUSED);
});

it('AT-12: lists only expired files, each person their own and an admin all', async () => {
  const [old, fresh, theirs] = [await sell(cashier), await sell(cashier), await sell(colleague)];
  await upload(cashier, old.path);
  await upload(cashier, fresh.path);
  await upload(colleague, theirs.path);
  await age(old.path, 31);
  await age(fresh.path, 29);
  await age(theirs.path, 40);
  expect(await expired(cashier)).toEqual([old.path]);
  expect(await expired(admin)).toEqual([theirs.path, old.path]);
  expect(await expired(other)).toEqual([]);
});

it('NFR-03: without an account there is nothing to list or open', async () => {
  const { path } = await sell(cashier);
  await upload(cashier, path);
  await d.db.exec("select set_config('request.jwt.sub', '', false); set role anon");
  try {
    expect(await d.rows('select name from storage.objects')).toEqual([]);
    await expect(d.rows('select public.list_expired_receipts()')).rejects.toThrow(/permission denied/);
  } finally { await d.db.exec('reset role'); }
});
