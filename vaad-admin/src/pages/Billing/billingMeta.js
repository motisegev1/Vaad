// Labels for subscription billing data (same texts as the old vaad-app Billing components).
import { subscriptionStatusMeta } from '../../lib/format';

export const cardClass = 'rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg';

// Subscription status -> { label, tone, icon }. 'Overdue' and 'Suspended' use the old SubscriptionStatus texts.
export function billingStatusMeta(status) {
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

export const PAYMENT_METHODS = [
  { value: 'CreditCard', label: 'כרטיס אשראי', icon: 'credit_card' },
  { value: 'BankTransfer', label: 'העברה בנקאית', icon: 'account_balance' },
  { value: 'Cash', label: 'מזומן', icon: 'payments' },
  { value: 'Check', label: "צ'ק", icon: 'receipt_long' },
];

export const paymentMethodLabel = (method) => PAYMENT_METHODS.find((m) => m.value === method)?.label || method || '-';

// check-access returns English reasons; show them in Hebrew (unknown ones as they are).
const ACCESS_REASONS = {
  'No subscription found': 'לא נמצא מנוי לבניין',
  'Trial period expired': 'תקופת הניסיון הסתיימה',
  'Payment overdue': 'התשלום עבר את מועד הפירעון',
  'Subscription suspended': 'המנוי מושעה',
  'Unknown reason': 'סיבה לא ידועה',
};
export const accessReasonText = (reason) => ACCESS_REASONS[reason] || reason || '';

// Today as 'yyyy-mm-dd' in local time (DatePicker format).
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDaysIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
