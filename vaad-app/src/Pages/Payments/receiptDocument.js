import vaadIcon from '../../img/vaad-icon.svg';

/*
 * One receipt as data, and its A4 page for printing and for a PDF file.
 * The page is drawn on a canvas and saved as a picture inside the PDF: the browser itself lays out the Hebrew
 * (right to left, with numbers in the right order), so no PDF library or embedded font is needed.
 */

export const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const CHECK_METHOD = "צ'ק";
const METHOD_NAMES = { Cash: 'מזומן', 'Credit Card': 'כרטיס אשראי' };

export const money = (value) => {
  const n = Number(value) || 0;
  return `${n < 0 ? '-' : ''}₪${Math.abs(n).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** DD.MM.YYYY. The server saves this time in UTC, without marking it. */
const recordedDate = (value) => {
  if (!value) return '';
  const date = new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) return '';
  return [date.getDate(), date.getMonth() + 1].map((n) => String(n).padStart(2, '0')).concat(date.getFullYear()).join('.');
};

/** The receipt of a payment from the payments list. */
export const receiptOf = (payment) => {
  const paidFor = new Date(payment.date);
  const month = payment.paymentMonth || paidFor.getMonth() + 1;
  const year = payment.paymentYear || paidFor.getFullYear();
  const type = (payment.paymentType || '').trim();
  const isCheck = payment.paymentMethod === CHECK_METHOD;
  const period = `${MONTH_NAMES[month - 1] || ''} ${year}`.trim();
  const oneTime = type.includes('חד פעמי');
  return {
    id: payment.paymentID,
    month,
    period,
    oneTime,
    charge: `${oneTime ? 'תשלום חד פעמי' : 'דמי ועד בית'} — ${period}`,
    amount: Number(payment.amount) || 0,
    recordedOn: recordedDate(payment.createdAt),
    updatedOn: recordedDate(payment.receiptUpdatedAt), // the payment's details were changed after it was recorded
    tenantName: payment.tenantName || '',
    apartment: String(payment.apartmentNumber ?? ''),
    method: METHOD_NAMES[payment.paymentMethod] || payment.paymentMethod || '',
    checkNumber: isCheck ? payment.checkNumber || '' : '',
    checkNotCleared: isCheck && payment.checkStatus !== 'cleared',
    reference: payment.referenceNumber || '',
    details: (payment.additionalDetails || '').trim(),
    emailFile: payment.emailFilePath || '', // the saved copy of the confirmation e-mail (saved before sending)
  };
};

export const CHECK_NOTE = "התשלום בצ'ק שטרם נפרע. הקבלה בכפוף לפירעון הצ'ק.";

/** The lines of the receipt, the same on the screen and on paper. ltr: a number, date or code. */
export const receiptLines = (receipt) => [
  { label: 'התקבל מאת', value: receipt.tenantName },
  { label: 'דירה', value: receipt.apartment, ltr: true },
  { label: 'תאריך הפקה', value: receipt.recordedOn, ltr: true },
  { label: 'עודכנה בתאריך', value: receipt.updatedOn, ltr: true },
  { label: 'אמצעי תשלום', value: receipt.method },
  { label: "מספר צ'ק", value: receipt.checkNumber, ltr: true },
  { label: 'מספר אסמכתא', value: receipt.reference, ltr: true },
  { label: 'פרטים נוספים', value: receipt.details },
].filter((line) => line.value);

/* ---------- the A4 page ---------- */

const PAGE = { width: 794, height: 1123, scale: 2, margin: 72 };
const COLOR = { text: '#0f172a', muted: '#475569', line: '#cbd5e1', primary: '#047857', noteText: '#92400e' };
const HEADLINE = 'Heebo, Arial, sans-serif';
const BODY = 'Assistant, Arial, sans-serif';

const loadImage = (src) => new Promise((resolve) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => resolve(null); // a receipt without the logo is better than no receipt
  image.src = src;
});

// The fonts come from the network: without this the first page could be drawn with a different font
const loadAssets = async () => {
  const fonts = [`700 26px Heebo`, `400 17px Assistant`, `600 17px Assistant`];
  await Promise.all(fonts.map((font) => document.fonts?.load(font, 'אב 12 ₪').catch(() => null)));
  return loadImage(vaadIcon);
};

const wrapText = (ctx, text, maxWidth) => {
  const lines = [];
  text.split(/\r?\n/).forEach((paragraph) => {
    let line = '';
    paragraph.split(/\s+/).filter(Boolean).forEach((word) => {
      let rest = word;
      if (line && ctx.measureText(`${line} ${rest}`).width <= maxWidth) { line = `${line} ${rest}`; return; }
      if (line) lines.push(line);
      while (ctx.measureText(rest).width > maxWidth) { // one word wider than the line
        let cut = rest.length - 1;
        while (cut > 1 && ctx.measureText(rest.slice(0, cut)).width > maxWidth) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    });
    if (line) lines.push(line);
  });
  return lines;
};

const drawReceipt = (receipt, committee, logo) => {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE.width * PAGE.scale;
  canvas.height = PAGE.height * PAGE.scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(PAGE.scale, PAGE.scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);

  const right = PAGE.width - PAGE.margin;
  const left = PAGE.margin;
  const text = (value, x, y, { font, color = COLOR.text, align = 'right', ltr = false }) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.direction = ltr ? 'ltr' : 'rtl';
    ctx.fillText(value, x, y);
  };
  const rule = (y, color = COLOR.line) => { ctx.fillStyle = color; ctx.fillRect(left, y, right - left, 1); };

  // Committee and receipt number
  let y = PAGE.margin;
  if (logo) ctx.drawImage(logo, right - 48, y, 48, 48);
  const nameX = logo ? right - 62 : right;
  text('ועד הבית', nameX, y + 21, { font: `700 22px ${HEADLINE}` });
  ctx.font = `400 16px ${BODY}`;
  const address = wrapText(ctx, committee, nameX - left - 170);
  address.forEach((line, i) => text(line, nameX, y + 44 + i * 21, { font: `400 16px ${BODY}`, color: COLOR.muted }));
  text('קבלה', left, y + 21, { font: `700 22px ${HEADLINE}`, align: 'left' });
  text(`#${receipt.id}`, left, y + 46, { font: `600 18px ${BODY}`, color: COLOR.muted, align: 'left', ltr: true });
  y += 72 + Math.max(0, address.length - 1) * 21;
  rule(y);

  // Details
  y += 14;
  const valueX = right - 170;
  receiptLines(receipt).forEach((line) => {
    ctx.font = `600 17px ${BODY}`;
    const rows = wrapText(ctx, line.value, valueX - left).slice(0, 12);
    text(line.label, right, y + 24, { font: `400 17px ${BODY}`, color: COLOR.muted });
    rows.forEach((row, i) => text(row, valueX, y + 24 + i * 23, { font: `600 17px ${BODY}`, ltr: line.ltr }));
    y += 38 + (rows.length - 1) * 23;
  });

  // The charge and the total
  y += 14;
  rule(y);
  text('פירוט החיוב', right, y + 32, { font: `400 16px ${BODY}`, color: COLOR.muted });
  text(receipt.charge, right, y + 62, { font: `600 18px ${BODY}` });
  text(money(receipt.amount), left, y + 62, { font: `600 18px ${BODY}`, align: 'left', ltr: true });
  y += 86;
  rule(y, COLOR.primary);
  text('סה"כ שולם', right, y + 42, { font: `700 22px ${HEADLINE}` });
  text(money(receipt.amount), left, y + 42, { font: `700 28px ${HEADLINE}`, color: COLOR.primary, align: 'left', ltr: true });
  y += 64;
  rule(y, COLOR.primary);
  if (receipt.checkNotCleared) text(CHECK_NOTE, right, y + 38, { font: `600 16px ${BODY}`, color: COLOR.noteText });
  return canvas;
};

