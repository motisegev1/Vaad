import React, { useEffect, useState } from 'react';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Button, Dialog, Icon, inputBase } from '../../components/ui/kit';
import { confirmAction, toast } from '../../components/ui/feedback';
import { meetingsApi } from '../../Fetch/fetchMeetings';
import { printProtocol } from './printProtocol';

const PRIORITIES = ['נמוך', 'בינוני', 'גבוה'].map((p) => ({ value: p, label: p }));
const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

function TaskDialog({ initial, onClose, onCreate }) {
  const [task, setTask] = useState({ description: initial, date: inDays(14), priority: 'בינוני', taskUser: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (name, value) => setTask((t) => ({ ...t, [name]: value }));
  const submit = async (e) => {
    e.preventDefault();
    if (task.description.trim().length < 3) { setError('יש לכתוב מה צריך לבצע.'); return; }
    if (!task.date) { setError('יש לבחור תאריך יעד.'); return; }
    setBusy(true);
    try { await onCreate(task); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Dialog title="משימה חדשה מהסיכום" subtitle="המשימה תופיע בלוח המשימות של הבניין" icon="add_task" onClose={onClose} closeDisabled={busy}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>ביטול</Button><Button type="submit" form="meeting-task" icon="check" loading={busy} loadingText="שומר...">יצירת משימה</Button></>}>
      <form id="meeting-task" onSubmit={submit} noValidate className="flex flex-col gap-gutter-md">
        <label className="flex flex-col gap-gutter-xs font-label text-label-lg">מה הוחלט לבצע
          <textarea rows={3} maxLength={1000} required data-required-message="שדה חובה — יש לכתוב מה צריך לבצע" className={inputBase} value={task.description} onChange={(e) => set('description', e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs"><label htmlFor="task-date" className="font-label text-label-lg">תאריך יעד</label><DatePicker id="task-date" required requiredMessage="שדה חובה — יש לבחור תאריך יעד" value={task.date} onValueChange={(v) => set('date', v)} /></div>
          <div className="flex flex-col gap-gutter-xs"><label htmlFor="task-priority" className="font-label text-label-lg">עדיפות</label><SearchableSelect id="task-priority" value={task.priority} onValueChange={(v) => set('priority', v)} options={PRIORITIES} /></div>
        </div>
        <label className="flex flex-col gap-gutter-xs font-label text-label-lg">אחראי/ת לביצוע (לא חובה)
          <input className={inputBase} maxLength={100} value={task.taskUser} onChange={(e) => set('taskUser', e.target.value)} />
        </label>
        {error && <p role="alert" className="text-body-md text-light-error">{error}</p>}
      </form>
    </Dialog>
  );
}

// Unsaved text by meeting id: survives opening the edit form or ending the meeting
const drafts = new Map();
const textOf = (meeting) => drafts.get(meeting.id) || { summary: meeting.summary || '', mainDecision: meeting.mainDecision || '' };

/** Summary text, distribution, export and follow-up tasks. Used on the page and in the protocol dialog of a past meeting. */
export default function MeetingSummary({ meeting, buildingName, onResult }) {
  const [{ summary, mainDecision }, setText] = useState(() => textOf(meeting));
  const [busy, setBusy] = useState('');
  const [taskOpen, setTaskOpen] = useState(false);
  // Only another meeting replaces the text: a background refresh must not wipe what is being typed
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setText(textOf(meeting)); }, [meeting.id]);
  const change = (part) => {
    const next = { summary, mainDecision, ...part };
    drafts.set(meeting.id, next);
    setText(next);
  };

  const dirty = summary.trim() !== (meeting.summary || '') || mainDecision.trim() !== (meeting.mainDecision || '');

  const save = async () => {
    setBusy('save');
    try {
      const result = await meetingsApi.saveSummary(meeting.id, { summary, mainDecision });
      drafts.delete(meeting.id);
      onResult(result);
      toast.success('הסיכום נשמר');
    } catch (err) { toast.error('השמירה נכשלה', err.message); }
    setBusy('');
  };

  const send = async () => {
    if (!summary.trim()) { toast.error('יש לכתוב סיכום לפני ההפצה'); return; }
    const open = meeting.status !== 'Ended';
    const ok = await confirmAction({
      tone: 'primary', icon: 'send', title: meeting.summarySentAt ? 'הפצה חוזרת של הסיכום' : 'הפצת הסיכום לדיירים',
      message: `הסיכום יישלח במייל לכל הדיירים ויוצג בפורטל הדיירים.${open ? ' הישיבה תסומן כהסתיימה וההצבעות ייסגרו.' : ''}`, confirmLabel: 'הפצה',
    });
    if (!ok) return;
    setBusy('send');
    try {
      const result = await meetingsApi.sendSummary(meeting.id, { summary, mainDecision });
      drafts.delete(meeting.id);
      onResult(result, 'הסיכום הופץ');
    } catch (err) { toast.error('ההפצה נכשלה', err.message); }
    setBusy('');
  };

  const createTask = async (task) => {
    onResult(await meetingsApi.createTask(meeting.id, task));
    setTaskOpen(false);
    toast.success('המשימה נוספה ללוח המשימות');
  };

  return (
    <div className="flex flex-col gap-gutter-md">
      <label className="flex flex-col gap-gutter-xs font-label text-label-lg">סיכום הישיבה
        <textarea rows={6} maxLength={8000} className={`${inputBase} resize-y`} value={summary} onChange={(e) => change({ summary: e.target.value })} placeholder="מה נדון, מה הוחלט ומה הצעדים הבאים" />
      </label>
      <label className="flex flex-col gap-gutter-xs font-label text-label-lg">החלטה מרכזית (מוצגת בטבלת ההיסטוריה)
        <input className={inputBase} maxLength={300} value={mainDecision} onChange={(e) => change({ mainDecision: e.target.value })} placeholder="לדוגמה: אושר שיפוץ הלובי" />
      </label>
      <div className="flex flex-wrap gap-gutter-sm">
        <Button data-edit variant="outline" icon="save" loading={busy === 'save'} loadingText="שומר..." disabled={!!busy || !dirty} onClick={save}>שמירת טיוטה</Button>
        <Button data-edit icon="send" loading={busy === 'send'} loadingText="מפיץ..." disabled={!!busy} onClick={send}>הפצת סיכום לדיירים</Button>
        <Button variant="outline" icon="picture_as_pdf" onClick={() => printProtocol({ ...meeting, summary: summary.trim(), mainDecision: mainDecision.trim() }, buildingName)}>ייצוא פרוטוקול</Button>
      </div>

      <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h3 className="font-title text-title-md">החלטות שהומרו למשימות ({meeting.decisions.length})</h3>
          <Button data-edit variant="outline" icon="add_task" onClick={() => setTaskOpen(true)}>משימה חדשה מהסיכום</Button>
        </div>
        {meeting.decisions.length === 0 && <p className="text-body-md text-light-on-surface-variant">עוד לא נוצרו משימות מהישיבה.</p>}
        {meeting.decisions.map((d) => (
          <div key={d.id} className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded border border-light-outline-variant">
            <Icon name={d.taskStatus === 'הושלם' ? 'check_circle' : 'radio_button_unchecked'} className={d.taskStatus === 'הושלם' ? 'text-light-positive' : 'text-light-outline'} />
            <span className="flex-1 min-w-0 break-words text-body-md">{d.description}</span>
            <span className="shrink-0 px-gutter-sm py-0.5 rounded-full bg-light-surface-container font-label text-label-sm text-light-on-surface-variant">{d.taskStatus || 'המשימה נמחקה'}</span>
          </div>
        ))}
      </div>
      {taskOpen && <TaskDialog initial={mainDecision.trim()} onClose={() => setTaskOpen(false)} onCreate={createTask} />}
    </div>
  );
}
