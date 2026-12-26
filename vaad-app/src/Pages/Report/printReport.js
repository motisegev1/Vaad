import { toast } from '../../components/ui/feedback';
import { balanceText, collectionPercent, collectionText, expenseText, incomeText, money, monthName, openMonthsText, periodName } from './reportFormat';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const amount = (value) => `<td class="n"><bdi dir="ltr">${money(value)}</bdi></td>`;
const cell = (value) => `<td>${escapeHtml(value)}</td>`;
const table = (title, heads, rows, foot = '') => `
  <h2>${escapeHtml(title)}</h2>
  ${rows.length === 0 ? '<p>אין נתונים בתקופה הזו.</p>' : `<table>
    <thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r}</tr>`).join('')}${foot && `<tr class="total">${foot}</tr>`}</tbody>
  </table>`}`;
const lines = (title, items, textOf, total) => table(title, ['סעיף', 'פירוט', 'סכום'],
  items.map((line) => cell(textOf(line).title) + cell(textOf(line).sub) + amount(line.total)),
  `<td colspan="2">סה"כ</td>${amount(total)}`);

export const reportHtml = (report, buildingName) => {
  const { collection } = report;
  const figure = (label, value, sub) => `<div><span>${label}</span><strong><bdi dir="ltr">${escapeHtml(value)}</bdi></strong><span>${escapeHtml(sub)}</span></div>`;
  return `<!DOCTYPE html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${escapeHtml(`דוח כספי ${buildingName} ${periodName(report)}`)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: Assistant, Arial, sans-serif; color: #0f172a; font-size: 12px; margin: 0; }
  h1 { font-size: 20px; margin: 0 0 2px; } h2 { font-size: 14px; margin: 20px 0 6px; break-after: avoid; } p { margin: 0; color: #475569; }
  .figures { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 14px; }
  .figures div { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 2px; }
  .figures strong { font-size: 17px; } .figures span { color: #475569; }
  table { width: 100%; border-collapse: collapse; } tr { break-inside: avoid; }
  th, td { text-align: right; padding: 5px 6px; border-bottom: 1px solid #e2e8f0; vertical-align: top; } th { background: #f1f5f9; }
  .n { white-space: nowrap; } .total td { font-weight: 700; border-top: 2px solid #94a3b8; }
</style></head><body>
  <h1>דוח כספי: ${escapeHtml(periodName(report))}</h1>
  <p>${escapeHtml(buildingName)}${buildingName ? ' · ' : ''}הופק ב-${new Date().toLocaleDateString('he-IL')} · הכנסות וגבייה לפי החודש שעבורו נרשם התשלום, הוצאות לפי תאריך ההוצאה</p>
  <div class="figures">
    ${figure('יתרה נטו', money(report.balance, true), balanceText(report))}
    ${figure('הכנסות', money(report.income), `תקופה קודמת: ${money(report.previous.income)}`)}
    ${figure('הוצאות', money(report.expenses), `תקופה קודמת: ${money(report.previous.expenses)}`)}
    ${figure('שיעור גבייה', collectionPercent(report) ?? '—', collectionText(report))}
  </div>
  ${report.month === null ? table('סיכום לפי חודש', ['חודש', 'הכנסות', 'הוצאות', 'יתרה'],
    report.months.map((m) => cell(monthName(m.month)) + amount(m.income) + amount(m.expenses) + amount(m.balance)),
    `<td>סה"כ</td>${amount(report.income)}${amount(report.expenses)}${amount(report.balance)}`) : ''}
  ${lines('הכנסות', report.incomeLines, incomeText, report.income)}
  ${lines('הוצאות', report.expenseLines, expenseText, report.expenses)}
  ${table('הוצאות לפי קטגוריה', ['קטגוריה', 'חלק מההוצאות', 'סכום'], report.categories.map((c) => cell(c.name) + cell(`${c.percent}%`) + amount(c.total)))}
  ${collection ? table('יתרות פתוחות לגבייה', ['דירה', 'דיירים', 'חודשים פתוחים', 'סכום חוב'],
    collection.debts.map((d) => cell(d.apartment) + cell(d.names.join(', ')) + cell(openMonthsText(d)) + (d.fee > 0 ? amount(d.debt) : cell('לא הוגדר סכום'))),
    `<td colspan="3">סה"כ</td>${amount(collection.totalDebt)}`) : ''}
</body></html>`;
};

/** Opens the report in its own window with the print dialog, where it can be saved as a PDF */
export const printReport = (report, buildingName) => {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    toast.error('חלון הדוח נחסם על ידי הדפדפן', 'יש לאשר חלונות קופצים ולנסות שוב.');
    return;
  }
  printWindow.document.write(reportHtml(report, buildingName));
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => printWindow.print(), 250);
};
