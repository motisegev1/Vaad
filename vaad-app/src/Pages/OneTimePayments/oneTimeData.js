import { ils, isPendingCheck, methodShort } from '../Payments/PaymentsView';

/*
 * The rows of the one-time payments screen. A row is what one apartment owes in one collection, with its payments.
 * A row without chargeId is a payment recorded before the collections existed (or imported): it has no target.
 */

export const STATUS_LABELS = { paid: 'שולם', partial: 'חלקי', unpaid: 'טרם שולם' };

const cents = (n) => Math.round((Number(n) || 0) * 100);

export const balanceOf = (row) => Math.max(0, cents(row.amount) - cents(row.paid)) / 100;
export const statusOf = (row) => (balanceOf(row) === 0 ? 'paid' : cents(row.paid) > 0 ? 'partial' : 'unpaid');
export const purposeOf = (row) => row.purpose || 'ללא מטרה';
export const pendingChecksOf = (row) => row.payments.filter(isPendingCheck).length;
export const methodsOf = (row) => [...new Set(row.payments.map((p) => methodShort(p.paymentMethod)).filter(Boolean))];

const sum = (rows, value) => rows.reduce((total, row) => total + cents(value(row)), 0) / 100;

/** 'yyyy-mm-dd' of today, on the user's clock. */
export const todayIso = (now = new Date()) =>
  [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');

export const isOverdue = (row, today = todayIso()) => !!row.dueDate && row.dueDate.slice(0, 10) < today && balanceOf(row) > 0;

export const matchesStatus = (row, status) => {
  if (status === 'paid') return balanceOf(row) === 0;
  if (status === 'unpaid') return balanceOf(row) > 0; // also who paid only a part
  if (status === 'pendingChecks') return pendingChecksOf(row) > 0;
  return true;
};

export const matchesText = (row, text) => {
  const query = text.trim().toLowerCase();
  if (!query) return true;
  return [row.tenantName, row.apartmentNumber, `דירה ${row.apartmentNumber}`, purposeOf(row)].some((value) => String(value ?? '').toLowerCase().includes(query));
};

/**
 * The numbers above the table. Payments without a collection have no target, so they are counted apart (untargeted)
 * and don't change the percentage. An apartment counts as paid once all its charges here are settled.
 */
export const summaryOf = (rows) => {
  const charges = rows.filter((row) => row.chargeId);
  const apartments = new Set(charges.map((row) => row.apartmentId));
  const owing = new Set(charges.filter((row) => balanceOf(row) > 0).map((row) => row.apartmentId));
  const target = sum(charges, (row) => row.amount);
  const collected = sum(charges, (row) => row.paid);
  return {
    target,
    collected,
    // Rounded down: 100% only when everything was collected
    percent: target > 0 ? Math.min(100, Math.floor((collected / target) * 100)) : 0,
    apartments: apartments.size,
    paidApartments: apartments.size - owing.size,
    owingApartments: owing.size,
    balance: sum(charges, balanceOf),
    untargetedApartments: new Set(rows.filter((row) => !row.chargeId).map((row) => row.apartmentId)).size,
    untargeted: sum(rows.filter((row) => !row.chargeId), (row) => row.paid),
  };
};

/** What the screen shows: every row, the rows recorded without a collection, or (a collection id) one collection. */
export const ALL_COLLECTIONS = 'all';
export const NO_COLLECTION = 'none';
export const inScope = (row, scope) => scope === ALL_COLLECTIONS || (scope === NO_COLLECTION ? !row.chargeId : row.collectionId === scope);

/** Collection id -> { target, apartments }: what all its apartments owe together, and how many they are. */
export const collectionTotals = (rows) => {
  const totals = new Map();
  rows.filter((row) => row.chargeId).forEach((row) => {
    const { target = 0, apartments = 0 } = totals.get(row.collectionId) || {};
    totals.set(row.collectionId, { target: (cents(target) + cents(row.amount)) / 100, apartments: apartments + 1 });
  });
  return totals;
};

const byApartment = (a, b) => String(a.apartmentNumber).localeCompare(String(b.apartmentNumber), 'he', { numeric: true });

/** The latest collection first, by apartment inside it; payments without a collection last. */
export const sortRows = (rows) => [...rows].sort((a, b) =>
  (b.dueDate || '').localeCompare(a.dueDate || '') || (b.collectionId || 0) - (a.collectionId || 0) || byApartment(a, b));

export const displayDate = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

/** The groups ReceiptsDialog reads: the row's payments, by year. */
export const receiptGroups = (row) => {
  const years = new Map();
  row.payments.forEach((payment) => years.set(payment.paymentYear, [...(years.get(payment.paymentYear) || []), payment]));
  return [...years].sort(([a], [b]) => b - a).map(([year, paymentDetails]) => ({
    year, paymentDetails, apartmentNumber: row.apartmentNumber, tenantName: row.tenantName, tenantEmail: row.email,
  }));
};

export const COLUMNS = [
  { key: 'tenant', label: 'דייר', value: (row) => row.tenantName },
  { key: 'apartment', label: 'דירה', value: (row) => row.apartmentNumber, exact: true },
  { key: 'purpose', label: 'מטרת התשלום', value: purposeOf },
  { key: 'due', label: 'תאריך יעד', value: (row) => displayDate(row.dueDate) },
  { key: 'amount', label: 'סכום', value: (row) => [ils(row.amount), row.amount] },
  { key: 'status', label: 'סטטוס', value: (row) => STATUS_LABELS[statusOf(row)], type: 'chips', options: Object.values(STATUS_LABELS) },
  { key: 'method', label: 'אמצעי תשלום', value: (row) => [...methodsOf(row), ...(pendingChecksOf(row) > 0 ? ['צ׳ק שלא נפרע'] : [])], type: 'chips' },
];

export const excelRows = (rows) => rows.map((row) => ({
  'דייר': row.tenantName || '',
  'דירה': row.apartmentNumber,
  'מטרת התשלום': purposeOf(row),
  'תאריך יעד': displayDate(row.dueDate),
  'סכום': row.amount,
  'שולם': row.paid,
  'יתרה': balanceOf(row),
  'סטטוס': STATUS_LABELS[statusOf(row)],
  'אמצעי תשלום': methodsOf(row).join(', '),
  'תאריך תשלום': row.payments.map((p) => displayDate(p.date)).join(', '),
  'מספר קבלה': row.payments.map((p) => p.paymentID).join(', '),
}));
