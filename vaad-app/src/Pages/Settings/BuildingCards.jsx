import React, { useState } from 'react';
import { Button, btnOutline, inputBase, Icon } from '../../components/ui/kit';
import DatePicker from '../../components/ui/DatePicker';
import { SettingsCard, DetailField, Notice } from './SettingsCard';
import { confirmAction } from '../../components/ui/feedback';
import { roomInPlan } from '../../config/subscriptionPlans';
import { planChange, validateBankDetails, validateBuildingDetails } from './useBuildingDetails';
import { messageFromBody } from '../../utils/apiError';

const invalid = 'border-light-error focus:border-light-error focus:ring-light-error/20';

// View <-> edit state shared by both cards. `fields` are the keys this card edits.
// confirm(form, stored) may ask before saving; false = stay in the form.
function useEditableCard(building, fields, validate, confirm) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null); // { tone, text }

  const start = () => {
    setForm(Object.fromEntries(fields.map((f) => [f, building.data[f] ?? ''])));
    setErrors({});
    setNotice(null);
    setEditing(true);
  };
  const cancel = () => { setEditing(false); setErrors({}); };
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));

  const submit = async (e) => {
    e?.preventDefault();
    const found = validate(form, building.data);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (confirm && !(await confirm(form, building.data))) return;
    setSaving(true);
    try {
      await building.save(form);
      setEditing(false);
      setNotice({ tone: 'success', text: 'השינויים נשמרו בהצלחה' });
    } catch (err) {
      setNotice({ tone: 'error', text: messageFromBody(err.message, 0, 'שגיאה בעדכון פרטי הבניין. בדוק את החיבור לאינטרנט ונסה שוב.') });
    } finally {
      setSaving(false);
    }
  };

  return { editing, form, errors, saving, notice, setNotice, start, cancel, set, submit };
}

function EditActions({ card, formId }) {
  return (
    <>
      <button type="button" className={btnOutline} onClick={card.cancel} disabled={card.saving}>
        <Icon name="close" />
        ביטול
      </button>
      <Button data-edit type="submit" form={formId} icon="check" loading={card.saving} loadingText="שומר שינויים...">
        שמור שינויים
      </Button>
    </>
  );
}

const EditButton = ({ onClick, disabled }) => (
  <Button data-edit icon="edit" onClick={onClick} disabled={disabled} className="!min-h-[36px]">
    ערוך פרטים
  </Button>
);

/* ---------- פרטי בניין ---------- */

const confirmPrice = (form, stored) => {
  const change = planChange(form, stored);
  return !change || confirmAction({
    tone: 'primary',
    icon: 'payments',
    title: 'מחיר המנוי ישתנה',
    message: `עם ${Number(form.numApartments)} דירות המנוי יעלה מ-${change.from.price} ₪ ל-${change.to.price} ₪ לחודש. אחרי השמירה אי אפשר להקטין את מספר הדירות בלי לפנות לתמיכה.`,
    confirmLabel: 'אישור ושמירה',
  });
};

