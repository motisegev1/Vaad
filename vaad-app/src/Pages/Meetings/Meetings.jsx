import React, { useCallback, useEffect, useRef, useState } from 'react';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Button, Dialog, EmptyState, Icon, SkeletonLoader } from '../../components/ui/kit';
import { ColumnSearchButton, TableEmptyRow, table, useColumnSearch } from '../../components/ui/TablePage';
import { confirmAction, toast } from '../../components/ui/feedback';
import { enhancedTokenManager } from '../../utils/enhancedTokenManager';
import { sendWhatsAppMessage } from '../../utils/whatsappUtils';
import { meetingsApi } from '../../Fetch/fetchMeetings';
import MeetingForm from './MeetingForm';
import MeetingSummary from './MeetingSummary';
import VoteButtons from './VoteButtons';
import {
  agendaMinutes, apartmentsText, inviteMessage, kindLabel, locationLabel, meetingDate, meetingDay, meetingTime, reminderMessage, votesText,
} from './meetingLabels';

// Vaad screen: residents' assemblies. Design: Stitch vaad_1 (desktop) / vaad_3 (mobile).

const REFRESH_MS = 30000; // RSVPs and votes arrive while the screen is open
const card = 'rounded-md bg-light-surface-container-lowest border border-light-outline-variant';
const chip = 'px-gutter-sm py-0.5 rounded-full font-label text-label-sm shrink-0';

const mailText = (mail) => [
  mail.sent === 1 ? 'נשלח מייל אחד.' : `נשלחו ${mail.sent} מיילים.`,
  mail.failed > 0 && `${mail.failed} נכשלו.`,
  mail.apartmentsWithoutEmail > 0 && `${mail.apartmentsWithoutEmail === 1 ? 'לדירה אחת' : `ל-${mail.apartmentsWithoutEmail} דירות`} אין מייל.`,
].filter(Boolean).join(' ');

const quorumText = ({ quorum }, count) => (count >= quorum.required ? 'מניין חוקי הושג' : `${quorum.required - count === 1 ? 'חסרה' : 'חסרות'} ${apartmentsText(quorum.required - count)} למניין חוקי`);

function Kpi({ label, value, sub, icon, filled }) {
  return (
    <div className={`p-gutter-lg rounded-md border flex items-start justify-between gap-gutter-md ${filled ? 'bg-light-primary border-light-primary text-light-on-primary' : 'bg-light-surface-container-lowest border-light-outline-variant'}`}>
      <div className="min-w-0 flex flex-col gap-gutter-xs">
        <span className={`font-label text-label-md ${filled ? '' : 'text-light-on-surface-variant'}`}>{label}</span>
        <span className="font-headline text-headline-md tabular-nums"><bdi>{value}</bdi></span>
        <span className={`font-label text-label-sm ${filled ? '' : 'text-light-on-surface-variant'}`}>{sub}</span>
      </div>
      <span className={`w-10 h-10 rounded-md inline-flex items-center justify-center shrink-0 ${filled ? 'bg-white/15' : 'bg-light-primary-soft text-light-on-primary-soft'}`}><Icon name={icon} className="!text-[22px]" /></span>
    </div>
  );
}

const Card = ({ title, sub, aside, children, className = '' }) => (
  <section className={`${card} p-gutter-lg flex flex-col gap-gutter-md min-w-0 ${className}`}>
    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
      <div className="min-w-0"><h2 className="font-headline text-title-lg">{title}</h2>{sub && <p className="text-body-md text-light-on-surface-variant">{sub}</p>}</div>
      {aside}
    </div>
    {children}
  </section>
);

