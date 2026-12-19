import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Icon, SkeletonLoader, EmptyState, inputBase } from '../../components/ui/kit';
import { TableToolbar, useConfirm } from '../../components/ui/TablePage';
import Field, { FormError, invalidInput } from '../../components/Field';
import DatePicker from '../../components/ui/DatePicker';
import { getBuildingSubscription, getBuildingWithSubscription, processPayment } from '../../api';
import { ils } from '../../lib/format';
import { getSubscriptionPrice } from '../../lib/validation';
import BuildingPicker, { PickBuildingPrompt, buildingLabel, useBuildingSelection } from './BuildingPicker';
import SubscriptionSummary from './SubscriptionSummary';
import { PAYMENT_METHODS, addDaysIso, cardClass, paymentMethodLabel, todayIso } from './billingMeta';

const emptyForm = (amount = '') => ({
  amount,
  paymentMethod: 'CreditCard',
  paymentDate: todayIso(),
  nextPaymentDue: '',
});

// Price by apartment count; falls back to the subscription's monthly price (as PaymentAppForm did).
function suggestedAmount(building, subscription) {
  const apartments = building?.numApartments || building?.numberOfApartments;
  if (apartments) return String(getSubscriptionPrice(apartments).price);
  if (subscription?.monthlyPrice) return String(subscription.monthlyPrice);
  return '';
}

// Same rules and messages as the old PaymentAppForm. Dates are 'yyyy-mm-dd' strings.
function validate(form) {
  const errors = {};
  const amount = parseFloat(form.amount);
  if (!form.amount || Number.isNaN(amount) || amount <= 0) errors.amount = 'סכום חייב להיות מספר חיובי';
  else if (amount > 10000) errors.amount = 'סכום לא יכול להיות יותר מ-10,000 ₪';

  if (!form.paymentMethod) errors.paymentMethod = 'יש לבחור אמצעי תשלום';

  if (!form.paymentDate) errors.paymentDate = 'יש לבחור תאריך תשלום';
  else if (form.paymentDate > todayIso()) errors.paymentDate = 'תאריך תשלום לא יכול להיות בעתיד';

  if (!form.nextPaymentDue) errors.nextPaymentDue = 'יש לבחור תאריך סיום תשלום';
  else if (form.paymentDate && form.nextPaymentDue <= form.paymentDate) errors.nextPaymentDue = 'תאריך סיום תשלום חייב להיות אחרי תאריך התשלום';

  return errors;
}

// Building (with apartment count) + its subscription, loaded together like PaymentAppForm.
function usePaymentTarget(buildingId) {
  const [state, setState] = useState({ loading: false, error: '', building: null, subscription: null });
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    if (!buildingId) { setState({ loading: false, error: '', building: null, subscription: null }); return; }
    setState({ loading: true, error: '', building: null, subscription: null });
    try {
      const [subscriptionData, buildingData] = await Promise.all([
        getBuildingSubscription(buildingId).catch((err) => {
          if (err.status === 404) return { success: false };
          throw err;
        }),
        getBuildingWithSubscription(buildingId),
      ]);
      if (id !== requestId.current) return;
      const subscription = subscriptionData?.success ? subscriptionData.data : null;
      setState({
        loading: false,
        error: subscription ? '' : 'לא נמצא מנוי עבור בניין זה',
        building: buildingData?.building || buildingData || null,
        subscription,
      });
    } catch (err) {
      if (id !== requestId.current) return;
      setState({ loading: false, error: `שגיאה בטעינת נתוני הבניין: ${err.message}`, building: null, subscription: null });
    }
  }, [buildingId]);

  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

