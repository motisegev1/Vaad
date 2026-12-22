import React, { useState } from 'react';
import { Button, Dialog, inputBase, btnOutline } from '../../components/ui/kit';
import Field, { FormError, invalidInput } from '../../components/Field';
import { confirmAction, toast } from '../../components/ui/feedback';
import { createSupplier, deleteSupplier, updateSupplier } from '../../api';
import { validateSupplier } from '../../lib/validation';
import ServiceTypesPicker from './ServiceTypesPicker';

// serviceType is stored as one string: "a; b; c"
export const splitServiceTypes = (serviceType) =>
  serviceType ? serviceType.split(';').map((t) => t.trim()).filter(Boolean) : [];

/*
 * Add / edit a supplier (api/Supplier). supplier: null -> new; otherwise edit (+ delete behind confirm).
 * Delete asks with the global confirmAction. Calls onSaved() after a successful save or delete.
 * The API helpers run cleanSupplierData (trims fields, drops an empty email).
 */
export default function SupplierDialog({ supplier, onClose, onSaved }) {
  const isEdit = !!supplier;
  const [form, setForm] = useState(() => ({
    name: supplier?.name || '',
    contactPerson: supplier?.contactPerson || '',
    phone: supplier?.phone || '',
    email: supplier?.email || '',
    serviceTypes: splitServiceTypes(supplier?.serviceType),
    priority: String(supplier?.priority || 10),
  }));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null); // 'save' | 'delete'
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const toPayload = () => ({
    name: form.name,
    contactPerson: form.contactPerson,
    phone: form.phone,
    email: form.email,
    serviceType: form.serviceTypes.join('; '),
    priority: parseInt(form.priority, 10),
  });

  const save = async (e) => {
    e.preventDefault();
    const payload = toPayload();
    const { errors: v } = validateSupplier(payload);
    const next = { ...v };
    if (next.serviceType) { next.serviceTypes = next.serviceType; delete next.serviceType; }
    if (form.serviceTypes.length === 0) next.serviceTypes = 'יש לבחור לפחות סוג שירות אחד';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy('save');
    try {
      if (isEdit) await updateSupplier(supplier.supplierID, payload);
      else await createSupplier(payload);
      toast.success(isEdit ? 'הספק עודכן' : 'הספק נוסף', payload.name);
      onSaved();
    } catch (err) {
      setErrors({ submit: err.message });
      setBusy(null);
    }
  };

  const remove = async () => {
    const ok = await confirmAction({
      title: 'מחיקת ספק',
      message: `הספק "${supplier.name}" יוסר מרשימת הספקים.`,
      confirmLabel: 'מחק ספק',
    });
    if (!ok) return;
    setBusy('delete');
    try {
      await deleteSupplier(supplier.supplierID);
      toast.success('הספק נמחק', supplier.name);
      onSaved();
    } catch (err) {
      setErrors({ submit: `שגיאה במחיקת הספק: ${err.message}` });
      toast.error('מחיקת הספק נכשלה', err.message);
      setBusy(null);
    }
  };

  const text = (key, props = {}) => (p) => (
    <input
      {...p}
      {...props}
      value={form[key]}
      onChange={(e) => set({ [key]: e.target.value })}
      className={`${inputBase} ${errors[key] ? invalidInput : ''}`}
    />
  );

  return (
    <Dialog
      title={isEdit ? 'עריכת ספק' : 'הוספת ספק חדש'}
      subtitle={isEdit ? supplier.name : undefined}
      icon="handyman"
      size="sm:max-w-2xl"
      onClose={onClose}
      closeDisabled={!!busy}
      footer={
        <div className="w-full flex flex-col-reverse sm:flex-row sm:items-center gap-gutter-sm">
          {isEdit && (
            <Button variant="outline" icon="delete" className="sm:me-auto !text-light-error" onClick={remove} loading={busy === 'delete'} loadingText="מוחק..." disabled={!!busy}>
              מחיקה
            </Button>
          )}
          <button type="button" className={`${btnOutline} sm:ms-auto`} onClick={onClose} disabled={!!busy}>ביטול</button>
          <Button type="submit" form="supplier-form" icon="check" loading={busy === 'save'} loadingText="שומר..." disabled={!!busy}>
            {isEdit ? 'עדכון' : 'הוספה'}
          </Button>
        </div>
      }
    >
      <form id="supplier-form" onSubmit={save} noValidate className="flex flex-col gap-gutter-lg">
        <Field label="שם הספק" required error={errors.name}>
          {text('name', { type: 'text', placeholder: 'הכנס שם ספק', autoComplete: 'organization' })}
        </Field>

        <Field label="איש קשר" error={errors.contactPerson}>
          {text('contactPerson', { type: 'text', placeholder: 'שם איש הקשר', autoComplete: 'name' })}
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <Field label="טלפון" error={errors.phone}>
            {text('phone', { type: 'tel', inputMode: 'tel', dir: 'ltr', placeholder: 'מספר טלפון', autoComplete: 'tel' })}
          </Field>
          <Field label="אימייל (אופציונלי)" error={errors.email} hint="שדה זה הוא אופציונלי - ניתן להשאיר ריק">
            {text('email', { type: 'email', inputMode: 'email', dir: 'ltr', placeholder: 'כתובת אימייל (לא חובה)', autoComplete: 'email' })}
          </Field>
        </div>

        <ServiceTypesPicker
          label="סוגי שירות"
          required
          value={form.serviceTypes}
          onChange={(serviceTypes) => set({ serviceTypes })}
          error={errors.serviceTypes}
        />

        <Field
          label="עדיפות (1-99)"
          required
          error={errors.priority}
          hint="מספר נמוך = עדיפות גבוהה. ספקים עם מספר עדיפות נמוך יותר יוצגו ראשונים במשימות"
          className="sm:max-w-[50%]"
        >
          {(p) => (
            <input
              {...p}
              type="number"
              min="1"
              max="99"
              inputMode="numeric"
              placeholder="10"
              value={form.priority}
              onChange={(e) => set({ priority: e.target.value })}
              className={`${inputBase} tabular-nums ${errors.priority ? invalidInput : ''}`}
            />
          )}
        </Field>

        <FormError>{errors.submit}</FormError>
      </form>
    </Dialog>
  );
}
