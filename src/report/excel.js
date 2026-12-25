import { AUTHOR, DISCLAIMER } from './document.js';
import { buildWorkbook, columnName } from './xlsx.js';

const styled = (value, style, formula) => ({ value, style, formula });
/** Days since 1899-12-30 in Jakarta time, the way Excel counts dates. */
const serial = at => (at.length === 10 ? Date.parse(at) : Date.parse(at) + 7 * 3600000) / 86400000 + 25569;

const heading = (doc, title, period) => [
  [styled(doc.business.name, 'title')],
  ...[doc.business.address, doc.business.phone].filter(Boolean).map(text => [styled(text.replace(/\s*\n\s*/g, ', '), 'muted')]),
  [styled(title, 'bold')],
  [styled(`${period}, dalam rupiah`, 'muted')],
  [styled(`Status: ${doc.status}`, 'muted')],
  []
];
const ending = doc => [[], [styled(doc.generated, 'muted')], [styled(DISCLAIMER, 'muted')]];

function statementSheet(doc, { name, title, period, rows }) {
  const cells = heading(doc, title, period);
  const at = new Map();
  for (const row of rows) {
    if (row.heading) { cells.push([], [styled(row.label, 'bold')]); continue; }
    if (row.id) at.set(row.id, cells.length + 1);
    const code = row.key ? doc.codeOf(row.key) : '';
    cells.push(row.total
      ? [styled('', 'total'), styled(row.label, 'total'), styled(row.value, 'totalNumber', row.of.length ? row.of.map(id => `C${at.get(id)}`).join('+') : undefined)]
      : [code, row.label, row.value]);
  }
  return { name, widths: [12, 56, 20], rows: [...cells, ...ending(doc)] };
}

function tableCell(cell, row) {
  if (cell?.date) return styled(serial(cell.date), 'date');
  if (cell?.time) return styled(serial(cell.time), 'time');
  if (cell?.formula) return styled(cell.value, 'number', cell.formula(row));
  return cell;
}
const headRow = (head, first) => head.map((text, column) => styled(text, typeof first?.[column] === 'number' || first?.[column]?.formula ? 'headNumber' : 'head'));

function tableSheet(doc, { name, widths, note, head, rows, totals }) {
  const cells = [[styled(`${name}, ${doc.business.name}`, 'title')], [styled([doc.statements[0].period, note].filter(Boolean).join('. '), 'muted')], []];
  const numeric = head.map((_text, column) => (totals?.includes(column) || typeof rows[0]?.[column] === 'number' ? 0 : ''));
  cells.push(headRow(head, numeric));
  const first = cells.length + 1;
  rows.forEach(row => cells.push(row.map(cell => tableCell(cell, cells.length + 1))));
  if (!rows.length) cells.push([styled('Tidak ada catatan pada periode ini.', 'muted')]);
  else if (totals) {
    const valueOf = cell => (typeof cell === 'object' ? cell.value : cell) || 0;
    cells.push(head.map((_text, column) => {
      if (!totals.includes(column)) return styled(column === 0 ? 'Total' : '', 'total');
      const letter = columnName(column);
      return styled(rows.reduce((total, row) => total + valueOf(row[column]), 0), 'totalNumber', `SUM(${letter}${first}:${letter}${first + rows.length - 1})`);
    }));
  }
  return { name, widths, rows: cells, freeze: first - 1, landscape: widths.length > 5 };
}

function notesSheet(doc) {
  const cells = heading(doc, 'Catatan', doc.statements[0].period);
  doc.notes.forEach((note, index) => {
    cells.push([styled(`${index + 1}. ${note.title}`, 'bold')]);
    note.text?.forEach(text => cells.push([text]));
    note.rows?.forEach(row => cells.push(row.total ? [styled(row.label, 'total'), ...['', '', ''].map(() => styled('', 'total')), styled(row.value, 'totalNumber')] : [row.label, '', '', '', row.value]));
    if (note.table) {
      cells.push(headRow(note.table.head, note.table.rows[0]));
      note.table.rows.forEach(row => cells.push(row.map(cell => tableCell(cell))));
    }
    cells.push([]);
  });
  return { name: 'Catatan', widths: [34, 24, 24, 20, 20], rows: [...cells, ...ending(doc).slice(1)] };
}

export const buildExcel = doc => buildWorkbook({
  author: AUTHOR, title: `${doc.statements[0].title}, ${doc.business.name}`,
  sheets: [...doc.statements.map(item => statementSheet(doc, item)), notesSheet(doc), ...doc.tables.map(table => tableSheet(doc, table))]
});