export function BuildingInfoCard({ building }) {
  const card = useEditableCard(building, ['zipCode', 'createDate', 'numFloors', 'numApartments'], validateBuildingDetails, confirmPrice);
  const d = building.data;
  const v = card.editing ? { ...d, ...card.form } : d;
  const fullAddress = d.address && d.city ? `${d.address} ${d.addressNumber || ''}, ${d.city}`.replace(' ,', ',') : '';

  return (
    <SettingsCard
      title="מידע על הבניין"
      icon="apartment"
      action={!card.editing && <EditButton onClick={card.start} disabled={!building.buildingId} />}
      footer={card.editing && <EditActions card={card} formId="building-info-form" />}
    >
      <form id="building-info-form" onSubmit={card.submit} noValidate className="flex flex-col gap-gutter-lg">
        {card.notice && <Notice tone={card.notice.tone} onClose={() => card.setNotice(null)}>{card.notice.text}</Notice>}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-gutter-lg gap-y-gutter-md">
          <DetailField label="כתובת" value={d.address} editing={card.editing} locked wide />
          <DetailField label="מספר בניין" value={d.addressNumber} editing={card.editing} locked />
          <DetailField label="עיר" value={d.city} editing={card.editing} locked />

          <DetailField label="מספר קומות" value={v.numFloors} editing={card.editing} error={card.errors.numFloors}>
            {(p) => <input {...p} required type="number" inputMode="numeric" min="0" value={card.form.numFloors} onChange={card.set('numFloors')} className={`${inputBase} tabular-nums ${card.errors.numFloors ? invalid : ''}`} />}
          </DetailField>
          <DetailField label="מספר דירות" value={v.numApartments} editing={card.editing} error={card.errors.numApartments} hint={roomInPlan(v.numApartments)}>
            {(p) => <input {...p} required type="number" inputMode="numeric" min={d.numApartments || 1} value={card.form.numApartments} onChange={card.set('numApartments')} className={`${inputBase} tabular-nums ${card.errors.numApartments ? invalid : ''}`} />}
          </DetailField>
          <DetailField label="מיקוד" value={v.zipCode} editing={card.editing} error={card.errors.zipCode}>
            {(p) => <input {...p} type="text" inputMode="numeric" maxLength={10} value={card.form.zipCode} onChange={card.set('zipCode')} className={`${inputBase} tabular-nums`} dir="ltr" />}
          </DetailField>
          <DetailField
            label="תאריך הקמת הבניין"
            value={v.createDate}
            display={v.createDate ? new Date(v.createDate).toLocaleDateString('he-IL') : ''}
            editing={card.editing}
          >
            {(p) => (
              <DatePicker
                id={p.id}
                value={card.form.createDate ? String(card.form.createDate).split('T')[0] : ''}
                onValueChange={(iso) => card.set('createDate')(iso)}
                aria-label="תאריך הקמת הבניין"
              />
            )}
          </DetailField>
        </div>

        <p className="flex items-start gap-gutter-xs pt-gutter-md border-t border-light-outline-variant font-body text-body-md text-light-on-surface-variant dark:border-dark-outline-variant">
          <Icon name="location_on" className="text-[18px] shrink-0" />
          <span>
            {fullAddress ? <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">{fullAddress}</span> : 'כתובת לא הוגדרה'}
            {' · '}פרטי הכתובת קבועים ואינם ניתנים לעריכה
          </span>
        </p>
      </form>
    </SettingsCard>
  );
}

/* ---------- גבייה ותשלומים: חשבון בנק ---------- */

export function BankDetailsCard({ building }) {
  const card = useEditableCard(building, ['accountNumber', 'bankNumber', 'bankName', 'bankAccountName'], validateBankDetails);
  const d = building.data;
  const v = card.editing ? { ...d, ...card.form } : d;
  const hasBank = !!(d.accountNumber || d.bankNumber || d.bankName || d.bankAccountName);

  const input = (key, props) => (p) => (
    <input {...p} type="text" value={card.form[key]} onChange={card.set(key)} className={`${inputBase} ${card.errors[key] ? invalid : ''}`} {...props} />
  );

  return (
    <SettingsCard
      title="חשבון בנק להעברות"
      icon="account_balance"
      description="הפרטים שהדיירים רואים כשהם משלמים בהעברה בנקאית"
      action={!card.editing && <EditButton onClick={card.start} disabled={!building.buildingId} />}
      footer={card.editing && <EditActions card={card} formId="bank-details-form" />}
    >
      <form id="bank-details-form" onSubmit={card.submit} noValidate className="flex flex-col gap-gutter-lg">
        {card.notice && <Notice tone={card.notice.tone} onClose={() => card.setNotice(null)}>{card.notice.text}</Notice>}

        {!card.editing && !hasBank ? (
          <div className="flex flex-col items-center gap-gutter-sm py-gutter-lg text-center text-light-on-surface-variant">
            <Icon name="account_balance" className="text-[32px]" />
            <span className="font-label text-label-lg">טרם הוגדרו פרטי חשבון בנק לבניין</span>
            <span className="font-body text-body-md">פרטים אלה נדרשים לקבלת תשלומים מהדיירים</span>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-gutter-lg gap-y-gutter-md">
            <DetailField label="שם הבנק" value={v.bankName} editing={card.editing} error={card.errors.bankName}>
              {input('bankName', { maxLength: 100, placeholder: 'למשל: בנק הפועלים' })}
            </DetailField>
            <DetailField label="מספר סניף" value={v.bankNumber} editing={card.editing} error={card.errors.bankNumber} hint="3 ספרות">
              {input('bankNumber', { maxLength: 3, inputMode: 'numeric', dir: 'ltr', className: `${inputBase} tabular-nums ${card.errors.bankNumber ? invalid : ''}` })}
            </DetailField>
            <DetailField label="מספר חשבון" value={v.accountNumber} editing={card.editing} error={card.errors.accountNumber} hint="6-20 ספרות">
              {input('accountNumber', { maxLength: 20, inputMode: 'numeric', dir: 'ltr', className: `${inputBase} tabular-nums ${card.errors.accountNumber ? invalid : ''}` })}
            </DetailField>
            <DetailField label="שם בעל החשבון" value={v.bankAccountName} editing={card.editing} error={card.errors.bankAccountName}>
              {input('bankAccountName', { maxLength: 100, placeholder: 'כפי שרשום בבנק' })}
            </DetailField>
          </div>
        )}
      </form>
    </SettingsCard>
  );
}
