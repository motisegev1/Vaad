// SubscriptionWarning.jsx - Global subscription warning component
import React from 'react';
import { Button, Icon, iconButton } from '../../components/ui/kit';

const LEVELS = {
  critical: { icon: 'error', box: 'bg-light-error-container text-light-on-error-container', bar: 'bg-light-error' },
  warning: { icon: 'schedule', box: 'bg-light-tertiary-container text-light-on-tertiary-container', bar: 'bg-light-tertiary' },
  info: { icon: 'schedule', box: 'bg-light-primary-soft text-light-on-primary-soft', bar: 'bg-light-primary' },
};

const SubscriptionWarning = ({ 
  subscriptionStatus, 
  showWarning, 
  warningMessage, 
  onGoToPayment, 
  onDismiss 
}) => {
  if (!showWarning || !subscriptionStatus) return null;

  const { daysRemaining, isExpired } = subscriptionStatus;
  const level = LEVELS[isExpired || daysRemaining <= 1 ? 'critical' : daysRemaining <= 3 ? 'warning' : 'info'];

  return (
    <div className="tw relative z-[9999] p-gutter-md" dir="rtl">
      <div role={level === LEVELS.critical ? 'alert' : 'status'} className="max-w-[600px] mx-auto rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-lg overflow-hidden">
        <div className="p-gutter-md flex flex-wrap items-center gap-gutter-md">
          <span className={`w-9 h-9 shrink-0 rounded-md inline-flex items-center justify-center ${level.box}`}>
            <Icon name={level.icon} className="text-[20px]" />
          </span>
          <div className="flex-1 min-w-[180px] flex flex-col">
            <span className="font-label text-label-lg text-light-on-surface">{warningMessage}</span>
            {!isExpired && (
              <span className="font-body text-body-md text-light-on-surface-variant">
                {daysRemaining <= 3 ? 'פעולה נדרשת בדחיפות' : 'מומלץ לטפל בהקדם'}
              </span>
            )}
          </div>
          <Button icon="credit_card" onClick={onGoToPayment}>{isExpired ? 'שלם עכשיו' : 'בחר תוכנית'}</Button>
          {!isExpired && (
            <button type="button" onClick={onDismiss} className={iconButton} title="סגור התראה" aria-label="סגור התראה">
              <Icon name="close" />
            </button>
          )}
        </div>
        {/* Days left, in the last week */}
        {!isExpired && daysRemaining <= 7 && (
          <div className="h-1 bg-light-surface-container-high">
            <div className={`h-full ${level.bar}`} style={{ width: `${Math.max(10, (daysRemaining / 7) * 100)}%` }} />
          </div>
        )}
      </div>
    </div>
  );
};

export default SubscriptionWarning;
