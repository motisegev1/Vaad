import React, { useCallback, useEffect, useRef, useState } from 'react';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Button, Dialog, EmptyState, Icon, SkeletonLoader } from '../../components/ui/kit';
import { ColumnSearchButton, table, TableEmptyRow, useColumnSearch } from '../../components/ui/TablePage';
import { confirmAction, toast } from '../../components/ui/feedback';
import { tenantMeetingsApi } from '../../Fetch/fetchTenant';
import VoteButtons from '../Meetings/VoteButtons';
import { choiceLabel, downloadIcs, kindLabel, locationLabel, meetingDate, meetingDay, meetingTime, votesText } from '../Meetings/meetingLabels';

// Tenant portal: meetings. Design: Stitch vaad_2 (desktop) / vaad_4 (mobile).

const card = 'rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4 lg:p-5 flex flex-col gap-4 min-w-0';
const chip = 'px-2.5 py-0.5 rounded-full font-label text-label-sm shrink-0';

const RSVP = [
  { value: 'InPerson', label: 'מגיע/ה פיזית', icon: 'directions_walk' },
  { value: 'Zoom', label: 'מצטרף/ת בזום', icon: 'videocam' },
  { value: 'Declined', label: 'לא אוכל להגיע', icon: 'event_busy' },
];
const rsvpOptions = (mode) => RSVP.filter((o) => !(mode === 'Lobby' && o.value === 'Zoom') && !(mode === 'Zoom' && o.value === 'InPerson'));
const participation = (m) => (m.byProxy ? 'ייפוי כוח' : m.attendance === 'Zoom' ? 'זום' : m.attendance ? 'נוכחות פיזית' : 'לא השתתפת');
const errorText = (err) => (err.message === 'NETWORK_ERROR' ? 'אין חיבור לשרת. נסו שוב.' : err.message);

