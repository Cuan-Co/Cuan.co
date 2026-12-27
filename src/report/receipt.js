// Loaded only when a receipt is sent, so the register opens without the PDF library.
import { jsPDF } from 'jspdf';
import { AUTHOR } from './document.js';
import { readLogo } from './logo.js';
import { printable } from './pdf.js';

const WIDTH = 80;
const MARGIN = 5;
const RIGHT = WIDTH - MARGIN;
const INNER = RIGHT - MARGIN;
const LOGO = { width: 34, height: 17 };
const INK = '#1d2620';

// jsPDF measures a no-break space wrongly, which would push amounts away from the right edge.
const write = text => printable(text).replaceAll('\u00a0', ' ');

/** Draws the receipt and returns the height it needs. */
function draw(pdf, content, logo) {
  let y = MARGIN;
  const font = (size, bold = false) => pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(INK);
  const lines = (text, width) => pdf.splitTextToSize(write(text), width);
  const block = (text, { size = 8.5, bold = false, centre = false } = {}) => {
    font(size, bold);
    const step = size * 0.46;
    for (const line of lines(text, INNER)) {
      y += step;
      pdf.text(line, centre ? WIDTH / 2 : MARGIN, y, { align: centre ? 'center' : 'left' });
    }
  };
  const row = ({ label, value, strong }) => {
    const size = strong ? 11 : 8.5;
    const step = size * 0.46;
    font(size, strong);
    const values = lines(value, INNER - pdf.getTextWidth(write(label)) - 3);
    y += 0.5;
    values.forEach((line, index) => {
      y += step;
      if (index === 0) pdf.text(write(label), MARGIN, y);
      pdf.text(line, RIGHT, y, { align: 'right' });
    });
  };
  const tear = () => {
    y += 3;
    pdf.setDrawColor('#9aa59e').setLineWidth(0.3).setLineDashPattern([1.2, 0.9], 0).line(MARGIN, y, RIGHT, y);
    y += 1;
  };

  if (logo) {
    const scale = Math.min(LOGO.width / logo.width, LOGO.height / logo.height);
    const [width, height] = [logo.width * scale, logo.height * scale];
    pdf.addImage(logo.data, 'PNG', (WIDTH - width) / 2, y, width, height, 'logo');
    y += height + 1;
  }
  block(content.shop, { size: 11, bold: true, centre: true });
  content.header.forEach(text => block(text, { centre: true }));
  tear();
  content.facts.forEach(row);
  tear();
  content.goods.forEach(line => { block(line.name); row(line); y += 1.5; });
  if (content.goods.length) tear();
  content.totals.forEach(row);
  if (content.footer) { y += 4; block(content.footer, { centre: true }); }
  return y + MARGIN;
}

/** One page of receipt paper, as long as its content. */
export function buildReceipt(content, logo) {
  const page = height => new jsPDF({ unit: 'mm', format: [WIDTH, height], orientation: height < WIDTH ? 'landscape' : 'portrait', compress: true });
  const pdf = page(draw(page(1000), content, logo));
  pdf.setProperties({ title: printable(`Struk ${content.number}, ${content.shop}`), author: AUTHOR, creator: 'Cuan.Co POS' });
  draw(pdf, content, logo);
  return pdf.output('arraybuffer');
}

/** The logo is about 200 dpi on paper, which keeps even a photo well below 200 KB. */
export async function createReceiptFile(content, logoUrl) {
  return new File([buildReceipt(content, await readLogo(logoUrl, 270, 135))], `struk-${content.number}.pdf`, { type: 'application/pdf' });
}
