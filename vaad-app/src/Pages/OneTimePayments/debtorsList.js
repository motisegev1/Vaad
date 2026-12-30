import { escapeHtml } from '../../utils/escapeHtml';
import { ils } from '../Payments/PaymentsView';
import { balanceOf, purposeOf } from './oneTimeData';

/* The rows that still have a balance, as a WhatsApp message and as a page to print. title: the chosen purpose, or ''. */

const total = (rows) => ils(rows.reduce((sum, row) => sum + balanceOf(row), 0));
const heading = (title) => `דיירים שטרם הסדירו תשלום חד־פעמי${title ? ` — ${title}` : ''}`;

export const debtorsMessage = (rows, { title, address, withPhones }) => [
  withPhones ? `🏠 *${heading(title)}*` : `🔔 *תזכורת: תשלום חד־פעמי שטרם הוסדר${title ? ` — ${title}` : ''}*`,
  address && `📍 ${address}`,
  `📅 ${new Date().toLocaleDateString('he-IL')}`,
  '',
  `• חיובים פתוחים: ${rows.length}`,
  `• סה"כ יתרה: ${total(rows)}`,
  '',
  ...rows.flatMap((row, i) => [
    `${i + 1}. *דירה ${row.apartmentNumber}*${row.tenantName ? ` - ${row.tenantName}` : ''}`,
    `   💰 ${ils(balanceOf(row))}${title ? '' : ` (${purposeOf(row)})`}`,
    withPhones && (row.phone ? `   📞 ${row.phone}` : '   ❌ אין מספר טלפון'),
  ]),
  !withPhones && '\nנודה להסדרת התשלום בהקדם. תודה, ועד הבית',
].filter((line) => line !== false && line !== undefined && line !== null).join('\n');

/** False when the browser blocked the window. */
export const printDebtors = (rows, { title, address }) => {
  const page = window.open('', '_blank');
  if (!page) return false;
  const cell = (value) => `<td>${escapeHtml(value || '—')}</td>`;
  page.document.write(`<!DOCTYPE html>
<html dir="rtl" lang="he"><head><meta charset="UTF-8"><title>${escapeHtml(heading(title))}</title><style>
  body { font-family: Assistant, Arial, sans-serif; margin: 24px; color: #0f172a; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  p { margin: 0 0 16px; color: #475569; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 8px; text-align: right; border-bottom: 1px solid #cbd5e1; }
  tr { break-inside: avoid; }
</style></head><body>
  <h1>${escapeHtml(heading(title))}</h1>
  <p>${escapeHtml([address, new Date().toLocaleDateString('he-IL'), `חיובים פתוחים: ${rows.length}`, `סה"כ יתרה: ${total(rows)}`].filter(Boolean).join(' • '))}</p>
  <table><thead><tr><th>דירה</th><th>דייר</th><th>טלפון</th><th>אימייל</th><th>מטרת התשלום</th><th>יתרה</th></tr></thead><tbody>
  ${rows.map((row) => `<tr>${cell(row.apartmentNumber)}${cell(row.tenantName)}${cell(row.phone)}${cell(row.email)}${cell(purposeOf(row))}${cell(ils(balanceOf(row)))}</tr>`).join('')}
  </tbody></table></body></html>`);
  page.document.close();
  page.focus();
  setTimeout(() => page.print(), 250);
  return true;
};
