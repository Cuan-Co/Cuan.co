import { jsPDF } from 'jspdf';
import { formatDate, number } from '../lib/format.js';
import { AUTHOR, DISCLAIMER } from './document.js';

const PAGE = { width: 210, height: 297, left: 20, right: 190, top: 20, bottom: 272 };
const INK = '#1d2620';
const MUTED = '#5b665f';
const GREEN = '#153f2d';
// The built-in PDF font covers Latin text only.
const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–\u2014˜™š›œžŸ';
export const printable = text => [...String(text).normalize('NFC')].map(char => (char === '\n' || (char >= ' ' && char <= '~') || (char >= '\u00a0' && char <= '\u00ff') || EXTRA.includes(char) ? char : '?')).join('');
const money = value => { const amount = Math.round(value) || 0; return amount < 0 ? `(${number(-amount)})` : number(amount); };

/** `logo` is { data, width, height } with a PNG data URL, or nothing. */
export function buildPdf(doc, logo) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: printable(`${doc.statements[0].title}, ${doc.business.name}`), author: AUTHOR, creator: 'Cuan.Co POS' });
  let y = PAGE.top;
  const font = (size, { bold = false, color = INK } = {}) => pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
  const lines = (text, width) => pdf.splitTextToSize(printable(text), width);
  const put = (text, x = PAGE.left, align = 'left') => pdf.text(text, x, y, { align });
  const paragraph = (text, height = 5, width = PAGE.right - PAGE.left) => {
    for (const line of lines(text, width)) { room(height); put(line); y += height; }
  };
  const room = height => { if (y + height > PAGE.bottom) { pdf.addPage(); y = PAGE.top + 5; return true; } return false; };
  const rule = (width, dash = []) => pdf.setDrawColor(GREEN).setLineWidth(width).setLineDashPattern(dash, 0).line(PAGE.left, y, PAGE.right, y);

  const startPage = (title, period, first) => {
    if (!first) pdf.addPage();
    y = PAGE.top;
    let width = PAGE.right - PAGE.left;
    if (logo) {
      const scale = Math.min(32 / logo.width, 20 / logo.height);
      pdf.addImage(logo.data, 'PNG', PAGE.right - logo.width * scale, PAGE.top - 5, logo.width * scale, logo.height * scale, 'logo');
      width -= 38;
    }
    font(14, { bold: true, color: GREEN });
    paragraph(doc.business.name, 6, width);
    font(9, { color: MUTED });
    for (const text of [doc.business.address, doc.business.phone]) if (text) paragraph(text, 4.5, width);
    y = Math.max(y + 1, logo ? PAGE.top + 17 : 0);
    rule(0.5);
    y += 9;
    font(16, { bold: true });
    put(title);
    y += 6;
    font(10, { color: MUTED });
    put(`${period}. Dalam rupiah.`);
    y += 5;
    put(`Status: ${doc.status}`);
    y += 10;
  };

  const row = ({ label, value, total, heading }) => {
    font(10.5, { bold: total || heading });
    const parts = lines(label, 125);
    const height = parts.length * 5 + (total ? 3 : 1.5) + (heading ? 3 : 0);
    if (room(height)) font(10.5, { bold: total || heading });
    if (heading) y += 3;
    if (total) { y -= 1.2; rule(0.25, [0.9, 0.9]); y += 4.7; }
    if (value !== undefined) put(money(value), PAGE.right, 'right');
    for (const part of parts) { put(part); y += 5; }
    y += total ? 3 : 1.5;
  };

  const table = ({ head, rows, totals = [], widths = head.map(() => 1) }) => {
    const size = head.length > 6 ? 8 : 9;
    const amount = cell => (typeof cell === 'number' ? cell : cell?.value);
    const numeric = head.map((_text, column) => totals.includes(column) || amount(rows[0][column]) !== undefined);
    const all = widths.reduce((total, width) => total + width, 0);
    const width = widths.map(part => part / all * (PAGE.right - PAGE.left));
    const left = width.map((_part, column) => width.slice(0, column).reduce((total, part) => total + part, PAGE.left));
    const measure = (cells, bold) => {
      font(size, { bold });
      // An amount stays on one line, because half a number would be misread.
      const parts = cells.map((cell, column) => (amount(cell) !== undefined ? [money(amount(cell))] : lines(cell?.date ? formatDate(cell.date) : cell, width[column] - 3)));
      return { parts, bold, height: Math.max(...parts.map(part => part.length)) * 4.2 + 1.5 };
    };
    const draw = ({ parts, bold, height }) => {
      font(size, { bold });
      parts.forEach((part, column) => pdf.text(part, numeric[column] ? left[column] + width[column] : left[column], y, { align: numeric[column] ? 'right' : 'left', lineHeightFactor: 1.3 }));
      y += height;
    };
    const top = () => { draw(measure(head, true)); y -= 3; rule(0.25, [0.9, 0.9]); y += 4.5; };
    const add = (cells, bold, gap = 0) => {
      const next = measure(cells, bold);
      if (room(next.height + gap)) top();
      if (gap) { y -= 3; rule(0.25, [0.9, 0.9]); y += 4.5; }
      draw(next);
    };
    room(measure(head, true).height + 8);
    top();
    rows.forEach(cells => add(cells, false));
    if (totals.length) add(head.map((_text, column) => (totals.includes(column) ? rows.reduce((total, row) => total + (amount(row[column]) || 0), 0) : column === 0 ? 'Total' : '')), true, 1.5);
  };

  doc.statements.forEach((item, index) => { startPage(item.title, item.period, index === 0); item.rows.forEach(row); });
  startPage('Catatan', doc.statements[0].period);
  doc.notes.forEach((note, index) => {
    room(18);
    font(11, { bold: true });
    put(`${index + 1}. ${printable(note.title)}`);
    y += 6;
    note.text?.forEach(text => { font(10); paragraph(text); y += 1; });
    note.rows?.forEach(row);
    if (note.table) table(note.table);
    y += 5;
  });
  for (const item of doc.tables.filter(entry => entry.inPdf)) {
    startPage(item.title || item.name, item.period || doc.statements[0].period);
    if (item.note) { font(9, { color: MUTED }); paragraph(item.note, 4.5); y += 4; }
    if (item.rows.length) table(item);
    else { font(10); paragraph('Tidak ada catatan pada periode ini.'); }
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    font(8, { color: MUTED });
    y = 282;
    put(printable(doc.generated));
    put(`Halaman ${page} dari ${pages}`, PAGE.right, 'right');
    y += 4;
    put(DISCLAIMER);
  }
  return pdf.output('arraybuffer');
}
