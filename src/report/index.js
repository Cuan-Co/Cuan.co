// Loaded only when a download starts, so the register opens as fast as before (NFR-05).
import { fileName } from './document.js';
import { readLogo } from './logo.js';

const TYPES = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

export async function createFile(doc, format, logoUrl) {
  const bytes = format === 'pdf'
    ? (await import('./pdf.js')).buildPdf(doc, await readLogo(logoUrl))
    : (await import('./excel.js')).buildExcel(doc);
  return new File([bytes], fileName(doc.kind, doc.business.name, doc.from, doc.to, format), { type: TYPES[format] });
}

export { estimateDocument, financialDocument, inventoryWarning } from './document.js';
