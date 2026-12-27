import { describe, expect, it } from 'vitest';
import { cartProblem, cartTotals, changeQuantity, daySummary, isLowStock, lastSevenDays, periodReport } from './pos.js';

const rice = { id: 'a', name: 'Beras', type: 'Barang', price: 10000, track: true, stock: 2, min: 2, active: true };
const ironing = { id: 'b', name: 'Setrika', type: 'Jasa', price: 25000, track: false, stock: 0, min: 0, active: true };
const items = [rice, ironing];

describe('cartTotals', () => {
  const cart = [{ id: 'a', qty: 2 }, { id: 'b', qty: 0.5 }];
  it('takes the discount as a percentage, before tax', () => {
    expect(cartTotals(cart, items, '20', { tax: 10 }))
      .toEqual({ subtotal: 32500, discountPercent: 20, discount: 6500, fee: 0, tax: 2600, total: 28600 });
  });
  it('keeps the discount off the delivery fee, as checkout_delivery_sale does', () => {
    const sack = [{ id: 'a', qty: 2 }];
    const goods = [{ ...rice, price: 78000 }];
    expect(cartTotals(sack, goods, '10', { tax: 0 }, 10000)).toMatchObject({ subtotal: 156000, discount: 15600, fee: 10000, total: 150400 });
    expect(cartTotals(sack, goods, '10', { tax: 10 }, 10000)).toMatchObject({ tax: 15040, total: 165440 });
    expect(cartTotals([], [], '', { tax: 0 }, 15000).total).toBe(15000);
  });
  it('keeps every amount in whole rupiah', () => {
    const tea = { ...rice, price: 12000 };
    expect(cartTotals([{ id: 'a', qty: 1 }], [tea], '2.15', { tax: 10 })).toMatchObject({ discount: 258, tax: 1174, total: 12916 });
    expect(cartTotals([{ id: 'b', qty: 0.5 }], [{ ...ironing, price: 2501 }], 0, { tax: 0 })).toMatchObject({ subtotal: 1251, total: 1251 });
    expect(cartTotals([{ id: 'a', qty: 1 }], [{ ...rice, price: 50 }], 0, { tax: 1.15 }).tax).toBe(1);
  });
  it('keeps the discount between 0% and 100%, and treats unfinished input as 0%', () => {
    expect(cartTotals(cart, items, '150', { tax: 10 })).toMatchObject({ discountPercent: 100, discount: 32500, total: 0 });
    expect(['', '.', '-5'].map(typed => cartTotals(cart, items, typed, { tax: 0 }).discount)).toEqual([0, 0, 0]);
  });
});

describe('changeQuantity', () => {
  it('adds, steps by half for services, and removes at zero', () => {
    expect(changeQuantity([], ironing, 1).cart).toEqual([{ id: 'b', qty: 1 }]);
    expect(changeQuantity([{ id: 'b', qty: 1 }], ironing, -0.5).cart).toEqual([{ id: 'b', qty: 0.5 }]);
    expect(changeQuantity([{ id: 'b', qty: 0.5 }], ironing, -0.5).cart).toEqual([]);
  });
  it('refuses more than the stock and leaves the cart alone', () => {
    const cart = [{ id: 'a', qty: 2 }];
    const next = changeQuantity(cart, rice, 1);
    expect(next.cart).toBe(cart);
    expect(next.problem).toMatch(/stok/);
    expect(changeQuantity([], { ...rice, stock: 0 }, 1).problem).toBe('Stok barang habis.');
  });
});

it('reports missing, inactive, and understocked cart lines', () => {
  expect(cartProblem([{ id: 'a', qty: 2 }], items)).toBe('');
  expect(cartProblem([{ id: 'a', qty: 3 }], items)).toMatch(/Beras/);
  expect(cartProblem([{ id: 'x', qty: 1 }], items)).toMatch(/tidak tersedia/);
});

it('warns about low stock only for active tracked goods', () => {
  expect([rice, { ...rice, active: false }, { ...rice, stock: 3 }, ironing].map(isLowStock)).toEqual([true, false, false, false]);
});

describe('reports', () => {
  const sale = (date, over) => ({ date, method: 'Tunai', status: 'Selesai', subtotal: 20000, discount: 1000, tax: 1900, total: 20900, items: [{ qty: 2, cost: 7000 }], ...over });
  const data = {
    settings: { opening: 50000 },
    sales: [
      sale('2026-12-10T18:00:00Z'), // 11 December, 01:00 in Jakarta
      sale('2026-12-11T05:00:00Z', { method: 'QRIS' }),
      sale('2026-12-11T06:00:00Z', { status: 'Dibatalkan' })
    ],
    expenses: [{ date: '2026-12-11T05:00:00Z', amount: 3000, method: 'Tunai' }, { date: '2026-12-11T05:00:00Z', amount: 500, method: 'Non-tunai' }]
  };
  it('uses Jakarta days, skips cancelled sales, and separates cash', () => {
    expect(periodReport(data, '2026-12-11', '2026-12-11')).toMatchObject({
      gross: 40000, discount: 2000, net: 38000, cost: 28000, expense: 3500, profit: 6500, tax: 3800, units: 4, cashIn: 20900, cashOut: 3000, closing: 67900
    });
    expect(periodReport(data, '2026-12-10', '2026-12-10').sales).toHaveLength(0);
  });
  it('FR-42: keeps a sale from a locked month on its date and returns it on the day it was cancelled', () => {
    const sale = { date: '2026-11-20T04:00:00Z', status: 'Dibatalkan', returnedOn: '2026-12-11', method: 'Tunai', subtotal: 20000, discount: 1000, tax: 1900, total: 20900, items: [{ qty: 2, cost: 7000 }] };
    const books = { settings: { opening: 0 }, expenses: [], sales: [sale] };
    expect(periodReport(books, '2026-11-01', '2026-11-30')).toMatchObject({ net: 19000, cost: 14000, profit: 5000, returned: [] });
    expect(periodReport(books, '2026-12-01', '2026-12-31')).toMatchObject({ gross: 0, returns: 19000, net: -19000, cost: -14000, profit: -5000, cashOut: 20900, sales: [] });
  });
  it('does not count a delivery fee as a unit sold', () => {
    const books = { settings: { opening: 0 }, expenses: [], sales: [sale('2026-12-11T05:00:00Z', { items: [{ qty: 2, cost: 7000 }, { qty: 1, cost: 0, deliveryFee: true }] })] };
    expect(periodReport(books, '2026-12-11', '2026-12-11').units).toBe(2);
  });
  it('gives the same profit for a day as the period report', () => {
    expect(daySummary(data, '2026-12-11').profit).toBe(periodReport(data, '2026-12-11', '2026-12-11').profit);
  });
  it('summarises one day and the last seven days', () => {
    expect(daySummary(data, '2026-12-11')).toMatchObject({ count: 2, gross: 41800, average: 20900, tax: 3800, cost: 28000, expense: 3500, profit: 6500 });
    const week = lastSevenDays(data.sales, new Date('2026-12-12T05:00:00Z'));
    expect(week.map(day => day.value)).toEqual([0, 0, 0, 0, 0, 41800, 0]);
  });
});
