import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import Spinner from '../../components/ui/Spinner';
import SkeletonLoader, { skeletonBar } from '../../components/ui/SkeletonLoader';
import { enhancedTokenManager } from '../../utils/enhancedTokenManager';
import { getBuildingServiceCalls, replyToServiceCall, setServiceCallStatus } from '../../Fetch/fetchServiceCalls';
import { SERVICE_CALL_CATEGORIES, formatDate, isOpenStatus } from '../Tenant/serviceCallLabels';

// Vaad screen: service calls opened by tenants from the tenant portal.
// Design: Stitch vaad_26 (desktop: list + detail) / vaad_27 (mobile: cards with inline reply).

const Icon = ({ name, className = '' }) => (
  <span className={`material-symbols-outlined text-[18px] ${className}`} aria-hidden="true">{name}</span>
);

// Vaad-facing status labels/colors (the tenant portal keeps its own wording)
const STATUS = {
  Open: { label: 'פתוחה', className: 'bg-light-error-container text-light-on-error-container' },
  InProgress: { label: 'בטיפול', className: 'bg-light-tertiary-container text-light-on-tertiary-container' },
  Resolved: { label: 'טופלה', className: 'bg-light-primary-soft text-light-on-primary-soft' },
  Closed: { label: 'סגורה', className: 'bg-light-surface-container-high text-light-on-surface-variant' },
};
const STATUS_OPTIONS = [
  { value: 'Open', label: 'פתוחה' },
  { value: 'InProgress', label: 'בטיפול ספק / ועד' },
  { value: 'Resolved', label: 'טופלה' },
  { value: 'Closed', label: 'סגורה' },
];

const QUICK_REPLIES = [
  { text: 'הטכנאי תואם למחר בבוקר', status: 'InProgress' },
  { text: 'הפנייה הועברה לטיפול ספק', status: 'InProgress' },
  { text: 'התקלה טופלה והקריאה נסגרה', status: 'Resolved' },
];

const FILTERS = [
  { id: 'all', label: 'הכל', match: () => true },
  { id: 'open', label: 'פתוחות', match: s => s === 'Open' },
  { id: 'progress', label: 'בטיפול', match: s => s === 'InProgress' },
  { id: 'closed', label: 'סגורות', match: s => !isOpenStatus(s) },
];

const currentBuildingId = () => enhancedTokenManager.getUserData()?.buildingId || null;

