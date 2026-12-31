import React, { useState } from 'react';
import { Icon, btnPrimary } from '../../components/ui/kit';
import { subscriptionToastClosed } from '../../utils/subscriptionToastClosed';
import { daysText } from './SubscriptionPill';

/*
 * "The building's subscription must be paid": a card in the bottom left corner (on mobile: full width, above the bottom
 * navigation). It never closes by itself, only with the X; then it stays closed for this building until the page is
 * reloaded or the user signs in again (utils/subscriptionToastClosed.js).
 * status: subscriptionPillStatus() of the open building. Mount with key={buildingId}.
 */
export default function SubscriptionToast({ status, buildingId, onGoToPayment, isMobile }) {
  const [closed, setClosed] = useState(() => subscriptionToastClosed.has(buildingId));
  if (closed || status?.kind !== 'late') return null;

  const close = () => {
    subscriptionToastClosed.add(buildingId);
    setClosed(true);
  };

  return (
    <aside
      role="status"
      dir="rtl"
      aria-label="הסדרת מנוי"
      className={`tw fixed z-[890] flex items-start gap-gutter-md p-gutter-lg rounded-lg border border-light-outline-variant bg-white shadow-lg font-body text-right dark:bg-dark-surface-container dark:border-dark-outline-variant ${
        isMobile ? 'inset-x-gutter-md bottom-[calc(76px+var(--page-action-bar,0px))]' : 'left-gutter-xl bottom-gutter-xl w-[380px]'
      }`}
    >
      <span className="w-10 h-10 shrink-0 rounded-full inline-flex items-center justify-center bg-light-tertiary-container text-light-on-tertiary-container dark:text-dark-tertiary">
        <Icon name="credit_card" className="text-[20px]" />
      </span>
      <div className="flex-1 min-w-0">
        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">נדרשת הסדרת מנוי לבניין</p>
        <p className="mt-gutter-xs text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          כדי לשמור על רציפות השירות, יש להסדיר את תשלום המנוי.
        </p>
        <div className="mt-gutter-md flex flex-wrap items-center gap-gutter-md">
          <button type="button" onClick={onGoToPayment} className={btnPrimary}>הסדר תשלום</button>
          {!status.noDate && (
            <span className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-variant">{`איחור של ${daysText(status.days)}`}</span>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label="סגירת ההודעה"
        className="-mt-gutter-sm -me-gutter-sm w-8 h-8 shrink-0 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:text-dark-on-surface-variant dark:hover:bg-dark-surface-container-high"
      >
        <Icon name="close" className="text-[18px]" />
      </button>
    </aside>
  );
}
