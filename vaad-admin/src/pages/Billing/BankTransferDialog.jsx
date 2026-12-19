import React, { useEffect, useRef, useState } from 'react';
import { Button, Dialog, Icon, btnOutline, iconButton, inputBase } from '../../components/ui/kit';
import Field, { FormError, invalidInput } from '../../components/Field';
import { getStoredUser } from '../../api/http';
import { sendBankTransferNotification } from '../../api';
import { ils } from '../../lib/format';
import { getSubscriptionPrice } from '../../lib/validation';

// Account the transfer goes to (same details as the old PaymentForm).
const BANK_DETAILS = [
  { key: 'bankName', label: 'שם בנק', value: 'בנק הפועלים' },
  { key: 'bankNumber', label: 'מספר בנק', value: '12', mono: true },
  { key: 'branchNumber', label: 'מספר סניף', value: '638', mono: true },
  { key: 'accountNumber', label: 'מספר חשבון', value: '367397', mono: true },
  { key: 'accountName', label: 'שם חשבון', value: 'הילה ומוטי שגב' },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORM_ID = 'bank-transfer-form';

const displayAddress = (c) => [c.address, c.addressNumber, c.city].filter(Boolean).join(' ');

// Same checks and messages as the old PaymentForm, one at a time.
function validate(data) {
  const fullName = data.fullName.trim();
  const email = data.email.trim();
  const address = data.address.trim();
  if (!fullName) return { field: 'fullName', message: 'יש למלא את שדה השם המלא' };
  if (fullName.length < 2) return { field: 'fullName', message: 'יש להכניס שם מלא תקין (לפחות 2 תווים)' };
  if (!email) return { field: 'email', message: 'יש למלא את שדה האימייל' };
  if (!EMAIL_RE.test(email)) return { field: 'email', message: 'יש להכניס כתובת אימייל תקינה' };
  if (!address) return { field: 'address', message: 'יש למלא את שדה הכתובת. אנא הכנס את כתובת הבניין המלאה כולל עיר.' };
  if (address.length < 3) return { field: 'address', message: 'יש להכניס כתובת תקינה. אנא הכנס את כתובת הבניין המלאה כולל עיר.' };
  if (!data.transferConfirmed) return { field: 'transferConfirmed', message: 'יש לאשר כי ביצעת את ההעברה הבנקאית' };
  return null;
}

/*
 * Bank transfer confirmation (old PaymentForm, opened from the billing dashboard):
 * shows the account details, collects name / email / address and sends
 * POST /api/Payment/notify-bank-transfer to management. Price by the building's apartment count.
 */
export default function BankTransferDialog({ building, subscription, onClose, onDone }) {
  const addressComponents = {
    address: building?.address || '',
    addressNumber: building?.addressNumber != null ? String(building.addressNumber) : '',
    city: building?.city || '',
  };
  const buildingAddress = displayAddress(addressComponents);
  const price = building?.numApartments
    ? getSubscriptionPrice(building.numApartments).price
    : subscription?.monthlyPrice || 50;

  const [data, setData] = useState(() => {
    const user = getStoredUser() || {};
    return {
      fullName: user.fullName || user.FullName || user.name || '',
      email: user.email || user.Email || '',
      address: buildingAddress,
      transferConfirmed: false,
    };
  });
  const [invalidField, setInvalidField] = useState('');
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [copied, setCopied] = useState('');
  const copyTimer = useRef(null);

  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const copy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(''), 2000);
    } catch {
      // clipboard not available: nothing to do
    }
  };

  const change = (e) => {
    const { name, value, type, checked } = e.target;
    setData((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    setError('');
    setInvalidField('');
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const problem = validate(data);
    if (problem) {
      setError(problem.message);
      setInvalidField(problem.field);
      return;
    }
    setProcessing(true);
    try {
      const combinedAddress = data.address.trim() || buildingAddress;
      await sendBankTransferNotification({
        tenantName: data.fullName.trim(),
        tenantEmail: data.email.trim(),
        apartmentNumber: combinedAddress,
        address: addressComponents.address,
        addressNumber: addressComponents.addressNumber,
        city: addressComponents.city,
        amount: price || 0,
        subscriptionDetails: `מנוי חודשי - ${subscription?.subscriptionType || 'רגיל'} עבור כתובת: ${combinedAddress}`,
      });
      setSuccess(true);
    } catch (err) {
      setError(err.message || 'שגיאה בעיבוד הבקשה. אנא נסה שוב.');
    } finally {
      setProcessing(false);
    }
  };

  const canSubmit = data.transferConfirmed && data.address.trim() && data.fullName.trim() && data.email.trim();
  const inputClass = (field) => `${inputBase} ${invalidField === field ? invalidInput : ''}`;

  if (success) {
    return (
      <Dialog
        title="בקשת התשלום התקבלה"
        icon="check_circle"
        onClose={onDone}
        size="sm:max-w-lg"
        footer={<Button icon="check" onClick={onDone} className="w-full sm:w-auto">סגירה</Button>}
      >
        <div className="flex flex-col gap-gutter-md" role="status">
          <p className="font-title text-title-md text-light-on-surface">בקשת התשלום התקבלה בהצלחה!</p>
          <p className="text-body-md text-light-on-surface-variant">ההעברה תטופל תוך 24 שעות. המנוי יופעל לאחר קבלת האישור.</p>
          <p className="text-body-md text-light-on-surface-variant">הודעה נשלחה לועד הבית עם פרטי ההעברה הבנקאית.</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-gutter-md gap-y-gutter-xs p-gutter-md rounded-md bg-light-surface-container-low text-body-md">
            {buildingAddress && <><dt className="text-light-on-surface-variant">בניין:</dt><dd className="font-label">{buildingAddress}</dd></>}
            <dt className="text-light-on-surface-variant">שם:</dt><dd className="font-label">{data.fullName}</dd>
            <dt className="text-light-on-surface-variant">אימייל:</dt><dd className="font-label break-all" dir="ltr">{data.email}</dd>
            <dt className="text-light-on-surface-variant">כתובת:</dt><dd className="font-label">{data.address}</dd>
          </dl>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      title="פרטי תשלום - העברה בנקאית"
      subtitle={buildingAddress || undefined}
      icon="account_balance"
      onClose={onClose}
      closeDisabled={processing}
      size="sm:max-w-2xl"
      footer={
        <div className="w-full flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm">
          <button type="button" className={`${btnOutline} w-full sm:w-auto`} onClick={onClose} disabled={processing}>ביטול</button>
          <Button type="submit" form={FORM_ID} icon="check_circle" loading={processing} loadingText="מעבד בקשה..." disabled={!canSubmit} className="w-full sm:w-auto">
            אישור ביצוע העברה
          </Button>
        </div>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="flex flex-col gap-gutter-lg">
        {/* Amount */}
        <div className="flex items-center justify-between gap-gutter-md p-gutter-md rounded-md bg-light-primary-soft text-light-on-primary-soft">
          <span className="font-label text-label-lg">מנוי חודשי · סה״כ לתשלום</span>
          <span className="font-headline text-headline-md tabular-nums" dir="ltr">{ils(price)}</span>
        </div>

        {/* Customer */}
        <fieldset className="flex flex-col gap-gutter-md">
          <legend className="font-title text-title-md text-light-on-surface mb-gutter-sm">פרטי לקוח</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <Field label="שם מלא" required>
              {(p) => <input {...p} type="text" name="fullName" autoComplete="name" value={data.fullName} onChange={change} placeholder="הכנס שם מלא" disabled={processing} className={inputClass('fullName')} />}
            </Field>
            <Field label="אימייל" required>
              {(p) => <input {...p} type="email" name="email" dir="ltr" autoComplete="email" value={data.email} onChange={change} placeholder="הכנס כתובת אימייל" disabled={processing} className={`${inputClass('email')} text-right`} />}
            </Field>
          </div>
          <Field label="כתובת מלאה" required hint="כתובת זו צריכה להתאים לבניין שנבחר">
            {(p) => <input {...p} type="text" name="address" value={data.address} onChange={change} placeholder="הכנס את כתובת מלאה" disabled={processing} className={inputClass('address')} />}
          </Field>
        </fieldset>

        {/* Bank account */}
        <section aria-label="פרטי חשבון להעברת הכסף" className="flex flex-col gap-gutter-sm">
          <h4 className="font-title text-title-md text-light-on-surface">פרטי חשבון להעברת הכסף</h4>
          <dl className="divide-y divide-light-outline-variant rounded-md border border-light-outline-variant">
            {BANK_DETAILS.map((d) => (
              <div key={d.key} className="flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm">
                <dt className="font-label text-label-md text-light-on-surface-variant">{d.label}</dt>
                <dd className="flex items-center gap-gutter-sm min-w-0">
                  <span className={`font-label text-label-lg truncate ${d.mono ? 'font-mono tabular-nums' : ''}`}>{d.value}</span>
                  <button type="button" className={iconButton} onClick={() => copy(d.value, d.key)} aria-label={`העתק ${d.label}`} title="העתק">
                    <Icon name={copied === d.key ? 'check' : 'content_copy'} className={copied === d.key ? 'text-light-primary' : ''} />
                  </button>
                </dd>
              </div>
            ))}
          </dl>
          <span className="sr-only" aria-live="polite">{copied ? 'הועתק' : ''}</span>
        </section>

        {/* Instructions */}
        <section aria-label="הוראות חשובות" className="flex flex-col gap-gutter-xs">
          <h4 className="font-title text-title-md text-light-on-surface">הוראות חשובות</h4>
          <ul className="list-disc pr-gutter-lg flex flex-col gap-gutter-xs text-body-md text-light-on-surface-variant">
            <li>וודאו שהעברתם את הסכום הנכון: <span dir="ltr" className="tabular-nums">{ils(price)}</span></li>
            <li>ציינו במטרת התשלום: "מנוי אפליקציה - {data.fullName} - {data.address || 'בניין'}"</li>
            <li>שמרו את האישור על ההעברה לצורך מעקב</li>
            <li>הפעלת המנוי תתבצע תוך 24 שעות לאחר קבלת האישור</li>
            <li>לאחר אישור ההעברה, הודעה תישלח אוטומטית לועד הבית</li>
          </ul>
        </section>

        <FormError>{error}</FormError>

        <label className={`flex items-start gap-gutter-sm p-gutter-md rounded-md border cursor-pointer ${invalidField === 'transferConfirmed' ? 'border-light-error' : 'border-light-outline-variant'} bg-light-surface-container-low`}>
          <input
            type="checkbox"
            name="transferConfirmed"
            checked={data.transferConfirmed}
            onChange={change}
            disabled={processing}
            className="mt-1 w-4 h-4 shrink-0 accent-light-primary"
          />
          <span className="font-label text-label-lg text-light-on-surface">
            אני מאשר/ת כי ביצעתי את ההעברה הבנקאית בסכום של <span dir="ltr" className="tabular-nums">{ils(price)}</span> עבור {data.address || 'הבניין'}
          </span>
        </label>

        <p className="flex items-center gap-gutter-xs font-label text-label-sm text-light-on-surface-variant">
          <Icon name="lock" className="text-[14px]" />
          כל המידע מוצפן ומאובטח באמצעות SSL
        </p>
      </form>
    </Dialog>
  );
}