const toDate = (value) => {
  if (!value) return null;
  const d = new Date(/Z|[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z');
  return isNaN(d) ? null : d;
};
const formatTime = (value) => {
  const d = toDate(value);
  return d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
};
const hasPhone = (p) => p && p !== '000-0000000';

function StatusBadge({ call, size = 'sm' }) {
  const s = STATUS[call.status] || STATUS.Open;
  const urgent = call.urgency === 'High' && isOpenStatus(call.status);
  return (
    <span className={`rounded-full font-label shrink-0 ${size === 'md' ? 'px-gutter-md py-gutter-xs text-label-md' : 'px-gutter-sm py-0.5 text-label-sm'} ${urgent ? STATUS.Open.className : s.className}`}>
      {urgent ? `דחוף • ${s.label}` : s.label}
    </span>
  );
}

function Kpi({ label, value, icon, tone }) {
  const tones = {
    error: { text: 'text-light-error', chip: 'bg-light-error-container text-light-on-error-container' },
    tertiary: { text: 'text-light-tertiary', chip: 'bg-light-tertiary-container text-light-on-tertiary-container' },
    primary: { text: 'text-light-primary', chip: 'bg-light-primary-soft text-light-on-primary-soft' },
  }[tone];
  return (
    <div className="p-gutter-md lg:p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-md">
      <div className="min-w-0 flex flex-col gap-gutter-xs">
        <span className="font-label text-label-sm lg:text-label-md text-light-on-surface-variant">{label}</span>
        <span className={`font-headline text-headline-md lg:text-headline-lg tabular-nums ${tones.text}`}>{value}</span>
      </div>
      <div className={`hidden sm:flex w-11 h-11 rounded-md items-center justify-center shrink-0 ${tones.chip}`}>
        <Icon name={icon} className="!text-[22px]" />
      </div>
    </div>
  );
}

/** Reply + status form. Shared by the desktop detail panel and the mobile inline drawer. */
function ReplyForm({ call, onUpdated, compact = false }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState(call.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');

  // Switching to another call resets the form; a status change on the same call only syncs the select.
  useEffect(() => { setText(''); setError(''); setSent(''); }, [call.id]);
  useEffect(() => { setStatus(call.status); }, [call.id, call.status]);

  const send = async (e) => {
    e?.preventDefault();
    setError('');
    setSent('');
    const trimmed = text.trim();
    if (!trimmed && status === call.status) {
      setError('כתבו תגובה או בחרו סטטוס חדש.');
      return;
    }
    setBusy(true);
    try {
      const res = trimmed
        ? await replyToServiceCall(call.id, trimmed, status !== call.status ? status : null)
        : await setServiceCallStatus(call.id, status);
      onUpdated({
        ...call,
        status: res?.status ?? status,
        updatedAt: res?.updatedAt ?? call.updatedAt,
        closedAt: res ? res.closedAt : call.closedAt,
        replies: trimmed ? [...(call.replies || []), { text: trimmed, isFromVaad: true, createdAt: new Date().toISOString(), authorName: 'אני' }] : call.replies,
      });
      setText('');
      setSent(trimmed ? 'המענה נשלח לדייר' : 'הסטטוס עודכן');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const pickQuick = (q) => { setText(q.text); setStatus(q.status); };
  const id = `reply-${compact ? 'm' : 'd'}-${call.id}`;

  return (
    <form onSubmit={send} className={`flex flex-col ${compact ? 'gap-gutter-xs' : 'gap-gutter-md'}`}>
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
          <h3 className="font-headline text-title-md text-light-on-surface">מענה לדייר ועדכון סטטוס</h3>
          <span className="font-label text-label-sm text-light-on-surface-variant">המענה מוצג לדייר בפורטל הדיירים</span>
        </div>
      )}

      {!compact && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span id={`${id}-status-label`} className="font-label text-label-md text-light-on-surface">עדכון סטטוס</span>
            <SearchableSelect aria-labelledby={`${id}-status-label`} value={status} onValueChange={setStatus} options={STATUS_OPTIONS} />
          </div>
        </div>
      )}

      <div className="flex items-center gap-gutter-xs flex-wrap">
        <span className="font-label text-label-sm text-light-on-surface-variant">תגובות מהירות:</span>
        {QUICK_REPLIES.map(q => (
          <button key={q.text} type="button" onClick={() => pickQuick(q)} className="px-gutter-sm py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant font-label text-label-sm hover:bg-light-surface-container">
            {q.text}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-gutter-xs">
        <label htmlFor={id} className="font-label text-label-md text-light-on-surface">{compact ? 'מענה מהיר לדייר' : 'תוכן המענה לדייר'}</label>
        <textarea
          id={id}
          rows={compact ? 2 : 3}
          maxLength={2000}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={compact ? 'כתוב תגובה ועדכון סטטוס...' : 'כתוב עדכון ברור לדייר...'}
          className="w-full p-gutter-sm lg:p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant/70 focus:shadow-none focus:border-light-primary focus-visible:ring-2 focus-visible:ring-light-primary/30 resize-y"
        />
      </div>

      {error && <p role="alert" className="flex items-center gap-gutter-xs font-label text-label-md text-light-error"><Icon name="error" className="!text-[16px]" />{error}</p>}
      {sent && <p role="status" className="flex items-center gap-gutter-xs font-label text-label-md text-light-primary"><Icon name="check_circle" className="!text-[16px]" />{sent}</p>}

      <div className={`flex items-center gap-gutter-sm ${compact ? 'justify-between' : 'justify-end'}`}>
        {compact && (
          <div className="w-36">
            <SearchableSelect size="sm" aria-label="סטטוס הקריאה" value={status} onValueChange={setStatus} options={STATUS_OPTIONS} />
          </div>
        )}
        <button type="submit" disabled={busy} aria-busy={busy || undefined} className={`rounded bg-light-primary text-light-on-primary font-label inline-flex items-center gap-gutter-xs hover:bg-light-primary-container transition-colors duration-state-change disabled:opacity-70 [&[aria-busy=true]:disabled]:cursor-wait [&[aria-busy=true]:disabled]:opacity-90 ${compact ? 'px-gutter-md py-gutter-xs text-label-md' : 'px-gutter-xl py-gutter-sm text-label-lg'}`}>
          {busy ? <Spinner size="sm" tone="onPrimary" decorative /> : <Icon name="send" />}
          <span>{busy ? (text.trim() ? 'שולח מענה...' : 'מעדכן סטטוס...') : compact ? 'שלח מענה' : text.trim() ? 'שלח מענה ועדכן סטטוס' : 'עדכן סטטוס'}</span>
        </button>
      </div>
    </form>
  );
}

function Thread({ call, compact = false }) {
  return (
    <div className={`flex flex-col ${compact ? 'gap-gutter-xs' : 'gap-gutter-md'}`}>
      <div className={`${compact ? 'p-gutter-sm rounded' : 'p-gutter-lg rounded-md'} bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs`}>
        {!compact && (
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface">פניית הדייר ({call.tenantName} • דירה {call.apartmentNumber})</span>
            <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">{formatDate(call.createdAt)} {formatTime(call.createdAt)}</span>
          </div>
        )}
        <p className="font-body text-body-md text-light-on-surface whitespace-pre-wrap break-words">{call.description}</p>
      </div>
      {(call.replies || []).map((r, i) => (
        <div key={i} className={`${compact ? 'p-gutter-sm rounded' : 'p-gutter-lg rounded-md'} flex flex-col gap-gutter-xs border ${r.isFromVaad ? 'bg-light-surface-container/60 border-light-primary/25' : 'bg-light-surface-container-low border-light-outline-variant'}`}>
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className={`font-label text-label-md ${r.isFromVaad ? 'text-light-primary' : 'text-light-on-surface'}`}>
              {r.isFromVaad ? `עדכון ועד הבית${r.authorName ? ` (${r.authorName})` : ''}` : `${call.tenantName} (דייר)`}
            </span>
            <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">{formatDate(r.createdAt)} {formatTime(r.createdAt)}</span>
          </div>
          <p className="font-body text-body-md text-light-on-surface whitespace-pre-wrap break-words">{r.text}</p>
        </div>
      ))}
    </div>
  );
}

function DetailPanel({ call, onUpdated }) {
  if (!call) {
    return (
      <div className="lg:col-span-7 hidden lg:flex flex-col items-center justify-center gap-gutter-sm py-16 rounded-md border border-dashed border-light-outline-variant text-light-on-surface-variant">
        <Icon name="forum" className="!text-[36px]" />
        <p className="font-body text-body-md">בחרו קריאה מהרשימה כדי לצפות ולהשיב</p>
      </div>
    );
  }
  return (
    <div className="lg:col-span-7 hidden lg:flex rounded-md bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden flex-col lg:sticky lg:top-4">
      <div className="p-gutter-xl border-b border-light-outline-variant bg-light-surface-container-low/50 flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <span className="font-mono text-title-md text-light-primary tabular-nums" dir="ltr">#{call.id}</span>
            <StatusBadge call={call} size="md" />
          </div>
          <span className="font-mono text-label-md text-light-on-surface-variant tabular-nums" dir="ltr">{formatDate(call.createdAt)} • {formatTime(call.createdAt)}</span>
        </div>
        <h2 className="font-headline text-headline-md text-light-on-surface break-words">{call.subject}</h2>
        <div className="flex flex-wrap items-center gap-gutter-lg text-light-on-surface-variant">
          <span className="flex items-center gap-gutter-xs">
            <Icon name="person" className="text-light-primary" />
            <span className="font-label text-label-lg text-light-on-surface">{call.tenantName} • דירה <span className="tabular-nums">{call.apartmentNumber}</span></span>
          </span>
          {hasPhone(call.tenantPhone) && (
            <a href={`tel:${call.tenantPhone}`} className="flex items-center gap-gutter-xs hover:text-light-primary">
              <Icon name="call" />
              <span className="font-mono text-mono-md tabular-nums" dir="ltr">{call.tenantPhone}</span>
            </a>
          )}
          <span className="flex items-center gap-gutter-xs">
            <Icon name="category" />
            <span className="font-label text-label-md">{call.category}</span>
          </span>
        </div>
      </div>
      <div className="p-gutter-xl border-b border-light-outline-variant max-h-[45vh] overflow-y-auto">
        <Thread call={call} />
      </div>
      <div className="p-gutter-xl bg-light-surface-container-lowest">
        <ReplyForm call={call} onUpdated={onUpdated} />
      </div>
    </div>
  );
}

function CallCard({ call, selected, onSelect, onUpdated }) {
  return (
    <article className={`rounded-md bg-light-surface-container-lowest transition-colors duration-state-change ${selected ? 'border-2 border-light-primary' : 'border border-light-outline-variant hover:border-light-primary/60'}`}>
      <button type="button" onClick={onSelect} aria-pressed={selected} className="w-full text-right p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-xs">
        <div className="flex items-center justify-between gap-gutter-xs w-full">
          <div className="flex items-center gap-gutter-xs min-w-0">
            <span className={`font-mono text-label-sm tabular-nums ${selected ? 'text-light-primary' : 'text-light-on-surface-variant'}`} dir="ltr">#{call.id}</span>
            <StatusBadge call={call} />
          </div>
          <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">{formatDate(call.createdAt)}</span>
        </div>
        <h2 className="font-headline text-title-md text-light-on-surface break-words">{call.subject}</h2>
        <div className="flex items-center justify-between gap-gutter-sm w-full pt-gutter-xs">
          <span className="font-body text-body-md text-light-on-surface-variant min-w-0 truncate">דירה <span className="tabular-nums">{call.apartmentNumber}</span> • {call.tenantName}</span>
          <span className="hidden lg:inline px-gutter-sm py-0.5 rounded bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm shrink-0">{call.category}</span>
          {!selected && isOpenStatus(call.status) && <span className="lg:hidden font-label text-label-md text-light-primary shrink-0">השב לדייר</span>}
          {!isOpenStatus(call.status) && <span className="lg:hidden font-label text-label-sm text-light-on-surface-variant shrink-0">{call.category}</span>}
        </div>
      </button>

      {/* Mobile: inline thread + reply drawer */}
      {selected && (
        <div className="lg:hidden px-gutter-md pb-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-gutter-xs text-light-on-surface-variant">
            <span className="font-label text-label-sm">{call.category}</span>
            {hasPhone(call.tenantPhone) && (
              <a href={`tel:${call.tenantPhone}`} className="inline-flex items-center gap-gutter-xs font-mono text-label-md text-light-primary tabular-nums" dir="ltr">
                <Icon name="call" className="!text-[16px]" />{call.tenantPhone}
              </a>
            )}
          </div>
          <Thread call={call} compact />
          <div className="pt-gutter-xs border-t border-light-outline-variant">
            <ReplyForm call={call} onUpdated={onUpdated} compact />
          </div>
        </div>
      )}
    </article>
  );
}

export default function ServiceCalls() {
  const [buildingId, setBuildingId] = useState(currentBuildingId);
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Opened from the notification bell ("קריאות שירות חדשות") -> start on the open calls
  const location = useLocation();
  const [filter, setFilter] = useState(() => (location.state?.filter === 'open' ? 'open' : 'all'));
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const load = useCallback(async () => {
    if (!buildingId) { setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      setCalls(await getBuildingServiceCalls(buildingId) || []);
    } catch (err) {
      setError(err.message === 'Authentication required' ? 'יש להתחבר מחדש.' : err.message);
    } finally {
      setLoading(false);
    }
  }, [buildingId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onChange = () => setBuildingId(currentBuildingId());
    window.addEventListener('buildingChanged', onChange);
    window.addEventListener('userDataChanged', onChange);
    return () => {
      window.removeEventListener('buildingChanged', onChange);
      window.removeEventListener('userDataChanged', onChange);
    };
  }, []);

  const kpis = useMemo(() => {
    const now = new Date();
    return {
      open: calls.filter(c => c.status === 'Open').length,
      progress: calls.filter(c => c.status === 'InProgress').length,
      closedThisMonth: calls.filter(c => {
        if (isOpenStatus(c.status)) return false;
        const d = toDate(c.closedAt || c.updatedAt);
        return d && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }).length,
    };
  }, [calls]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map(f => [f.id, calls.filter(c => f.match(c.status)).length])), [calls]);

  const categoryOptions = useMemo(() => {
    const set = new Set([...SERVICE_CALL_CATEGORIES, ...calls.map(c => c.category).filter(Boolean)]);
    return [{ value: 'all', label: 'כל הקטגוריות' }, ...[...set].map(c => ({ value: c, label: c }))];
  }, [calls]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const f = FILTERS.find(x => x.id === filter) || FILTERS[0];
    return calls
      .filter(c => f.match(c.status))
      .filter(c => category === 'all' || c.category === category)
      .filter(c => !q || [c.subject, c.description, c.tenantName, c.apartmentNumber, c.category, String(c.id)]
        .some(v => String(v || '').toLowerCase().includes(q)));
  }, [calls, filter, category, search]);

  // Desktop detail panel follows the selection; default to the first visible call.
  const selected = visible.find(c => c.id === selectedId) || null;
  const detailCall = selected || visible[0] || null;

  const kpiSkeleton = <span className={`${skeletonBar} inline-block align-middle h-8 w-12 rounded-sm`} aria-hidden="true" />;

  const updateCall = (updated) => setCalls(prev => prev.map(c => c.id === updated.id ? updated : c));

  const pill = (active) => `px-gutter-md py-gutter-xs rounded-full font-label text-label-md shrink-0 transition-colors duration-state-change ${active ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container'}`;

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">קריאות שירות מדיירים</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">צפייה בכל פניות הדיירים ומענה ישיר המתעדכן בפורטל הדייר</p>
        </div>
        <button type="button" onClick={load} disabled={loading} aria-busy={loading || undefined} className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low disabled:cursor-wait">
          {loading ? <Spinner size="sm" decorative /> : <Icon name="refresh" />}
          {loading ? 'מרענן...' : 'רענון'}
        </button>
      </div>

      {/* KPIs (values shimmer while the calls load) */}
      <section aria-label="סיכום קריאות שירות" aria-busy={loading || undefined} className="grid grid-cols-2 md:grid-cols-3 gap-gutter-sm lg:gap-gutter-lg items-stretch">
        <Kpi label="קריאות פתוחות" value={loading ? kpiSkeleton : kpis.open} icon="inbox" tone="error" />
        <Kpi label="בטיפול ספק / ועד" value={loading ? kpiSkeleton : kpis.progress} icon="engineering" tone="tertiary" />
        <div className="hidden md:block"><Kpi label="טופלו החודש" value={loading ? kpiSkeleton : kpis.closedThisMonth} icon="task_alt" tone="primary" /></div>
      </section>

      {/* Filters & search */}
      <section className="lg:p-gutter-md lg:rounded-md lg:bg-light-surface-container-lowest lg:border lg:border-light-outline-variant flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-xs overflow-x-auto pb-1 lg:pb-0" role="group" aria-label="סינון לפי סטטוס">
          {FILTERS.map(f => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={pill(filter === f.id)}>
              {f.label} (<span className="tabular-nums">{counts[f.id]}</span>)
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-sm lg:flex-1 lg:max-w-xl">
          <div className="relative flex-1">
            <Icon name="search" className="absolute right-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none" />
            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="חיפוש לפי דירה, דייר או נושא..." aria-label="חיפוש קריאות"
              className="w-full pr-10 pl-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant/70 focus:shadow-none focus:border-light-primary" />
          </div>
          <div className="sm:w-48">
            <SearchableSelect size="sm" aria-label="סינון לפי קטגוריה" value={category} onValueChange={setCategory} options={categoryOptions} />
          </div>
        </div>
      </section>

      {error ? (
        <div role="alert" className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md rounded-md border border-light-error/30 bg-light-error-container text-light-on-error-container">
          <span className="inline-flex items-center gap-gutter-sm"><Icon name="error" />{error}</span>
          <button type="button" onClick={load} className="font-label underline">נסו שוב</button>
        </div>
      ) : loading ? (
        <SkeletonLoader label="טוען קריאות שירות..." rows={5} />
      ) : !buildingId ? (
        <p className="font-body text-body-md text-light-on-surface-variant">לא נבחר בניין.</p>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-gutter-sm py-12 text-center text-light-on-surface-variant rounded-md border border-dashed border-light-outline-variant">
          <Icon name="inbox" className="!text-[36px]" />
          <p className="font-body text-body-md">{calls.length === 0 ? 'עוד לא נפתחו קריאות שירות בבניין.' : 'אין קריאות שמתאימות לסינון.'}</p>
          {calls.length === 0 && <p className="font-label text-label-md">דיירים פותחים קריאות מפורטל הדיירים, אחרי כניסה עם הנייד ותעודת הזהות.</p>}
        </div>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
          <div className="lg:col-span-5 flex flex-col gap-gutter-sm">
            {visible.map(c => (
              <CallCard
                key={c.id}
                call={c}
                selected={detailCall?.id === c.id && (selectedId !== null || window.matchMedia?.('(min-width: 1024px)').matches)}
                onSelect={() => setSelectedId(prev => (prev === c.id && !window.matchMedia?.('(min-width: 1024px)').matches ? null : c.id))}
                onUpdated={updateCall}
              />
            ))}
          </div>
          <DetailPanel call={detailCall} onUpdated={updateCall} />
        </section>
      )}
    </div>
  );
}
