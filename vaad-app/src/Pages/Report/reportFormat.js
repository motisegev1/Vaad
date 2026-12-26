export const monthName = (month, style = 'long') => new Date(2026, month - 1).toLocaleDateString('he-IL', { month: style });
export const periodName = ({ year, month }) => (month === null ? `שנת ${year}` : `${monthName(month)} ${year}`);

export const money = (value, signed = false) => {
  const rounded = Math.round(value || 0);
  return `${rounded < 0 ? '-' : signed && rounded > 0 ? '+' : ''}₪${Math.abs(rounded).toLocaleString('he-IL')}`;
};
export const shortDate = (value) => new Date(value).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** The main text and the small text of a line in the income / expense lists */
export const incomeText = (line) => ({
  title: [line.type, line.apartment && `דירה ${line.apartment}`].filter(Boolean).join(' · '),
  sub: [line.name, line.count > 1 ? `${line.count} תשלומים` : `עבור ${new Date(line.date).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })}`].filter(Boolean).join(' · '),
});
export const expenseText = (line) => ({
  title: line.description || line.category,
  sub: [line.description && line.category, line.supplier, line.count > 1 ? `${line.count} פעמים` : shortDate(line.date)].filter(Boolean).join(' · '),
});

export const balanceText = (report) => (report.balance >= 0 ? 'עודף' : 'חריגה');
export const openMonthsText = (debt) => debt.openMonths.map((m) => monthName(m)).join(', ');

/** "8 מתוך 10 דירות שילמו", or why there is no figure */
export const collectionText = ({ month, collection }) => {
  if (!collection) return 'לא הצלחנו לטעון את נתוני הגבייה';
  if (collection.apartments === 0) return 'אין דירות עם דיירים רשומים';
  if (collection.percent === null) return 'אין חודשים לגבייה בתקופה הזו';
  return `${collection.settled} מתוך ${collection.apartments} דירות ${month === null ? 'ללא חוב' : 'שילמו'}`;
};
export const collectionPercent = ({ collection }) => (collection?.percent == null ? null : `${collection.percent}%`);
