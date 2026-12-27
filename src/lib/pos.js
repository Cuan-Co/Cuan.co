import { keyDate } from './format.js';

export const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);
export const isCompleted = sale => sale.status === 'Selesai';
export const tracksStock = item => item.type === 'Barang' && item.track;
export const isLowStock = item => tracksStock(item) && item.active && item.stock <= item.min;
export const quantityStep = item => (item.type === 'Jasa' ? 0.5 : 1);

export const lineTotal = (price, qty) => Math.round(price * qty);

// Whole hundredths of a percent keep the half-rupiah cases exact.
const percentOf = (amount, percent) => Math.round(amount * Math.round((Number(percent) || 0) * 100) / 10000);

// checkout_sale in Supabase must round the same way, or exact cash is rejected.
// The discount never touches the delivery fee.
export function cartTotals(cart, items, discountPercent, settings, fee = 0) {
  const priceOf = new Map(items.map(item => [item.id, item.price]));
  const subtotal = sum(cart, line => lineTotal(priceOf.get(line.id) || 0, line.qty));
  const percent = Math.min(Math.max(0, Number(discountPercent) || 0), 100);
  const discount = percentOf(subtotal, percent);
  const tax = percentOf(subtotal - discount + fee, settings.tax);
  return { subtotal, discountPercent: percent, discount, fee, tax, total: subtotal - discount + fee + tax };
}

/** Returns { cart } with the change applied, or { cart, problem } when stock does not allow it. */
export function changeQuantity(cart, item, by) {
  const line = cart.find(entry => entry.id === item.id);
  const qty = Math.round(((line?.qty || 0) + by) * 100) / 100;
  if (qty <= 0) return { cart: cart.filter(entry => entry.id !== item.id) };
  if (by > 0 && tracksStock(item) && qty > item.stock) {
    return { cart, problem: item.stock <= 0 ? 'Stok barang habis.' : 'Jumlah melebihi stok tersedia.' };
  }
  if (!line) return { cart: [...cart, { id: item.id, qty }] };
  return { cart: cart.map(entry => (entry.id === item.id ? { ...entry, qty } : entry)) };
}

export function cartProblem(cart, items) {
  for (const line of cart) {
    const item = items.find(entry => entry.id === line.id);
    if (!item || !item.active) return 'Item tidak tersedia. Perbarui keranjang.';
    if (tracksStock(item) && line.qty > item.stock) return `Stok ${item.name} tidak cukup.`;
  }
  return '';
}

const costOf = sales => sum(sales, sale => sum(sale.items, line => line.cost * line.qty));
const unitsOf = sales => sum(sales, sale => sum(sale.items, line => (line.deliveryFee ? 0 : line.qty)));
const inRange = (date, from, to) => { const key = keyDate(date); return key >= from && key <= to; };
export const between = (rows, from, to) => rows.filter(row => inRange(row.date, from, to));
export const newestFirst = rows => [...rows].sort((a, b) => new Date(b.date) - new Date(a.date));

export function daySummary(data, day) {
  const sales = between(data.sales, day, day).filter(isCompleted);
  const gross = sum(sales, sale => sale.total);
  const tax = sum(sales, sale => sale.tax);
  const cost = costOf(sales);
  const expense = sum(between(data.expenses, day, day), entry => entry.amount);
  return {
    count: sales.length, gross, tax, cost, expense,
    average: sales.length ? gross / sales.length : 0,
    profit: gross - tax - cost - expense
  };
}

export function lastSevenDays(sales, now = new Date()) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now.getTime() - (6 - index) * 86400000);
    const key = keyDate(date);
    return { key, date, value: sum(between(sales, key, key).filter(isCompleted), sale => sale.total) };
  });
}

export function periodReport(data, from, to) {
  // A sale cancelled after its month was locked stays on its date and is returned on another one.
  const sales = between(data.sales, from, to).filter(sale => isCompleted(sale) || sale.returnedOn);
  const returned = data.sales.filter(sale => sale.returnedOn && sale.returnedOn >= from && sale.returnedOn <= to);
  const expenses = between(data.expenses, from, to);
  const gross = sum(sales, sale => sale.subtotal);
  const discount = sum(sales, sale => sale.discount);
  const returns = sum(returned, sale => sale.subtotal - sale.discount);
  const net = gross - discount - returns;
  const cost = costOf(sales) - costOf(returned);
  const expense = sum(expenses, entry => entry.amount);
  const cashIn = sum(sales.filter(sale => sale.method === 'Tunai'), sale => sale.total);
  const cashOut = sum(expenses.filter(entry => entry.method === 'Tunai'), entry => entry.amount)
    + sum(returned.filter(sale => sale.method === 'Tunai'), sale => sale.total);
  return {
    sales, returned, returns, gross, discount, net, cost, expense, cashIn, cashOut,
    expenseCount: expenses.length,
    tax: sum(sales, sale => sale.tax) - sum(returned, sale => sale.tax),
    units: unitsOf(sales) - unitsOf(returned),
    profit: net - cost - expense,
    opening: data.settings.opening,
    closing: data.settings.opening + cashIn - cashOut
  };
}
