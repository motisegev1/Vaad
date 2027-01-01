import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import BrandIcon from '../../components/ui/BrandIcon';
import Spinner from '../../components/ui/Spinner';
import SkeletonLoader, { skeletonBar } from '../../components/ui/SkeletonLoader';
import TenantMeetings from './TenantMeetings';
import InstallBanner from '../../pwa/InstallBanner';
import { HEBREW_MONTHS } from '../../components/ui/DatePicker';
import { tenantSession } from '../../utils/tenantSession';
import useIdleLogout, { TENANT_KEYS, broadcastLogout } from '../../hooks/useIdleLogout';
import IdleLogoutDialog from '../../components/IdleLogoutDialog';
import { createTenantServiceCall, getTenantServiceCalls, getTenantSummary } from '../../Fetch/fetchTenant';
import {
  SERVICE_CALL_CATEGORIES, SERVICE_CALL_STATUS, URGENCY, formatDate, formatIls, isOpenStatus,
} from './serviceCallLabels';

// Tenant portal (designs vaad_10 desktop / vaad_11 mobile).
// Everything shown here comes from tenant-scoped endpoints (api/tenant/*).

const Icon = ({ name, className = '', filled = false }) => (
  <span
    className={`material-symbols-outlined text-[18px] ${className}`}
    style={filled ? { fontVariationSettings: "'FILL' 1" } : undefined}
    aria-hidden="true"
  >
    {name}
  </span>
);

const Money = ({ value, className = '' }) => (
  <span className={`tabular-nums ${className}`} dir="ltr">{formatIls(value)}</span>
);

const monthName = (m) => HEBREW_MONTHS[m - 1] || String(m);

const StatusBadge = ({ status }) => {
  const s = SERVICE_CALL_STATUS[status] || SERVICE_CALL_STATUS.Open;
  return <span className={`px-2.5 py-0.5 rounded-full font-label text-label-sm shrink-0 ${s.className}`}>{s.label}</span>;
};

function KpiCard({ title, icon, iconClass, children, footer }) {
  return (
    <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4 lg:p-5 flex flex-col gap-2 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-lg text-light-on-surface-variant">{title}</span>
        <span className={`w-9 h-9 rounded-md inline-flex items-center justify-center shrink-0 ${iconClass}`}>
          <Icon name={icon} className="!text-[20px]" />
        </span>
      </div>
      {children}
      {footer && <p className="text-body-md text-light-on-surface-variant">{footer}</p>}
    </div>
  );
}

function MonthCell({ m }) {
  const base = 'p-3 rounded-md border flex flex-col gap-2 min-w-0';
  if (m.status === 'paid') {
    return (
      <div className={`${base} bg-light-surface-container-low/60 border-light-outline-variant`}>
        <div className="flex items-center justify-between">
          <span className="font-label text-label-lg">{monthName(m.month)}</span>
          <Icon name="check_circle" filled className="text-light-positive" />
        </div>
        <Money value={m.amount} className="font-headline text-title-md" />
        <div className="flex items-center justify-between gap-1">
          <span className="font-label text-label-sm text-light-positive">שולם</span>
          <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">{formatDate(m.paidDate, false)}</span>
        </div>
      </div>
    );
  }
  if (m.status === 'missing') {
    return (
      <div className={`${base} bg-light-error-container/40 border-light-error/30`}>
        <div className="flex items-center justify-between">
          <span className="font-label text-label-lg">{monthName(m.month)}</span>
          <Icon name="error" className="text-light-error" />
        </div>
        <Money value={m.amount} className="font-headline text-title-md text-light-error" />
        <div className="flex items-center justify-between gap-1">
          <span className="font-label text-label-sm text-light-error">חסר</span>
          <span className="text-label-sm text-light-on-surface-variant">ממתין לתשלום</span>
        </div>
      </div>
    );
  }
  const future = m.status === 'future';
  return (
    <div className={`${base} bg-light-surface-container-lowest border-dashed border-light-outline-variant text-light-on-surface-variant`}>
      <div className="flex items-center justify-between">
        <span className="font-label text-label-lg">{monthName(m.month)}</span>
        <Icon name={future ? 'schedule' : 'remove'} />
      </div>
      {future ? <Money value={m.amount} className="font-headline text-title-md" /> : <span className="font-headline text-title-md">—</span>}
      <span className="text-label-sm">{future ? 'עתידי' : 'לפני תחילת הגבייה'}</span>
    </div>
  );
}

