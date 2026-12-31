import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, btnOutline, inputBase, Icon, ToggleRow } from '../../components/ui/kit';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { toast, confirmAction } from '../../components/ui/feedback';
import { getBillingSettings, updateBillingSettings, sendPaymentRemindersNow } from '../../Fetch/fetchBuildingSettings';
import { SettingsCard, DetailField, Notice } from './SettingsCard';
import { messageFromBody } from '../../utils/apiError';

const CONNECTION_ERROR = 'בדוק את החיבור לאינטרנט ונסה שוב.';

const invalid = 'border-light-error focus:border-light-error focus:ring-light-error/20';
const DAY_OPTIONS = Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} בחודש` }));
const AFTER_OPTIONS = [0, 1, 2, 3, 5, 7, 10, 14].map((n) => ({
  value: String(n),
  label: n === 0 ? 'ביום החיוב עצמו' : n === 1 ? 'יום אחרי יום החיוב' : `${n} ימים אחרי יום החיוב`,
}));

const BEFORE_OPTIONS = [0, 1, 2, 3, 5, 7].map((n) => ({
  value: String(n),
  label: n === 0 ? 'כבוי' : n === 1 ? 'יום לפני יום החיוב' : `${n} ימים לפני יום החיוב`,
}));

const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString('he-IL') : '');
const formatMoney = (n) => (n > 0 ? `₪${Number(n).toLocaleString('he-IL')}` : '');

function validate(form) {
  const errors = {};
  // Required: new tenants and the first vaad payment start from it
  if (form.defaultVaadMonthly === '' || form.defaultVaadMonthly === null || form.defaultVaadMonthly === undefined) {
    errors.defaultVaadMonthly = 'שדה חובה — יש להזין סכום חודשי לדירה';
  } else if (!/^\d+$/.test(String(form.defaultVaadMonthly)) || Number(form.defaultVaadMonthly) < 1 || Number(form.defaultVaadMonthly) > 100000) {
    errors.defaultVaadMonthly = 'סכום שלם בין 1 ל-100,000';
  }
  if ((form.paymentRemindersEnabled || Number(form.preReminderDaysBefore) > 0) && !form.billingDay) errors.billingDay = 'כדי להפעיל תזכורות יש לבחור יום חיוב';
  return errors;
}

// גבייה ותשלומים → default monthly fee, billing day and automatic e-mail reminders to apartments that have not paid.
// feePrompt ({ returnTo }): opened from "הוסף תשלום" before the first vaad payment - starts in edit mode on the monthly
// fee and, once saved, goes back to the payments page with the new payment form open.
export default function BillingSettingsCard({ buildingId, feePrompt = null }) {
  const navigate = useNavigate();
  const [settings, setSettings] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!buildingId) return;
    setLoadError('');
    try {
      setSettings(await getBillingSettings(buildingId));
    } catch (err) {
      setLoadError(messageFromBody(err.message, 0, `שגיאה בטעינת הגדרות הגבייה. ${CONNECTION_ERROR}`));
    }
  }, [buildingId]);

  useEffect(() => { setEditing(false); load(); }, [load]);

  const start = useCallback(() => {
    setForm({
      defaultVaadMonthly: settings.defaultVaadMonthly ?? '',
      billingDay: settings.billingDay ? String(settings.billingDay) : '',
      paymentRemindersEnabled: !!settings.paymentRemindersEnabled,
      reminderDaysAfter: String(settings.reminderDaysAfter ?? 0),
      preReminderDaysBefore: String(settings.preReminderDaysBefore ?? 0),
    });
    setErrors({});
    setEditing(true);
  }, [settings]);

  // Sent here before the first vaad payment: open the form on the missing monthly fee
  const needsFee = !!feePrompt && !!settings && settings.canEdit && !(settings.defaultVaadMonthly > 0);
  useEffect(() => {
    if (needsFee && !editing) {
      start();
      setTimeout(() => document.querySelector('[data-field-input="defaultVaadMonthly"]')?.focus(), 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsFee]);

  const submit = async (e) => {
    e?.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const saved = await updateBillingSettings(buildingId, {
        defaultVaadMonthly: form.defaultVaadMonthly === '' ? null : Number(form.defaultVaadMonthly),
        billingDay: form.billingDay ? Number(form.billingDay) : null,
        paymentRemindersEnabled: form.paymentRemindersEnabled,
        reminderDaysAfter: Number(form.reminderDaysAfter) || 0,
        preReminderDaysBefore: Number(form.preReminderDaysBefore) || 0,
      });
      setSettings(saved);
      setEditing(false);
      if (feePrompt && saved?.defaultVaadMonthly > 0) {
        toast.success('הסכום החודשי נשמר', 'אפשר להמשיך ליצירת התשלום');
        navigate(feePrompt.returnTo, { state: { openNewPayment: true } });
        return;
      }
      toast.success('הגדרות הגבייה נשמרו');
    } catch (err) {
      toast.error('שמירת הגדרות הגבייה נכשלה', messageFromBody(err.message, 0, CONNECTION_ERROR));
    } finally {
      setSaving(false);
    }
  };

  const sendNow = async () => {
    const ok = await confirmAction({
      title: 'שליחת תזכורות תשלום',
      message: 'תישלח עכשיו תזכורת במייל לכל דירה שיש לה חודשים שלא שולמו השנה. הדיירים יקבלו את המייל מיד.',
      confirmLabel: 'שלח תזכורות',
      confirmIcon: 'send',
      tone: 'primary',
    });
    if (!ok) return;
    setSending(true);
    try {
      const r = await sendPaymentRemindersNow(buildingId);
      if (!r.apartmentsWithDebt) {
        toast.info('אין למי לשלוח', 'כל הדירות שילמו את החודשים שחלפו השנה');
      } else {
        const parts = [`${r.emailsSent} מיילים נשלחו`];
        if (r.apartmentsWithoutEmail) parts.push(`${r.apartmentsWithoutEmail} דירות ללא כתובת מייל`);
        if (r.emailsFailed) parts.push(`${r.emailsFailed} נכשלו`);
        (r.emailsFailed ? toast.info : toast.success)(`תזכורות נשלחו ל-${r.apartmentsWithDebt} דירות`, parts.join(' · '));
      }
    } catch (err) {
      toast.error('שליחת התזכורות נכשלה', messageFromBody(err.message, 0, CONNECTION_ERROR));
    } finally {
      setSending(false);
    }
  };

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));

  if (!buildingId) return null;
  if (loadError) {
    return (
      <SettingsCard title="גבייה חודשית" icon="event_repeat">
        <div className="flex flex-col gap-gutter-md">
          <Notice tone="error">{loadError}</Notice>
          <button type="button" className={`${btnOutline} self-start`} onClick={load}><Icon name="refresh" />נסה שוב</button>
        </div>
      </SettingsCard>
    );
  }
  if (!settings) {
    return (
      <SettingsCard title="גבייה חודשית" icon="event_repeat">
        <div className="h-24 animate-pulse rounded-md bg-light-surface-container-low" />
      </SettingsCard>
    );
  }

  const v = editing ? form : {
    ...settings,
    billingDay: settings.billingDay ? String(settings.billingDay) : '',
    reminderDaysAfter: String(settings.reminderDaysAfter ?? 0),
  };
  const preOn = Number(settings.preReminderDaysBefore) > 0;
  const remindersOn = editing ? form.paymentRemindersEnabled : settings.paymentRemindersEnabled;

  return (
    <SettingsCard
      title="גבייה חודשית"
      icon="event_repeat"
      description="סכום ברירת המחדל לדירה, יום החיוב בחודש ותזכורות אוטומטיות במייל לפני יום החיוב ולדירות שלא שילמו"
      action={!editing && settings.canEdit && (
        <Button data-edit icon="edit" onClick={start} className="!min-h-[36px]">ערוך הגדרות</Button>
      )}
      footer={editing && (
        <>
          <button type="button" className={btnOutline} onClick={() => setEditing(false)} disabled={saving}>
            <Icon name="close" />
            ביטול
          </button>
          <Button type="submit" form="billing-settings-form" icon="check" loading={saving} loadingText="שומר...">שמור שינויים</Button>
        </>
      )}
    >
      <form id="billing-settings-form" onSubmit={submit} noValidate className="flex flex-col gap-gutter-lg">
        {needsFee && (
          <Notice tone="info">
            לפני יצירת תשלום ועד בית ראשון יש להגדיר כאן את הסכום החודשי לדירה. אחרי השמירה תחזרו ליצירת התשלום.
          </Notice>
        )}
        <div className="grid grid-cols-2 gap-x-gutter-lg gap-y-gutter-md">
          <DetailField
            label={<>סכום חודשי לדירה (ברירת מחדל)<span className="text-light-error" aria-hidden="true"> *</span></>}
            value={settings.defaultVaadMonthly}
            display={formatMoney(settings.defaultVaadMonthly)}
            editing={editing}
            error={errors.defaultVaadMonthly}
            hint="ממולא אוטומטית בהוספת דייר חדש; דייר עם סכום משלו לא מושפע"
          >
            {(p) => (
              <input
                {...p}
                type="text"
                inputMode="numeric"
                dir="ltr"
                placeholder="למשל 250"
                required
                aria-required="true"
                data-required-message="שדה חובה — יש להזין סכום חודשי לדירה"
                data-field-input="defaultVaadMonthly"
                value={form.defaultVaadMonthly}
                onChange={(e) => set('defaultVaadMonthly')(e.target.value.replace(/[^\d]/g, ''))}
                className={`${inputBase} tabular-nums ${errors.defaultVaadMonthly ? invalid : ''}`}
              />
            )}
          </DetailField>
          <DetailField
            label="יום חיוב בחודש"
            value={settings.billingDay}
            display={settings.billingDay ? `${settings.billingDay} בחודש` : ''}
            editing={editing}
            error={errors.billingDay}
          >
            {(p) => (
              <SearchableSelect
                id={p.id}
                value={form.billingDay}
                onValueChange={set('billingDay')}
                searchable={false}
                placeholder="בחר יום"
                invalid={!!errors.billingDay}
                aria-label="יום חיוב בחודש"
                options={DAY_OPTIONS}
              />
            )}
          </DetailField>
        </div>

        <div className="flex flex-col gap-gutter-md pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
          {editing ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                <span className="flex items-center gap-gutter-sm min-w-0">
                  <Icon name="schedule_send" className="text-light-on-surface-variant" />
                  <span className="flex flex-col min-w-0">
                    <span className="font-label text-label-lg">תזכורת "תשלום מתקרב"</span>
                    <span className="font-label text-label-sm text-light-on-surface-variant">מייל לכל דירה שעוד לא שילמה, עם הסכום ופרטי החשבון</span>
                  </span>
                </span>
                <SearchableSelect
                  value={form.preReminderDaysBefore}
                  onValueChange={set('preReminderDaysBefore')}
                  searchable={false}
                  aria-label="תזכורת תשלום מתקרב"
                  className="sm:w-64"
                  options={BEFORE_OPTIONS}
                />
              </div>
              <ToggleRow
                checked={form.paymentRemindersEnabled}
                onChange={(e) => set('paymentRemindersEnabled')(e.target.checked)}
                icon="notifications_active"
                label="תזכורת על חוב במייל"
                hint="פעם בחודש, רק לדירות שיש להן חודשים שלא שולמו"
              />
              {form.paymentRemindersEnabled && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-lg">מתי לשלוח</span>
                  <SearchableSelect
                    value={form.reminderDaysAfter}
                    onValueChange={set('reminderDaysAfter')}
                    searchable={false}
                    aria-label="מתי לשלוח תזכורת"
                    className="sm:w-64"
                    options={AFTER_OPTIONS}
                  />
                </div>
              )}
            </>
          ) : (
            <>
            <span className="flex items-start gap-gutter-sm min-w-0">
              <Icon name="schedule_send" className={preOn ? 'text-light-primary' : 'text-light-on-surface-variant'} />
              <span className="flex flex-col min-w-0">
                <span className="font-label text-label-lg">
                  {preOn ? `תזכורת "תשלום מתקרב" · ${BEFORE_OPTIONS.find((o) => o.value === String(settings.preReminderDaysBefore))?.label || ''}` : 'תזכורת "תשלום מתקרב" כבויה'}
                </span>
                <span className="font-body text-body-md text-light-on-surface-variant">
                  {preOn && settings.nextPreReminderDate
                    ? `תישלח ב-${formatDate(settings.nextPreReminderDate)} לקראת החיוב ב-${formatDate(settings.nextPreReminderDueDate)}`
                    : 'ניתן להפעיל בעריכת ההגדרות'}
                  {settings.lastPreReminderRunDate ? ` · נשלחה לאחרונה: ${formatDate(settings.lastPreReminderRunDate)}` : ''}
                </span>
              </span>
            </span>
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <span className="flex items-start gap-gutter-sm min-w-0">
                <Icon name={remindersOn ? 'notifications_active' : 'notifications_off'} className={remindersOn ? 'text-light-primary' : 'text-light-on-surface-variant'} />
                <span className="flex flex-col min-w-0">
                  <span className="font-label text-label-lg">
                    {remindersOn ? `תזכורת חוב פעילה · ${AFTER_OPTIONS.find((o) => o.value === v.reminderDaysAfter)?.label || ''}` : 'תזכורת חוב כבויה'}
                  </span>
                  <span className="font-body text-body-md text-light-on-surface-variant">
                    {remindersOn && settings.nextReminderDate ? `התזכורת הבאה: ${formatDate(settings.nextReminderDate)}` : 'ניתן להפעיל בעריכת ההגדרות'}
                    {settings.lastReminderRunDate ? ` · נשלחה לאחרונה: ${formatDate(settings.lastReminderRunDate)}` : ''}
                  </span>
                </span>
              </span>
              {settings.canEdit && (
                <button type="button" className={btnOutline} onClick={sendNow} disabled={sending}>
                  <Icon name={sending ? 'progress_activity' : 'send'} className={sending ? 'animate-spin' : ''} />
                  {sending ? 'שולח...' : 'שלח תזכורות חוב עכשיו'}
                </button>
              )}
            </div>
            </>
          )}
        </div>
      </form>
    </SettingsCard>
  );
}