export default function PaymentFormPage() {
  const selection = useBuildingSelection();
  const { buildingId } = selection;
  const target = usePaymentTarget(buildingId);
  const [confirm, confirmDialog] = useConfirm();

  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [success, setSuccess] = useState(null); // { paymentAppId } after a recorded payment

  const building = target.building || selection.building;
  const amountHint = suggestedAmount(building, target.subscription);

  // New building (or reloaded data): fresh form with the suggested price.
  useEffect(() => {
    setForm(emptyForm(amountHint));
    setErrors({});
    setSubmitError('');
  }, [buildingId, amountHint]);

  // A new building clears the success banner.
  useEffect(() => { setSuccess(null); }, [buildingId]);

  const set = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (!target.subscription) { setSubmitError('לא נמצא מנוי עבור בניין זה'); return; }

    const amount = parseFloat(form.amount);
    const ok = await confirm({
      tone: 'primary',
      icon: 'payments',
      title: 'אישור תשלום',
      message: `לרשום תשלום של ${ils(amount)} (${paymentMethodLabel(form.paymentMethod)}) עבור ${buildingLabel(building) || 'הבניין'}? המנוי יסומן כפעיל.`,
      confirmLabel: 'בצע תשלום',
    });
    if (!ok) return;

    setSubmitting(true);
    setSubmitError('');
    setSuccess(null);
    try {
      const result = await processPayment({
        subscriptionId: target.subscription.subscriptionId,
        amount,
        paymentMethod: form.paymentMethod,
        nextPaymentDue: form.nextPaymentDue,
      });
      if (result?.success) {
        setSuccess({ paymentAppId: result.paymentAppId });
        setForm(emptyForm(amountHint));
        target.reload();
      } else {
        setSubmitError(result?.message || 'שגיאה בעיבוד התשלום');
      }
    } catch (err) {
      setSubmitError(`שגיאה בעיבוד התשלום: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const nextDueMin = form.paymentDate ? addDaysIso(form.paymentDate, 1) : todayIso();

  return (
    <div className="flex flex-col gap-gutter-xl font-body text-light-on-surface" dir="rtl">
      <TableToolbar title="טופס תשלום">
        <BuildingPicker {...selection} />
      </TableToolbar>

      <FormError>{selection.error}</FormError>

      {!buildingId ? (
        <PickBuildingPrompt icon="receipt_long" title="בחר בניין לביצוע תשלום" text="בחר בניין מהרשימה למעלה כדי לבצע תשלום" />
      ) : target.loading ? (
        <SkeletonLoader label="טוען נתוני בניין ומנוי..." summary rows={4} />
      ) : !target.subscription ? (
        <div className={cardClass}>
          <EmptyState icon="error" text="שגיאה בטעינת הנתונים">
            <p className="font-body text-body-md text-light-on-surface-variant">{target.error}</p>
            <Button variant="outline" icon="refresh" onClick={target.reload}>נסה שוב</Button>
          </EmptyState>
        </div>
      ) : (
        <>
          {success && (
            <div role="status" className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm p-gutter-md rounded-xl border border-light-primary/20 bg-light-primary-soft text-light-on-primary-soft">
              <span className="flex items-center gap-gutter-xs font-label text-label-lg">
                <Icon name="check_circle" />
                התשלום עובד בהצלחה! מזהה תשלום: <span className="tabular-nums">{success.paymentAppId || 'לא זמין'}</span>
              </span>
              <button type="button" onClick={() => setSuccess(null)} className="font-label text-label-lg underline self-start sm:self-auto">סגירה</button>
            </div>
          )}

          <SubscriptionSummary title="פרטי בניין ומנוי" building={building} subscription={target.subscription} />

          <form onSubmit={submit} noValidate className={`${cardClass} flex flex-col gap-gutter-lg`} aria-label="טופס תשלום חדש">
            <header className="flex flex-col gap-[2px]">
              <h2 className="font-title text-title-lg">פרטי התשלום</h2>
              <p className="text-body-md text-light-on-surface-variant">צור תשלום עבור המנוי של הבניין</p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              <Field
                label="סכום לתשלום (₪)"
                required
                error={errors.amount}
                hint={target.subscription.monthlyPrice ? `מחיר חודשי מומלץ: ${ils(target.subscription.monthlyPrice)}` : undefined}
              >
                {(p) => (
                  <input
                    {...p}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    max="10000"
                    dir="ltr"
                    value={form.amount}
                    onChange={(e) => set('amount', e.target.value)}
                    placeholder="0.00"
                    disabled={submitting}
                    className={`${inputBase} text-right tabular-nums ${errors.amount ? invalidInput : ''}`}
                  />
                )}
              </Field>

              <Field label="תאריך תשלום" required error={errors.paymentDate} hint="השרת רושם את התשלום במועד הביצוע">
                {(p) => (
                  <DatePicker
                    id={p.id}
                    aria-describedby={p['aria-describedby']}
                    value={form.paymentDate}
                    onChange={(e) => set('paymentDate', e.target.value)}
                    invalid={!!errors.paymentDate}
                    max={todayIso()}
                    disabled={submitting}
                  />
                )}
              </Field>

              <Field label="תאריך סיום תשלום" required error={errors.nextPaymentDue} hint="תאריך שעד אליו התשלום בתוקף">
                {(p) => (
                  <DatePicker
                    id={p.id}
                    aria-describedby={p['aria-describedby']}
                    value={form.nextPaymentDue}
                    onChange={(e) => set('nextPaymentDue', e.target.value)}
                    invalid={!!errors.nextPaymentDue}
                    min={nextDueMin}
                    disabled={submitting}
                  />
                )}
              </Field>
            </div>

            <fieldset className="flex flex-col gap-gutter-xs" aria-describedby={errors.paymentMethod ? 'payment-method-error' : undefined}>
              <legend className="font-label text-label-lg text-light-on-surface mb-gutter-xs">
                אמצעי תשלום<span className="text-light-error" aria-hidden="true"> *</span>
              </legend>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
                {PAYMENT_METHODS.map((m) => {
                  const active = form.paymentMethod === m.value;
                  return (
                    <label
                      key={m.value}
                      className={`flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md border cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-light-primary/40 ${
                        active ? 'border-light-primary bg-light-primary-soft text-light-on-primary-soft' : 'border-light-outline-variant hover:bg-light-surface-container-low'
                      } ${submitting ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={m.value}
                        checked={active}
                        onChange={(e) => set('paymentMethod', e.target.value)}
                        disabled={submitting}
                        className="sr-only"
                      />
                      <Icon name={m.icon} className="text-[20px]" />
                      <span className="font-label text-label-lg">{m.label}</span>
                    </label>
                  );
                })}
              </div>
              {errors.paymentMethod && (
                <span id="payment-method-error" className="font-label text-label-md text-light-error">{errors.paymentMethod}</span>
              )}
            </fieldset>

            <FormError>{submitError}</FormError>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
              <p className="flex items-start gap-gutter-xs font-label text-label-md text-light-on-surface-variant">
                <Icon name="info" className="text-[16px]" />
                לאחר ביצוע התשלום, המנוי יתעדכן אוטומטית והגישה לבניין תוחזר.
              </p>
              <Button type="submit" icon="credit_card" loading={submitting} loadingText="מעבד תשלום..." className="w-full sm:w-auto shrink-0">
                בצע תשלום
              </Button>
            </div>
          </form>
        </>
      )}
      {confirmDialog}
    </div>
  );
}