function CallCard({ call }) {
  const open = isOpenStatus(call.status);
  const lastVaadReply = [...(call.replies || [])].reverse().find(r => r.isFromVaad);
  const [expanded, setExpanded] = useState(false);
  return (
    <article className={`p-4 rounded-md border flex flex-col gap-2 ${open ? 'bg-light-surface-container-low/60 border-light-primary/30' : 'bg-light-surface-container-lowest border-light-outline-variant'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-label-md text-light-on-surface-variant tabular-nums" dir="ltr">#{call.id}</span>
            <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">{call.category}</span>
          </div>
          <h3 className="font-headline text-title-md break-words">{call.subject}</h3>
        </div>
        <StatusBadge status={call.status} />
      </div>

      {lastVaadReply ? (
        <p className="text-body-md text-light-on-surface">
          <span className="font-label text-light-primary">עדכון ועד: </span>
          {lastVaadReply.text}
        </p>
      ) : (
        <p className="text-body-md text-light-on-surface-variant line-clamp-2">{call.description}</p>
      )}

      {expanded && (
        <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant/60">
          <div>
            <p className="font-label text-label-md text-light-on-surface-variant">הפנייה שלך</p>
            <p className="text-body-md whitespace-pre-wrap break-words">{call.description}</p>
          </div>
          {(call.replies || []).map((r, i) => (
            <div key={i} className={`rounded p-2.5 ${r.isFromVaad ? 'bg-light-surface-container' : 'bg-light-surface-container-low'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md">{r.isFromVaad ? 'ועד הבית' : 'אני'}</span>
                <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">{formatDate(r.createdAt)}</span>
              </div>
              <p className="mt-1 text-body-md whitespace-pre-wrap break-words">{r.text}</p>
            </div>
          ))}
          {(call.replies || []).length === 0 && <p className="text-body-md text-light-on-surface-variant">הוועד עוד לא הגיב לקריאה.</p>}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-light-outline-variant/60">
        <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">{formatDate(call.createdAt)}</span>
        <div className="flex items-center gap-3">
          {call.urgency === 'High' && <span className="font-label text-label-sm text-light-error">{URGENCY.High.label}</span>}
          <button type="button" onClick={() => setExpanded(v => !v)} aria-expanded={expanded} className="inline-flex items-center gap-0.5 font-label text-label-md text-light-primary hover:underline">
            {expanded ? 'הסתר פרטים' : `פרטים${call.replies?.length ? ` ותגובות (${call.replies.length})` : ''}`}
            <Icon name={expanded ? 'expand_less' : 'expand_more'} className="!text-[16px]" />
          </button>
        </div>
      </div>
    </article>
  );
}

const EMPTY_CALL = { category: 'כללי', subject: '', description: '', urgency: 'Normal' };

