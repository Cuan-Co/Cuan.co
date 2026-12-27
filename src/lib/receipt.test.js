import { describe, expect, it } from 'vitest';
import { mobileNumber, receiptContent, receiptMessage } from './receipt.js';
import { whatsappUrl } from './places.js';

const user = { id: 'u1', email: 'kasir@example.test' };
const settings = { name: 'Toko & Anak #1', receiptTagline: 'Buka 24 jam', receiptAddress: '', receiptPhone: '', receiptFooter: 'Sampai jumpa', receiptShowDate: true, receiptShowCashier: true };
const sale = {
  id: 'TRX-261227-A1B2C3', dbId: 's1', date: '2026-12-27T03:00:00Z', createdBy: 'u1', cashierName: 'Ani', method: 'Tunai', status: 'Selesai', reason: '',
  subtotal: 40000, discount: 2000, tax: 1000, total: 39000, received: 50000, change: 11000,
  items: [{ name: 'Kopi', qty: 2, price: 15000, line: 30000 }, { name: 'Ongkos kirim', qty: 1, price: 10000, line: 10000, deliveryFee: true }]
};
const labels = rows => rows.map(row => row.label);
const plain = text => text.replaceAll('\u00a0', ' ');

describe('mobileNumber', () => {
  it.each(['0812-3456-7890', '+62 812 3456 7890', '81234567890', '6281234567890', '(0812) 3456.7890', '\u202a+62\u00a0812\u20113456\u20117890\u202c'])('AT-03: reads %s', input => {
    expect(mobileNumber(input)).toBe('6281234567890');
    expect(whatsappUrl(mobileNumber(input))).toBe('https://wa.me/6281234567890');
  });
  it.each(['021 555 1234', '0812', 'halo', '', '0812345678901234', '0812a34567890', '+81 234 567 890', '+1 812 345 6789', '08123456789 / 0813'])('AT-04: refuses "%s"', input => {
    expect(mobileNumber(input)).toBe('');
  });
  it.each([['0812345678', true], ['081234567', false], ['0812345678901', true], ['08123456789012', false]])('FR-05: %s has an accepted length: %s', (input, accepted) => {
    expect(mobileNumber(input) !== '').toBe(accepted);
  });
});

describe('receiptContent', () => {
  it('AT-02: lists goods, discount, delivery, tax, total, payment, and change', () => {
    const { goods, totals, header } = receiptContent(sale, settings, user);
    expect(header).toEqual(['Buka 24 jam']);
    expect(goods.map(line => [line.name, plain(line.label), plain(line.value)])).toEqual([['Kopi', '2 x Rp 15.000', 'Rp 30.000']]);
    expect(totals.map(line => `${line.label} ${plain(line.value)}`)).toEqual([
      'Subtotal Rp 30.000', 'Diskon -Rp 2.000', 'Ongkos kirim Rp 10.000', 'Pajak Rp 1.000', 'Total Rp 39.000', 'Tunai Rp 50.000', 'Kembalian Rp 11.000'
    ]);
  });
  it('AT-06: leaves out the date and the cashier when settings say so', () => {
    expect(labels(receiptContent(sale, settings, user).facts)).toEqual(['Tanggal', 'Kasir', 'No. transaksi']);
    expect(labels(receiptContent(sale, { ...settings, receiptShowDate: false, receiptShowCashier: false }, user).facts)).toEqual(['No. transaksi']);
  });
  it('AT-07: names a cancelled sale and its reason', () => {
    const { facts } = receiptContent({ ...sale, status: 'Dibatalkan', reason: 'Salah input' }, settings, user);
    expect(facts.slice(-2)).toEqual([{ label: 'Status', value: 'Dibatalkan', strong: true }, { label: 'Alasan', value: 'Salah input' }]);
  });
});

it('puts the shop, sale, total, link, and last day into the message', () => {
  const link = { url: 'https://contoh.test/struk.pdf?token=a&b=1', expiresAt: '2027-01-26T03:00:00Z' };
  const message = receiptMessage(sale, settings.name, link);
  expect(plain(message)).toBe('Halo, ini struk belanja Anda di *Toko & Anak #1*.\n\nNo. transaksi: TRX-261227-A1B2C3\nTotal: Rp 39.000\n\nLihat atau unduh struk PDF:\nhttps://contoh.test/struk.pdf?token=a&b=1\n\nLink berlaku sampai 26 Januari 2027.');
  expect(new URL(whatsappUrl('6281234567890', message)).searchParams.get('text')).toBe(message);
  expect(receiptMessage({ ...sale, status: 'Dibatalkan' }, settings.name, link)).toContain('Status: Dibatalkan');
});
