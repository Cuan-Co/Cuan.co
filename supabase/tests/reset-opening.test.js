import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { openDatabase } from './database.js';

const RESET = readFileSync(new URL('../deploy/4-kosongkan-saldo-awal.sql', import.meta.url), 'utf8');

it('clears a trial opening balance, keeps the shop data, and refuses once there are entries', async () => {
  const d = await openDatabase();
  await d.db.exec('create schema cadangan_laporan');
  const [{ id: admin }] = await d.rows("insert into auth.users (email) values ('a@example.test') returning id");
  const [{ id: shop }] = await d.rows("insert into public.businesses (owner_id, name) values ($1, 'Toko') returning id", [admin]);
  const [{ id: item }] = await d.as(admin, "insert into public.catalog_items (business_id, code, name, item_type, price, unit_cost, tracks_stock) values ($1, 'A', 'Teh', 'product', 5000, 3000, true) returning id", [shop]);
  const buy = () => d.rpc(admin, 'record_stock_purchase', { p_business_id: shop, p_item_id: item, p_quantity: 3, p_total_cost: 10000, p_payment_method: 'cash' });
  const activate = cash => d.rpc(admin, 'activate_financial_report', {
    p_business_id: shop, p_cash: cash, p_bank: 0, p_receivable: 0, p_payable: 0, p_loan: 0, p_tax_payable: 0,
    p_assets: JSON.stringify([{ name: 'Rak', kind: 'group_1', value: 480000, months: 48 }])
  });
  const [{ day }] = await d.rows("select (clock_timestamp() at time zone 'Asia/Jakarta')::date::text as day");
  const kept = () => d.rows('select (select count(*)::int from public.stock_purchases) as purchases, (select count(*)::int from public.stock_movements) as movements, stock_qty::float as stock, unit_cost::float as cost from public.catalog_items');

  await expect(d.db.exec(RESET)).rejects.toThrow('tepat satu');
  await d.db.exec('rollback');
  await buy();
  await activate(1);
  await buy();
  const before = await kept();
  await d.db.exec(RESET);
  expect(await kept()).toEqual(before);
  expect(await d.rows('select (select count(*)::int from public.financial_openings) as openings, (select count(*)::int from public.fixed_assets) as assets, (select count(*)::int from public.inventory_value_changes) as changes')).toEqual([{ openings: 0, assets: 0, changes: 0 }]);
  expect(await d.rows("select isi ->> 'cash' as cash from cadangan_laporan.saldo_awal_lama where tabel = 'financial_openings'")).toEqual([{ cash: '1' }]);

  await activate(70000);
  const report = await d.rpc(admin, 'get_financial_report', { p_business_id: shop, p_from: day, p_to: day });
  expect(report.checks).toMatchObject({ difference: 0, changed_accounts: [] });
  expect(Math.abs(report.checks.inventory_difference)).toBeLessThanOrEqual(report.checks.inventory_tolerance);
  expect(report.accounts.find(row => row.key === 'cash').closing).toBe(70000);

  await d.rpc(admin, 'record_financial_entry', { p_business_id: shop, p_kind: 'capital_in', p_entry_date: day, p_amount: 5000, p_account: 'cash', p_description: 'Modal' });
  await expect(d.db.exec(RESET)).rejects.toThrow('Dana & Utang');
  await d.db.exec('rollback');
  expect(await d.rows('select cash::int from public.financial_openings')).toEqual([{ cash: 70000 }]);
  await d.db.close();
}, 60000);
