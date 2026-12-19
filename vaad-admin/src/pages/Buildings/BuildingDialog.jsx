import React, { useId, useState } from 'react';
import { Button, Dialog, btnOutline, inputBase } from '../../components/ui/kit';
import Field, { FormError, invalidInput } from '../../components/Field';
import DatePicker from '../../components/ui/DatePicker';
import { updateBuilding } from '../../api';
import { getSubscriptionPrice } from '../../lib/validation';

// yyyy-mm-dd in local time (avoids the UTC shift of toISOString).
function toLocalIso(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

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
function validate(form) {
  const errors = {};
  if (!form.address.trim()) errors.address = 'כתובת היא שדה חובה';
  if (!form.addressNumber.trim()) errors.addressNumber = 'מספר בית הוא שדה חובה';
  if (!form.city.trim()) errors.city = 'עיר היא שדה חובה';

  const floors = parseInt(form.numFloors, 10);
  if (!form.numFloors || Number.isNaN(floors) || floors < 1) errors.numFloors = 'מספר קומות חייב להיות 1 לפחות';

  const apartments = parseInt(form.numApartments, 10);
  if (!form.numApartments || Number.isNaN(apartments) || apartments < 1) errors.numApartments = 'מספר דירות חייב להיות 1 לפחות';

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

// Edit dialog for one building (the old screen had edit only: no create, no delete).
export default function BuildingDialog({ building, onClose, onSaved }) {
  const formId = useId();
  const [form, setForm] = useState(() => initialForm(building));
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (key) => (e) => {
    const value = e?.target ? e.target.value : e;
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    setSubmitError('');
    if (Object.keys(found).length > 0) return;

    // PascalCase, as BuildingUpdateDTO expects (same fields as the old screen).
    // Bank details are not edited here: send back the stored values so saving doesn't clear them.
    const payload = {
      Address: form.address.trim(),
      City: form.city.trim(),
      AddressNumber: parseInt(form.addressNumber, 10) || 0,
      NumFloors: parseInt(form.numFloors, 10) || 0,
      NumApartments: parseInt(form.numApartments, 10) || 0,
      ZipCode: form.zipCode.trim(),
      CreateDate: form.createDate,
      AccountNumber: building?.accountNumber ?? null,
      BankNumber: building?.bankNumber ?? null,
      BankName: building?.bankName ?? null,
      BankAccountName: building?.bankAccountName ?? null,
    };

    setSaving(true);
    try {
      await updateBuilding(building.buildingID, payload);
      onSaved({
        ...building,
        address: payload.Address,
        city: payload.City,
        addressNumber: payload.AddressNumber,
        numFloors: payload.NumFloors,
        numApartments: payload.NumApartments,
        zipCode: payload.ZipCode,
        createDate: payload.CreateDate,
      });
    } catch (err) {
      setSubmitError(err.message || 'עדכון הבניין נכשל');
    } finally {
      setSaving(false);
    }
  };

  const { price, plan } = getSubscriptionPrice(form.numApartments);
  const inputCls = (key) => `${inputBase} ${errors[key] ? invalidInput : ''}`;

  return (
    <Dialog
      title="עריכת בניין"
      subtitle={building ? `${building.address || ''} ${building.addressNumber || ''}, ${building.city || ''}` : undefined}
      icon="apartment"
      size="sm:max-w-xl"
      onClose={onClose}
      closeDisabled={saving}
      footer={
        <div className="w-full flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm">
          <button type="button" className={`${btnOutline} w-full sm:w-auto`} onClick={onClose} disabled={saving}>ביטול</button>
          <Button type="submit" form={formId} icon="check" loading={saving} loadingText="שומר..." className="w-full sm:w-auto">עדכן</Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_8rem] gap-gutter-md">
          <Field label="כתובת" required error={errors.address}>
            {(p) => <input {...p} type="text" className={inputCls('address')} value={form.address} onChange={set('address')} placeholder="רחוב" autoComplete="off" />}
          </Field>
          <Field label="מספר בית" required error={errors.addressNumber}>
            {(p) => <input {...p} type="number" inputMode="numeric" className={inputCls('addressNumber')} value={form.addressNumber} onChange={set('addressNumber')} placeholder="מספר" />}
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
          <Field label="מספר קומות" required error={errors.numFloors}>
            {(p) => <input {...p} type="number" inputMode="numeric" min="1" max="100" className={inputCls('numFloors')} value={form.numFloors} onChange={set('numFloors')} placeholder="קומות" />}
          </Field>
          <Field
            label="מספר דירות"
            required
            error={errors.numApartments}
            hint={price ? `מחיר מנוי: ₪${price} · ${plan}` : undefined}
          >
            {(p) => <input {...p} type="number" inputMode="numeric" min="1" max="1000" className={inputCls('numApartments')} value={form.numApartments} onChange={set('numApartments')} placeholder="דירות" />}
          </Field>
        </div>

        <Field label="תאריך יצירה" required error={errors.createDate} hint="תאריך רישום הבניין במערכת">
          {(p) => (
            <DatePicker
              id={p.id}
              aria-describedby={p['aria-describedby']}
              aria-label="תאריך יצירה"
              value={form.createDate}
              onChange={set('createDate')}
              invalid={!!errors.createDate}
              max={toLocalIso()}
            />
          )}
        </Field>

        <FormError>{submitError}</FormError>
      </form>
    </Dialog>
  );
}
