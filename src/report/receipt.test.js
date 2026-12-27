import { randomFillSync } from 'node:crypto';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { buildReceipt } from './receipt.js';

const row = (label, value) => ({ label, value });
const content = {
  number: 'TRX-261227-A1B2C3', shop: 'Toko Contoh', header: ['Jl. Contoh No. 1\nBandung'], facts: [row('No. transaksi', 'TRX-261227-A1B2C3')],
  goods: [{ name: 'Kopi', ...row('2 x Rp 15.000', 'Rp 30.000') }], totals: [{ ...row('Total', 'Rp 30.000'), strong: true }], footer: 'Terima kasih!'
};
const size = bytes => new TextDecoder('latin1').decode(bytes).match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/).slice(1).map(points => Number(points) * 25.4 / 72);
/** The drawing commands of the page, where every text appears as (text) Tj. */
const drawn = bytes => {
  const file = Buffer.from(bytes);
  const start = file.indexOf('stream\n') + 7;
  return inflateSync(file.subarray(start, file.indexOf('\nendstream', start))).toString('latin1');
};
const pages = bytes => Number(new TextDecoder('latin1').decode(bytes).match(/\/Count (\d+)/)[1]);

/** A PNG of random pixels, the worst case for compression. */
function noise(width, height) {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  randomFillSync(rows);
  for (let y = 0; y < height; y += 1) rows[y * (width * 4 + 1)] = 0;
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
  return { data: `data:image/png;base64,${png.toString('base64')}`, width, height };
}

it('makes one 80 mm page, also when the receipt is shorter than it is wide', () => {
  const [width, height] = size(buildReceipt({ ...content, header: [], footer: '' }));
  expect(width).toBeCloseTo(80, 0);
  expect(height).toBeLessThan(80);
});

it('AT-13: fits 50 lines and the largest logo on one page within 200 KB', () => {
  const goods = Array.from({ length: 50 }, (_line, index) => ({ name: `Barang contoh nomor ${index + 1} dengan nama yang cukup panjang sampai dua baris`, ...row('12 x Rp 15.000', 'Rp 180.000') }));
  const bytes = buildReceipt({ ...content, goods }, noise(270, 135));
  const text = drawn(bytes);
  for (let line = 1; line <= 50; line += 1) expect(text).toContain(`nomor ${line} `);
  expect(text).toContain('Terima kasih!');
  expect(pages(bytes)).toBe(1);
  expect(size(bytes)[1]).toBeGreaterThan(300);
  expect(bytes.byteLength).toBeLessThan(200 * 1024);
});

it('NFR-08: accepts names with symbols, emoji, and very long words', () => {
  const goods = [{ name: 'Kopi & Teh #1 100% 😀', ...row('1 x Rp\u00a01', 'Rp\u00a01') }, { name: 'x'.repeat(200), ...row('1 x Rp 1', 'Rp 1') }];
  const bytes = buildReceipt({ ...content, goods });
  expect(pages(bytes)).toBe(1);
  expect(drawn(bytes)).toContain('Kopi & Teh #1 100% ?');
  expect(drawn(bytes)).not.toContain('\u00a0');
});
