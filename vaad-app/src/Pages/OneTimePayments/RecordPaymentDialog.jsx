import React, { useState } from 'react';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { markField } from '../../components/ui/fieldErrors';
import { Button, Dialog, inputBase } from '../../components/ui/kit';
import { isValidEmail, toNumber } from '../../utils/formValidation';
import { CHECK_METHOD, ChecksEditor, checksError, checksTotal, ils, newCheckRow } from '../Payments/PaymentsView';
import { Field, FormError } from './CollectionDialog';
import { balanceOf, purposeOf, todayIso } from './oneTimeData';

const METHODS = ['מזומן', CHECK_METHOD, 'העברה בנקאית', 'אשראי'].map((name) => ({ value: name, label: name }));

/** Records a payment of the row's charge, all of the balance or part of it. onSave throws to keep the form open. */
export default function RecordPaymentDialog({ row, onSave, onClose }) {
  const balance = balanceOf(row);
  const [form, setForm] = useState({ amount: String(balance), date: todayIso(), method: METHODS[0].value, email: row.email || '', notes: '' });
  const [checks, setChecks] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key, value) => { setError(''); setForm((f) => ({ ...f, [key]: value })); };

  const isCheck = form.method === CHECK_METHOD;
  const amount = toNumber(form.amount) || 0;
  const changeAmount = (value) => {
    set('amount', value);
    if (checks.length === 1) setChecks([{ ...checks[0], amount: value }]); // one check pays it all
  };
  const changeMethod = (value) => {
    set('method', value);
    if (value === CHECK_METHOD && checks.length === 0) setChecks([newCheckRow({ amount: form.amount })]);
  };

  // [the field's selector, the message under it]
  const problem = () => {
    if (!(amount > 0)) return ['#record-amount', 'יש להזין סכום גדול מ-0'];
    if (Math.round(amount * 100) > Math.round(balance * 100)) return ['#record-amount', `הסכום גבוה מהיתרה לתשלום (${ils(balance)})`];
    if (form.email.trim() && !isValidEmail(form.email)) return ['#record-email', 'כתובת האימייל אינה תקינה'];
    if (!isCheck) return null;
    const amountField = (i) => `[aria-label="סכום צ׳ק ${i + 1}"]`;
    const zero = checks.findIndex((c) => !(toNumber(c.amount) > 0));
    if (zero >= 0) return [amountField(zero), 'יש להזין סכום גדול מ-0'];
    if (Math.abs(checksTotal(checks) - amount) > 0.005) return [amountField(checks.length - 1), `סכום הצ׳קים (${ils(checksTotal(checks))}) צריך להיות שווה לסכום התשלום (${ils(amount)})`];
    const other = checksError(checks);
    return other && [null, other];
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = problem();
    const field = found?.[0] && e.currentTarget.querySelector(found[0]);
    setError(found && !field ? found[1] : '');
    if (field) markField(field, found[1]);
    if (found) return;
    setSaving(true);
    try {
      const [year, month] = form.date.split('-');
      await onSave({
        OneTimeChargeId: row.chargeId,
        ApartmentNumber: String(row.apartmentNumber),
        TenantId: row.tenantId || null,
        TenantEmail: form.email.trim(),
        Amount: amount,
        Date: `${form.date}T00:00:00`,
        PaymentYear: Number(year),
        SelectedMonths: [month],
        PaymentMethod: form.method,
        PaymentType: 'חד פעמי',
        AdditionalDetails: form.notes.trim(),
        Checks: isCheck ? checks.map((c) => ({ checkNumber: String(c.checkNumber).trim(), amount: toNumber(c.amount), dueDate: c.dueDate, status: c.status })) : null,
      });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog
      title="תיעוד תשלום"
      subtitle={[`דירה ${row.apartmentNumber}`, row.tenantName, purposeOf(row)].filter(Boolean).join(' • ')}
      icon="payments"
      size={isCheck ? 'sm:max-w-3xl' : 'sm:max-w-xl'}
      onClose={onClose}
      closeDisabled={saving}
      footer={(
        <>
          <Button variant="outline" disabled={saving} onClick={onClose}>ביטול</Button>
          <Button type="submit" form="record-payment-form" icon="check" loading={saving} loadingText="שומר...">שמירת התשלום</Button>
        </>
      )}
    >
      <form id="record-payment-form" noValidate onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
        <Field label="סכום ששולם (₪)" htmlFor="record-amount" required hint={<>יתרה לתשלום: <bdi>{ils(balance)}</bdi>. אפשר לתעד גם תשלום חלקי.</>}>
          <input id="record-amount" type="number" inputMode="decimal" min="0" step="0.01" dir="ltr" className={`${inputBase} text-left tabular-nums`} value={form.amount}
            onChange={(e) => changeAmount(e.target.value)} onWheel={(e) => e.target.blur()} required data-required-message="שדה חובה — יש להזין סכום" />
        </Field>
        <Field label="תאריך התשלום" htmlFor="record-date" required>
          <DatePicker id="record-date" inputClassName="min-h-[40px]" min="2000-01-01" max="2100-12-31" value={form.date} onValueChange={(v) => set('date', v)} required requiredMessage="שדה חובה — יש לבחור תאריך" />
        </Field>
        <Field label="אמצעי תשלום" htmlFor="record-method" required>
          <SearchableSelect id="record-method" value={form.method} onValueChange={changeMethod} options={METHODS} required />
        </Field>
        <Field label="אימייל לשליחת הקבלה" htmlFor="record-email" hint="ללא כתובת, הקבלה תישמר רק במערכת.">
          <input id="record-email" type="email" dir="ltr" className={`${inputBase} text-left`} value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="example@email.com" />
        </Field>
        {isCheck && (
          <div className="sm:col-span-2 min-w-0">
            <ChecksEditor checks={checks} onChange={setChecks} expectedTotal={amount} expectedLabel="סכום התשלום" disabled={saving} />
          </div>
        )}
        <Field label="הערות" htmlFor="record-notes" className="sm:col-span-2">
          <input id="record-notes" className={inputBase} maxLength={300} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="לא חובה. יופיע בקבלה" />
        </Field>
        <div className="sm:col-span-2 empty:hidden"><FormError>{error}</FormError></div>
      </form>
    </Dialog>
  );
}
