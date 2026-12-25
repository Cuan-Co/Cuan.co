import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { financialDocument } from '../../src/report/document.js';
import { buildExcel } from '../../src/report/excel.js';
import { buildPdf } from '../../src/report/pdf.js';
import { openDatabase } from './database.js';

let d;
let admin;
let cashier;
let other;
let shop;
let months;

const one = async (sql, params) => (await d.rows(sql, params))[0];
const user = async name => (await one('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [`${name}@example.test`, { full_name: name }])).id;
let serial = 0;
const addItem = async (values = {}) => {
  const row = { code: `B${++serial}`, name: 'Teh', item_type: 'product', price: 20000, unit_cost: 10000, tracks_stock: true, ...values };
  const keys = Object.keys(row);
  return (await d.as(admin, `insert into public.catalog_items (business_id, ${keys}) values ($1, ${keys.map((_key, index) => `$${index + 2}`)}) returning id`, [shop, ...Object.values(row)]))[0].id;
};
const stock = (item, quantity, reason) => d.rpc(admin, 'adjust_stock', { p_business_id: shop, p_item_id: item, p_new_quantity: quantity, ...(reason && { p_reason: reason }) });
const buy = (item, quantity, total, method = 'cash') => d.rpc(admin, 'record_stock_purchase', { p_business_id: shop, p_item_id: item, p_quantity: quantity, p_total_cost: total, p_payment_method: method });
const cancelPurchase = id => d.rpc(admin, 'cancel_stock_purchase', { p_purchase_id: id, p_reason: 'Salah' });
const sell = async (item, quantity, { discount = 0, method = 'cash' } = {}) => (await d.rpc(admin, 'checkout_sale', { p_business_id: shop, p_lines: JSON.stringify([{ item_id: item, quantity }]), p_discount: discount, p_payment_method: method, p_amount_received: 9999999 })).sale_id;
const cancelSale = id => d.rpc(admin, 'cancel_sale', { p_sale_id: id, p_reason: 'Salah' });
const activate = (values = {}) => d.rpc(admin, 'activate_financial_report', { p_business_id: shop, p_cash: 0, p_bank: 0, p_receivable: 0, p_payable: 0, p_loan: 0, p_tax_payable: 0, ...values });
const entry = async (kind, amount, values = {}) => (await d.rpc(admin, 'record_financial_entry', { p_business_id: shop, p_kind: kind, p_entry_date: months.today, p_amount: amount, p_account: 'cash', p_description: 'Catatan', ...values })).entry_id;
const cancelEntry = id => d.rpc(admin, 'cancel_financial_entry', { p_entry_id: id, p_reason: 'Salah' });
const spend = (amount, { category = 'Listrik', method = 'cash', day = months.today } = {}) => d.as(admin, `insert into public.expenses (business_id, created_by, category, description, amount, payment_method, spent_at) values ($1, $2, $3, 'Biaya', $4, $5, ($6::date + time '12:00') at time zone 'Asia/Jakarta')`, [shop, admin, category, amount, method, day]);
const settings = columns => d.rows(`update public.business_settings set ${columns} where business_id = $1`, [shop]);
const lock = through => d.rpc(admin, 'lock_period', { p_business_id: shop, p_through: through });
const unlock = () => d.rpc(admin, 'unlock_period', { p_business_id: shop, p_reason: 'Ada koreksi' });

const report = async (from, to, who = admin) => {
  const value = await d.rpc(who, 'get_financial_report', { p_business_id: shop, p_from: from, p_to: to });
  return { ...value, closing: Object.fromEntries(value.accounts.map(row => [row.key, row.closing])) };
};
const jan = () => report(months.jan, months.janEnd);
const feb = () => report(months.feb, months.febEnd);

/** Moves everything dated today to another day. The clock cannot be changed, so history is made this way. */
const TIMES = {
  sales: ['created_at', 'cancelled_at'], stock_movements: ['created_at'], expenses: ['created_at', 'spent_at'],
  stock_purchases: ['created_at', 'cancelled_at'], inventory_value_changes: ['created_at'],
  financial_entries: ['created_at', 'cancelled_at'], financial_openings: ['activated_at']
};
const DATES = { sales: ['returned_on'], financial_entries: ['entry_date', 'reversed_on'], fixed_assets: ['start_date'] };
const moveToday = async day => {
  for (const [table, columns] of Object.entries(TIMES)) for (const column of columns) {
    await d.rows(`update public.${table} set ${column} = ${column} - ($2::date - $3::date) * interval '1 day' where business_id = $1 and (${column} at time zone 'Asia/Jakarta')::date = $2::date`, [shop, months.today, day]);
  }
  for (const [table, columns] of Object.entries(DATES)) for (const column of columns) {
    await d.rows(`update public.${table} set ${column} = $3::date where business_id = $1 and ${column} = $2::date`, [shop, months.today, day]);
  }
};
const expectSound = async (from, to) => {
  const value = await report(from, to);
  const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);
  expect(value.checks.difference).toBe(0);
  expect(Math.abs(value.checks.inventory_difference)).toBeLessThanOrEqual(value.checks.inventory_tolerance);
  // AT-23: the journal adds up to zero and to the movements in the trial balance.
  expect(sum(value.journal, line => line[4])).toBe(0);
  for (const row of value.accounts) expect(sum(value.journal.filter(line => line[3] === row.key), line => line[4]), row.key).toBe(row.debit - row.credit);
  expect(sum(value.accounts, row => row.opening)).toBe(0);
  const cash = row => ['cash', 'bank'].includes(row.key);
  expect(sum(Object.values(value.cash_flow), amount => amount)).toBe(sum(value.accounts.filter(cash), row => row.closing - row.opening));
  return value;
};

/** The January example in section 6.2 of the SRS. Returns the QRIS sale. */
const january = async () => {
  await settings("tax_percent = 10, tax_kind = 'ppn'");
  await settings("qris_image_path = business_id || '/qris/x.png'");
  const item = await addItem();
  await stock(item, 20);
  await activate({ p_cash: 1000000, p_bank: 2000000 });
  await buy(item, 10, 130000);
  await sell(item, 12, { discount: 10000 });
  const qris = await sell(item, 4, { method: 'qris' });
  await cancelSale(await sell(item, 1));
  await spend(40000);
  await stock(item, 13, 'damaged');
  await entry('owner_draw', 100000);
  await entry('buy_asset', 480000, { p_account: 'non_cash', p_description: 'Rak kayu', p_asset: { kind: 'group_1', months: 48 } });
  await moveToday(months.jan);
  return { item, qris };
};
const JANUARY = {
  cash: 983000, bank: 1608000, receivable: 0, inventory: 143000, fixed_assets: 480000, accumulated_depreciation: -10000,
  payable: 0, tax_payable: -31000, loan: 0, opening_capital: -3200000, owner_draw: 100000, retained_earnings: 0,
  sales: -320000, discount: 10000, returns: 0, cost_of_sales: 176000, expenses: 40000, depreciation: 10000, inventory_difference: 11000
};

beforeAll(async () => {
  d = await openDatabase();
  admin = await user('Ayu'); cashier = await user('kasir'); other = await user('lain');
  // "January" and "February" are the two months before this one.
  months = await one(`select today::text, (m - interval '2 months')::date::text as jan, (m - interval '1 month 1 day')::date::text as "janEnd",
    (m - interval '1 month')::date::text as feb, (m - interval '1 day')::date::text as "febEnd", m::date::text as now,
    (m + interval '1 month - 1 day')::date::text as "nowEnd", (m - interval '2 months 1 day')::date::text as before
    from (select (clock_timestamp() at time zone 'Asia/Jakarta')::date as today, date_trunc('month', clock_timestamp() at time zone 'Asia/Jakarta') as m) t`);
}, 60000);
afterAll(() => d.db.close());
beforeEach(async () => {
  shop = (await one("insert into public.businesses (owner_id, name) values ($1, 'Toko') returning id", [admin])).id;
  await d.rows("insert into public.business_members (business_id, user_id, role) values ($1, $2, 'cashier')", [shop, cashier]);
});

describe('SRS example', () => {
  it('AT-01: January', async () => {
    await january();
    const value = await expectSound(months.jan, months.janEnd);
    expect(value.closing).toMatchObject(JANUARY);
    expect(value).toMatchObject({ assets_total: 3204000, claims_total: 3204000, net_profit: 73000, final: false, generated_by: 'Ayu' });
    expect(value.expense_categories).toEqual([{ name: 'Listrik', amount: 40000 }]);
    expect(value.cash_flow).toEqual({ customers: 341000, stock_purchases: -130000, expenses: -40000, buy_asset: -480000, owner_draw: -100000 });
    expect(value.accounts.filter(row => ['cash', 'bank'].includes(row.key)).map(row => row.opening)).toEqual([1000000, 2000000]);
    expect(value.assets).toMatchObject([{ name: 'Rak kayu', cost: 480000, depreciation: 10000 }]);
    expect(value.sales).toHaveLength(2);
  });

  it('AT-18: February, after a cancellation in locked January', async () => {
    const { qris } = await january();
    await lock(months.janEnd);
    await cancelSale(qris);
    await moveToday(months.feb);
    const february = await expectSound(months.feb, months.febEnd);
    expect(february.closing).toMatchObject({
      cash: 983000, bank: 1520000, inventory: 187000, fixed_assets: 480000, accumulated_depreciation: -20000,
      tax_payable: -23000, opening_capital: -3200000, owner_draw: 100000, retained_earnings: -73000,
      returns: 80000, cost_of_sales: -44000, depreciation: 10000
    });
    expect(february).toMatchObject({ assets_total: 3150000, claims_total: 3150000, net_profit: -46000 });
    expect(february.returns).toMatchObject([{ total: 88000, sold_on: months.jan }]);
    expect(february.cash_flow).toEqual({ returns: -88000 });
    const locked = await jan();
    expect(locked.closing).toMatchObject(JANUARY);
    expect(locked).toMatchObject({ final: true, checks: { changed_accounts: [] } });
  });
});

describe('statements', () => {
  it('AT-02: stay balanced after every kind of event', async () => {
    const item = await addItem();
    const service = await addItem({ item_type: 'service', tracks_stock: false, unit_cost: 5000 });
    await stock(item, 20);
    const early = await sell(item, 1);
    await settings("tax_percent = 11, tax_kind = 'ppn'");
    await activate({ p_cash: 500, p_bank: 600, p_receivable: 700, p_payable: 800, p_loan: 900, p_tax_payable: 50, p_assets: JSON.stringify([{ name: 'Motor', kind: 'group_1', value: 1000, months: 7 }]) });
    let sale; let purchase; let record;
    const events = [
      async () => { sale = await sell(item, 3, { discount: 777 }); },
      () => sell(service, 1.5, { method: 'non_cash' }),
      async () => { purchase = (await buy(item, 7, 33333, 'payable')).purchase_id; },
      () => cancelSale(sale), () => cancelSale(early),
      () => spend(1234, { method: 'non_cash' }),
      () => stock(item, 20, 'miscount'), () => stock(item, 25, 'owner_capital'),
      () => d.as(admin, 'update public.catalog_items set unit_cost = 9876.54 where id = $1', [item]),
      () => cancelPurchase(purchase),
      () => entry('capital_in', 11), () => entry('owner_draw', 12), () => entry('transfer', 13), () => entry('transfer', 14, { p_account: 'non_cash' }),
      () => entry('pay_payable', 15, { p_purpose: 'stock' }), () => entry('pay_payable', 16, { p_purpose: 'asset' }),
      () => entry('receive_receivable', 17), () => entry('loan_in', 18), () => entry('loan_repay', 19), () => entry('pay_tax', 20),
      async () => { record = await entry('buy_asset', 100, { p_account: 'payable', p_asset: { kind: 'land', months: 0 } }); },
      () => entry('cash_over', 21), () => entry('cash_short', 22), () => cancelEntry(record)
    ];
    for (const event of events) { await event(); await expectSound(months.today, months.today); }
    const { cash_flow: flow, closing } = await report(months.today, months.today);
    expect(flow).toMatchObject({ pay_stock_debt: -15, pay_asset_debt: -16, receive_receivable: 17 });
    expect(flow).not.toHaveProperty('transfer');
    expect(closing).toMatchObject({ payable: -(800 - 31), loan: -(900 - 1), receivable: 683, other_income: -21, cash_difference: 22 });
  });

  it('AT-03 and AT-04: carry balances forward, and drop a sale cancelled before the lock', async () => {
    const { qris } = await january();
    const february = await expectSound(months.feb, months.febEnd);
    expect(february.accounts.find(row => row.key === 'cash').opening).toBe(983000);
    expect(february.closing.retained_earnings).toBe(-73000);
    expect(february.net_profit).toBe(-10000);
    await cancelSale(qris);
    const value = await expectSound(months.jan, months.janEnd);
    expect(value.closing).toMatchObject({ sales: -240000, bank: 1520000, tax_payable: -23000 });
    expect(value.sales).toHaveLength(1);
  });

  it('AT-05: records a refund for a sale from before the opening balance', async () => {
    const item = await addItem();
    await stock(item, 5);
    await settings("tax_percent = 10, tax_kind = 'ppn'");
    const sale = await sell(item, 1);
    await activate({ p_cash: 100000 });
    await cancelSale(sale);
    expect((await expectSound(months.today, months.today)).closing).toMatchObject({ cash: 78000, inventory: 50000, tax_payable: 2000, prior_correction: 10000, sales: 0, returns: 0 });
  });

  it('AT-07 and AT-08: moves value with a new cost, and leaves service costs to Biaya', async () => {
    const item = await addItem();
    const service = await addItem({ item_type: 'service', tracks_stock: false, unit_cost: 5000 });
    await stock(item, 4);
    await activate();
    await d.as(admin, 'update public.catalog_items set unit_cost = 12000 where id = $1', [item]);
    await sell(service, 1);
    await spend(5000, { category: 'Upah' });
    const value = await expectSound(months.today, months.today);
    expect(value.closing).toMatchObject({ inventory: 48000, inventory_difference: -8000, cost_of_sales: 0, expenses: 5000 });
    expect(value).toMatchObject({ net_profit: 23000, estimate: { profit: 10000, unstocked_cost: 5000, before_start: 0 } });
  });

  it('AT-11: puts sales around midnight in their own month', async () => {
    const item = await addItem();
    await stock(item, 5);
    await activate();
    const late = await sell(item, 1);
    const early = await sell(item, 2);
    await moveToday(months.jan);
    await d.rows("update public.sales set created_at = ($2::date + time '23:59') at time zone 'Asia/Jakarta' where id = $1", [late, months.janEnd]);
    await d.rows("update public.sales set created_at = ($2::date + time '00:01') at time zone 'Asia/Jakarta' where id = $1", [early, months.feb]);
    expect((await jan()).closing.sales).toBe(-20000);
    expect((await feb()).closing.sales).toBe(-40000);
  });

  it('AT-13: reports a difference instead of hiding it', async () => {
    const item = await addItem();
    await stock(item, 5);
    await activate();
    const sale = await sell(item, 1);
    await moveToday(months.jan);
    await d.rows('update public.sales set total = total + 7 where id = $1', [sale]);
    expect((await jan()).checks.difference).toBe(7);
    await expect(lock(months.janEnd)).rejects.toThrow('Neraca tidak seimbang');
  });

  it('AT-24 and AT-25: lists turnover per month, with sales before the opening and tax by type', async () => {
    const item = await addItem();
    await stock(item, 9);
    await sell(item, 1);
    await activate();
    await settings("tax_percent = 10, tax_kind = 'ppn'");
    await sell(item, 1, { discount: 5000 });
    await settings("tax_kind = 'pbjt'");
    await sell(item, 2);
    const value = await expectSound(months.today, months.today);
    expect(value.months.at(-1)).toMatchObject({ month: months.today.slice(0, 7), gross: 80000, discount: 5000, returns: 0, ppn: 1500, pbjt: 4000, before_start: 20000 });
    expect(value.months).toHaveLength(Number(months.today.slice(5, 7)));
    expect(value.closing.sales).toBe(-60000);
    // The step from the estimate on the Reports page to the net profit.
    expect(value.estimate.profit - value.estimate.before_start).toBe(value.net_profit);
  });

  it('spreads depreciation without losing a rupiah', async () => {
    await activate({ p_assets: JSON.stringify([{ name: 'Kipas', kind: 'group_2', value: 1000, months: 2 }, { name: 'Timbangan', kind: 'group_1', value: 101, months: 2 }]) });
    await moveToday(months.jan);
    expect((await jan()).closing).toMatchObject({ depreciation: 550, fixed_assets: 1101 });
    expect((await feb()).closing).toMatchObject({ depreciation: 551, accumulated_depreciation: -1101 });
  });

  it('gives the cash section of the Reports page the same balance', async () => {
    await january();
    const cash = await d.rpc(admin, 'get_cash_summary', { p_business_id: shop, p_from: months.jan, p_to: months.janEnd });
    expect(cash).toEqual({ opening: 1000000, received: 253000, spent: 270000 });
  });

  it('FR-32: works for a period without transactions', async () => {
    await activate({ p_cash: 5 });
    expect(await expectSound(months.today, months.today)).toMatchObject({ assets_total: 5, net_profit: 0, journal: [], sales: [] });
  });

  it('refuses periods that cannot be reported', async () => {
    await expect(report(months.today, months.today)).rejects.toMatchObject({ code: 'P0002' });
    await activate();
    await moveToday(months.jan);
    await expect(report(months.before, months.janEnd)).rejects.toThrow('Laporan keuangan dimulai dari 1 ');
    await expect(report(months.feb, months.jan)).rejects.toMatchObject({ code: '22023' });
    await expect(d.rpc(admin, 'get_financial_report', { p_business_id: shop, p_from: months.jan, p_to: '2999-01-01' })).rejects.toMatchObject({ code: '22023' });
  });
});

describe('files', () => {
  const lineOf = (doc, id) => doc.statements.flatMap(item => item.rows).find(row => row.id === id);
  /** With REPORT_FILES set to a folder, the files are kept there to look at. */
  const keep = (name, bytes) => { if (process.env.REPORT_FILES) writeFileSync(`${process.env.REPORT_FILES}/${name}`, Buffer.from(bytes)); };

  it('AT-01: show the January example, also when the document has a loss and a return', async () => {
    await d.rows("update public.businesses set name = 'Toko Teh & <Kopi> 茶' where id = $1", [shop]);
    const { qris } = await january();
    const doc = financialDocument(await jan());
    expect([lineOf(doc, 'net'), lineOf(doc, 'gross'), lineOf(doc, 'profit'), lineOf(doc, 'assets'), lineOf(doc, 'claims'), lineOf(doc, 'closing')].map(row => row.value))
      .toEqual([310000, 134000, 73000, 3204000, 3204000, 2591000]);
    const steps = doc.notes.find(note => note.rows?.at(-1).total).rows;
    expect(steps.slice(0, -1).reduce((total, row) => total + row.value, 0)).toBe(73000);
    keep('januari.xlsx', buildExcel(doc));
    keep('januari.pdf', buildPdf(doc));

    await lock(months.janEnd);
    await cancelSale(qris);
    await moveToday(months.feb);
    const next = financialDocument(await feb());
    expect(lineOf(next, 'profit')).toMatchObject({ label: 'Rugi bersih', value: -46000 });
    keep('februari.xlsx', buildExcel(next));
    keep('februari.pdf', buildPdf(next));
  });

  it('AT-12 and AT-16: text that looks like a formula stays text, and totals are formulas', async () => {
    await activate({ p_cash: 100 });
    await d.as(admin, "insert into public.expenses (business_id, created_by, category, description, amount, payment_method) values ($1, $2, '=1+1', '=HYPERLINK(\"x\")', 40, 'cash')", [shop, admin]);
    const files = unzipSync(buildExcel(financialDocument(await report(months.today, months.today))));
    const sheets = Object.keys(files).filter(name => name.includes('worksheets/')).map(name => strFromU8(files[name]));
    expect(sheets).toHaveLength(10);
    const formulas = sheets.join('').match(/<f>.*?<\/f>/g);
    expect(formulas.every(text => /^<f>(SUM\([A-Z]+\d+:[A-Z]+\d+\)|[A-Z]+\d+([+-][A-Z]+\d+)*)<\/f>$/.test(text))).toBe(true);
    expect(sheets.join('')).toContain('<t xml:space="preserve">=1+1</t>');
  });
});

describe('period lock', () => {
  it('AT-19: refuses expenses and entries inside it, and corrections of the opening', async () => {
    await january();
    await lock(months.janEnd);
    await expect(spend(5, { day: months.janEnd })).rejects.toThrow('Periode ini sudah dikunci. Pilih tanggal setelah');
    await expect(entry('capital_in', 5, { p_entry_date: months.janEnd })).rejects.toThrow('Periode ini sudah dikunci.');
    await expect(d.rpc(admin, 'update_financial_opening', { p_business_id: shop, p_cash: 1, p_bank: 0, p_receivable: 0, p_payable: 0, p_loan: 0, p_tax_payable: 0 })).rejects.toThrow('Buka kuncinya dulu di Laporan.');
    await spend(5, { day: months.feb });
    await entry('capital_in', 5, { p_entry_date: months.feb });
  });

  it('AT-20: takes only whole months that have ended, from the opening on, each once', async () => {
    await expect(lock(months.janEnd)).rejects.toMatchObject({ code: 'P0002' });
    await activate();
    await moveToday(months.feb);
    for (const day of [months.nowEnd, months.janEnd, months.feb]) await expect(lock(day)).rejects.toMatchObject({ code: '22023' });
    await lock(months.febEnd);
    await expect(lock(months.febEnd)).rejects.toMatchObject({ code: '22023' });
  });

  it('AT-21: opens again with a reason, and then a cancelled sale leaves its own month', async () => {
    const { qris } = await january();
    await lock(months.janEnd);
    await expect(d.rpc(admin, 'unlock_period', { p_business_id: shop, p_reason: ' ' })).rejects.toMatchObject({ code: '22023' });
    await unlock();
    await expect(unlock()).rejects.toMatchObject({ code: 'P0002' });
    await cancelSale(qris);
    const value = await expectSound(months.jan, months.janEnd);
    expect(value.final).toBe(false);
    expect(value.closing).toMatchObject({ sales: -240000, returns: 0 });
    expect(await one('select unlock_reason, unlocked_by, locked_by from public.period_locks where business_id = $1', [shop])).toEqual({ unlock_reason: 'Ada koreksi', unlocked_by: admin, locked_by: admin });
  });

  it('AT-13: keeps a return on its date after the lock is opened', async () => {
    const { qris } = await january();
    await lock(months.janEnd);
    await cancelSale(qris);
    await unlock();
    expect((await jan()).closing).toMatchObject(JANUARY);
  });

  it('AT-22: names the accounts that no longer match', async () => {
    const { qris } = await january();
    await lock(months.janEnd);
    await d.rows('update public.sales set subtotal = subtotal + 100, total = total + 100 where id = $1', [qris]);
    const { checks } = await jan();
    expect(checks.difference).toBe(0);
    expect(checks.changed_accounts).toEqual([
      { code: '1102', name: 'Bank dan QRIS', saved: 1608000, current: 1608100 },
      { code: '4101', name: 'Penjualan', saved: -320000, current: -320100 }
    ]);
  });

  it('AR-14: reverses an entry from a locked month, with its depreciation', async () => {
    await activate({ p_cash: 5000 });
    const shelf = await entry('buy_asset', 4800, { p_asset: { kind: 'group_1', months: 48 } });
    await moveToday(months.jan);
    await lock(months.janEnd);
    await cancelEntry(shelf);
    const reversed = (await one('select reversed_on::text as day from public.financial_entries where id = $1', [shelf])).day;
    expect(reversed).toBe(months.today);
    await moveToday(months.feb);
    expect((await jan()).closing).toMatchObject({ cash: 200, fixed_assets: 4800, accumulated_depreciation: -100, depreciation: 100 });
    const value = await expectSound(months.feb, months.febEnd);
    expect(value.closing).toMatchObject({ cash: 5000, fixed_assets: 0, accumulated_depreciation: 0, depreciation: -100 });
    expect(value.assets).toEqual([]);
    expect(value.entries).toMatchObject([{ amount: -4800, reversal: true }]);
  });
});

describe('account codes', () => {
  const save = codes => d.rpc(admin, 'set_account_codes', { p_business_id: shop, p_codes: JSON.stringify(codes) });
  it('AT-27: change the code only, and stay unique', async () => {
    await january();
    await save({ cash: '1-1000' });
    const value = await jan();
    expect(value.accounts.find(row => row.key === 'cash')).toMatchObject({ code: '1-1000', closing: 983000 });
    expect((await d.rpc(admin, 'list_financial_accounts', { p_business_id: shop })).find(row => row.key === 'cash').code).toBe('1-1000');
    await expect(save({ cash: '1102' })).rejects.toMatchObject({ code: '23505' });
    for (const codes of [{ cash: '' }, { cash: '=1+1' }, { lain: '9' }]) await expect(save(codes)).rejects.toMatchObject({ code: '22023' });
    await save({ cash: '1102', bank: '1101' });
  });
});

it('AT-10: refuses cashiers, admins of another business, and signed-out callers', async () => {
  await activate();
  const period = { p_business_id: shop, p_from: months.today, p_to: months.today };
  const calls = { get_financial_report: period, get_cash_summary: period, lock_period: { p_business_id: shop, p_through: months.janEnd }, unlock_period: { p_business_id: shop, p_reason: 'x' }, list_financial_accounts: { p_business_id: shop }, set_account_codes: { p_business_id: shop, p_codes: '{}' } };
  for (const [name, args] of Object.entries(calls)) {
    for (const who of [cashier, other]) await expect(d.rpc(who, name, args), name).rejects.toMatchObject({ code: '42501' });
    await d.db.exec('set role anon');
    await expect(d.rows(`select public.${name}(${Object.keys(args).map((key, index) => `${key} => $${index + 1}`)})`, Object.values(args)), name).rejects.toMatchObject({ code: '42501' });
    await d.db.exec('reset role');
  }
  await expect(d.as(cashier, 'select * from private.financial_journal($1)', [shop])).rejects.toMatchObject({ code: '42501' });
});
