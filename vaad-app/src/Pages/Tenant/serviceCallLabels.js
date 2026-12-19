// Shared labels for service calls (tenant portal + vaad screen)
export const SERVICE_CALL_CATEGORIES = ['מעלית', 'חשמל ותאורה', 'ניקיון ואחזקה', 'אינסטלציה', 'שער חניה', 'כללי'];

export const SERVICE_CALL_STATUS = {
  Open: { label: 'נפתחה', className: 'bg-light-primary-soft text-light-on-primary-soft' },
  InProgress: { label: 'בטיפול', className: 'bg-[#FFF4E5] text-[#7A4B00]' },
  Resolved: { label: 'טופלה', className: 'bg-[#E3F4EF] text-[#00513F]' },
  Closed: { label: 'נסגרה', className: 'bg-light-surface-container-high text-light-on-surface-variant' },
};

export const URGENCY = {
  Normal: { label: 'דחיפות רגילה' },
  High: { label: 'דחיפות גבוהה' },
};

export const isOpenStatus = (s) => s === 'Open' || s === 'InProgress';

// utc=true for server timestamps (CreatedAt etc. are UTC without a zone suffix);
// utc=false for business dates such as a payment date.
export const formatDate = (value, utc = true) => {
  if (!value) return '';
  const hasZone = /Z|[+-]\d\d:\d\d$/.test(value);
  const d = new Date(utc && !hasZone ? value + 'Z' : value);
  if (isNaN(d)) return '';
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

export const formatIls = (n) => {
  const v = Number(n) || 0;
  return `${v < 0 ? '-' : ''}₪${Math.abs(v).toLocaleString('he-IL', { maximumFractionDigits: 2 })}`;
};
