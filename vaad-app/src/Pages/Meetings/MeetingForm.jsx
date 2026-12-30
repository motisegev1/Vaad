import React, { useRef, useState } from 'react';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import TimeInput from '../../components/ui/TimeInput';
import { isTime, timeProblem } from '../../utils/timeInput';
import { Button, Icon, iconButton, inputBase } from '../../components/ui/kit';
import { AGENDA_KINDS, LOCATIONS } from './meetingLabels';

const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

let nextKey = 1;
const agendaRow = (item) => ({ key: nextKey++, id: item?.id ?? null, title: item?.title || '', details: item?.details || '', kind: item?.kind || 'Discussion', minutes: item?.minutes ?? '' });
const hasVotes = (item) => !!item && item.votes.for + item.votes.against + item.votes.abstain > 0;

const Field = ({ label, htmlFor, children, className = '' }) => (
  <div className={`flex flex-col gap-gutter-xs min-w-0 ${className}`}>
    <label htmlFor={htmlFor} className="font-label text-label-lg text-light-on-surface">{label}</label>
    {children}
  </div>
);

const Check = ({ checked, onChange, children, hint }) => (
  <label className="flex items-start gap-gutter-sm cursor-pointer">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 w-4 h-4 shrink-0 accent-[#4F46E5]" />
    <span className="flex flex-col">
      <span className="font-label text-label-lg text-light-on-surface">{children}</span>
      {hint && <span className="text-body-md text-light-on-surface-variant">{hint}</span>}
    </span>
  </label>
);

/** New meeting (no `meeting`) or editing one. onSave(form) resolves when saved. */
export default function MeetingForm({ meeting, onSave, onCancel }) {
  const [form, setForm] = useState(() => ({
    title: meeting?.title || '',
    date: meeting?.startsAt.slice(0, 10) || '',
    time: meeting?.startsAt.slice(11, 16) || '',
    locationMode: meeting?.locationMode || 'Hybrid',
    zoomUrl: meeting?.zoomUrl || '',
    reminderEnabled: meeting ? meeting.reminderEnabled : true,
    notifyNow: true,
  }));
  const [agenda, setAgenda] = useState(() => (meeting?.agenda.length ? meeting.agenda.map(agendaRow) : [agendaRow()]));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [timeError, setTimeError] = useState('');
  const timeRef = useRef(null);

  const set = (name, value) => setForm((f) => ({ ...f, [name]: value }));
  const setItem = (key, name, value) => setAgenda((rows) => rows.map((r) => (r.key === key ? { ...r, [name]: value } : r)));
  const moveUp = (index) => setAgenda((rows) => {
    const next = [...rows];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    return next;
  });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.title.trim().length < 3) { setError('יש לכתוב את נושא הישיבה (לפחות 3 תווים).'); return; }
    if (!form.date) { setError('יש לבחור תאריך.'); return; }
    if (!isTime(form.time)) {
      setTimeError(timeProblem(form.time));
      timeRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      await onSave({
        title: form.title.trim(),
        startsAt: `${form.date}T${form.time}:00`,
        locationMode: form.locationMode,
        zoomUrl: form.locationMode === 'Lobby' ? null : form.zoomUrl.trim() || null,
        reminderEnabled: form.reminderEnabled,
        notifyNow: form.notifyNow,
        agenda: agenda.filter((r) => r.title.trim()).map((r) => ({
          id: r.id, title: r.title.trim(), details: r.details.trim() || null, kind: r.kind, minutes: r.minutes === '' ? null : Number(r.minutes),
        })),
      });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-gutter-lg">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <Field label="נושא הישיבה" htmlFor="meeting-title" className="md:col-span-2">
          <input id="meeting-title" required data-required-message="שדה חובה — יש למלא נושא לישיבה" className={inputBase} maxLength={200} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="לדוגמה: אסיפה שנתית ושיפוץ הלובי" />
        </Field>
        <Field label="תאריך" htmlFor="meeting-date">
          <DatePicker id="meeting-date" required requiredMessage="שדה חובה — יש לבחור תאריך" value={form.date} min={meeting ? undefined : today()} onValueChange={(v) => set('date', v)} />
        </Field>
        <Field label="שעה" htmlFor="meeting-time">
          <TimeInput id="meeting-time" required data-required-message="שדה חובה — יש להזין שעה" ref={timeRef} value={form.time} error={timeError}
            onValueChange={(v) => { set('time', v); setTimeError(''); }}
            onBlur={() => setTimeError(form.time ? timeProblem(form.time) : '')} />
        </Field>
        <Field label="מיקום ואופן קיום" htmlFor="meeting-location" className="md:col-span-2">
          <SearchableSelect id="meeting-location" value={form.locationMode} onValueChange={(v) => set('locationMode', v)} options={LOCATIONS} />
        </Field>
        {form.locationMode !== 'Lobby' && (
          <Field label="קישור לזום" htmlFor="meeting-zoom" className="md:col-span-2">
            <input id="meeting-zoom" type="url" dir="ltr" className={inputBase} maxLength={500} value={form.zoomUrl} onChange={(e) => set('zoomUrl', e.target.value)} placeholder="https://zoom.us/j/..." />
          </Field>
        )}
      </div>

      <fieldset className="flex flex-col gap-gutter-sm border-0 p-0 m-0 min-w-0">
        <legend className="font-title text-title-md text-light-on-surface p-0 mb-gutter-sm">סדר היום</legend>
        {agenda.map((row, index) => {
          const locked = hasVotes(meeting?.agenda.find((i) => i.id === row.id));
          return (
            <div key={row.key} className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-low grid grid-cols-2 lg:grid-cols-12 gap-gutter-sm items-center">
              <input aria-label={`כותרת סעיף ${index + 1}`} className={`${inputBase} col-span-2 lg:col-span-4`} maxLength={200} disabled={locked} value={row.title}
                onChange={(e) => setItem(row.key, 'title', e.target.value)} placeholder={`סעיף ${index + 1}: כותרת`} />
              <input aria-label={`פירוט סעיף ${index + 1}`} className={`${inputBase} col-span-2 lg:col-span-3`} maxLength={500} disabled={locked} value={row.details}
                onChange={(e) => setItem(row.key, 'details', e.target.value)} placeholder="פירוט (לא חובה)" />
              <div className="lg:col-span-2">
                <SearchableSelect aria-label={`סוג סעיף ${index + 1}`} disabled={locked} value={row.kind} onValueChange={(v) => setItem(row.key, 'kind', v)} options={AGENDA_KINDS} />
              </div>
              <input aria-label={`משך סעיף ${index + 1} בדקות`} type="number" min="1" max="480" className={`${inputBase} lg:col-span-1`} value={row.minutes}
                onChange={(e) => setItem(row.key, 'minutes', e.target.value)} placeholder="דק׳" />
              <div className="col-span-2 flex items-center justify-end gap-gutter-xs">
                {locked && <span className="text-label-sm text-light-on-surface-variant">כבר הצביעו</span>}
                <button type="button" className={iconButton} disabled={index === 0} onClick={() => moveUp(index)} aria-label={`הזזת סעיף ${index + 1} למעלה`}><Icon name="arrow_upward" /></button>
                <button type="button" className={iconButton} disabled={locked} onClick={() => setAgenda((rows) => rows.filter((r) => r.key !== row.key))} aria-label={`מחיקת סעיף ${index + 1}`}><Icon name="delete" /></button>
              </div>
            </div>
          );
        })}
        <Button variant="outline" icon="add" className="self-start" onClick={() => setAgenda((rows) => [...rows, agendaRow()])}>הוספת סעיף</Button>
      </fieldset>

      <div className="flex flex-col gap-gutter-md">
        <Check checked={form.notifyNow} onChange={(v) => set('notifyNow', v)}
          hint="המייל נשלח אוטומטית. הודעת הוואטסאפ תיפתח מוכנה, ונשאר רק לבחור את קבוצת הבניין וללחוץ על שליחה.">
          {meeting?.invitedAt ? 'שליחת עדכון לדיירים עכשיו (מייל + וואטסאפ)' : 'שליחת הזמנה מיידית לדיירים (מייל + וואטסאפ)'}
        </Check>
        <Check checked={form.reminderEnabled} onChange={(v) => set('reminderEnabled', v)} hint="נשלחת במייל, כשהישיבה נקבעת יותר מיממה מראש.">
          תזכורת אוטומטית 24 שעות לפני הישיבה
        </Check>
      </div>

      {error && <div role="alert" className="px-gutter-md py-gutter-sm rounded bg-light-error-container text-light-on-error-container text-body-md">{error}</div>}

      <div className="flex flex-wrap items-center justify-end gap-gutter-sm">
        <Button variant="outline" disabled={saving} onClick={onCancel}>ביטול</Button>
        <Button type="submit" icon={form.notifyNow ? 'send' : 'check'} loading={saving} loadingText={form.notifyNow ? 'שומר ושולח...' : 'שומר...'}>
          {form.notifyNow ? (meeting ? 'שמירה ושליחת עדכון' : 'שמירה ושליחת הזמנות') : 'שמירה'}
        </Button>
      </div>
    </form>
  );
}
