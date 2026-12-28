import React from 'react';
import { Icon } from '../../components/ui/kit';

// Header subscription status, shown next to the bell while the subscription is valid: one 36px pill (dot + short text + arrow).
// A click always goes straight to #/subscription-payment. The exact date is in the tooltip.
//   trial  -> "תקופת ניסיון · נותרו X ימים" (indigo; warning colour under 5 days)
//   active -> "מנוי פעיל · לחידוש מראש" (amber when the payment is due within 3 days)
// A late building has no pill: SubscriptionToast.jsx asks for the payment.
// status comes from subscriptionPillStatus() below (shared with the "מנוי ותשלום" item of the side menu).

const DAY_MS = 1000 * 60 * 60 * 24;
export const TRIAL_WARNING_DAYS = 5;
const DUE_SOON_DAYS = 3;

const validDate = (value) => {
  if (!value || String(value).startsWith('0001-01-01')) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) || d.getFullYear() <= 1970 ? null : d;
};

const formatDate = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

/** A trial, or a payment that is due soon: worth a line of its own on mobile */
export const needsAttention = ({ kind, days }) => kind === 'trial' || (kind === 'active' && days <= DUE_SOON_DAYS);

export const daysText = (n) => (n === 1 ? 'יום אחד' : `${n} ימים`);

/*
 * Status of one building for the pill and the side menu, from the corrected status the Layout computes
 * (calculateCorrectSubscriptionStatus: expired only when BOTH the trial and the paid period are over).
 * Returns null when the status is unknown (nothing is shown then).
 *   { kind: 'trial' | 'active' | 'late', days, endDate, noDate? }
 *   trial: days left in the trial · active: days to the next payment · late: days since the period ended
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
  if (useTrial) return { kind: 'trial', days: Math.max(0, trialDaysRemaining), endDate: trialEnd };
  return { kind: 'active', days: Math.max(0, paymentDaysRemaining), endDate: paymentDue };
}

function describe({ kind, days, endDate }) {
  const date = formatDate(endDate);
  if (kind === 'trial') {
    const left = days <= 0 ? 'מסתיימת היום' : `נותרו ${daysText(days)}`;
    return {
      tone: days < TRIAL_WARNING_DAYS ? 'soon' : 'trial',
      text: `תקופת ניסיון · ${left}`,
      tooltip: `תקופת הניסיון מסתיימת ב-${date} · לחצו לתשלום מנוי`,
    };
  }
  return {
    tone: days <= DUE_SOON_DAYS ? 'soon' : 'active',
    text: 'מנוי פעיל · לחידוש מראש',
    tooltip: date ? `המנוי בתוקף עד ${date} · לחצו לחידוש מראש` : 'לחצו לחידוש מראש',
  };
}

const TONES = {
  trial: { pill: 'bg-light-primary-soft border-light-primary/30 text-light-on-primary-soft hover:bg-light-primary/15 focus-visible:ring-light-primary/40', dot: 'bg-light-primary' },
  active: { pill: 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100 focus-visible:ring-emerald-300', dot: 'bg-emerald-700' },
  soon: { pill: 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 focus-visible:ring-amber-300', dot: 'bg-amber-800' },
};

export default function SubscriptionPill({ status, onGoToPayment }) {
  if (!status || status.kind === 'late') return null;
  const info = describe(status);
  const tone = TONES[info.tone];

  return (
    <button
      type="button"
      onClick={() => onGoToPayment?.()}
      title={info.tooltip}
      aria-label={`${info.text}. ${info.tooltip}`}
      className={`tw inline-flex items-center gap-2 h-9 px-3 rounded-full border whitespace-nowrap font-label text-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 ${tone.pill}`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`} aria-hidden="true" />
      <span>{info.text}</span>
      <Icon name="chevron_left" className="text-[18px] -me-1" />
    </button>
  );
}
