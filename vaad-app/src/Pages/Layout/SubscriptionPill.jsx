import React from 'react';
import { Icon } from '../../components/ui/kit';

// Header subscription status, always shown next to the bell: one 36px pill (dot + short text + arrow).
// A click always goes straight to #/subscription-payment. The exact date is in the tooltip.
//   trial  -> "תקופת ניסיון · נותרו X ימים" (turquoise; warning colour under 5 days)
//   active -> "מנוי פעיל · לחידוש מראש" (amber when the payment is due within 3 days)
//   late   -> "איחור של X ימים" (red)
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

const daysText = (n) => (n === 1 ? 'יום אחד' : `${n} ימים`);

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

function describe({ kind, days, endDate, noDate }, compact) {
  const date = formatDate(endDate);
  if (kind === 'late') {
    if (noDate) return { tone: 'late', text: 'נדרש תשלום', tooltip: 'המנוי של הבניין אינו פעיל · לחצו לתשלום' };
    return {
      tone: 'late',
      text: compact ? `איחור ${days} ימים` : `איחור של ${daysText(days)}`,
      tooltip: `התשלום היה אמור להתבצע ב-${date} · לחצו לתשלום`,
    };
  }
  if (kind === 'trial') {
    const left = days <= 0 ? 'מסתיימת היום' : `נותרו ${daysText(days)}`;
    return {
      tone: days < TRIAL_WARNING_DAYS ? 'soon' : 'trial',
      text: compact ? (days <= 0 ? 'ניסיון · היום' : `ניסיון · ${days} ימים`) : `תקופת ניסיון · ${left}`,
      tooltip: `תקופת הניסיון מסתיימת ב-${date} · לחצו לתשלום מנוי`,
    };
  }
  return {
    tone: days <= DUE_SOON_DAYS ? 'soon' : 'active',
    text: compact ? 'מנוי פעיל' : 'מנוי פעיל · לחידוש מראש',
    tooltip: date ? `המנוי בתוקף עד ${date} · לחצו לחידוש מראש` : 'לחצו לחידוש מראש',
  };
}

const TONES = {
  trial: { pill: 'bg-light-primary-soft border-light-primary/30 text-light-on-primary-soft hover:bg-light-primary/15 focus-visible:ring-light-primary/40', dot: 'bg-light-primary' },
  active: { pill: 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100 focus-visible:ring-emerald-300', dot: 'bg-emerald-600' },
  soon: { pill: 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100 focus-visible:ring-amber-300', dot: 'bg-amber-500' },
  late: { pill: 'bg-red-50 border-red-200 text-red-800 hover:bg-red-100 focus-visible:ring-red-300', dot: 'bg-red-600' },
};

export default function SubscriptionPill({ status, onGoToPayment, compact = false }) {
  if (!status) return null;
  const info = describe(status, compact);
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
      <span className={compact ? 'max-w-[9rem] truncate' : ''}>{info.text}</span>
      <Icon name="chevron_left" className="text-[18px] -me-1" />
    </button>
  );
}
