import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { estimateDocument, fileName, periodText } from './document.js';
import { buildExcel } from './excel.js';
import { buildPdf, printable } from './pdf.js';
import { columnName } from './xlsx.js';

it('names files and periods the way the SRS says', () => {
  expect(fileName('laporan-keuangan', 'Toko Ibu & Anak!', '2027-01-01', '2027-01-31', 'pdf')).toBe('laporan-keuangan-toko-ibu-anak-2027-01-01-2027-01-31.pdf');
  expect(fileName('laporan-keuangan', '茶', '2027-01-01', '2027-01-31', 'xlsx')).toBe('laporan-keuangan-usaha-2027-01-01-2027-01-31.xlsx');
  expect(periodText('2027-01-01', '2027-01-31')).toBe('1 sampai 31 Januari 2027');
  expect(periodText('2027-01-15', '2027-02-10')).toBe('15 Januari sampai 10 Februari 2027');
  expect(periodText('2026-12-01', '2027-01-31')).toBe('1 Desember 2026 sampai 31 Januari 2027');
  expect(periodText('2027-01-31', '2027-01-31')).toBe('31 Januari 2027');
});

it('replaces characters the PDF font does not have', () => {
  expect(printable('Kopi é 茶 😀')).toBe('Kopi é ? ?');
  expect([0, 25, 26, 51, 52].map(columnName)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA']);
});

it('adds the marked tables to the PDF on their own pages, also when a list is long or empty', () => {
  const doc = estimateDocument({ report: { gross: 0, discount: 0, cost: 0, units: 0, expense: 0 }, from: '2026-12-01', to: '2026-12-11', business: { name: 'Toko' }, by: 'Ayu' });
  const pages = tables => Number(new TextDecoder('latin1').decode(buildPdf({ ...doc, tables })).match(/\/Count (\d+)/)[1]);
  const list = count => ({ name: 'Biaya', inPdf: true, widths: [12, 44, 16], head: ['Tanggal', 'Keterangan', 'Nominal'], rows: Array.from({ length: count }, () => [{ date: '2026-12-01' }, 'Gaji', 1000]), totals: [2] });
  expect(pages([])).toBe(2);
  expect(pages([{ ...list(3), inPdf: undefined }])).toBe(2);
  expect(pages([list(0)])).toBe(3);
  expect(pages([list(3), list(1)])).toBe(4);
  expect(pages([list(100)])).toBe(5);
});

it('builds the estimate without a balance sheet, also for a loss', () => {
  const report = { gross: 40000, discount: 2000, cost: 28000, units: 4, expense: 13500 };
  const doc = estimateDocument({ report, from: '2026-12-01', to: '2026-12-11', business: { name: 'Toko\u0001 <A>', address: 'Jl. Satu\nKota', phone: '' }, by: 'Ayu' });
  expect(doc.statements).toHaveLength(1);
  expect(doc.statements[0].rows.at(-1)).toMatchObject({ label: 'Perkiraan rugi', value: -3500 });
  const returned = estimateDocument({ report: { ...report, returns: 19000 }, from: '2026-12-01', to: '2026-12-11', business: { name: 'Toko' }, by: 'Ayu' });
  expect(returned.statements[0].rows.at(-1).value).toBe(-22500);
  const files = unzipSync(buildExcel(doc));
  expect(strFromU8(files['xl/worksheets/sheet1.xml'])).toContain('Toko &lt;A&gt;');
  expect(strFromU8(files['docProps/core.xml'])).toContain('<dc:creator>Ayu Damayanti</dc:creator>');
  expect(new TextDecoder().decode(buildPdf(doc).slice(0, 5))).toBe('%PDF-');
});
