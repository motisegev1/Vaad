import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Icon, SkeletonLoader, btnOutline } from '../../components/ui/kit';
import { TableToolbar, SegmentedPills } from '../../components/ui/TablePage';
import { FormError } from '../../components/Field';
import { checkBuildingAccess } from '../../api';
import BuildingPicker, { PickBuildingPrompt, useBuildingSelection } from './BuildingPicker';
import SubscriptionSummary, { useBuildingSubscription } from './SubscriptionSummary';
import SubscriptionPaymentsList from './SubscriptionPaymentsList';
import BankTransferDialog from './BankTransferDialog';
import { accessReasonText } from './billingMeta';

// GET /api/Subscription/check-access/{id}: { hasAccess, reason, requiresPayment, subscriptionStatus }. Errors are ignored (as before).
function useBuildingAccess(buildingId, reloadKey) {
  const [access, setAccess] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setAccess(null);
    if (!buildingId) { setLoading(false); return undefined; }
    setLoading(true);
    checkBuildingAccess(buildingId)
      .then((r) => { if (active) setAccess(r); })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [buildingId, reloadKey]);

  return { access, loading };
}

export default function BillingDashboardPage() {
  const selection = useBuildingSelection();
  const { buildingId, building } = selection;
  const [view, setView] = useState('status'); // status | history
  const [reloadKey, setReloadKey] = useState(0);
  const [payDialog, setPayDialog] = useState(null); // { subscription } | null

  const { access, loading: accessLoading } = useBuildingAccess(buildingId, reloadKey);
  const sub = useBuildingSubscription(buildingId);
  const reloadSubscription = sub.reload;

  const refresh = useCallback(() => {
    setReloadKey((k) => k + 1);
    reloadSubscription();
  }, [reloadSubscription]);

  const openPayment = (subscription) => setPayDialog({ subscription: subscription || sub.subscription });
  const paymentFormLink = `/payment-form?building=${encodeURIComponent(buildingId)}`;
  const loading = accessLoading || sub.loading;

  return (
    <div className="flex flex-col gap-gutter-xl font-body text-light-on-surface" dir="rtl">
      <TableToolbar
        title="לוח בקרה חיוב"
        actions={buildingId ? (
          <>
            <Button variant="outline" icon="refresh" onClick={refresh} loading={loading} loadingText="מרענן...">רענון</Button>
            <Link to={paymentFormLink} className={btnOutline}>
              <Icon name="receipt_long" />
              <span>רישום תשלום</span>
            </Link>
            <Button icon="account_balance" onClick={() => openPayment()} disabled={loading}>ביצוע תשלום</Button>
          </>
        ) : null}
      >
        <BuildingPicker {...selection} />
      </TableToolbar>

      <FormError>{selection.error}</FormError>

      {!buildingId ? (
        <PickBuildingPrompt icon="credit_card" title="בחר בניין לניהול חיוב" text="בחר בניין מהרשימה למעלה כדי לנהל את החיוב והמנויים" />
      ) : loading && !sub.subscription ? (
        <SkeletonLoader label="טוען נתוני חיוב..." summary rows={3} />
      ) : (
        <>
          {access && !access.hasAccess && (
            <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md p-gutter-md rounded-xl border border-light-error/30 bg-light-error-container text-light-on-error-container">
              <div className="flex items-start gap-gutter-sm">
                <Icon name="block" className="text-[22px]" />
                <div className="flex flex-col">
                  <span className="font-title text-title-md">הגישה לבניין חסומה</span>
                  {access.reason && <span className="font-body text-body-md">{accessReasonText(access.reason)}</span>}
                  <span className="font-body text-body-md">כדי להמשיך להשתמש במערכת, יש לעדכן את פרטי התשלום.</span>
                </div>
              </div>
              <Button variant="danger" icon="credit_card" onClick={() => openPayment()} className="w-full sm:w-auto">עדכן תשלום</Button>
            </div>
          )}

          <SegmentedPills
            ariaLabel="תצוגה"
            value={view}
            onChange={setView}
            options={[
              { value: 'status', label: 'סטטוס מנוי' },
              { value: 'history', label: 'היסטוריית תשלומים' },
            ]}
          />

          {view === 'status' ? (
            sub.error ? (
              <FormError>{sub.error}</FormError>
            ) : sub.missing ? (
              <PickBuildingPrompt icon="info" title="לא נמצא מנוי עבור בניין זה" text="לבניין הזה אין עדיין מנוי במערכת." />
            ) : sub.subscription ? (
              <SubscriptionSummary building={building} subscription={sub.subscription} onPaymentNeeded={openPayment} />
            ) : null
          ) : (
            <section className="flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg">היסטוריית תשלומים</h2>
              <SubscriptionPaymentsList buildingId={buildingId} reloadKey={reloadKey} />
            </section>
          )}
        </>
      )}

      {payDialog && (
        <BankTransferDialog
          building={building}
          subscription={payDialog.subscription}
          onClose={() => setPayDialog(null)}
          onDone={() => { setPayDialog(null); refresh(); }}
        />
      )}
    </div>
  );
}
