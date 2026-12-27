import { cash, formatDate, number } from './format.js';
import { sum } from './pos.js';

/** What a receipt says, for the screen, the printer, and the PDF alike. */
export function receiptContent(sale, settings, user) {
  const ownName = String(user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Kasir').trim();
  const cancelled = sale.status === 'Dibatalkan';
  const goods = sale.items.filter(line => !line.deliveryFee);
  const fee = sum(sale.items, line => (line.deliveryFee ? line.line : 0));
  return {
    number: sale.id,
    shop: settings.name,
    header: [settings.receiptTagline, settings.receiptAddress, settings.receiptPhone].filter(Boolean),
    facts: [
      settings.receiptShowDate && { label: 'Tanggal', value: formatDate(sale.date, { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) },
      settings.receiptShowCashier && { label: 'Kasir', value: sale.cashierName || (sale.createdBy === user.id ? ownName : 'Kasir') },
      { label: 'No. transaksi', value: sale.id },
      cancelled && { label: 'Status', value: 'Dibatalkan', strong: true },
      cancelled && sale.reason && { label: 'Alasan', value: sale.reason }
    ].filter(Boolean),
    goods: goods.map(line => ({ name: line.name, label: `${number(line.qty)} x ${cash(line.price)}`, value: cash(line.line) })),
    totals: [
      goods.length > 0 && { label: 'Subtotal', value: cash(sale.subtotal - fee) },
      sale.discount > 0 && { label: 'Diskon', value: `-${cash(sale.discount)}` },
      fee > 0 && { label: 'Ongkos kirim', value: cash(fee) },
      sale.tax > 0 && { label: 'Pajak', value: cash(sale.tax) },
      { label: 'Total', value: cash(sale.total), strong: true },
      { label: sale.method, value: cash(sale.received) },
      sale.method === 'Tunai' && { label: 'Kembalian', value: cash(sale.change) }
    ].filter(Boolean),
    footer: settings.receiptFooter
  };
}

export const longDate = date => formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' });

/** The WhatsApp message. Asterisks make the shop name bold there. */
export const receiptMessage = (sale, shop, { url, expiresAt }) => [
  `Halo, ini struk belanja Anda di *${shop}*.`,
  '',
  `No. transaksi: ${sale.id}`,
  ...(sale.status === 'Dibatalkan' ? ['Status: Dibatalkan'] : []),
  `Total: ${cash(sale.total)}`,
  '',
  'Lihat atau unduh struk PDF:',
  url,
  '',
  `Link berlaku sampai ${longDate(expiresAt)}.`
].join('\n');

// Numbers copied from WhatsApp carry invisible direction marks.
const SEPARATORS = /[\s.()\-\u2010-\u2013\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** An Indonesian mobile number as 628..., or an empty string when it is not one. */
export function mobileNumber(input) {
  const text = input.replace(SEPARATORS, '');
  const digits = text.startsWith('+') ? text.slice(1) : text.replace(/^0/, '62').replace(/^8/, '628');
  return /^628\d{8,11}$/.test(digits) ? digits : '';
}
