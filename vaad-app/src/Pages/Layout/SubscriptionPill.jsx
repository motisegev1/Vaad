import React from 'react';
import { Icon } from '../../components/ui/kit';

// Header reminder that the subscription is about to end: icon, "המנוי מסתיים בעוד X ימים", and a "חידוש מנוי" button that
// opens #/subscription-payment. Shown only in the last RENEWAL_REMINDER_DAYS days (trial or paid); with more time left there
// is nothing to do, so nothing is shown. The exact date is in the tooltip.
// A late building has no pill: SubscriptionToast.jsx asks for the payment.
// status comes from subscriptionPillStatus() below (shared with the "מנוי ותשלום" item of the side menu).

const DAY_MS = 1000 * 60 * 60 * 24;
export const TRIAL_WARNING_DAYS = 5;
export const RENEWAL_REMINDER_DAYS = 14;

const validDate = (value) => {
  if (!value || String(value).startsWith('0001-01-01')) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) || d.getFullYear() <= 1970 ? null : d;
};

const formatDate = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

/*
 * The last calendar day the subscription still covers. The end is exclusive: a payment due at 1.2 00:00 covers up to and
 * including 31.1, and the building is late from 1.2.
 */
const lastDayOf = (end) => {
  const last = new Date(end.getTime() - 1);
  return new Date(last.getFullYear(), last.getMonth(), last.getDate());
};

// Calendar days from today to the last covered day: 0 = it ends today (rounded, because of daylight saving changes)
const calendarDaysLeft = (end, now) => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((lastDayOf(end) - today) / DAY_MS));
};

export const daysText = (n) => (n === 1 ? 'יום אחד' : `${n} ימים`);

/*
 * Status of one building for the pill and the side menu, from the corrected status the Layout computes
 * (calculateCorrectSubscriptionStatus: expired only when BOTH the trial and the paid period are over).
 * Returns null when the status is unknown (nothing is shown then).
 *   { kind: 'trial' | 'active' | 'late', days, endDate, noDate? }
 *   trial / active: calendar days left, 0 = ends today · late: days since the period ended
 */
export function subscriptionPillStatus(corrected) {
  if (!corrected) return null;
  const trialEnd = validDate(corrected.trialEndDate);
  const paymentDue = validDate(corrected.nextPaymentDue);
  const now = new Date();

  if (corrected.isExpired) {
    const ended = [trialEnd, paymentDue].filter(Boolean).sort((a, b) => b - a)[0] || null;
    const daysLate = ended ? Math.max(1, Math.floor((now - ended) / DAY_MS)) : null;
    return { kind: 'late', days: daysLate ?? 0, endDate: ended, noDate: !ended };
  }

  const { trialActive, paymentActive, trialDaysRemaining, paymentDaysRemaining } = corrected.details || {};
  // The period that keeps the building open the longest decides (a paid month during the trial = active)
  const useTrial = trialActive && (!paymentActive || trialDaysRemaining >= paymentDaysRemaining);
  const endDate = useTrial ? trialEnd : paymentDue;
  if (!endDate) return null;
  return { kind: useTrial ? 'trial' : 'active', days: calendarDaysLeft(endDate, now), endDate };
}

export const showRenewalReminder = (status) =>
  !!status && status.kind !== 'late' && status.days >= 0 && status.days <= RENEWAL_REMINDER_DAYS;

export const renewalText = (days) => (days === 0 ? 'המנוי מסתיים היום' : `המנוי מסתיים בעוד ${daysText(days)}`);

// fullWidth: the mobile layout, a row of its own under the header with a larger button
export default function SubscriptionPill({ status, onGoToPayment, fullWidth = false }) {
  if (!showRenewalReminder(status)) return null;
  const subject = status.kind === 'trial' ? 'תקופת הניסיון בתוקף' : 'המנוי בתוקף';

  return (
    <div
      title={`${subject} עד ${formatDate(lastDayOf(status.endDate))}`}
      className={`tw inline-flex items-center gap-gutter-sm p-1 rounded-full border border-light-outline-variant bg-light-surface-container-low whitespace-nowrap font-label text-label-lg text-light-on-surface dark:bg-dark-surface-container dark:border-dark-outline-variant dark:text-dark-on-surface ${fullWidth ? 'w-full' : ''}`}
    >
      <span className="w-7 h-7 shrink-0 rounded-full inline-flex items-center justify-center bg-light-primary-soft text-light-on-primary-soft dark:bg-dark-surface-container-high dark:text-dark-primary">
        <Icon name="calendar_clock" className="text-[18px]" />
      </span>
      <span className={fullWidth ? 'flex-1 min-w-0 truncate' : ''}>{renewalText(status.days)}</span>
      <button
        type="button"
        onClick={() => onGoToPayment?.()}
        className={`${fullWidth ? 'h-9 px-gutter-lg' : 'h-7 px-gutter-md'} shrink-0 rounded-full inline-flex items-center justify-center bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 dark:bg-dark-primary dark:text-dark-on-primary`}
      >
        חידוש מנוי
      </button>
    </div>
  );
}
