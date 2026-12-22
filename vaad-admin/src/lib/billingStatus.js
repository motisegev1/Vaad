// Billing status of a building - the one module every admin screen reads it from.
//
// Source of truth: GET /api/BuildingPayment/admin/billing-overview (getBillingOverview). The server computes the
// state with one function (BillingStatusCalculator + SubscriptionRules in Vaad_Api/Services/SubscriptionService.cs),
// the same rule that locks a building. This module only labels that state and aggregates it, so month cells,
// the current-month status, the KPI counts and the blocked banner can never disagree:
//   - current month cell  = billing.currentStatus (blocked / grace count as unpaid)
//   - "blocked" banner    = billing.currentStatus === 'blocked' (= billing.isLocked)
//   - KPI counts          = counts of billing.currentStatus
import { subscriptionStatusMeta } from './format';

/* ---------- current status (per building) ---------- */

// paid | trial | grace | unpaid | blocked
const CURRENT = {
  paid: { label: 'שולם', tone: 'success', icon: 'check_circle' },
  trial: { label: 'תקופת ניסיון', tone: 'info', icon: 'schedule' },
  grace: { label: 'באיחור (תקופת חסד)', tone: 'warning', icon: 'hourglass_bottom' },
  unpaid: { label: 'לא שולם', tone: 'error', icon: 'cancel' },
  blocked: { label: 'חסום', tone: 'error', icon: 'lock' },
};

export const currentStatusOf = (building) => building?.billing?.currentStatus || 'unpaid';
export const currentStatusMeta = (status) => CURRENT[status] || CURRENT.unpaid;
export const isBlocked = (building) => currentStatusOf(building) === 'blocked';
// "Did not pay this month" = everything that is neither paid nor in trial
export const isUnpaid = (building) => ['unpaid', 'grace', 'blocked'].includes(currentStatusOf(building));

/* ---------- month cells (annual matrix) ---------- */

// paid | pending (bank transfer reported, waiting for the admin) | trial | unpaid | upcoming (not due yet) | none (before the building joined)
const MONTH = {
  paid: { label: 'שולם', icon: 'check_circle', cell: 'bg-light-primary-soft text-light-on-primary-soft', iconClass: 'text-light-primary' },
  pending: { label: 'ממתין לאישור העברה', icon: 'hourglass_top', cell: 'bg-amber-50 text-amber-900', iconClass: 'text-amber-700' },
  trial: { label: 'ניסיון', icon: 'schedule', cell: 'bg-sky-50 text-sky-800', iconClass: 'text-sky-800' },
  unpaid: { label: 'לא שולם', icon: 'cancel', cell: 'bg-light-error-container/60 text-light-on-error-container', iconClass: 'text-light-error' },
  upcoming: { label: 'טרם הגיע מועדו', icon: 'more_horiz', cell: 'text-light-on-surface-variant', iconClass: 'text-light-on-surface-variant' },
  none: { label: 'לפני ההצטרפות', icon: 'remove', cell: 'text-light-outline-variant', iconClass: 'text-light-outline-variant' },
};

export const MONTH_LEGEND = ['paid', 'pending', 'unpaid', 'trial', 'upcoming'];
export const monthStatusMeta = (status) => MONTH[status] || MONTH.none;
export const monthStatuses = (building) => building?.billing?.months || Array(12).fill('none');
export const monthAmount = (building, monthIndex) => Number(building?.billing?.monthAmounts?.[monthIndex]) || 0;

/* ---------- KPIs (dashboard) ---------- */

export function summarizeBilling(buildings) {
  const counts = { total: buildings.length, paid: 0, trial: 0, grace: 0, unpaid: 0, blocked: 0, revenue: 0 };
  buildings.forEach((b) => {
    counts[currentStatusOf(b)] += 1;
    counts.revenue += Number(b.billing?.paidThisMonth) || 0;
  });
  counts.notPaid = counts.unpaid + counts.grace + counts.blocked;
  return counts;
}

// Dashboard filter pills -> predicate on a building
export const STATUS_FILTERS = {
  all: () => true,
  paid: (b) => currentStatusOf(b) === 'paid',
  unpaid: isUnpaid,
  blocked: isBlocked,
  trial: (b) => currentStatusOf(b) === 'trial',
};

/* ---------- subscription + payment labels ---------- */

// Stored SubscriptionStatus (Trial / Active / Overdue / Suspended) -> label. Shown as plan detail only;
// whether the building is paid / blocked always comes from billing.currentStatus.
export function subscriptionMeta(status) {
  switch (status) {
    case 'Trial': return { label: 'תקופת ניסיון', tone: 'info', icon: 'schedule' };
    case 'Active': return { label: 'פעיל', tone: 'success', icon: 'check_circle' };
    case 'Overdue': return { label: 'חריגה מתשלום', tone: 'warning', icon: 'warning' };
    case 'Suspended': return { label: 'מושעה', tone: 'error', icon: 'block' };
    default: return { ...subscriptionStatusMeta(status), icon: 'help' };
  }
}

export function paymentStatusMeta(status) {
  switch (status) {
    case 'Completed': return { label: 'הושלם', tone: 'success', icon: 'check_circle' };
    case 'Failed': return { label: 'נכשל', tone: 'error', icon: 'error' };
    case 'Pending': return { label: 'ממתין', tone: 'info', icon: 'schedule' };
    case 'Refunded': return { label: 'הוחזר', tone: 'neutral', icon: 'undo' };
    default: return { label: status || 'לא ידוע', tone: 'neutral', icon: 'help' };
  }
}

// Payment methods of the admin payment modal (values as stored in PaymentApps.PaymentMethod)
// Methods the admin can record. No credit-card support for now (the server accepts only these three).
export const PAYMENT_METHODS = [
  { value: 'BankTransfer', label: 'העברה בנקאית', icon: 'account_balance' },
  { value: 'Cash', label: 'מזומן', icon: 'payments' },
  { value: 'Check', label: 'צ׳ק', icon: 'receipt_long' },
];

// Labels also cover older payments recorded by credit card
const METHOD_LABELS = { CreditCard: 'אשראי', ...Object.fromEntries(PAYMENT_METHODS.map((m) => [m.value, m.label])) };

export const paymentMethodLabel = (method) => METHOD_LABELS[method] || method || '-';

/* ---------- dates ('yyyy-mm-dd', local time - DatePicker format) ---------- */

export function toIsoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export const todayIso = () => toIsoDate(new Date());

export function addDaysIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return toIsoDate(new Date(y, m - 1, d + days));
}

export function addMonthsIso(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  return toIsoDate(new Date(y, m - 1 + months, d));
}

/* ---------- building helpers ---------- */

export const buildingName = (b) => `${b?.address ?? ''} ${b?.addressNumber ?? ''}`.trim();
export const buildingFullName = (b) => [buildingName(b), b?.city].filter(Boolean).join(', ');
