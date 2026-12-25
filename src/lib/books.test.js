import { expect, it } from 'vitest';
import { averageCost, lockableMonths, openingCapital, outstanding, stockReasons, stockValue, stockWithoutCost, suggestedCash } from './books.js';

const tea = { id: 'a', type: 'Barang', track: true, stock: 20, cost: 10000 };

it('values only tracked stock and finds stock without a cost', () => {
  const free = { ...tea, id: 'b', cost: 0 };
  const items = [tea, free, { ...tea, track: false }, { ...tea, type: 'Jasa' }, { ...free, stock: 0 }];
  expect(stockValue(items)).toBe(200000);
  expect(stockWithoutCost(items)).toEqual([free]);
});

it('works out the opening capital, also when debts are larger', () => {
  const zero = { cash: 0, bank: 0, receivable: 0, inventory: 0, assets: 0, payable: 0, loan: 0, tax: 0 };
  expect(openingCapital({ ...zero, cash: 1000000, bank: 2000000, inventory: 200000 })).toBe(3200000);
  expect(openingCapital({ ...zero, loan: 5 })).toBe(-5);
});

it('suggests cash from completed cash sales and cash expenses', () => {
  const sales = [{ status: 'Selesai', method: 'Tunai', total: 500 }, { status: 'Dibatalkan', method: 'Tunai', total: 70 }, { status: 'Selesai', method: 'QRIS', total: 30 }];
  const expenses = [{ method: 'Tunai', amount: 100 }, { method: 'Non-tunai', amount: 9 }];
  expect(suggestedCash({ settings: { opening: 1000 }, sales, expenses })).toBe(1400);
});

it('counts what is left to pay without cancelled rows and older purchases', () => {
  const opening = { date: '2027-01-01T03:00:00Z', payable: 100, loan: 50, receivable: 20 };
  const purchases = [
    { method: 'payable', date: '2027-01-02T00:00:00Z', total: 1000 },
    { method: 'payable', date: '2026-12-30T00:00:00Z', total: 7 },
    { method: 'payable', date: '2027-01-02T00:00:00Z', total: 9, cancelledAt: 'x' },
    { method: 'cash', date: '2027-01-02T00:00:00Z', total: 5 }
  ];
  const entries = [
    { kind: 'buy_asset', account: 'payable', amount: 300 }, { kind: 'buy_asset', account: 'cash', amount: 4 },
    { kind: 'pay_payable', account: 'cash', amount: 400 }, { kind: 'loan_in', amount: 25 }, { kind: 'loan_repay', amount: 5 },
    { kind: 'receive_receivable', amount: 20, cancelledAt: 'x' }
  ];
  expect(outstanding({ opening, purchases, entries })).toEqual({ payable: 1000, loan: 70, receivable: 20 });
});

it('averages the cost of old and new stock', () => {
  expect(averageCost(tea, 10, 130000)).toBe(11000);
  expect(averageCost({ stock: 0, cost: 0 }, 3, 10000)).toBe(3333.33);
});

it('offers reasons that fit the direction of a stock change', () => {
  expect(stockReasons(1)).not.toContain('damaged');
  expect(stockReasons(-1)).not.toContain('owner_capital');
});

it('offers only months that have ended, from the opening on, and after the last lock', () => {
  const opening = { date: '2026-10-14T18:00:00Z' };
  expect(lockableMonths({ opening, lockedThrough: '' }, '2026-12-25')).toEqual(['2026-10-31', '2026-11-30']);
  expect(lockableMonths({ opening, lockedThrough: '2026-10-31' }, '2026-12-25')).toEqual(['2026-11-30']);
  expect(lockableMonths({ opening, lockedThrough: '' }, '2026-10-31')).toEqual([]);
});
