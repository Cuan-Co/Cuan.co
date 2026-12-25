// Loaded only when a download starts, so the register opens as fast as before (NFR-05).
import { fileName } from './document.js';

const TYPES = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

/** Any logo type as PNG. A logo that cannot be read must not stop the report. */
async function readLogo(url) {
  if (!url) return undefined;
  try {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  } catch (error) {
    console.warn('Logo tidak dapat dimuat ke laporan.', error);
    return undefined;
  }
}

export async function createFile(doc, format, logoUrl) {
  const bytes = format === 'pdf'
    ? (await import('./pdf.js')).buildPdf(doc, await readLogo(logoUrl))
    : (await import('./excel.js')).buildExcel(doc);
  return new File([bytes], fileName(doc.kind, doc.business.name, doc.from, doc.to, format), { type: TYPES[format] });
}

export { estimateDocument, financialDocument, inventoryWarning } from './document.js';
