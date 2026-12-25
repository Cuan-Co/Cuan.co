import { keyDate, monthEnd, today } from './format.js';
import { sum, tracksStock } from './pos.js';

export const TAX_KINDS = { none: 'Tidak memungut', ppn: 'PPN', pbjt: 'Pajak daerah (PBJT)' };

export const PAY_FROM = { cash: 'Tunai', non_cash: 'Non-tunai', payable: 'Utang' };

export const STOCK_REASONS = { miscount: 'Salah hitung', damaged: 'Rusak atau hilang', owner_capital: 'Tambahan modal pemilik' };
export const stockReasons = delta => (delta > 0 ? ['miscount', 'owner_capital'] : ['miscount', 'damaged']);

// Useful life in months from the annex of PMK 72/2023.
export const ASSET_KINDS = {
  group_1: { label: 'Mebel kayu, komputer, ponsel, sepeda motor, alat dapur', months: 48 },
  group_2: { label: 'Mebel logam, AC, kipas angin, mobil', months: 96 },
  group_3: { label: 'Aset lain', months: 192 },
  building: { label: 'Bangunan permanen', months: 240 },
  temporary_building: { label: 'Bangunan tidak permanen', months: 120 },
  land: { label: 'Tanah', months: 0 }
};

/** `effect` is what the entry does to money: in, out, or none for a move between accounts. */
export const ENTRY_KINDS = {
  capital_in: { label: 'Setor modal', effect: 'in', help: 'Uang pribadi pemilik yang masuk ke usaha.' },
  owner_draw: { label: 'Ambil untuk pribadi (prive)', effect: 'out', help: 'Uang usaha yang diambil pemilik. Tidak mengurangi laba.' },
  transfer: { label: 'Pindah dana', effect: 'none', help: 'Antara kas tunai dan bank, misalnya setor tunai ke rekening.' },
  pay_payable: { label: 'Bayar utang usaha', effect: 'out', owed: 'payable', help: 'Utang dari pembelian stok atau aset.' },
  receive_receivable: { label: 'Terima piutang', effect: 'in', owed: 'receivable', help: 'Pembayaran dari orang yang berutang kepada usaha.' },
  loan_in: { label: 'Terima pinjaman', effect: 'in', help: 'Dana pinjaman yang masuk, misalnya dari bank atau koperasi.' },
  loan_repay: { label: 'Bayar pokok pinjaman', effect: 'out', owed: 'loan', help: 'Hanya pokoknya. Catat bunga di tab Biaya.' },
  pay_tax: { label: 'Setor pajak penjualan', effect: 'out', help: 'Pajak yang dipungut dari pelanggan. Catat PPh usaha di tab Biaya.' },
  buy_asset: { label: 'Beli aset tetap', effect: 'out', help: 'Barang yang dipakai usaha lebih dari satu tahun, bukan untuk dijual.' },
  cash_over: { label: 'Uang lebih dari catatan', effect: 'in', help: 'Hasil hitung uang lebih besar dari catatan.' },
  cash_short: { label: 'Uang kurang dari catatan', effect: 'out', help: 'Hasil hitung uang lebih kecil dari catatan.' }
};
export const OWED = { payable: 'Utang usaha', loan: 'Pinjaman', receivable: 'Piutang' };

export const stockValue = items => sum(items.filter(item => tracksStock(item) && item.stock > 0), item => Math.round(item.stock * item.cost));
export const stockWithoutCost = items => items.filter(item => tracksStock(item) && item.stock > 0 && !item.cost);

/** Cash the old records point to. A count of the money in the drawer replaces it. */
export const suggestedCash = ({ settings, sales, expenses }) => settings.opening
  + sum(sales.filter(sale => sale.status === 'Selesai' && sale.method === 'Tunai'), sale => sale.total)
  - sum(expenses.filter(entry => entry.method === 'Tunai'), entry => entry.amount);

export const openingCapital = value => value.cash + value.bank + value.receivable + value.inventory + value.assets - value.payable - value.loan - value.tax;

const active = rows => rows.filter(row => !row.cancelledAt);

/** What is left to pay or receive. private.outstanding_balance in the database must agree. */
export function outstanding({ opening, purchases, entries }) {
  const total = (rows, matches, pick) => sum(active(rows).filter(matches), pick);
  const entry = kind => total(entries, row => row.kind === kind, row => row.amount);
  return {
    payable: opening.payable
      + total(purchases, row => row.method === 'payable' && row.date > opening.date, row => row.total)
      + total(entries, row => row.kind === 'buy_asset' && row.account === 'payable', row => row.amount)
      - entry('pay_payable'),
    loan: opening.loan + entry('loan_in') - entry('loan_repay'),
    receivable: opening.receivable - entry('receive_receivable')
  };
}

/** Average cost after a purchase, rounded the way record_stock_purchase does. */
export const averageCost = (item, quantity, total) => Math.round((item.stock * item.cost + total) / (item.stock + quantity) * 100) / 100;

export const openingDay = opening => keyDate(opening.date);

/** Ends of the months an admin can lock now, oldest first: ended, not before the opening, and after the last lock. */
export function lockableMonths({ opening, lockedThrough }, day = today()) {
  const ends = [];
  let end = monthEnd(openingDay(opening));
  while (end < day) {
    if (end > lockedThrough) ends.push(end);
    end = monthEnd(new Date(Date.parse(end) + 86400000).toISOString().slice(0, 10));
  }
  return ends;
}

// Our database functions answer with these codes and a message meant for the user.
const EXPLAINED = ['22023', '42501', 'P0002', '23514', '23505', 'REPORT'];
export const explain = (error, fallback) => (EXPLAINED.includes(error?.code) ? error.message : fallback);
