import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Icon } from '../../components/ui/kit';
import StatusPill from '../../components/StatusPill';
import { getBuildingSubscription } from '../../api';
import { formatDate, ils } from '../../lib/format';
import { getSubscriptionPrice } from '../../lib/validation';
import { billingStatusMeta, cardClass } from './billingMeta';
import { buildingLabel } from './BuildingPicker';

/*
 * Subscription of one building (GET /api/Subscription/building/{id}).
 * 404 = the building has no subscription: subscription stays null and `missing` is true.
 */
export function useBuildingSubscription(buildingId) {
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const requestId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    setSubscription(null);
    setError('');
    setMissing(false);
    if (!buildingId) { setLoading(false); return; }
    setLoading(true);
    try {
      const response = await getBuildingSubscription(buildingId);
      if (id !== requestId.current) return;
      if (response?.success) setSubscription(response.data);
      else setError('שגיאה בטעינת נתוני המנוי');
    } catch (err) {
      if (id !== requestId.current) return;
      if (err.status === 404) setMissing(true);
      else setError('שגיאה בטעינת נתוני המנוי');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [buildingId]);

  useEffect(() => { reload(); }, [reload]);

  return { subscription, loading, error, missing, reload };
}

function InfoItem({ label, children, dir }) {
  return (
    <div className="flex flex-col gap-[2px] min-w-0">
      <dt className="font-label text-label-md text-light-on-surface-variant">{label}</dt>
      <dd className="font-label text-label-lg text-light-on-surface tabular-nums break-words" dir={dir}>{children}</dd>
    </div>
  );
}

/*
 * Subscription status card (old SubscriptionStatus): status pill, building, trial countdown or payment dates,
 * and the locked block. `onPaymentNeeded(subscription)` adds the "update payment" / "upgrade" buttons
 * the old card had; `actions` is extra content for the header.
 */
export default function SubscriptionSummary({ building, subscription, onPaymentNeeded, actions, title = 'סטטוס מנוי' }) {
  const status = billingStatusMeta(subscription?.status);
  const apartments = building?.numApartments;
  const plan = apartments ? getSubscriptionPrice(apartments) : null;
  const isTrial = subscription?.status === 'Trial';
  const trialEndingSoon = isTrial && subscription.daysRemaining <= 7;

  return (
    <section aria-label={title} className={`${cardClass} flex flex-col gap-gutter-lg`}>
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <div className="w-10 h-10 rounded-md flex items-center justify-center shrink-0 bg-light-primary-soft text-light-on-primary-soft">
            <Icon name={subscription?.isLocked ? 'lock' : status.icon} className="text-[22px]" />
          </div>
          <div className="flex flex-col min-w-0">
            <h2 className="font-title text-title-lg text-light-on-surface">{title}</h2>
            {building && <span className="font-body text-body-md text-light-on-surface-variant truncate">{buildingLabel(building)}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {subscription && <StatusPill tone={status.tone} icon={status.icon}>{status.label}</StatusPill>}
          {actions}
        </div>
      </header>

      {subscription && (
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          {apartments ? <InfoItem label="דירות בבניין">{apartments} · {plan.plan}</InfoItem> : null}
          <InfoItem label="מחיר חודשי" dir="ltr">{ils(subscription.monthlyPrice)}</InfoItem>
          {isTrial ? (
            <>
              <InfoItem label="ימים שנותרו בניסיון">{subscription.daysRemaining} ימים</InfoItem>
              <InfoItem label="סיום תקופת הניסיון">{formatDate(subscription.trialEndDate)}</InfoItem>
            </>
          ) : (
            <>
              <InfoItem label="תשלום אחרון">{formatDate(subscription.lastPaymentDate)}</InfoItem>
              <InfoItem label="תשלום הבא">{formatDate(subscription.nextPaymentDue)}</InfoItem>
            </>
          )}
        </dl>
      )}

      {trialEndingSoon && !subscription.isLocked && (
        <div role="status" className="flex items-start gap-gutter-xs p-gutter-md rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-label text-label-lg">
          <Icon name="warning" />
          <span>תקופת הניסיון מסתיימת בקרוב. אנא עדכן פרטי תשלום.</span>
        </div>
      )}

      {subscription?.isLocked && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md p-gutter-md rounded-md bg-light-error-container text-light-on-error-container">
          <div className="flex items-start gap-gutter-xs">
            <Icon name="lock" className="text-[20px]" />
            <div className="flex flex-col">
              <span className="font-title text-title-md">הגישה לבניין נחסמה</span>
              <span className="font-body text-body-md">{isTrial ? 'תקופת הניסיון הסתיימה' : 'התשלום עבר את מועד הפירעון'}</span>
            </div>
          </div>
          {onPaymentNeeded && (
            <Button variant="danger" icon="credit_card" onClick={() => onPaymentNeeded(subscription)} className="w-full sm:w-auto">
              עדכן תשלום לביטול החסימה
            </Button>
          )}
        </div>
      )}

      {onPaymentNeeded && trialEndingSoon && !subscription.isLocked && (
        <div className="flex justify-end">
          <Button icon="credit_card" onClick={() => onPaymentNeeded(subscription)} className="w-full sm:w-auto">שדרג למנוי מלא</Button>
        </div>
      )}
    </section>
  );
}
