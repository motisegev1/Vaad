// Display helpers shared by every admin screen.

// dd/mm/yyyy, or '-' for empty / invalid / DateTime.MinValue (year <= 1970) values from the API.
export function formatDate(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime()) || d.getFullYear() <= 1970) return '-';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

// ₪1,234 (he-IL grouping); '-' when there is no amount.
export function ils(value, { empty = '-' } = {}) {
  if (value === null || value === undefined || value === '') return empty;
  const n = Number(value);
  if (Number.isNaN(n)) return empty;
  const abs = Math.abs(n).toLocaleString('he-IL', { maximumFractionDigits: 2 });
  return n < 0 ? `-₪${abs}` : `₪${abs}`;
}

export const fmtNumber = (n) => Number(n || 0).toLocaleString('he-IL');

export const HEBREW_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

export const monthName = (month) => HEBREW_MONTHS[Number(month) - 1] || String(month ?? '');

// Case-insensitive "contains" over several fields.
export function matches(search, ...fields) {
  const q = String(search || '').trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => f !== null && f !== undefined && String(f).toLowerCase().includes(q));
}

// Subscription status from the API (Active / Trial / Expired / ...) -> Hebrew label + tone for <StatusPill>.
export function subscriptionStatusMeta(status) {
  switch (status) {
    case 'Active': return { label: 'פעיל', tone: 'success' };
    case 'Trial': return { label: 'ניסיון', tone: 'info' };
    case 'Expired': return { label: 'פג תוקף', tone: 'error' };
    case 'Cancelled':
    case 'Canceled': return { label: 'בוטל', tone: 'neutral' };
    case 'Suspended': return { label: 'מושהה', tone: 'warning' };
    default: return { label: status && status !== 'Unknown' ? status : 'לא ידוע', tone: 'neutral' };
  }
}