function Invitation({ meeting, address, busy, onRsvp }) {
  const options = rsvpOptions(meeting.locationMode);
  const current = RSVP.find((o) => o.value === meeting.rsvp);
  const link = 'min-h-[40px] px-4 rounded border border-white/40 text-light-on-primary font-label text-label-lg no-underline inline-flex items-center justify-center gap-1.5 hover:bg-white/10';
  return (
    <section className="rounded-lg bg-light-primary text-light-on-primary p-4 lg:p-6 flex flex-col gap-5">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="min-w-0 flex flex-col gap-2">
          <span className={`${chip} w-fit bg-white/15`}>{meeting.status === 'Active' ? 'האסיפה מתקיימת עכשיו' : 'הזמנה לאסיפה הקרובה'}</span>
          <h2 className="font-headline text-headline-md break-words">{meeting.title}</h2>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-body-md">
            <span className="inline-flex items-center gap-1.5"><Icon name="event" />{meetingDay(meeting.startsAt)}, {meetingDate(meeting.startsAt)} • {meetingTime(meeting.startsAt)}</span>
            <span className="inline-flex items-center gap-1.5"><Icon name="location_on" />{locationLabel(meeting.locationMode)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button type="button" className={`${link} bg-transparent`} onClick={() => downloadIcs(meeting, address)}><Icon name="calendar_add_on" />הוספה ליומן</button>
          {meeting.zoomUrl && <a className={link} href={meeting.zoomUrl} target="_blank" rel="noopener noreferrer"><Icon name="videocam" />קישור לזום</a>}
        </div>
      </div>
      <div className="rounded-md bg-white/10 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <p className="font-title text-title-md">האם תשתתפו באסיפה?</p>
          <p className="text-body-md">{meeting.proxy ? `נחתם ייפוי כוח ל${meeting.proxy.holderName}` : current ? `התשובה שלך: ${current.label}` : 'עדיין לא התקבלה תשובה מהדירה'}</p>
        </div>
        <div role="group" aria-label="אישור הגעה" className={`grid gap-2 ${options.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'}`}>
          {options.map((o) => (
            <button key={o.value} type="button" aria-pressed={meeting.rsvp === o.value} disabled={busy} onClick={() => onRsvp(o.value)}
              className={`min-h-[44px] px-4 rounded border font-label text-label-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:cursor-wait ${meeting.rsvp === o.value ? 'bg-white text-light-on-primary-soft border-white' : 'bg-transparent text-light-on-primary border-white/40 hover:bg-white/10'}`}>
              <Icon name={meeting.rsvp === o.value ? 'check_circle' : o.icon} />{o.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function AgendaVoting({ meeting, apartmentId, busy, onVote }) {
  const [voteFor, setVoteFor] = useState(apartmentId);
  const held = meeting.heldProxies.find((p) => p.apartmentId === voteFor);
  const votes = held ? held.votes : meeting.votes;
  const blocked = !held && meeting.proxy; // the right to vote moved to the proxy holder
  return (
    <section className={`${card} h-full`}>
      <div><h2 className="font-headline text-title-lg">סדר יום והצבעה דיגיטלית</h2><p className="text-body-md text-light-on-surface-variant">קול אחד לכל דירה. אפשר לשנות את הבחירה כל עוד ההצבעה פתוחה.</p></div>
      {meeting.heldProxies.length > 0 && (
        <div role="group" aria-label="הצבעה עבור" className="flex flex-wrap gap-2">
          {[{ apartmentId, label: 'הדירה שלי' }, ...meeting.heldProxies.map((p) => ({ apartmentId: p.apartmentId, label: `דירה ${p.number} (ייפוי כוח)` }))].map((o) => (
            <button key={o.apartmentId} type="button" aria-pressed={(held?.apartmentId ?? apartmentId) === o.apartmentId} onClick={() => setVoteFor(o.apartmentId)}
              className={`min-h-[36px] px-3 rounded-full border font-label text-label-md ${(held?.apartmentId ?? apartmentId) === o.apartmentId ? 'bg-light-primary text-light-on-primary border-light-primary' : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant'}`}>{o.label}</button>
          ))}
        </div>
      )}
      {blocked && <p className="flex items-start gap-2 p-3 rounded bg-light-surface-container text-body-md"><Icon name="info" className="mt-0.5" />זכות ההצבעה של הדירה הועברה ל{meeting.proxy.holderName}. כדי להצביע בעצמך יש לבטל את ייפוי הכוח.</p>}
      {meeting.agenda.length === 0 && <p className="text-body-md text-light-on-surface-variant">סדר היום עוד לא פורסם.</p>}
      <ol className="list-none p-0 m-0 flex flex-col gap-3">
        {meeting.agenda.map((item, i) => (
          <li key={item.id} className="p-3 lg:p-4 rounded-md border border-light-outline-variant flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><h3 className="font-title text-title-md break-words">{i + 1}. {item.title}</h3>{item.details && <p className="text-body-md text-light-on-surface-variant break-words">{item.details}</p>}</div>
              <span className={`${chip} ${item.kind === 'Vote' ? 'bg-light-primary-soft text-light-on-primary-soft' : 'bg-light-surface-container text-light-on-surface-variant'}`}>{item.kind === 'Vote' && !item.votingOpen ? 'הצבעה סגורה' : kindLabel(item.kind)}</span>
            </div>
            {item.kind === 'Vote' && !blocked && (
              <>
                {item.votingOpen && <VoteButtons label={item.title} value={votes[item.id]} disabled={busy} onVote={(choice) => onVote(item.id, held?.apartmentId ?? apartmentId, choice)} />}
                <p className="text-label-md text-light-on-surface-variant">{votes[item.id] ? `הבחירה שנשמרה: ${choiceLabel(votes[item.id])}` : item.votingOpen ? 'עוד לא נבחרה תשובה' : 'לא נרשמה הצבעה'}</p>
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function ProxyCard({ meeting, holders, busy, onSign, onRevoke }) {
  const [holder, setHolder] = useState('');
  const [consent, setConsent] = useState(false);
  const chosen = holders.find((h) => String(h.userId) === holder);
  const signed = meeting.proxy;
  return (
    <section className={`${card} h-full`}>
      <div><h2 className="font-headline text-title-lg">חתימה על ייפוי כוח</h2><p className="text-body-md text-light-on-surface-variant">אין אפשרות להגיע? אפשר להסמיך שכן/ה או חבר/ת ועד להצביע במקומך.</p></div>
      {signed ? (
        <>
          <div className="p-4 rounded-md bg-light-primary-soft text-light-on-primary-soft flex items-start gap-3">
            <Icon name="verified" className="!text-[24px]" />
            <div><p className="font-title text-title-md">ייפוי הכוח נחתם</p><p className="text-body-md">מיופה הכוח: {signed.holderName}</p><p className="text-body-md">חתימה: {signed.signerName}, {new Date(/Z$/.test(signed.signedAt) ? signed.signedAt : `${signed.signedAt}Z`).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</p></div>
          </div>
          <p className="text-body-md text-light-on-surface-variant">אפשר לבטל עד סיום האסיפה. הצבעות שכבר נרשמו עבור הדירה נשמרות, ואחרי הביטול אפשר לשנות אותן בעצמך כל עוד ההצבעה פתוחה.</p>
          <Button variant="outline" icon="undo" className="w-full mt-auto" disabled={busy} onClick={onRevoke}>ביטול ייפוי הכוח</Button>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="proxy-holder" className="font-label text-label-lg">מיופה הכוח</label>
            <SearchableSelect id="proxy-holder" value={holder} onValueChange={setHolder}
              options={[{ value: '', label: 'בחירת שכן/ה או חבר/ת ועד' }, ...holders.map((h) => ({ value: String(h.userId), label: [h.name, h.apartmentNumber && `דירה ${h.apartmentNumber}`, h.isVaad && 'ועד הבית'].filter(Boolean).join(' • ') }))]} />
          </div>
          <label className="flex items-start gap-2.5 p-3 rounded-md bg-light-surface-container-low cursor-pointer">
            <input type="checkbox" className="mt-1 w-4 h-4 shrink-0 accent-[#4F46E5]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span className="text-body-md">אני מסמיך/ה את {chosen?.name || 'מיופה הכוח שנבחר'} להשתתף ולהצביע בשם הדירה שלי באסיפה "{meeting.title}" בתאריך {meetingDate(meeting.startsAt)}.</span>
          </label>
          <Button icon="draw" className="w-full mt-auto min-h-[44px]" disabled={busy || !chosen || !consent} onClick={() => onSign(chosen.userId)}>חתימה ושליחת ייפוי כוח דיגיטלי</Button>
        </>
      )}
    </section>
  );
}

const HISTORY_COLUMNS = [
  { key: 'date', label: 'תאריך', value: (m) => meetingDate(m.startsAt) },
  { key: 'title', label: 'נושא האסיפה', value: (m) => m.title },
  { key: 'participation', label: 'אופן ההשתתפות', value: participation, type: 'chips' },
  { key: 'decision', label: 'החלטה מרכזית', value: (m) => m.mainDecision },
];

function History({ history: allMeetings }) {
  const columnSearch = useColumnSearch(allMeetings, HISTORY_COLUMNS);
  const history = columnSearch.rows;
  const emptyText = columnSearch.active ? 'לא נמצאו אסיפות התואמות לחיפוש' : 'עוד אין אסיפות קודמות';
  const [open, setOpen] = useState(null);
  const view = (m) => (m.summary
    ? <button type="button" onClick={() => setOpen(m)} className="min-h-[36px] inline-flex items-center gap-1 whitespace-nowrap font-label text-label-lg text-light-primary hover:underline"><Icon name="description" />צפייה בסיכום</button>
    : <span className="text-body-md text-light-on-surface-variant whitespace-nowrap">הסיכום טרם הופץ</span>);
  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-headline text-title-lg">היסטוריית אסיפות וסיכומים</h2>
        {allMeetings.length > 0 && <ColumnSearchButton search={columnSearch} />}
      </div>
      <div className="hidden lg:block overflow-x-auto">
        <table className={table.table}>
          <thead className={table.thead}><tr>{['תאריך', 'נושא האסיפה', 'אופן ההשתתפות', 'החלטה מרכזית', ''].map((t, i) => <th key={i} className={table.th}>{t}</th>)}</tr></thead>
          <tbody className={table.tbody}>
            {history.length === 0 && <TableEmptyRow colSpan={5}>{emptyText}</TableEmptyRow>}
            {history.map((m) => (
              <tr key={m.id}><td className={`${table.td} tabular-nums whitespace-nowrap`}>{meetingDate(m.startsAt)}</td><td className={`${table.td} font-label`}>{m.title}</td><td className={table.td}>{participation(m)}</td><td className={table.td}>{m.mainDecision || '—'}</td><td className={table.td}>{view(m)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lg:hidden flex flex-col gap-3">
        {history.length === 0 && <EmptyState icon="history" text={emptyText} />}
        {history.map((m) => (
          <article key={m.id} className="p-3 rounded-md border border-light-outline-variant flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2"><span className="font-label text-label-md text-light-on-surface-variant tabular-nums">{meetingDate(m.startsAt)}</span><span className={`${chip} bg-light-surface-container text-light-on-surface-variant`}>{participation(m)}</span></div>
            <h3 className="font-title text-title-md break-words">{m.title}</h3>
            {m.mainDecision && <p className="text-body-md">{m.mainDecision}</p>}
            <div>{view(m)}</div>
          </article>
        ))}
      </div>
      {open && (
        <Dialog title={open.title} subtitle={`${meetingDate(open.startsAt)} • ${participation(open)}`} icon="description" size="sm:max-w-2xl" onClose={() => setOpen(null)}>
          <div className="flex flex-col gap-4">
            {open.mainDecision && <p className="p-3 rounded bg-light-primary-soft text-light-on-primary-soft font-label text-label-lg">{open.mainDecision}</p>}
            <p className="whitespace-pre-wrap break-words text-body-md">{open.summary}</p>
            {open.results.length > 0 && <div className="flex flex-col gap-1"><h3 className="font-title text-title-md">תוצאות ההצבעות</h3>{open.results.map((r, i) => <p key={i} className="text-body-md"><span className="font-label">{r.title}:</span> {votesText(r)}</p>)}</div>}
          </div>
        </Dialog>
      )}
    </section>
  );
}

const TABS = [['vote', 'הצבעה', 'how_to_vote'], ['proxy', 'ייפוי כוח', 'draw'], ['history', 'סיכומים', 'history']];

export default function TenantMeetings({ apartmentId, address }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [meetingId, setMeetingId] = useState(null);
  const [tab, setTab] = useState('vote');
  const latest = useRef(0); // an older answer (e.g. of the previous apartment) never replaces a newer one

  const load = useCallback(async () => {
    const call = ++latest.current;
    setError('');
    try {
      const result = await tenantMeetingsApi.get(apartmentId);
      if (call === latest.current) setData(result);
    } catch (err) {
      if (call === latest.current && err.message !== 'UNAUTHORIZED') setError(errorText(err));
    }
  }, [apartmentId]);
  useEffect(() => { setData(null); load(); }, [load]);

  const act = async (action, message) => {
    const call = ++latest.current;
    setBusy(true);
    try {
      const result = await action();
      if (call === latest.current) setData(result);
      toast.success(message);
    } catch (err) {
      if (err.message !== 'UNAUTHORIZED') { toast.error('הפעולה לא נשמרה', errorText(err)); load(); }
    } finally { setBusy(false); }
  };

  if (error && !data) return <div role="alert" className="px-4 py-3 rounded bg-light-error-container text-light-on-error-container flex items-center justify-between gap-3">{error}<button type="button" className="font-label underline" onClick={load}>נסו שוב</button></div>;
  if (!data) return <SkeletonLoader label="טוען אסיפות..." rows={5} />;

  const meeting = data.upcoming.find((m) => m.id === meetingId) || data.upcoming[0];
  const revoke = async () => {
    if (await confirmAction({ title: 'ביטול ייפוי הכוח', message: `${meeting.proxy.holderName} לא יוכל/תוכל להצביע יותר בשם הדירה, וזכות ההצבעה תחזור אליך.`, confirmLabel: 'ביטול ייפוי הכוח' }))
      act(() => tenantMeetingsApi.revokeProxy(apartmentId, meeting.id), 'ייפוי הכוח בוטל');
  };

  return (
    <>
      <div><h1 className="font-headline text-headline-md lg:text-headline-lg">אסיפות דיירים</h1><p className="mt-1 text-body-md text-light-on-surface-variant">אישור הגעה, הצבעה, ייפוי כוח וסיכומי אסיפות קודמות.</p></div>
      {data.upcoming.length > 1 && <SearchableSelect aria-label="בחירת אסיפה" value={String(meeting.id)} onValueChange={(v) => setMeetingId(Number(v))} options={data.upcoming.map((m) => ({ value: String(m.id), label: `${meetingDate(m.startsAt)} • ${m.title}` }))} />}
      {meeting ? <Invitation meeting={meeting} address={address} busy={busy} onRsvp={(v) => act(() => tenantMeetingsApi.rsvp(apartmentId, meeting.id, v), 'התשובה נשמרה')} />
        : <div className={card}><EmptyState icon="groups" text="אין כרגע אסיפה מתוכננת בבניין" /></div>}
      {meeting && (
        <>
          <div role="tablist" aria-label="אזורי האסיפה" className="lg:hidden grid grid-cols-3 gap-1 p-1 rounded-md bg-light-surface-container border border-light-outline-variant">
            {TABS.map(([id, label, icon]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`min-h-[40px] rounded font-label text-label-lg inline-flex items-center justify-center gap-1 ${tab === id ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface-variant'}`}><Icon name={icon} />{label}</button>)}
          </div>
          {/* Stretch: on desktop both cards always have the same height */}
          <div className={`grid-cols-1 lg:grid-cols-12 gap-6 items-stretch lg:grid ${tab === 'history' ? 'hidden' : 'grid'}`}>
            <div className={`lg:col-span-7 min-w-0 ${tab === 'vote' ? '' : 'hidden lg:block'}`}>
              <AgendaVoting key={`${meeting.id}-${apartmentId}`} meeting={meeting} apartmentId={data.apartmentId} busy={busy} onVote={(itemId, voteFor, choice) => act(() => tenantMeetingsApi.vote(apartmentId, meeting.id, itemId, voteFor, choice), 'ההצבעה נשמרה')} />
            </div>
            <div className={`lg:col-span-5 min-w-0 ${tab === 'proxy' ? '' : 'hidden lg:block'}`}>
              <ProxyCard key={`${meeting.id}-${apartmentId}`} meeting={meeting} holders={data.holders} busy={busy} onRevoke={revoke} onSign={(holderId) => act(() => tenantMeetingsApi.signProxy(apartmentId, meeting.id, holderId, true), 'ייפוי הכוח נחתם ונשלח')} />
            </div>
          </div>
        </>
      )}
      <div className={meeting && tab !== 'history' ? 'hidden lg:block' : ''}><History history={data.history} /></div>
    </>
  );
}
