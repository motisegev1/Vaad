// "ביטוח מבנה וצד ג׳" card of the building vault: always shown (all year), above the vault items.
// Insurer, policy number, expiry date, status tag (תקין / עומד להסתיים / פג תוקף) and the automatic reminder
// ("התראה אוטומטית פעילה: 30 יום לפני תאריך הסיום", editable). "עריכת פוליסה" opens the policy dialog.
// Saving a new expiry date further than the reminder window clears the dashboard banner and the bell alert.
// API: Fetch/fetchBuildingInsurance (GET/PUT/DELETE api/BuildingInsurance/building/{buildingId}).
import React, { forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import { Button, Dialog, Icon, SkeletonBar, btnOutline, inputBase } from '../../components/ui/kit';
import DatePicker from '../../components/ui/DatePicker';
import { confirmAction, toast } from '../../components/ui/feedback';
import { deleteBuildingInsurance, getBuildingInsurance, saveBuildingInsurance } from '../../Fetch/fetchBuildingInsurance';

const DEFAULT_TYPE = 'ביטוח מבנה וצד ג׳';
const DEFAULT_REMINDER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const STATUS_TAGS = {
  valid: { label: 'תקין', icon: 'verified_user', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-200 dark:border-emerald-800' },
  expiring: { label: 'עומד להסתיים', icon: 'schedule', tone: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-900/30 dark:text-amber-200 dark:border-amber-700' },
  expired: { label: 'פג תוקף', icon: 'gpp_bad', tone: 'bg-light-error-container text-light-on-error-container border-light-error/30 dark:bg-dark-error-container dark:text-dark-on-error-container' },
};

const isoDate = (value) => (value ? String(value).slice(0, 10) : '');

const formatDate = (value) => {
  const iso = isoDate(value);
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

// Same rule as the server (InsuranceStatus.Compute): for the live preview in the dialog only
const localStatus = (expiryIso, reminderDays) => {
  if (!expiryIso) return null;
  const [y, m, d] = expiryIso.split('-').map(Number);
  const today = new Date();
  const daysLeft = Math.round((new Date(y, m - 1, d) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / DAY_MS);
  const status = daysLeft < 0 ? 'expired' : daysLeft <= Math.max(0, reminderDays) ? 'expiring' : 'valid';
  return { status, daysLeft };
};

const daysText = (status, daysLeft) => {
  if (status === 'expired') return `פגה לפני ${Math.abs(daysLeft)} ימים`;
  if (daysLeft === 0) return 'מסתיימת היום';
  return `נותרו ${daysLeft} ימים`;
};

function StatusTag({ status, daysLeft }) {
  const tag = STATUS_TAGS[status] || STATUS_TAGS.valid;
  return (
    <span className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-full border font-label text-label-md whitespace-nowrap ${tag.tone}`}>
      <Icon name={tag.icon} className="text-[16px]" />
      {tag.label}
      {status !== 'valid' && typeof daysLeft === 'number' && <span className="font-normal">· {daysText(status, daysLeft)}</span>}
    </span>
  );
}

function Field({ label, value, dir }) {
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">{label}</span>
      <span className={`font-body text-body-lg break-words ${value ? '' : 'text-light-on-surface-variant'}`} dir={dir}>{value || '—'}</span>
    </div>
  );
}

function InsuranceDialog({ policy, saving, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(() => ({
    insuranceType: policy?.insuranceType || DEFAULT_TYPE,
    insurerName: policy?.insurerName || '',
    policyNumber: policy?.policyNumber || '',
    startDate: isoDate(policy?.startDate),
    expiryDate: isoDate(policy?.expiryDate),
    reminderDaysBefore: String(policy?.reminderDaysBefore ?? DEFAULT_REMINDER_DAYS),
    notes: policy?.notes || '',
  }));
  const [errors, setErrors] = useState({});

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
  };

  const reminder = Number(form.reminderDaysBefore);
  const preview = localStatus(form.expiryDate, Number.isFinite(reminder) ? reminder : DEFAULT_REMINDER_DAYS);

  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (!form.expiryDate) found.expiryDate = 'יש להזין תאריך תוקף';
    if (form.startDate && form.expiryDate && form.startDate > form.expiryDate) found.startDate = 'תאריך התחילה חייב להיות לפני תאריך התוקף';
    if (!Number.isInteger(reminder) || reminder < 1 || reminder > 365) found.reminderDaysBefore = 'מספר ימים בין 1 ל-365';
    setErrors(found);
    if (Object.keys(found).length) return;
    onSave({
      insuranceType: form.insuranceType.trim() || DEFAULT_TYPE,
      insurerName: form.insurerName.trim() || null,
      policyNumber: form.policyNumber.trim() || null,
      startDate: form.startDate || null,
      expiryDate: form.expiryDate,
      reminderDaysBefore: reminder,
      notes: form.notes.trim() || null,
    });
  };

  const footer = (
    <div className="flex flex-wrap items-center gap-gutter-sm w-full">
      <Button data-edit type="submit" form="insurance-form" icon="save" loading={saving} loadingText="שומר...">שמירת פוליסה</Button>
      <button type="button" className={btnOutline} onClick={onClose} disabled={saving}>ביטול</button>
      {policy && (
        <Button data-edit variant="danger" icon="delete" onClick={onDelete} disabled={saving} className="ms-auto">מחיקה</Button>
      )}
    </div>
  );

  const errorText = (key) => errors[key] && (
    <span id={`ins-${key}-error`} className="font-label text-label-md text-light-error">{errors[key]}</span>
  );

  return (
    <Dialog
      title={policy ? 'עריכת פוליסת ביטוח' : 'הוספת פוליסת ביטוח'}
      subtitle="ביטוח מבנה וצד ג׳ — פרטי הפוליסה ותאריך החידוש"
      icon="shield"
      onClose={onClose}
      closeDisabled={saving}
      size="sm:max-w-lg"
      footer={footer}
    >
      <form id="insurance-form" onSubmit={submit} noValidate className="flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="ins-type" className="font-label text-label-lg">סוג הביטוח</label>
          <input id="ins-type" type="text" maxLength={100} value={form.insuranceType} onChange={set('insuranceType')} disabled={saving} className={inputBase} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="ins-insurer" className="font-label text-label-lg">חברת ביטוח</label>
            <input id="ins-insurer" type="text" maxLength={150} value={form.insurerName} onChange={set('insurerName')} disabled={saving} placeholder="לדוגמה: הראל" className={inputBase} />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="ins-policy" className="font-label text-label-lg">מספר פוליסה</label>
            <input id="ins-policy" type="text" dir="ltr" maxLength={100} value={form.policyNumber} onChange={set('policyNumber')} disabled={saving} className={`${inputBase} text-right`} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="ins-start" className="font-label text-label-lg">תאריך תחילה</label>
            <DatePicker id="ins-start" value={form.startDate} onChange={set('startDate')} disabled={saving} invalid={!!errors.startDate} aria-describedby={errors.startDate ? 'ins-startDate-error' : undefined} />
            {errorText('startDate')}
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="ins-expiry" className="font-label text-label-lg">
              תאריך תוקף (חידוש)<span className="text-light-error" aria-hidden="true"> *</span>
            </label>
            <DatePicker id="ins-expiry" value={form.expiryDate} onChange={set('expiryDate')} disabled={saving} required invalid={!!errors.expiryDate} aria-describedby={errors.expiryDate ? 'ins-expiryDate-error' : undefined} />
            {errorText('expiryDate')}
          </div>
        </div>

        <div className="flex flex-col gap-gutter-xs p-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low dark:border-dark-outline-variant">
          <label htmlFor="ins-reminder" className="inline-flex items-center gap-gutter-xs font-label text-label-lg">
            <Icon name="notifications_active" className="text-[18px] text-light-primary" />
            התראה אוטומטית לפני תאריך הסיום
          </label>
          <div className="flex items-center gap-gutter-sm">
            <input
              id="ins-reminder" type="number" inputMode="numeric" min={1} max={365} value={form.reminderDaysBefore} onChange={set('reminderDaysBefore')} disabled={saving}
              aria-invalid={!!errors.reminderDaysBefore} aria-describedby={errors.reminderDaysBefore ? 'ins-reminderDaysBefore-error' : 'ins-reminder-hint'}
              className={`${inputBase} w-24 text-center tabular-nums ${errors.reminderDaysBefore ? 'border-light-error' : ''}`}
            />
            <span className="font-body text-body-md">ימים לפני תאריך הסיום</span>
          </div>
          {errorText('reminderDaysBefore') || (
            <span id="ins-reminder-hint" className="font-label text-label-md text-light-on-surface-variant">
              בחלון הזה תוצג התראה בדשבורד ובפעמון ההתראות, עד לעדכון תאריך התוקף.
            </span>
          )}
        </div>

        {preview && (
          <div className="flex flex-wrap items-center gap-gutter-sm font-label text-label-md text-light-on-surface-variant" aria-live="polite">
            סטטוס לאחר השמירה:
            <StatusTag status={preview.status} daysLeft={preview.daysLeft} />
          </div>
        )}

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="ins-notes" className="font-label text-label-lg">הערות</label>
          <textarea
            id="ins-notes" rows={3} maxLength={1000} value={form.notes} onChange={set('notes')} disabled={saving}
            placeholder="לדוגמה: סוכן הביטוח, טלפון, סכום הכיסוי"
            className={`${inputBase} h-auto py-gutter-sm leading-relaxed resize-y`}
          />
        </div>
      </form>
    </Dialog>
  );
}

const InsuranceCard = forwardRef(function InsuranceCard({ buildingId, highlight = false, openEditor = false, onEditorOpened }, ref) {
  const [policy, setPolicy] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    if (!buildingId) { setLoading(false); return; }
    const seq = ++loadSeq.current;
    setLoading(true);
    setError('');
    try {
      const data = await getBuildingInsurance(buildingId);
      if (seq === loadSeq.current) setPolicy(data);
    } catch (err) {
      if (seq === loadSeq.current) { setPolicy(null); setError(err.message); }
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [buildingId]);

  useEffect(() => { load(); }, [load]);

  // Opened from the dashboard banner ("עדכן פוליסה"): go straight to the editor once the policy is loaded
  useEffect(() => {
    if (openEditor && !loading && !error) {
      setDialogOpen(true);
      onEditorOpened?.();
    }
  }, [openEditor, loading, error, onEditorOpened]);

  const save = async (payload) => {
    setSaving(true);
    try {
      const saved = await saveBuildingInsurance(buildingId, payload);
      setPolicy(saved);
      setDialogOpen(false);
      toast.success(policy ? 'פוליסת הביטוח עודכנה' : 'פוליסת הביטוח נשמרה',
        saved?.alertActive ? `שים לב: ${saved.statusLabel}` : 'ההתראות על הביטוח הוסרו');
    } catch (err) {
      toast.error('השמירה נכשלה', err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const ok = await confirmAction({
      title: 'מחיקת פוליסת הביטוח',
      message: 'פרטי הפוליסה יוסרו מהכספת (אפשר לשחזר מהיסטוריית השינויים).',
      confirmLabel: 'מחק פוליסה',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await deleteBuildingInsurance(buildingId);
      setPolicy(null);
      setDialogOpen(false);
      toast.success('פוליסת הביטוח נמחקה');
    } catch (err) {
      toast.error('המחיקה נכשלה', err.message);
    } finally {
      setSaving(false);
    }
  };

  const reminderDays = policy?.reminderDaysBefore ?? DEFAULT_REMINDER_DAYS;
  const borderTone = policy?.status === 'expired'
    ? 'border-light-error/50'
    : policy?.status === 'expiring' ? 'border-amber-300 dark:border-amber-700' : 'border-light-outline-variant dark:border-dark-outline-variant';

  return (
    <section
      ref={ref}
      id="building-insurance"
      aria-labelledby="building-insurance-title"
      tabIndex={-1}
      className={`scroll-mt-gutter-xl min-w-0 flex flex-col gap-gutter-md p-gutter-lg rounded-xl border bg-light-surface-container-lowest dark:bg-dark-surface-container-low outline-none transition-shadow duration-500 ${borderTone} ${highlight ? 'ring-4 ring-light-primary/40' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <span className="w-10 h-10 shrink-0 rounded-full bg-light-primary-soft text-light-on-primary-soft flex items-center justify-center dark:bg-dark-surface-container dark:text-dark-primary">
            <Icon name="shield" className="text-[22px]" />
          </span>
          <div className="flex flex-col min-w-0">
            <h2 id="building-insurance-title" className="font-title text-title-lg break-words">{policy?.insuranceType || DEFAULT_TYPE}</h2>
            <span className="font-label text-label-md text-light-on-surface-variant">פוליסת הביטוח של הבניין</span>
          </div>
        </div>
        <div className="flex items-center gap-gutter-sm">
          {policy && <StatusTag status={policy.status} daysLeft={policy.daysLeft} />}
          <Button data-edit variant="outline" icon="edit_document" onClick={() => setDialogOpen(true)} disabled={loading || !!error || !buildingId}>
            {policy ? 'עריכת פוליסה' : 'הוספת פוליסה'}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-md" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-gutter-xs">
              <SkeletonBar className="h-3 w-20 rounded-sm" />
              <SkeletonBar className="h-5 w-28 rounded-sm" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center gap-gutter-sm font-label text-label-lg text-light-error">
          <Icon name="error" className="text-[20px]" />
          לא הצלחנו לטעון את פוליסת הביטוח: {error}
          <button type="button" className="underline font-label text-label-md" onClick={load}>נסו שוב</button>
        </div>
      ) : policy ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-md">
            <Field label="חברת ביטוח" value={policy.insurerName} />
            <Field label="מספר פוליסה" value={policy.policyNumber} dir="ltr" />
            <Field label="תאריך תוקף" value={formatDate(policy.expiryDate)} />
          </div>
          {(policy.startDate || policy.notes) && (
            <div className="flex flex-col gap-gutter-xs font-body text-body-md text-light-on-surface-variant">
              {policy.startDate && <span>בתוקף מ-{formatDate(policy.startDate)} עד {formatDate(policy.expiryDate)}</span>}
              {policy.notes && <span className="whitespace-pre-line break-words">{policy.notes}</span>}
            </div>
          )}
        </>
      ) : (
        <p className="font-body text-body-md text-light-on-surface-variant">
          עדיין לא הוזנו פרטי פוליסה. הוסיפו את פרטי הביטוח ותאריך התוקף כדי לקבל התראה לפני שהפוליסה מסתיימת.
        </p>
      )}

      <button
        type="button"
        onClick={() => setDialogOpen(true)}
        disabled={loading || !!error || !buildingId}
        className="self-start inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-md bg-light-surface-container-low font-label text-label-md text-light-on-surface-variant hover:bg-light-surface-container dark:bg-dark-surface-container dark:text-dark-on-surface-variant disabled:cursor-default"
        title="שינוי מספר הימים להתראה"
      >
        <Icon name={policy ? 'notifications_active' : 'notifications_off'} className={`text-[16px] ${policy ? 'text-light-primary' : ''}`} />
        {policy
          ? <span>התראה אוטומטית פעילה: <span className="tabular-nums">{reminderDays}</span> יום לפני תאריך הסיום</span>
          : <span>התראה אוטומטית תופעל לאחר הזנת תאריך תוקף ({DEFAULT_REMINDER_DAYS} יום לפני הסיום)</span>}
        <Icon name="edit" className="text-[14px]" />
      </button>

      {dialogOpen && (
        <InsuranceDialog
          policy={policy}
          saving={saving}
          onClose={() => !saving && setDialogOpen(false)}
          onSave={save}
          onDelete={remove}
        />
      )}
    </section>
  );
});

export default InsuranceCard;