function NewCallForm({ tenantLabel, onCreated }) {
  const [form, setForm] = useState(EMPTY_CALL);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  const set = (name, value) => {
    setForm(prev => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: '' }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (form.subject.trim().length < 3) errs.subject = 'נא לכתוב נושא (לפחות 3 תווים)';
    if (form.description.trim().length < 5) errs.description = 'נא לפרט את התקלה או הבקשה (לפחות 5 תווים)';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSubmitting(true);
    setServerError('');
    try {
      const created = await createTenantServiceCall({
        category: form.category,
        subject: form.subject.trim(),
        description: form.description.trim(),
        urgency: form.urgency,
      });
      setForm(EMPTY_CALL);
      onCreated(created);
    } catch (err) {
      if (err.message !== 'UNAUTHORIZED') {
        setServerError(err.message === 'NETWORK_ERROR' ? 'אין חיבור לשרת. נסו שוב.' : err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls = (bad) => `w-full px-3 py-2.5 rounded border bg-light-surface-container-lowest text-body-md focus:shadow-none focus:border-light-primary focus-visible:ring-2 focus-visible:ring-light-primary/30 ${bad ? 'border-light-error' : 'border-light-outline-variant'}`;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div className="flex items-center gap-2 px-3 py-2 rounded bg-light-surface-container text-body-md">
        <Icon name="person" className="text-light-primary" />
        <span>הפנייה תיפתח על שם <strong className="font-label">{tenantLabel}</strong></span>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="call-category" className="font-label text-label-lg">קטגוריית הפנייה</label>
        <SearchableSelect id="call-category" value={form.category} onValueChange={v => set('category', v)} options={SERVICE_CALL_CATEGORIES.map(c => ({ value: c, label: c }))} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="font-label text-label-lg" id="call-urgency-label">דחיפות</span>
        <div role="radiogroup" aria-labelledby="call-urgency-label" className="grid grid-cols-2 gap-1 p-1 rounded-md bg-light-surface-container border border-light-outline-variant">
          {['Normal', 'High'].map(u => (
            <button key={u} type="button" role="radio" aria-checked={form.urgency === u} onClick={() => set('urgency', u)}
              className={`py-1.5 rounded font-label text-label-lg ${form.urgency === u ? (u === 'High' ? 'bg-light-error text-white' : 'bg-light-primary text-light-on-primary') : 'text-light-on-surface-variant'}`}>
              {u === 'High' ? 'גבוהה' : 'רגילה'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="call-subject" className="font-label text-label-lg">נושא הקריאה</label>
        <input id="call-subject" type="text" maxLength={150} value={form.subject} onChange={e => set('subject', e.target.value)}
          required data-required-message="שדה חובה — יש למלא נושא לקריאה"
          placeholder="לדוגמה: נזילה בחניון" className={inputCls(!!errors.subject)} aria-invalid={!!errors.subject}
          aria-describedby={errors.subject ? 'call-subject-error' : undefined} />
        {errors.subject && <p id="call-subject-error" className="text-label-md text-light-error">{errors.subject}</p>}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="call-description" className="font-label text-label-lg">פירוט התקלה או הבקשה</label>
        <textarea id="call-description" rows={4} maxLength={2000} value={form.description} onChange={e => set('description', e.target.value)}
          required data-required-message="שדה חובה — יש לפרט את התקלה או הבקשה"
          placeholder="תארו את המיקום המדויק ופרטים שיעזרו לוועד לטפל בפנייה..." className={`${inputCls(!!errors.description)} resize-y`}
          aria-invalid={!!errors.description} aria-describedby={errors.description ? 'call-description-error' : undefined} />
        <div className="flex items-center justify-between">
          {errors.description ? <p id="call-description-error" className="text-label-md text-light-error">{errors.description}</p> : <span />}
          <span className="text-label-sm text-light-on-surface-variant tabular-nums">{form.description.length}/2000</span>
        </div>
      </div>

      {serverError && (
        <div role="alert" className="flex items-start gap-2 px-3 py-2.5 rounded border border-light-error/30 bg-light-error-container text-light-on-error-container text-body-md">
          <Icon name="error" className="mt-0.5" />
          {serverError}
        </div>
      )}

      <button type="submit" disabled={submitting} aria-busy={submitting || undefined} className="w-full py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 hover:bg-light-primary-container disabled:opacity-70 [&[aria-busy=true]:disabled]:cursor-wait [&[aria-busy=true]:disabled]:opacity-90">
        {submitting ? <><Spinner size="sm" tone="onPrimary" decorative />שולח...</> : <><Icon name="send" />שליחת הקריאה לוועד</>}
      </button>
    </form>
  );
}

const NAV = [
  { path: '/tenant', label: 'תשלומים וקריאות', icon: 'receipt_long' },
  { path: '/tenant/meetings', label: 'אסיפות ועד', icon: 'groups' },
];
function PortalNav({ meetings, className }) {
  return (
    <nav aria-label="ניווט בפורטל" className={`items-center gap-1 ${className}`}>
      {NAV.map((n) => {
        const current = meetings === (n.path !== '/tenant');
        return (
          <Link key={n.path} to={n.path} aria-current={current ? 'page' : undefined}
            className={`min-h-[40px] px-3 rounded-full inline-flex flex-1 lg:flex-none items-center justify-center gap-1.5 whitespace-nowrap no-underline font-label text-label-lg ${current ? 'bg-light-primary-soft text-light-on-primary-soft' : 'text-light-on-surface-variant hover:bg-light-surface-container-low'}`}>
            <Icon name={n.icon} />{n.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default function TenantPortal() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const onMeetings = pathname.startsWith('/tenant/meetings');
  const [user] = useState(() => tenantSession.getUser());
  const active = tenantSession.isActive();
  // Opened while signed out (a link in an e-mail): the residents' login form. A meeting link also comes back here after it
  const [wasActive] = useState(active);
  // Personal links (e-mail) carry the resident's phone, to fill in the login form
  const linkPhone = (new URLSearchParams(search).get('phone') || '').replace(/\D/g, '');
  useEffect(() => { if (!wasActive && onMeetings) tenantSession.setReturnPath('/tenant/meetings'); }, [wasActive, onMeetings]);

  const [apartmentId, setApartmentId] = useState(() => user?.apartmentId || user?.apartments?.[0]?.apartmentId || null);
  const [year, setYear] = useState(null);
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState('');
  const [locked, setLocked] = useState(''); // the building's subscription is over (402): the message, shown instead of the portal
  const [loadingSummary, setLoadingSummary] = useState(true);

  const [calls, setCalls] = useState([]);
  const [callsError, setCallsError] = useState('');
  const [loadingCalls, setLoadingCalls] = useState(true);
  const [callsTab, setCallsTab] = useState('history'); // history | new
  const [callFilter, setCallFilter] = useState('all'); // all | open | closed
  const [mobileSection, setMobileSection] = useState('payments'); // payments | calls | new
  const [toast, setToast] = useState('');
  const callsRef = useRef(null);

  useEffect(() => {
    const onExpired = () => navigate('/', { replace: true });
    window.addEventListener('tenantSessionExpired', onExpired);
    return () => window.removeEventListener('tenantSessionExpired', onExpired);
  }, [navigate]);

  // Auto-logout after 10 minutes without activity (60-second warning), synced across the tenant's tabs.
  // The tenant token cannot be refreshed; "הישאר מחובר" only restarts the timer (the token itself lasts 12 hours).
  const endSession = useCallback((reason) => {
    tenantSession.clear();
    const message = {
      idle: 'נותקת מהמערכת עקב חוסר פעילות של יותר מ־10 דקות. יש להתחבר מחדש.',
      'other-tab-idle': 'נותקת מהמערכת עקב חוסר פעילות של יותר מ־10 דקות. יש להתחבר מחדש.',
      'other-tab': 'התנתקת מהמערכת בחלון אחר.',
    }[reason] || 'התנתקת מהמערכת.';
    navigate('/', { replace: true, state: { view: 'login', message } });
  }, [navigate]);
  const idle = useIdleLogout({ enabled: active, onLogout: endSession, ...TENANT_KEYS });

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    setSummaryError('');
    try {
      setSummary(await getTenantSummary({ apartmentId, year }));
      setLocked('');
    } catch (err) {
      if (err.status === 402) { setLocked(err.message); return; }
      if (err.message !== 'UNAUTHORIZED') setSummaryError(err.message === 'NETWORK_ERROR' ? 'אין חיבור לשרת.' : err.message);
    } finally {
      setLoadingSummary(false);
    }
  }, [apartmentId, year]);

  const loadCalls = useCallback(async () => {
    setLoadingCalls(true);
    setCallsError('');
    try {
      setCalls(await getTenantServiceCalls({ apartmentId }) || []);
    } catch (err) {
      if (err.status === 402) { setLocked(err.message); return; }
      if (err.message !== 'UNAUTHORIZED') setCallsError(err.message === 'NETWORK_ERROR' ? 'אין חיבור לשרת.' : err.message);
    } finally {
      setLoadingCalls(false);
    }
  }, [apartmentId]);

  useEffect(() => { if (active) loadSummary(); }, [active, loadSummary]);
  useEffect(() => { if (active) loadCalls(); }, [active, loadCalls]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // KPI value + footer placeholders (same shimmer as the shared SkeletonLoader)
  const kpiSkeleton = (
    <div className="flex flex-col gap-2" aria-hidden="true">
      <div className={`${skeletonBar} h-9 w-32 rounded-sm`} />
      <div className={`${skeletonBar} h-3 w-40 rounded-sm`} />
    </div>
  );

  const counts = useMemo(() => ({
    all: calls.length,
    open: calls.filter(c => isOpenStatus(c.status)).length,
    closed: calls.filter(c => !isOpenStatus(c.status)).length,
  }), [calls]);

  const visibleCalls = useMemo(() => calls.filter(c =>
    callFilter === 'all' ? true : callFilter === 'open' ? isOpenStatus(c.status) : !isOpenStatus(c.status)
  ), [calls, callFilter]);

  if (!active) {
    return <Navigate to="/" replace state={!wasActive ? { view: 'login', tenantLogin: { phone: /^05\d{8}$/.test(linkPhone) ? linkPhone : '' } } : undefined} />;
  }
  if (search) return <Navigate to={pathname} replace />; // signed in: no need for the phone in the address

  const apartments = user?.apartments || [];
  const apt = summary?.apartment || apartments.find(a => a.apartmentId === apartmentId);
  const tenantName = summary?.fullName || user?.fullName || '';
  const aptNumber = apt?.number ?? apt?.apartmentNumber ?? '';
  const tenantLabel = `${tenantName}${aptNumber ? ` (דירה ${aptNumber})` : ''}`;

  const logout = () => {
    broadcastLogout('manual', TENANT_KEYS.logoutKey); // the tenant's other tabs log out too
    tenantSession.clear();
    navigate('/', { replace: true });
  };


  const openNewCall = () => {
    if (onMeetings) navigate('/tenant');
    setCallsTab('new');
    setMobileSection('new');
    setTimeout(() => callsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const onCreated = (created) => {
    setCalls(prev => [created, ...prev]);
    setCallsTab('history');
    setCallFilter('all');
    setMobileSection('calls');
    setToast(`הקריאה נפתחה בהצלחה (#${created.id})`);
    setSummary(prev => prev ? { ...prev, serviceCalls: { open: (prev.serviceCalls?.open || 0) + 1, total: (prev.serviceCalls?.total || 0) + 1 } } : prev);
  };

  const selectMobileSection = (s) => {
    setMobileSection(s);
    if (s === 'new') setCallsTab('new');
    if (s === 'calls') setCallsTab('history');
  };

  const months = summary?.months || [];
  const paidCount = months.filter(m => m.status === 'paid').length;
  const missingInYear = months.filter(m => m.status === 'missing');
  const missingInYearTotal = missingInYear.reduce((s, m) => s + (Number(m.amount) || 0), 0);
  const balance = summary?.balance;
  const missingList = (balance?.months || []).map(m => `${monthName(m.month)} ${m.year}`);
  const showPayments = mobileSection === 'payments';
  const showCalls = mobileSection !== 'payments';

  const tabBtn = (activeTab) => `py-2 px-2 rounded font-label text-label-lg inline-flex items-center justify-center gap-1.5 transition-colors duration-150 ${activeTab ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface-variant hover:text-light-on-surface'}`;
  const pill = (activeFilter) => `px-3 py-1 rounded-full font-label text-label-md border ${activeFilter ? 'bg-light-primary text-light-on-primary border-light-primary' : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant hover:text-light-on-surface'}`;

  if (locked) {
    return (
      <div className="tw min-h-screen bg-light-surface text-light-on-surface font-body flex items-center justify-center p-4" dir="rtl">
        {idle.warning && (
          <IdleLogoutDialog secondsLeft={idle.secondsLeft} totalSeconds={idle.totalSeconds} onStay={idle.stay} onLogout={idle.logoutNow} />
        )}
        <main role="alert" className="w-full max-w-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 flex flex-col items-center gap-4 text-center">
          <span className="w-14 h-14 rounded-full inline-flex items-center justify-center bg-light-error-container text-light-error">
            <Icon name="lock" className="!text-[28px]" />
          </span>
          <h1 className="font-headline text-headline-md">תוקף המנוי של הבניין פג</h1>
          <p className="text-body-lg text-light-on-surface-variant">{locked}</p>
          {apartments.length > 1 && (
            <div className="w-full text-right">
              <SearchableSelect value={String(apartmentId)} onValueChange={(v) => setApartmentId(Number(v))} aria-label="בחירת דירה"
                options={apartments.map(a => ({ value: String(a.apartmentId), label: `${a.buildingName} • דירה ${a.apartmentNumber}` }))} />
            </div>
          )}
          <div className="w-full flex flex-col sm:flex-row gap-2">
            <button type="button" onClick={loadSummary} disabled={loadingSummary} className="flex-1 min-h-[44px] px-4 rounded bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-60">
              {loadingSummary ? 'בודק...' : 'בדיקה אם הגישה נפתחה'}
            </button>
            <button type="button" onClick={logout} className="flex-1 min-h-[44px] px-4 rounded border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low">
              התנתק
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="tw min-h-screen bg-light-surface text-light-on-surface font-body" dir="rtl">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-4 lg:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <BrandIcon size={36} />
              <span className="flex flex-col leading-tight">
                <span className="font-headline text-title-md">וועד AI</span>
                <span className="text-label-sm text-light-on-surface-variant">פורטל דייר אישי</span>
              </span>
            </div>
            <span className="hidden md:block h-6 w-px bg-light-outline-variant" />
            {apartments.length > 1 ? (
              <div className="hidden md:block w-72">
                <SearchableSelect size="sm" aria-label="בחירת דירה" value={String(apartmentId)} onValueChange={v => { setApartmentId(Number(v)); setYear(null); }}
                  options={apartments.map(a => ({ value: String(a.apartmentId), label: `${a.buildingName} • דירה ${a.apartmentNumber}` }))} />
              </div>
            ) : apt ? (
              <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-md truncate">
                <Icon name="location_on" className="!text-[16px] text-light-primary" />
                <span className="truncate">{apt.buildingName} • דירה {aptNumber}</span>
              </span>
            ) : null}
          </div>
          <PortalNav meetings={onMeetings} className="hidden lg:flex" />
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={openNewCall} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container">
              <Icon name="add_circle" />
              פתיחת קריאת שירות
            </button>
            <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low">
              <Icon name="logout" />
              יציאה
            </button>
          </div>
        </div>
        <PortalNav meetings={onMeetings} className="flex lg:hidden px-4 pb-2" />
      </header>

      <main className="max-w-7xl mx-auto px-4 lg:px-6 py-6 lg:py-8 flex flex-col gap-6 pb-24 sm:pb-8">
        {/* Mobile only: "add Vaad AI to the home screen" */}
        <InstallBanner />

        {/* Welcome */}
        {!onMeetings && <section className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
          <div>
            <h1 className="font-headline text-headline-md lg:text-headline-lg">שלום{tenantName ? `, ${tenantName}` : ''}</h1>
            <p className="mt-1 text-body-md text-light-on-surface-variant max-w-2xl">
              כאן אפשר לעקוב אחרי תשלומי הוועד החודשיים ולפתוח קריאות שירות מול ועד הבניין.
            </p>
            {apt && <p className="md:hidden mt-1 text-body-md text-light-on-surface-variant">{apt.buildingName} • דירה <span className="tabular-nums">{aptNumber}</span></p>}
          </div>
          {summary && (
            <div className="w-fit inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant">
              <span className="text-body-md text-light-on-surface-variant">תעריף ועד חודשי:</span>
              <Money value={summary.vaadMonthly} className="font-headline text-title-md" />
            </div>
          )}
        </section>}

        {apartments.length > 1 && (
          <div className="md:hidden">
            <SearchableSelect aria-label="בחירת דירה" value={String(apartmentId)} onValueChange={v => { setApartmentId(Number(v)); setYear(null); }}
              options={apartments.map(a => ({ value: String(a.apartmentId), label: `${a.buildingName} • דירה ${a.apartmentNumber}` }))} />
          </div>
        )}

        {onMeetings && <TenantMeetings key={apartmentId} apartmentId={apartmentId} address={apt?.buildingName} />}

        {!onMeetings && <>
        {summaryError && (
          <div role="alert" className="flex items-center justify-between gap-3 px-4 py-3 rounded border border-light-error/30 bg-light-error-container text-light-on-error-container">
            <span className="inline-flex items-center gap-2"><Icon name="error" />{summaryError}</span>
            <button type="button" onClick={loadSummary} className="font-label text-label-lg underline">נסו שוב</button>
          </div>
        )}

        {/* KPIs */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:gap-4" aria-busy={loadingSummary || loadingCalls || undefined}>
          <KpiCard title="יתרה לתשלום" icon="pending_actions" iconClass={balance?.amount > 0 ? 'bg-light-error-container text-light-error' : 'bg-light-positive-soft text-light-on-positive-soft'}
            footer={loadingSummary ? '' : missingList.length ? (missingList.length > 4 ? `${missingList.slice(0, 3).join(', ')} ועוד ${missingList.length - 3}` : missingList.join(', ')) : 'אין חודשים פתוחים'}>
            {loadingSummary ? kpiSkeleton : (
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Money value={balance?.amount} className={`font-display text-headline-lg ${balance?.amount > 0 ? 'text-light-error' : 'text-light-positive'}`} />
                {balance?.months?.length > 0 && <span className="px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">{balance.months.length} חודשים חסרים</span>}
              </div>
            )}
          </KpiCard>

          <KpiCard title={`שולם השנה (${summary?.paidThisYear?.year ?? new Date().getFullYear()})`} icon="task_alt" iconClass="bg-light-positive-soft text-light-on-positive-soft"
            footer={loadingSummary ? '' : summary?.paidThisYear?.lastPaymentDate ? `תשלום אחרון התקבל ב-${formatDate(summary.paidThisYear.lastPaymentDate, false)}` : 'טרם התקבלו תשלומים'}>
            {loadingSummary ? kpiSkeleton : (
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Money value={summary?.paidThisYear?.amount} className="font-display text-headline-lg" />
                <span className="px-2.5 py-0.5 rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-sm tabular-nums">
                  {summary?.paidThisYear?.monthsPaid ?? 0} / {summary?.paidThisYear?.monthsDue ?? 0} חודשים
                </span>
              </div>
            )}
          </KpiCard>

          <KpiCard title="קריאות שירות פעילות" icon="support_agent" iconClass="bg-light-primary-soft text-light-on-primary-soft"
            footer={loadingCalls ? '' : `סה״כ ${counts.all} קריאות בהיסטוריה`}>
            {loadingCalls ? kpiSkeleton : (
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-headline-lg tabular-nums">{counts.open}</span>
                {counts.open > 0 && <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] font-label text-label-sm">בטיפול הוועד</span>}
              </div>
            )}
          </KpiCard>
        </section>

        {/* Mobile section switcher */}
        <div role="tablist" aria-label="אזורי הפורטל" className="lg:hidden grid grid-cols-3 gap-1 p-1 rounded-md bg-light-surface-container border border-light-outline-variant">
          <button type="button" role="tab" aria-selected={mobileSection === 'payments'} onClick={() => selectMobileSection('payments')} className={tabBtn(mobileSection === 'payments')}>
            <Icon name="calendar_month" />תשלומים
          </button>
          <button type="button" role="tab" aria-selected={mobileSection === 'calls'} onClick={() => selectMobileSection('calls')} className={tabBtn(mobileSection === 'calls')}>
            <Icon name="history" />קריאות
          </button>
          <button type="button" role="tab" aria-selected={mobileSection === 'new'} onClick={() => selectMobileSection('new')} className={tabBtn(mobileSection === 'new')}>
            <Icon name="add_circle" />קריאה חדשה
          </button>
        </div>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Months matrix */}
          <div className={`lg:col-span-7 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4 lg:p-5 flex-col gap-4 ${showPayments ? 'flex' : 'hidden'} lg:flex`}>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-headline text-title-lg">סטטוס תשלומים חודשי</h2>
                <p className="text-body-md text-light-on-surface-variant">חודשים ששולמו וחודשים שטרם הוסדרו</p>
              </div>
              {summary?.availableYears?.length > 1 && (
                <div className="flex items-center gap-1 p-1 rounded-md bg-light-surface-container border border-light-outline-variant w-fit" role="group" aria-label="בחירת שנה">
                  {summary.availableYears.slice(0, 4).map(y => (
                    <button key={y} type="button" aria-pressed={summary.year === y} onClick={() => setYear(y)}
                      className={`px-3 py-1 rounded font-label text-label-lg tabular-nums ${summary.year === y ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface-variant'}`}>
                      {y}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 text-label-md text-light-on-surface-variant">
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-light-primary" />שולם ({paidCount})</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-light-error" />חסר לתשלום ({missingInYear.length})</span>
            </div>

            {loadingSummary ? (
              <div role="status" aria-busy="true" aria-label="טוען נתוני תשלומים" className="flex flex-col gap-3">
                <div className="flex items-center gap-2.5 font-title text-label-lg text-light-on-surface">
                  <Spinner size="sm" decorative />
                  טוען נתוני תשלומים...
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {Array.from({ length: 12 }, (_, i) => <div key={i} className={`${skeletonBar} h-24 rounded-md`} aria-hidden="true" />)}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {months.map(m => <MonthCell key={m.month} m={m} />)}
              </div>
            )}

            {!loadingSummary && missingInYear.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 rounded-md bg-light-surface-container border border-light-outline-variant">
                <div className="flex items-start gap-2">
                  <Icon name="receipt_long" className="text-light-primary mt-0.5" />
                  <div>
                    <p className="font-label text-label-lg">סה״כ חסר לשנת {summary.year}: <Money value={missingInYearTotal} /></p>
                    <p className="text-body-md text-light-on-surface-variant">להסדרת התשלום פנו לוועד הבית. לאחר רישום התשלום הוא יופיע כאן.</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Service calls */}
          <div ref={callsRef} className={`lg:col-span-5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4 lg:p-5 flex-col gap-4 scroll-mt-20 ${showCalls ? 'flex' : 'hidden'} lg:flex`}>
            <div>
              <h2 className="font-headline text-title-lg">קריאות שירות ותקלות</h2>
              <p className="text-body-md text-light-on-surface-variant">פתיחת פנייה חדשה ומעקב אחר היסטוריית הקריאות</p>
            </div>

            <div role="tablist" aria-label="קריאות שירות" className="hidden lg:grid grid-cols-2 gap-1 p-1 rounded-md bg-light-surface-container border border-light-outline-variant">
              <button type="button" role="tab" aria-selected={callsTab === 'history'} onClick={() => setCallsTab('history')} className={tabBtn(callsTab === 'history')}>
                <Icon name="history" />היסטוריית קריאות ({counts.all})
              </button>
              <button type="button" role="tab" aria-selected={callsTab === 'new'} onClick={() => setCallsTab('new')} className={tabBtn(callsTab === 'new')}>
                <Icon name="add_circle" />פתיחת קריאה חדשה
              </button>
            </div>

            {toast && (
              <div role="status" className="flex items-center gap-2 px-3 py-2 rounded border border-light-positive/20 bg-light-positive-soft text-light-on-positive-soft text-body-md">
                <Icon name="check_circle" />{toast}
              </div>
            )}

            {callsTab === 'history' ? (
              <>
                <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="סינון לפי סטטוס">
                  <button type="button" aria-pressed={callFilter === 'all'} onClick={() => setCallFilter('all')} className={pill(callFilter === 'all')}>הכל ({counts.all})</button>
                  <button type="button" aria-pressed={callFilter === 'open'} onClick={() => setCallFilter('open')} className={pill(callFilter === 'open')}>פתוחות ({counts.open})</button>
                  <button type="button" aria-pressed={callFilter === 'closed'} onClick={() => setCallFilter('closed')} className={pill(callFilter === 'closed')}>טופלו ({counts.closed})</button>
                </div>

                {callsError ? (
                  <div role="alert" className="flex items-center justify-between gap-3 px-3 py-2.5 rounded border border-light-error/30 bg-light-error-container text-light-on-error-container">
                    <span>{callsError}</span>
                    <button type="button" onClick={loadCalls} className="font-label underline">נסו שוב</button>
                  </div>
                ) : loadingCalls ? (
                  <SkeletonLoader label="טוען קריאות שירות..." rows={3} bare />
                ) : visibleCalls.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-8 text-center text-light-on-surface-variant">
                    <Icon name="inbox" className="!text-[32px]" />
                    <p className="text-body-md">{calls.length === 0 ? 'עוד לא נפתחו קריאות שירות.' : 'אין קריאות בסינון הזה.'}</p>
                    {calls.length === 0 && (
                      <button type="button" onClick={() => { setCallsTab('new'); setMobileSection('new'); }} className="font-label text-label-lg text-light-primary hover:underline">פתיחת קריאה ראשונה</button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {visibleCalls.map(c => <CallCard key={c.id} call={c} />)}
                  </div>
                )}
              </>
            ) : (
              <NewCallForm tenantLabel={tenantLabel} onCreated={onCreated} />
            )}
          </div>
        </section>
        </>}
      </main>

      {idle.warning && (
        <IdleLogoutDialog secondsLeft={idle.secondsLeft} totalSeconds={idle.totalSeconds} onStay={idle.stay} onLogout={idle.logoutNow} />
      )}

      {/* Mobile quick action */}
      {!onMeetings && <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 p-3 bg-light-surface-container-lowest border-t border-light-outline-variant">
        <button type="button" onClick={openNewCall} className="w-full py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2">
          <Icon name="add_circle" />
          פתיחת קריאת שירות
        </button>
      </div>}
    </div>
  );
}
