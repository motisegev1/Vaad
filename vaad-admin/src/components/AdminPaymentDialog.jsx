import React, { useId, useState } from 'react';
import { Button, Dialog, Icon, btnOutline, inputBase } from './ui/kit';
import Field, { FormError, invalidInput } from './Field';
import DatePicker from './ui/DatePicker';
import { toast } from './ui/feedback';
import { recordAdminSubscriptionPayment } from '../api';
import { getSubscriptionPrice } from '../lib/validation';
import { ils } from '../lib/format';
import {
  PAYMENT_METHODS, addDaysIso, addMonthsIso, buildingFullName, paymentMethodLabel, todayIso,
} from '../lib/billingStatus';

// Default "valid until": one month after the current paid-through date when that is still ahead, else a month from today.
function defaultPaidThrough(building) {
  const today = todayIso();
  const due = building?.subscription?.nextPaymentDue ? String(building.subscription.nextPaymentDue).slice(0, 10) : '';
  return addMonthsIso(due && due > today ? due : today, 1);
}

// Plan price: the server's (SubscriptionPricing), else the same tiers locally
function planOf(building) {
  if (building?.plan?.price) return { price: building.plan.price, plan: building.plan.name };
  return building?.numApartments ? getSubscriptionPrice(building.numApartments) : null;
}

function suggestedAmount(building) {
  const plan = planOf(building);
  if (plan?.price) return String(plan.price);
  if (building?.subscription?.monthlyPrice) return String(building.subscription.monthlyPrice);
  return '';
}

function validate(form) {
  const errors = {};
  const amount = parseFloat(form.amount);
  if (!form.amount || Number.isNaN(amount) || amount <= 0) errors.amount = 'סכום חייב להיות מספר חיובי';
  else if (amount > 100000) errors.amount = 'סכום לא יכול להיות יותר מ-100,000 ₪';
  if (!form.paymentMethod) errors.paymentMethod = 'יש לבחור אמצעי תשלום';
  if (!form.paidThrough) errors.paidThrough = 'יש לבחור עד מתי המנוי בתוקף';
  else if (form.paidThrough <= todayIso()) errors.paidThrough = 'תוקף המנוי חייב להיות תאריך עתידי';
  return errors;
}

/*
 * "+ רישום תשלום מנוי (אדמין)": a subscription payment the system admin took (bank transfer / cash / check).
 * POST /api/Subscription/admin/payment -> the subscription becomes Active until `paidThrough`, which also lifts a block.
 * Not the vaad-facing bank-transfer flow (that one only notifies Bildi; nothing of it is used here).
 *   building: a building row from getBillingOverview ({ buildingId, address, ..., subscription })
 */
export default function AdminPaymentDialog({ building, onClose, onSaved }) {
  const formId = useId();
  const [form, setForm] = useState(() => ({
    amount: suggestedAmount(building),
    paymentMethod: 'BankTransfer',
    paidThrough: defaultPaidThrough(building),
  }));
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    setSubmitError('');
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      const amount = parseFloat(form.amount);
      await recordAdminSubscriptionPayment({
        buildingId: building.buildingId,
        amount,
        paymentMethod: form.paymentMethod,
        paidThrough: form.paidThrough,
      });
      toast.success('התשלום נרשם', `${ils(amount)} · ${paymentMethodLabel(form.paymentMethod)} · ${buildingFullName(building)}`);
      onSaved();
    } catch (err) {
      setSubmitError(err.message || 'רישום התשלום נכשל');
      setSaving(false);
    }
  };

  const plan = planOf(building);

  return (
    <Dialog
      title="רישום תשלום מנוי (אדמין)"
      subtitle={buildingFullName(building)}
      icon="payments"
      size="sm:max-w-lg"
      onClose={onClose}
      closeDisabled={saving}
      footer={
        <div className="w-full flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm">
          <button type="button" className={`${btnOutline} w-full sm:w-auto`} onClick={onClose} disabled={saving}>ביטול</button>
          <Button type="submit" form={formId} icon="check" loading={saving} loadingText="רושם תשלום..." className="w-full sm:w-auto">
            רישום תשלום
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-gutter-lg">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <Field
            label="סכום (₪)"
            required
            error={errors.amount}
            hint={plan ? `מחיר מסלול: ₪${plan.price} · ${plan.plan}` : undefined}
          >
            {(p) => (
              <input
                {...p}
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                dir="ltr"
                value={form.amount}
                onChange={(e) => set('amount', e.target.value)}
                placeholder="0.00"
                disabled={saving}
                className={`${inputBase} text-right tabular-nums ${errors.amount ? invalidInput : ''}`}
              />
            )}
          </Field>

          <Field label="תוקף מנוי עד" required error={errors.paidThrough} hint="עד תאריך זה הבניין פעיל ולא ייחסם">
            {(p) => (
              <DatePicker
                id={p.id}
                aria-describedby={p['aria-describedby']}
                aria-label="תוקף מנוי עד"
                required={p.required}
                value={form.paidThrough}
                onChange={(e) => set('paidThrough', e.target.value)}
                invalid={!!errors.paidThrough}
                min={addDaysIso(todayIso(), 1)}
                disabled={saving}
              />
            )}
          </Field>
        </div>

        <fieldset className="flex flex-col gap-gutter-xs">
          <legend className="font-label text-label-lg text-light-on-surface mb-gutter-xs">
            אמצעי תשלום<span className="text-light-error" aria-hidden="true"> *</span>
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            {PAYMENT_METHODS.map((m) => {
              const active = form.paymentMethod === m.value;
              return (
                <label
                  key={m.value}
                  className={`flex items-center gap-gutter-sm min-h-[44px] px-gutter-md rounded-md border cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-light-primary/40 ${
                    active ? 'border-light-primary bg-light-primary-soft text-light-on-primary-soft' : 'border-light-outline-variant hover:bg-light-surface-container-low'
                  } ${saving ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <input
                    type="radio"
                    name={`${formId}-method`}
                    value={m.value}
                    checked={active}
                    onChange={(e) => set('paymentMethod', e.target.value)}
                    disabled={saving}
                    className="sr-only"
                  />
                  <Icon name={m.icon} className="text-[20px]" />
                  <span className="font-label text-label-lg">{m.label}</span>
                </label>
              );
            })}
          </div>
          {errors.paymentMethod && <span className="font-label text-label-md text-light-error">{errors.paymentMethod}</span>}
        </fieldset>

        <p className="flex items-start gap-gutter-xs font-label text-label-md text-light-on-surface-variant">
          <Icon name="info" className="text-[16px]" />
          השמירה מעדכנת את המנוי לפעיל עד התאריך שנבחר ומסירה חסימה קיימת באופן אוטומטי.
        </p>

        <FormError>{submitError}</FormError>
      </form>
    </Dialog>
  );
}
