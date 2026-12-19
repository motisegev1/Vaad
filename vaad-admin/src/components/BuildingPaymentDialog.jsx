import React, { useState } from 'react';
import { Button, Dialog, inputBase, btnOutline } from './ui/kit';
import SearchableSelect from './ui/SearchableSelect';
import Field, { FormError, invalidInput } from './Field';
import { createBuildingPayment, deleteBuildingPayment, updateBuildingPayment } from '../api';
import { getSubscriptionPrice } from '../lib/validation';
import { HEBREW_MONTHS } from '../lib/format';

/*
 * Add / edit a building's monthly payment to Bildi (api/BuildingPayment). Used by the dashboard and payment history.
 *   payment:   null -> new; { buildingId, year, month, money } -> prefilled new; with `id` -> edit (+ delete)
 *   buildings: [{ buildingId, address, addressNumber, city, numApartments? }]
 *   confirm:   from useConfirm() of the page (delete confirmation)
 * Calls onSaved() after a successful save or delete; the page reloads its data.
 */
export default function BuildingPaymentDialog({ payment, buildings, onClose, onSaved, confirm }) {
  const now = new Date();
  const isEdit = !!payment?.id;
  const [form, setForm] = useState(() => ({
    buildingId: payment?.buildingId ? String(payment.buildingId) : '',
    year: payment?.year ?? now.getFullYear(),
    month: String(payment?.month ?? now.getMonth() + 1),
    money: payment?.money ?? '',
  }));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null); // 'save' | 'delete'

  const selected = buildings.find((b) => String(b.buildingId) === form.buildingId);
  const suggested = selected?.numApartments ? getSubscriptionPrice(selected.numApartments) : null;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const validate = () => {
    const e = {};
    if (!form.buildingId) e.buildingId = 'בחר בניין';
    if (!form.year || form.year < 2020 || form.year > 2030) e.year = 'שנה חייבת להיות בין 2020 ל-2030';
    if (!form.month || form.month < 1 || form.month > 12) e.month = 'חודש חייב להיות בין 1 ל-12';
    if (!form.money || Number(form.money) <= 0) e.money = 'סכום חייב להיות גדול מ-0';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setBusy('save');
    try {
      const data = {
        buildingId: parseInt(form.buildingId, 10),
        year: parseInt(form.year, 10),
        month: parseInt(form.month, 10),
        money: parseFloat(form.money),
      };
      if (isEdit) await updateBuildingPayment(payment.id, data);
      else await createBuildingPayment(data);
      onSaved();
    } catch (err) {
      setErrors({ submit: err.message });
      setBusy(null);
    }
  };

  const remove = async () => {
    const ok = await confirm({ title: 'מחיקת תשלום', message: 'התשלום יימחק לצמיתות.', confirmLabel: 'מחיקה' });
    if (!ok) return;
    setBusy('delete');
    try {
      await deleteBuildingPayment(payment.id);
      onSaved();
    } catch (err) {
      setErrors({ submit: err.message });
      setBusy(null);
    }
  };

  return (
    <Dialog
      title={isEdit ? 'עריכת תשלום' : 'הוספת תשלום'}
      subtitle={selected ? `${selected.address} ${selected.addressNumber ?? ''}, ${selected.city}` : 'תשלום חודשי של בניין לבילדי'}
      icon="payments"
      size="sm:max-w-lg"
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
          <Button type="submit" form="building-payment-form" icon="check" loading={busy === 'save'} loadingText="שומר..." disabled={!!busy}>
            {isEdit ? 'עדכון' : 'הוספה'}
          </Button>
        </div>
      }
    >
      <form id="building-payment-form" onSubmit={save} noValidate className="flex flex-col gap-gutter-lg">
        <Field label="בניין" required error={errors.buildingId}>
          {(p) => (
            <SearchableSelect
              {...p}
              value={form.buildingId}
              onValueChange={(v) => {
                const b = buildings.find((x) => String(x.buildingId) === v);
                const price = b?.numApartments ? getSubscriptionPrice(b.numApartments).price : '';
                set({ buildingId: v, ...(isEdit ? {} : { money: price || form.money }) });
              }}
              invalid={!!errors.buildingId}
              searchPlaceholder="חיפוש בניין..."
              placeholder="בחר בניין"
              options={buildings.map((b) => {
                const price = b.numApartments ? getSubscriptionPrice(b.numApartments).price : null;
                return {
                  value: String(b.buildingId),
                  label: `${b.address} ${b.addressNumber ?? ''}, ${b.city}`,
                  description: b.numApartments ? `${b.numApartments} דירות · ₪${price}` : undefined,
                };
              })}
            />
          )}
        </Field>

        <div className="grid grid-cols-2 gap-gutter-md">
          <Field label="שנה" required error={errors.year}>
            {(p) => (
              <input {...p} type="number" min="2020" max="2030" inputMode="numeric" value={form.year} onChange={(e) => set({ year: e.target.value })} className={`${inputBase} tabular-nums ${errors.year ? invalidInput : ''}`} />
            )}
          </Field>
          <Field label="חודש" required error={errors.month}>
            {(p) => (
              <SearchableSelect {...p} value={form.month} onValueChange={(v) => set({ month: v })} invalid={!!errors.month} searchable={false}
                options={HEBREW_MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} />
            )}
          </Field>
        </div>

        <Field label="סכום (₪)" required error={errors.money} hint={suggested ? `מחיר מוצע: ₪${suggested.price} (${suggested.plan})` : undefined}>
          {(p) => (
            <input {...p} type="number" step="0.01" min="0" inputMode="decimal" placeholder="0.00" value={form.money} onChange={(e) => set({ money: e.target.value })} className={`${inputBase} tabular-nums ${errors.money ? invalidInput : ''}`} />
          )}
        </Field>

        <FormError>{errors.submit}</FormError>
      </form>
    </Dialog>
  );
}
