import React, { useId, useState } from 'react';
import { Button, btnOutline, inputBase } from '../../components/ui/kit';
import { toast, confirmAction } from '../../components/ui/feedback';
import Field, { FormError, invalidInput } from '../../components/Field';
import DatePicker from '../../components/ui/DatePicker';
import { updateBuilding } from '../../api';
import { MAX_APARTMENTS, getSubscriptionPrice } from '../../lib/validation';

// yyyy-mm-dd in local time (avoids the UTC shift of toISOString).
function toLocalIso(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// A building registered above the cap before it existed keeps its size
const maxApartments = (building) => Math.max(MAX_APARTMENTS, Number(building?.numApartments) || 0);

const str = (v) => (v === null || v === undefined ? '' : String(v));

function initialForm(building) {
  return {
    address: building?.address || '',
    city: building?.city || '',
    addressNumber: str(building?.addressNumber || ''),
    numFloors: str(building?.numFloors || ''),
    numApartments: str(building?.numApartments || ''),
    zipCode: building?.zipCode || '',
    createDate: toLocalIso(building?.createDate),
  };
}

// Same rules and messages as the old admin BuildingModal.
function validate(form, building) {
  const errors = {};
  if (!form.address.trim()) errors.address = 'כתובת היא שדה חובה';
  else if (form.address.trim().length > 200) errors.address = 'כתובת: עד 200 תווים';
  if (!form.addressNumber.trim()) errors.addressNumber = 'מספר בית הוא שדה חובה';
  else if (form.addressNumber.trim().length > 10) errors.addressNumber = 'מספר בית: עד 10 תווים';
  if (!form.city.trim()) errors.city = 'עיר היא שדה חובה';
  else if (form.city.trim().length > 100) errors.city = 'עיר: עד 100 תווים';
  if (form.zipCode.trim().length > 10) errors.zipCode = 'מיקוד: עד 10 תווים';

  // Floors are optional (a building may be registered without them)
  const floors = Number(form.numFloors);
  if (!Number.isInteger(floors) || floors < 0 || floors > 200) errors.numFloors = 'מספר קומות חייב להיות מספר שלם בין 0 ל-200';

  const apartments = Number(form.numApartments);
  if (!Number.isInteger(apartments) || apartments < 1 || apartments > maxApartments(building)) errors.numApartments = `מספר דירות חייב להיות מספר שלם בין 1 ל-${maxApartments(building)}`;

  if (!form.createDate || !form.createDate.trim()) {
    errors.createDate = 'תאריך יצירה הוא שדה חובה';
  } else {
    const selected = new Date(form.createDate);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    if (Number.isNaN(selected.getTime())) errors.createDate = 'תאריך לא תקין';
    else if (selected > endOfToday) errors.createDate = 'תאריך יצירה לא יכול להיות בעתיד';
  }
  return errors;
}

/*
 * Edit form of one building ("פרטים ומשתמשים" tab of the building card). No create / delete (as in the old screen).
 *   building: a row from getBillingOverview ({ buildingId, address, ..., accountNumber, bankNumber, bankName, bankAccountName })
 *   onSaved(updatedBuilding)
 * Bank details are not edited here: the stored values are sent back so saving doesn't clear them.
 */
export default function BuildingDetailsForm({ building, onSaved }) {
  const formId = useId();
  const [form, setForm] = useState(() => initialForm(building));
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  const dirty = JSON.stringify(form) !== JSON.stringify(initialForm(building));

  const set = (key) => (e) => {
    const value = e?.target ? e.target.value : e;
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const found = validate(form, building);
    setErrors(found);
    setSubmitError('');
    if (Object.keys(found).length > 0) return;

    const stored = Number(building?.numApartments) || 0;
    if (Number(form.numApartments) < stored) {
      const [from, to] = [getSubscriptionPrice(stored).price, getSubscriptionPrice(form.numApartments).price];
      const ok = await confirmAction({
        tone: 'primary',
        icon: 'apartment',
        title: 'הקטנת מספר הדירות',
        message: `המספר ירד מ-${stored} ל-${Number(form.numApartments)}${from !== to ? ` והמנוי ירד מ-${from} ₪ ל-${to} ₪ לחודש` : ''}. הדירות הקיימות לא יימחקו.`,
        confirmLabel: 'הקטנה ושמירה',
      });
      if (!ok) return;
    }

    // PascalCase, as BuildingUpdateDTO expects (same fields as the old screen).
    const payload = {
      Address: form.address.trim(),
      City: form.city.trim(),
      AddressNumber: form.addressNumber.trim(), // text: "12א" is valid
      NumFloors: Number(form.numFloors),
      NumApartments: Number(form.numApartments),
      ZipCode: form.zipCode.trim(),
      CreateDate: form.createDate,
      AccountNumber: building?.accountNumber ?? null,
      BankNumber: building?.bankNumber ?? null,
      BankName: building?.bankName ?? null,
      BankAccountName: building?.bankAccountName ?? null,
    };

    setSaving(true);
    try {
      await updateBuilding(building.buildingId, payload);
      toast.success('פרטי הבניין נשמרו', `${payload.Address} ${payload.AddressNumber}, ${payload.City}`);
      onSaved({
        ...building,
        address: payload.Address,
        city: payload.City,
        addressNumber: String(payload.AddressNumber),
        numFloors: payload.NumFloors,
        numApartments: payload.NumApartments,
        zipCode: payload.ZipCode,
        createDate: payload.CreateDate,
      });
    } catch (err) {
      setSubmitError(err.message || 'עדכון הבניין נכשל');
      toast.error('עדכון הבניין נכשל', err.message);
    } finally {
      setSaving(false);
    }
  };

  const { price, plan } = getSubscriptionPrice(form.numApartments);
  const inputCls = (key) => `${inputBase} ${errors[key] ? invalidInput : ''}`;

  return (
    <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_8rem] gap-gutter-md">
        <Field label="כתובת" required error={errors.address}>
          {(p) => <input {...p} type="text" className={inputCls('address')} value={form.address} onChange={set('address')} placeholder="רחוב" autoComplete="off" />}
        </Field>
        <Field label="מספר בית" required error={errors.addressNumber}>
          {(p) => <input {...p} type="text" maxLength={10} className={inputCls('addressNumber')} value={form.addressNumber} onChange={set('addressNumber')} placeholder="מספר" />}
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
        <Field label="עיר" required error={errors.city}>
          {(p) => <input {...p} type="text" className={inputCls('city')} value={form.city} onChange={set('city')} placeholder="עיר" autoComplete="off" />}
        </Field>
        <Field label="מיקוד" error={errors.zipCode}>
          {(p) => <input {...p} type="text" inputMode="numeric" className={inputCls('zipCode')} value={form.zipCode} onChange={set('zipCode')} placeholder="מיקוד" />}
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
        <Field label="מספר קומות" error={errors.numFloors}>
          {(p) => <input {...p} type="number" inputMode="numeric" min="0" max="200" className={inputCls('numFloors')} value={form.numFloors} onChange={set('numFloors')} placeholder="קומות" />}
        </Field>
        <Field label="מספר דירות" required error={errors.numApartments} hint={price ? `מחיר מנוי: ₪${price} · ${plan}` : undefined}>
          {(p) => <input {...p} type="number" inputMode="numeric" min="1" max={maxApartments(building)} className={inputCls('numApartments')} value={form.numApartments} onChange={set('numApartments')} placeholder="דירות" />}
        </Field>
      </div>

      <Field label="תאריך יצירה" required error={errors.createDate} hint="תאריך רישום הבניין במערכת" className="sm:max-w-[50%]">
        {(p) => (
          <DatePicker
            id={p.id}
            aria-describedby={p['aria-describedby']}
            aria-label="תאריך יצירה"
            required={p.required}
            value={form.createDate}
            onChange={set('createDate')}
            invalid={!!errors.createDate}
            max={toLocalIso()}
          />
        )}
      </Field>

      <FormError>{submitError}</FormError>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm pt-gutter-md border-t border-light-outline-variant">
        {dirty && (
          <button type="button" className={`${btnOutline} w-full sm:w-auto`} onClick={() => { setForm(initialForm(building)); setErrors({}); setSubmitError(''); }} disabled={saving}>
            ביטול שינויים
          </button>
        )}
        <Button type="submit" icon="check" loading={saving} loadingText="שומר..." disabled={!dirty} className="w-full sm:w-auto">שמירת פרטים</Button>
      </div>
    </form>
  );
}