const toJpeg = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('יצירת הקבלה נכשלה. אנא נסה שוב.'))), 'image/jpeg', 0.92);
});

// One page at a time: a full year of open canvases is too much memory for a phone
const receiptPages = async (receipts, committee) => {
  const logo = await loadAssets();
  const pages = [];
  for (const receipt of receipts) {
    const canvas = drawReceipt(receipt, committee, logo);
    pages.push(await toJpeg(canvas));
    canvas.width = 0;
    canvas.height = 0;
  }
  return pages;
};

/** A PDF file of full-page A4 pictures. */
const pdfOfPages = (jpegs) => {
  const parts = [];
  const offsets = [];
  let length = 0;
  const add = (part) => { parts.push(part); length += typeof part === 'string' ? part.length : part.size; }; // the strings are ASCII only
  const object = (id, ...body) => {
    offsets[id] = length;
    add(`${id} 0 obj\n`);
    body.forEach(add);
    add('\nendobj\n');
  };
  const pageId = (i) => 3 + i * 3;
  add('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${jpegs.length} /Kids [${jpegs.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`);
  jpegs.forEach((jpeg, i) => {
    const id = pageId(i);
    const draw = 'q 595.28 0 0 841.89 0 0 cm /Im Do Q';
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    object(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(
      id + 2,
      `<< /Type /XObject /Subtype /Image /Width ${PAGE.width * PAGE.scale} /Height ${PAGE.height * PAGE.scale} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`,
      jpeg,
      '\nendstream',
    );
  });
  const xref = length;
  const count = offsets.length;
  add(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
};

/** Saves the receipts as one PDF file, a page for each. */
export const downloadReceiptsPdf = async (receipts, committee, fileName) => {
  const url = URL.createObjectURL(pdfOfPages(await receiptPages(receipts, committee)));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.replace(/[\\/:*?"<>|]+/g, '-');
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

/** Opens the receipt in its own window with the print dialog. */
export const printReceipt = async (receipt, committee) => {
  // Opened before the page is ready: after an await the browser blocks it as a popup
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('הדפדפן חסם את חלון ההדפסה. יש לאפשר חלונות קופצים לאתר, או להוריד את הקבלה כ-PDF.');
  try {
    const url = URL.createObjectURL((await receiptPages([receipt], committee))[0]);
    printWindow.document.write(`<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>קבלה ${Number(receipt.id)}</title>
<style>@page { size: A4; margin: 0; } body { margin: 0; } img { display: block; width: 100%; max-width: 210mm; margin: 0 auto; }</style></head>
<body><img alt="קבלה ${Number(receipt.id)}"></body></html>`);
    printWindow.document.close();
    const image = printWindow.document.querySelector('img');
    image.onload = () => { printWindow.focus(); printWindow.print(); };
    image.src = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    printWindow.close();
    throw error;
  }
};
