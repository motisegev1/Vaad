// Dashboard banner (desktop + mobile) for the building insurance policy. Rendered ONLY while the server reports an
// active insurance alert: the policy is within reminder_days_before days of its expiry, or has expired.
// Renewing the policy (a new expiry date further away) removes the alert on the server, so the banner disappears.
import React from 'react';

const formatDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('he-IL');
};

export default function InsuranceAlertBanner({ alert, onUpdate }) {
  if (!alert) return null;
  const policy = alert.insurance || {};
  const expired = policy.status === 'expired' || alert.severity === 'error';
  const days = Number(policy.daysLeft);
  const headline = expired
    ? 'פוליסת ביטוח המבנה וצד ג׳ פגה'
    : days === 0
      ? 'פוליסת ביטוח המבנה וצד ג׳ מסתיימת היום'
      : `פוליסת ביטוח המבנה וצד ג׳ מסתיימת בעוד ${days} ימים`;
  const details = [
    policy.insurerName,
    policy.policyNumber ? `פוליסה ${policy.policyNumber}` : null,
    policy.expiryDate ? `${expired ? 'פגה ב-' : 'בתוקף עד '}${formatDate(policy.expiryDate)}` : null,
  ].filter(Boolean).join(' · ');

  const tone = expired
    ? 'bg-light-error-container border-light-error/40 text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container dark:border-dark-error/40'
    : 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-900/30 dark:border-amber-700 dark:text-amber-100';
  const iconTone = expired
    ? 'bg-light-error text-light-on-error dark:bg-dark-error dark:text-dark-on-error'
    : 'bg-amber-500 text-white';
  const buttonTone = expired
    ? 'bg-light-error text-light-on-error hover:opacity-90 dark:bg-dark-error dark:text-dark-on-error'
    : 'bg-amber-600 text-white hover:bg-amber-700';

  return (
    <section
      role="alert"
      aria-label="התראת ביטוח מבנה"
      dir="rtl"
      className={`tw flex flex-col sm:flex-row sm:items-center gap-gutter-md p-gutter-md sm:p-gutter-lg rounded-md border font-body ${tone}`}
    >
      <div className="flex items-start gap-gutter-md flex-1 min-w-0">
        <span className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center ${iconTone}`}>
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">{expired ? 'gpp_bad' : 'shield'}</span>
        </span>
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="font-title text-title-md">{headline}</span>
          <span className="font-body text-body-md opacity-90">
            {expired ? 'הבניין עלול להיות ללא כיסוי ביטוחי. ' : 'מומלץ לחדש את הפוליסה מול חברת הביטוח. '}
            {details}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={onUpdate}
        className={`inline-flex items-center justify-center gap-gutter-xs shrink-0 px-gutter-lg py-gutter-sm min-h-[40px] rounded font-label text-label-lg transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 ${buttonTone}`}
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">edit_document</span>
        עדכן פוליסה
      </button>
    </section>
  );
}