function Agenda({ meeting, busy, run }) {
  const open = meeting.status !== 'Ended';
  const total = agendaMinutes(meeting.agenda);
  return (
    <Card title="סדר יום ונושאים להצבעה" sub={total > 0 ? `משך משוער: ${total} דקות` : null}>
      {meeting.agenda.length === 0 && <p className="text-body-md text-light-on-surface-variant">לא הוגדר סדר יום. אפשר להוסיף סעיפים בעריכת הישיבה.</p>}
      <ol className="list-none p-0 m-0 flex flex-col gap-gutter-sm">
        {meeting.agenda.map((item, i) => (
          <li key={item.id} className="p-gutter-md rounded border border-light-outline-variant flex items-start gap-gutter-md">
            <span className="w-7 h-7 rounded-full bg-light-primary-soft text-light-on-primary-soft inline-flex items-center justify-center shrink-0 font-label text-label-lg tabular-nums">{i + 1}</span>
            <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <span className="font-title text-title-md break-words">{item.title}</span>
                <span className={`${chip} ${item.kind === 'Vote' ? 'bg-light-primary-soft text-light-on-primary-soft' : 'bg-light-surface-container text-light-on-surface-variant'}`}>{kindLabel(item.kind)}</span>
                {item.minutes && <span className={`${chip} bg-light-surface-container text-light-on-surface-variant`}>{item.minutes} דק׳</span>}
              </div>
              {item.details && <p className="text-body-md text-light-on-surface-variant break-words">{item.details}</p>}
              {item.kind === 'Vote' && (
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-md tabular-nums">{item.votingOpen ? 'הצבעה פתוחה' : 'הצבעה סגורה'} • {votesText(item.votes)}</span>
                  {open && (
                    <button data-edit type="button" disabled={!!busy} onClick={() => run(`vote-${item.id}`, () => meetingsApi.setVoting(meeting.id, item.id, !item.votingOpen))}
                      className="min-h-[32px] font-label text-label-md text-light-primary hover:underline disabled:opacity-50">
                      {item.votingOpen ? 'סגירת הצבעה' : 'פתיחת הצבעה'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {open && meeting.heldProxies.length > 0 && meeting.agenda.some((i) => i.votingOpen) && (
        <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-md">
          <div><h3 className="font-title text-title-md">הצבעה בייפוי כוח שקיבלת</h3><p className="text-body-md text-light-on-surface-variant">דיירים שהסמיכו אותך להצביע במקומם.</p></div>
          {meeting.heldProxies.map((p) => (
            <div key={p.apartmentId} className="p-gutter-md rounded bg-light-surface-container-low flex flex-col gap-gutter-md">
              <span className="font-label text-label-lg">דירה {p.number} • {p.signerName}</span>
              {meeting.agenda.filter((i) => i.votingOpen).map((i) => (
                <div key={i.id} className="flex flex-col gap-gutter-xs">
                  <span className="text-body-md">{i.title}</span>
                  <VoteButtons label={`${i.title}, דירה ${p.number}`} value={p.votes[i.id]} disabled={!!busy}
                    onVote={(choice) => run('proxy-vote', () => meetingsApi.vote(meeting.id, i.id, p.apartmentId, choice))} />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

const RSVP_TAG = {
  InPerson: ['אישר/ה הגעה', 'bg-light-primary-soft text-light-on-primary-soft'],
  Zoom: ['אישר/ה בזום', 'bg-light-primary-soft text-light-on-primary-soft'],
  Declined: ['לא מגיע/ה', 'bg-light-error-container text-light-on-error-container'],
};
const statusTag = (a) => {
  if (a.proxy) return ['ייפוי כוח', 'bg-light-tertiary-container text-light-on-tertiary-container'];
  if (a.attendance === 'Zoom') return ['זום', 'bg-light-secondary-container text-light-on-secondary-container'];
  if (a.attendance) return ['נוכח/ת', 'bg-light-primary text-light-on-primary'];
  return RSVP_TAG[a.rsvp] || ['ממתין', 'bg-light-surface-container text-light-on-surface-variant'];
};

function Attendance({ meeting, busy, run }) {
  const { quorum } = meeting;
  const percent = quorum.total ? Math.round((quorum.attended / quorum.total) * 100) : 0;
  const open = meeting.status !== 'Ended';
  const mark = (a, attendance) => run(`att-${a.apartmentId}`, () => meetingsApi.setAttendance(meeting.id, a.apartmentId, attendance));
  const defaultMark = (a) => (meeting.locationMode === 'Zoom' || (meeting.locationMode === 'Hybrid' && a.rsvp === 'Zoom') ? 'Zoom' : 'InPerson');
  return (
    <Card title="רישום נוכחות דיירים" sub={`${quorum.attended} מתוך ${quorum.total} דירות • ${quorumText(meeting, quorum.attended)}`}
      aside={<span className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-lg tabular-nums ${quorum.attended >= quorum.required ? 'bg-light-positive text-light-on-positive' : 'bg-light-surface-container text-light-on-surface'}`}>{percent}%</span>}>
      <ul className="list-none p-0 m-0 flex flex-col divide-y divide-light-outline-variant max-h-[560px] overflow-y-auto">
        {meeting.apartments.map((a) => {
          const [label, tone] = statusTag(a);
          const canSwitch = open && meeting.locationMode === 'Hybrid' && a.attendance && !a.proxy;
          const tagClass = `${chip} ${tone}`;
          return (
            <li key={a.apartmentId} className="py-gutter-sm flex items-center gap-gutter-sm">
              <label className="flex-1 min-w-0 min-h-[36px] flex items-center gap-gutter-sm cursor-pointer">
                <input type="checkbox" className="w-4 h-4 shrink-0 accent-[#4F46E5]" checked={!!a.proxy || !!a.attendance} disabled={!!a.proxy || !open || !!busy}
                  onChange={(e) => mark(a, e.target.checked ? defaultMark(a) : null)} />
                <span className="min-w-0 flex flex-col">
                  <span className="font-label text-label-lg truncate">דירה {a.number}{a.names.length > 0 && ` • ${a.names.join(', ')}`}{a.isVaad && ' (ועד)'}</span>
                  {a.proxy && <span className="text-label-sm text-light-on-surface-variant truncate">מיופה כוח: {a.proxy.holderName}{a.proxy.holderApartment && ` (דירה ${a.proxy.holderApartment})`}</span>}
                </span>
              </label>
              {canSwitch ? (
                <button data-edit type="button" disabled={!!busy} onClick={() => mark(a, a.attendance === 'Zoom' ? 'InPerson' : 'Zoom')} title="החלפה בין נוכחות פיזית לזום"
                  aria-label={`דירה ${a.number}: ${label}. החלפה בין נוכחות פיזית לזום`} className={`${tagClass} inline-flex items-center gap-1`}>{label}<Icon name="swap_horiz" className="!text-[14px]" /></button>
              ) : <span className={tagClass}>{label}</span>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const PROTOCOL = {
  sent: ['הופץ לדיירים', 'bg-light-primary-soft text-light-on-primary-soft'],
  draft: ['טיוטה', 'bg-light-tertiary-container text-light-on-tertiary-container'],
  none: ['ממתין לסיכום', 'bg-light-surface-container text-light-on-surface-variant'],
};
const protocolOf = (m) => PROTOCOL[m.summarySentAt ? 'sent' : m.hasSummary ? 'draft' : 'none'];
const ProtocolTag = ({ m }) => {
  const [label, tone] = protocolOf(m);
  return <span className={`${chip} ${tone}`}>{label}</span>;
};

const HISTORY_COLUMNS = [
  { key: 'date', label: 'תאריך', value: (m) => meetingDate(m.startsAt) },
  { key: 'title', label: 'נושא הישיבה', value: (m) => m.title },
  { key: 'attended', label: 'נוכחות (מספר דירות)', value: (m) => m.attended, exact: true },
  { key: 'proxies', label: 'ייפויי כוח', value: (m) => m.proxies, exact: true },
  { key: 'decision', label: 'החלטה מרכזית', value: (m) => m.mainDecision },
  { key: 'protocol', label: 'סטטוס פרוטוקול', value: (m) => protocolOf(m)[0], type: 'chips', options: Object.values(PROTOCOL).map(([label]) => label) },
];

function History({ history: allMeetings, total, onOpen }) {
  const columnSearch = useColumnSearch(allMeetings, HISTORY_COLUMNS);
  const history = columnSearch.rows;
  const emptyText = columnSearch.active ? 'לא נמצאו ישיבות התואמות לחיפוש' : 'עוד אין ישיבות שהסתיימו';
  const view = (m) => <button type="button" onClick={() => onOpen(m.id)} className="min-h-[36px] inline-flex items-center gap-gutter-xs whitespace-nowrap font-label text-label-lg text-light-primary hover:underline"><Icon name="description" />צפייה בפרוטוקול</button>;
  return (
    <Card title="ישיבות קודמות" sub="כל ישיבה שהסתיימה עוברת לכאן אוטומטית" aside={allMeetings.length > 0 && <ColumnSearchButton search={columnSearch} />}>
      <div className="hidden lg:block overflow-x-auto">
        <table className={table.table}>
          <thead className={table.thead}><tr>{['תאריך', 'נושא הישיבה', 'נוכחות', 'ייפויי כוח', 'החלטה מרכזית', 'סטטוס פרוטוקול', ''].map((t, i) => <th key={i} className={table.th}>{t}</th>)}</tr></thead>
          <tbody className={table.tbody}>
            {history.length === 0 && <TableEmptyRow colSpan={7}>{emptyText}</TableEmptyRow>}
            {history.map((m) => (
              <tr key={m.id}>
                <td className={`${table.td} tabular-nums whitespace-nowrap`}>{meetingDate(m.startsAt)}</td>
                <td className={`${table.td} font-label`}>{m.title}</td>
                <td className={`${table.td} tabular-nums`}><bdi dir="ltr">{m.attended}/{total}</bdi></td>
                <td className={`${table.td} tabular-nums`}>{m.proxies}</td>
                <td className={table.td}>{m.mainDecision || '—'}</td>
                <td className={table.td}><ProtocolTag m={m} /></td>
                <td className={table.td}>{view(m)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lg:hidden flex flex-col gap-gutter-sm">
        {history.length === 0 && <EmptyState icon="history" text={emptyText} />}
        {history.map((m) => (
          <article key={m.id} className="p-gutter-md rounded border border-light-outline-variant flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-gutter-sm"><span className="font-label text-label-md text-light-on-surface-variant tabular-nums">{meetingDate(m.startsAt)}</span><ProtocolTag m={m} /></div>
            <h3 className="font-title text-title-md break-words">{m.title}</h3>
            {m.mainDecision && <p className="text-body-md">{m.mainDecision}</p>}
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm"><span className="text-body-md text-light-on-surface-variant tabular-nums">נוכחות <bdi dir="ltr">{m.attended}/{total}</bdi> • {m.proxies} ייפויי כוח</span>{view(m)}</div>
          </article>
        ))}
      </div>
    </Card>
  );
}

const MOBILE_TABS = [['agenda', 'סדר יום'], ['attendance', 'נוכחות'], ['summary', 'סיכום']];

export default function Meetings() {
  const [building, setBuilding] = useState(() => enhancedTokenManager.getUserData());
  const buildingId = building?.buildingId || null;
  const buildingName = building?.currentBuilding?.buildingName || '';

  const [overview, setOverview] = useState(null);
  const [meeting, setMeeting] = useState(null); // the open meeting on screen
  const [past, setPast] = useState(null);       // protocol dialog
  const [form, setForm] = useState(null);       // null | 'new' | 'edit'
  const [whatsApp, setWhatsApp] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('agenda');
  const current = useRef({ buildingId, meetingId: null, actions: 0 });
  current.current.buildingId = buildingId;
  current.current.meetingId = meeting?.id ?? null;

  useEffect(() => {
    const onChange = () => setBuilding(enhancedTokenManager.getUserData());
    window.addEventListener('buildingChanged', onChange);
    window.addEventListener('userDataChanged', onChange);
    return () => {
      window.removeEventListener('buildingChanged', onChange);
      window.removeEventListener('userDataChanged', onChange);
    };
  }, []);

  // meetingId: the meeting to show; the nearest one when it is no longer open
  const load = useCallback(async (meetingId) => {
    if (!buildingId) return;
    const { actions } = current.current;
    // An action or a building switch that happened meanwhile has newer data
    const stale = () => current.current.buildingId !== buildingId || current.current.actions !== actions;
    const data = await meetingsApi.overview(buildingId);
    const id = data.open.some((m) => m.id === meetingId) ? meetingId : data.open[0]?.id;
    const detail = id ? await meetingsApi.get(id) : null;
    if (stale()) return;
    setOverview(data);
    setMeeting(detail);
    setError('');
  }, [buildingId]);

  useEffect(() => {
    setOverview(null); setMeeting(null); setPast(null); setForm(null); setError('');
    load().catch((err) => setError(err.message));
    const timer = setInterval(() => {
      if (!document.hidden) load(current.current.meetingId).catch(() => { /* the next round tries again */ });
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  // After any action: show the answer at once, then refresh the counters and the history
  const applyResult = useCallback((result, message) => {
    current.current.actions += 1;
    const updated = result?.meeting;
    if (updated) {
      if (updated.status === 'Ended') setPast((p) => (p?.id === updated.id || message ? updated : p));
      else setMeeting(updated);
    }
    if (result?.mail) {
      const notify = result.mail.failed > 0 ? toast.error : toast.success;
      notify(message || 'ההודעה נשלחה', mailText(result.mail));
    } else if (message) toast.success(message);
    load(updated?.id ?? current.current.meetingId).catch(() => {});
  }, [load]);

  const run = async (key, action, message) => {
    setBusy(key);
    try {
      const result = await action();
      applyResult(result, message);
      return result;
    } catch (err) {
      toast.error('הפעולה נכשלה', err.message);
      return null;
    } finally { setBusy(''); }
  };

  const save = async (data) => {
    const editing = form === 'edit';
    const result = editing ? await meetingsApi.update(meeting.id, data) : await meetingsApi.create(buildingId, data);
    setForm(null);
    applyResult(result, editing ? 'הישיבה עודכנה' : 'הישיבה נקבעה');
    if (data.notifyNow) setWhatsApp(inviteMessage(result.meeting));
  };

  const invite = async () => {
    if (!(await confirmAction({ tone: 'primary', icon: 'send', title: 'שליחת זימון לדיירים', message: `הזימון ל"${meeting.title}" יישלח במייל לכל הדיירים.`, confirmLabel: 'שליחה' }))) return;
    const result = await run('invite', () => meetingsApi.invite(meeting.id), 'הזימון נשלח');
    if (result) setWhatsApp(inviteMessage(result.meeting));
  };
  const remind = async () => {
    if (!(await confirmAction({ tone: 'primary', icon: 'notifications_active', title: 'תזכורת לממתינים', message: `התזכורת תישלח במייל לדירות שעוד לא ענו (${meeting.pending}).`, confirmLabel: 'שליחה' }))) return;
    const result = await run('remind', () => meetingsApi.remind(meeting.id), 'התזכורת נשלחה');
    if (result) setWhatsApp(reminderMessage(result.meeting));
  };
  const end = async () => {
    if (await confirmAction({ tone: 'primary', icon: 'event_available', title: 'סיום הישיבה', message: 'ההצבעות והנוכחות ייסגרו והישיבה תעבור להיסטוריה. את הסיכום אפשר לכתוב ולהפיץ גם אחר כך.', confirmLabel: 'סיום הישיבה' }))
      run('end', () => meetingsApi.end(meeting.id), 'הישיבה הסתיימה');
  };
  const cancel = async () => {
    if (await confirmAction({ title: 'ביטול הישיבה', message: `הישיבה תוסר מהמסך ומפורטל הדיירים.${meeting.invitedAt ? ' הודעת ביטול תישלח במייל לכל הדיירים.' : ''}`, confirmLabel: 'ביטול הישיבה' }))
      run('cancel', () => meetingsApi.cancel(meeting.id), 'הישיבה בוטלה');
  };
  const openPast = (id) => run('past', async () => { setPast(await meetingsApi.get(id)); return null; });

  if (!buildingId) return <div className="tw" dir="rtl"><EmptyState icon="apartment" text="יש לבחור בניין כדי לראות את הישיבות" /></div>;

  const active = meeting?.status === 'Active';
  const expected = meeting && (active ? meeting.quorum.attended : meeting.quorum.expected);
  const heroButton = 'min-h-[44px] w-full rounded bg-white text-light-on-primary-soft font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs disabled:opacity-60';

  return (
    <div className="tw flex flex-col gap-gutter-lg text-light-on-surface font-body min-w-0" dir="rtl">
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md lg:text-headline-lg">ישיבות ועד בית ואסיפות דיירים</h1>
          <p className="text-body-md text-light-on-surface-variant">קביעת ישיבות, שליחת זימונים, רישום נוכחות וייפויי כוח, הצבעות ופרוטוקול</p>
        </div>
        <div className="flex flex-wrap gap-gutter-sm">
          {meeting && <Button data-edit variant="outline" icon="send" className="hidden lg:inline-flex" loading={busy === 'invite'} loadingText="שולח..." disabled={!!busy} onClick={invite}>שליחת זימון לדיירים</Button>}
          <Button data-edit icon="add" className="w-full sm:w-auto" onClick={() => setForm('new')}>קביעת ישיבה חדשה</Button>
        </div>
      </header>

      {error && (
        <div role="alert" className="px-gutter-lg py-gutter-md rounded bg-light-error-container text-light-on-error-container flex items-center justify-between gap-gutter-md">
          {error}<button type="button" className="font-label underline" onClick={() => load().catch((err) => setError(err.message))}>ניסיון נוסף</button>
        </div>
      )}
      {!overview && !error && <SkeletonLoader label="טוען ישיבות..." rows={6} />}

      {overview && (
        <div className="hidden lg:grid grid-cols-4 gap-gutter-md">
          <Kpi filled icon="event" label="ישיבה קרובה" value={meeting ? `${meetingDate(meeting.startsAt).slice(0, 5)} • ${meetingTime(meeting.startsAt)}` : 'לא נקבעה'} sub={meeting ? locationLabel(meeting.locationMode) : 'אפשר לקבוע ישיבה חדשה'} />
          <Kpi icon="how_to_reg" label={active ? 'נוכחות' : 'אישורי הגעה וייפויי כוח'} value={<bdi dir="ltr">{expected ?? 0} / {overview.totalApartments}</bdi>} sub={meeting ? quorumText(meeting, expected) : 'אין ישיבה פתוחה'} />
          <Kpi icon="draw" label="ייפויי כוח רשומים" value={apartmentsText(meeting?.proxies ?? 0)} sub="נחתמו דיגיטלית בפורטל הדיירים" />
          <Kpi icon="task_alt" label="החלטות פתוחות לביצוע" value={overview.openDecisions === 1 ? 'משימה אחת' : `${overview.openDecisions} משימות`} sub="מקושרות ללוח המשימות" />
        </div>
      )}

      {form === 'new' && <Card title="ישיבה חדשה"><MeetingForm key="new" onSave={save} onCancel={() => setForm(null)} /></Card>}

      {overview?.open.length > 1 && (
        <SearchableSelect aria-label="בחירת ישיבה" value={String(meeting?.id ?? '')} options={overview.open.map((m) => ({ value: String(m.id), label: `${meetingDate(m.startsAt)} • ${m.title}` }))}
          onValueChange={(v) => { setForm(null); run('switch', async () => { setMeeting(await meetingsApi.get(Number(v))); current.current.meetingId = Number(v); return null; }); }} />
      )}

      {overview && !meeting && form !== 'new' && (
        <div className={card}><EmptyState icon="groups" text="אין ישיבה מתוכננת"><Button data-edit icon="add" onClick={() => setForm('new')}>קביעת ישיבה</Button></EmptyState></div>
      )}

      {meeting && (form === 'edit' ? (
        <Card title="עריכת הישיבה"><MeetingForm key={meeting.id} meeting={meeting} onSave={save} onCancel={() => setForm(null)} /></Card>
      ) : (
        <>
          <section className="rounded-md border p-gutter-lg flex flex-col gap-gutter-md bg-light-primary border-light-primary text-light-on-primary lg:bg-light-surface-container-lowest lg:border-light-outline-variant lg:text-light-on-surface">
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-gutter-md">
              <div className="min-w-0 flex flex-col gap-gutter-xs">
                <span className={`${chip} w-fit bg-white/15 lg:bg-light-primary-soft lg:text-light-on-primary-soft`}>{active ? 'ישיבה פעילה' : 'ישיבה מתוכננת'}</span>
                <h2 className="font-headline text-title-lg lg:text-headline-md break-words">{meeting.title}</h2>
                <p className="flex flex-wrap items-center gap-x-gutter-md gap-y-gutter-xs text-body-md">
                  <span className="inline-flex items-center gap-gutter-xs"><Icon name="event" />{meetingDay(meeting.startsAt)}, {meetingDate(meeting.startsAt)} • {meetingTime(meeting.startsAt)}</span>
                  <span className="inline-flex items-center gap-gutter-xs"><Icon name="location_on" />{locationLabel(meeting.locationMode)}</span>
                  {meeting.zoomUrl && <a href={meeting.zoomUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-gutter-xs underline text-inherit"><Icon name="videocam" />קישור לזום</a>}
                </p>
                {!meeting.invitedAt && <p className="text-body-md font-label">הזימון עוד לא נשלח לדיירים.</p>}
              </div>
              <Button data-edit variant="outline" icon="notifications_active" className="hidden lg:inline-flex shrink-0" loading={busy === 'remind'} loadingText="שולח..." disabled={!!busy || meeting.pending === 0} onClick={remind}>שליחת תזכורת לממתינים ({meeting.pending})</Button>
            </div>
            <div className="lg:hidden grid grid-cols-2 gap-gutter-sm">
              <div className="p-gutter-md rounded bg-white/15 flex flex-col"><span className="font-label text-label-md">{active ? 'נוכחות' : 'אישרו הגעה'}</span><bdi dir="ltr" className="font-headline text-title-lg tabular-nums text-right">{expected} / {meeting.quorum.total}</bdi><span className="text-label-sm">{quorumText(meeting, expected)}</span></div>
              <div className="p-gutter-md rounded bg-white/15 flex flex-col"><span className="font-label text-label-md">ייפויי כוח</span><span className="font-headline text-title-lg tabular-nums">{apartmentsText(meeting.proxies)}</span><span className="text-label-sm">{overview.openDecisions} החלטות פתוחות</span></div>
            </div>
            <div className="lg:hidden flex flex-col gap-gutter-sm">
              <button data-edit type="button" className={heroButton} disabled={!!busy} onClick={invite}><Icon name="send" />שליחת זימון לדיירים</button>
              {meeting.pending > 0 && <button data-edit type="button" className={heroButton} disabled={!!busy} onClick={remind}><Icon name="notifications_active" />תזכורת לממתינים ({meeting.pending})</button>}
            </div>
            <div className="flex flex-wrap gap-gutter-sm lg:pt-gutter-md lg:border-t border-light-outline-variant">
              {!active && <Button data-edit variant="outline" icon="play_arrow" disabled={!!busy} loading={busy === 'start'} onClick={() => run('start', () => meetingsApi.start(meeting.id), 'הישיבה נפתחה')}>פתיחת הישיבה</Button>}
              {active && <Button data-edit variant="outline" icon="event_available" disabled={!!busy} loading={busy === 'end'} onClick={end}>סיום הישיבה</Button>}
              <Button data-edit variant="outline" icon="edit" disabled={!!busy} onClick={() => setForm('edit')}>עריכה</Button>
              {!active && <Button data-edit variant="outline" icon="event_busy" disabled={!!busy} loading={busy === 'cancel'} onClick={cancel}>ביטול ישיבה</Button>}
            </div>
          </section>

          <div role="tablist" aria-label="אזורי הישיבה" className="lg:hidden grid grid-cols-3 gap-1 p-1 rounded-md bg-light-surface-container border border-light-outline-variant">
            {MOBILE_TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`min-h-[40px] rounded font-label text-label-lg ${tab === id ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface-variant'}`}>{label}{id === 'attendance' && ` (${meeting.quorum.attended})`}</button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            <div className={`lg:col-span-7 flex flex-col gap-gutter-lg min-w-0 ${tab === 'attendance' ? 'hidden lg:flex' : ''}`}>
              <div className={tab === 'agenda' ? '' : 'hidden lg:block'}><Agenda meeting={meeting} busy={busy} run={run} /></div>
              <div className={tab === 'summary' ? '' : 'hidden lg:block'}>
                <Card title="סיכום ישיבה ופרוטוקול החלטות" sub="הדיירים רואים את הסיכום רק אחרי ההפצה"><MeetingSummary meeting={meeting} buildingName={buildingName} onResult={applyResult} /></Card>
              </div>
            </div>
            <div className={`lg:col-span-5 min-w-0 ${tab === 'attendance' ? '' : 'hidden lg:block'}`}><Attendance meeting={meeting} busy={busy} run={run} /></div>
          </div>
        </>
      ))}

      {overview && <History history={overview.history} total={overview.totalApartments} onOpen={openPast} />}

      {past && (
        <Dialog title={past.title} subtitle={`${meetingDate(past.startsAt)} • נוכחות ${past.quorum.attended} מתוך ${past.quorum.total} • ${quorumText(past, past.quorum.attended)}`} icon="description" size="sm:max-w-3xl" onClose={() => setPast(null)}>
          <div className="flex flex-col gap-gutter-lg">
            {past.agenda.some((i) => i.kind === 'Vote') && (
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-title text-title-md">תוצאות ההצבעות</h3>
                {past.agenda.filter((i) => i.kind === 'Vote').map((i) => <p key={i.id} className="text-body-md"><span className="font-label">{i.title}:</span> {votesText(i.votes)}</p>)}
              </div>
            )}
            <MeetingSummary meeting={past} buildingName={buildingName} onResult={applyResult} />
          </div>
        </Dialog>
      )}

      {whatsApp && (
        <Dialog title="שליחה בוואטסאפ" subtitle="ההודעה מוכנה. נשאר לבחור את קבוצת הבניין וללחוץ על שליחה." icon="chat" onClose={() => setWhatsApp(null)}
          footer={<><Button variant="outline" onClick={() => setWhatsApp(null)}>לא עכשיו</Button><Button icon="open_in_new" onClick={() => { sendWhatsAppMessage(whatsApp); setWhatsApp(null); }}>פתיחת וואטסאפ</Button></>}>
          <p className="whitespace-pre-wrap break-words text-body-md p-gutter-md rounded bg-light-surface-container-low">{whatsApp}</p>
        </Dialog>
      )}
    </div>
  );
}
