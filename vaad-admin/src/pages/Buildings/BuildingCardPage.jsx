import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Icon, SkeletonLoader } from '../../components/ui/kit';
import {
  table, clickableRow, TableEmptyRow, usePagination, PaginationFooter, useLazyList, LazyListFooter,
  useColumnSearch, ColumnSearchButton,
} from '../../components/ui/TablePage';
import { confirmAction, toast } from '../../components/ui/feedback';
import StatusPill from '../../components/StatusPill';
import { FormError } from '../../components/Field';
import AdminPaymentDialog from '../../components/AdminPaymentDialog';
import BuildingPaymentDialog from '../../components/BuildingPaymentDialog';
import { BillingStatusPill } from '../../components/BillingMonths';
import SubscriptionMonthsPanel from '../../components/SubscriptionMonthsPanel';
import { getBillingOverview, getBuildingUsers, unblockBuilding } from '../../api';
import { formatDate, fmtNumber, ils, monthName } from '../../lib/format';
import { getSubscriptionPrice } from '../../lib/validation';
import {
  buildingFullName, buildingName, currentStatusMeta, currentStatusOf, isBlocked, paymentMethodLabel, paymentStatusMeta,
  subscriptionMeta,
} from '../../lib/billingStatus';
import BuildingDetailsForm from './BuildingDetailsForm';

const TABS = [
  { value: 'details', label: 'פרטים ומשתמשים', icon: 'apartment' },
  { value: 'billing', label: 'מנוי וחיוב', icon: 'credit_card' },
  { value: 'history', label: 'היסטוריית תשלומים', icon: 'history' },
];

const cardClass = 'rounded-xl border border-light-outline-variant bg-light-surface-container-lowest';

/* ---------- data ---------- */

// The building (details + subscription + billing state + payments) from the billing overview.
function useBuildingCard(id) {
  const [building, setBuilding] = useState(null);
  const [year, setYear] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const reload = useCallback(async () => {
    if (!/^\d+$/.test(String(id))) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await getBillingOverview({ buildingId: id });
      const row = res?.buildings?.[0] || null;
      setBuilding(row);
      setYear(res?.year ?? new Date().getFullYear());
      setNotFound(!row);
    } catch (err) {
      if (err.status === 404) setNotFound(true);
      else setError(err.message || 'טעינת כרטיס הבניין נכשלה');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setBuilding(null);
    setNotFound(false);
    reload();
  }, [reload]);

  return { building, setBuilding, year, loading, error, notFound, reload };
}

/* ---------- page ---------- */

export default function BuildingCardPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'details';
  const card = useBuildingCard(id);
  const { building } = card;
  const [payOpen, setPayOpen] = useState(false);
  const [monthsKey, setMonthsKey] = useState(0); // the months panel loads its own data: a new key reloads it

  const setTab = (value) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', value);
      return next;
    }, { replace: true });
  };

  return (
    // History tab (a table): on desktop the card takes the rest of the screen height - only the table body scrolls and
    // the pagination footer sits at the bottom. Other tabs and mobile: the page scrolls normally.
    <div className={`tw w-full min-w-0 overflow-x-hidden flex-1 flex flex-col gap-gutter-lg font-body text-light-on-surface ${tab === 'history' ? 'md:min-h-0' : ''}`} dir="rtl">
      {/* Header: back + building name + current status, one line */}
      <header className="flex items-center gap-gutter-sm min-w-0">
        <Link
          to="/buildings"
          aria-label="חזרה לניהול בניינים"
          title="חזרה לניהול בניינים"
          className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low"
        >
          <Icon name="arrow_forward" className="text-[20px]" />
        </Link>
        <div className="min-w-0 flex-1 flex flex-col">
          <h1 className="font-headline text-title-lg md:text-headline-md truncate">{building ? buildingName(building) : 'כרטיס בניין'}</h1>
          {building?.city && <span className="font-label text-label-md text-light-on-surface-variant truncate">{building.city}</span>}
        </div>
        {building && <span className="shrink-0"><BillingStatusPill building={building} /></span>}
      </header>

      {/* Tabs: one line, scrolls horizontally on mobile */}
      <div role="tablist" aria-label="כרטיס בניין" className="-mx-gutter-md px-gutter-md md:mx-0 md:px-0 flex items-center gap-gutter-xs flex-nowrap overflow-x-auto border-b border-light-outline-variant [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((t) => {
          const active = t.value === tab;
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.value)}
              className={`shrink-0 inline-flex items-center gap-gutter-xs h-11 px-gutter-md -mb-px border-b-2 font-label text-label-lg whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
                active ? 'border-light-primary text-light-primary' : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Icon name={t.icon} className="text-[18px]" />
              {t.label}
            </button>
          );
        })}
      </div>

      <FormError>{card.error}</FormError>

      {card.loading && !building ? (
        <SkeletonLoader label="טוען כרטיס בניין..." summary rows={4} />
      ) : card.notFound ? (
        <div className={`${cardClass} p-gutter-lg`}>
          <EmptyState icon="domain_disabled" text="הבניין לא נמצא">
            <Link to="/buildings" className="font-label text-label-lg text-light-primary hover:underline">חזרה לרשימת הבניינים</Link>
          </EmptyState>
        </div>
      ) : building ? (
        <div role="tabpanel" aria-label={TABS.find((t) => t.value === tab)?.label} className={tab === 'history' ? 'flex-1 md:min-h-0 flex flex-col' : undefined}>
          {tab === 'details' && <DetailsTab building={building} onSaved={(b) => card.setBuilding(b)} />}
          {tab === 'billing' && <BillingTab building={building} year={card.year} onPay={() => setPayOpen(true)} reload={card.reload} monthsKey={monthsKey} onUnblocked={() => setMonthsKey((k) => k + 1)} />}
          {tab === 'history' && <HistoryTab building={building} reload={card.reload} />}
        </div>
      ) : null}

      {payOpen && building && (
        <AdminPaymentDialog
          building={building}
          onClose={() => setPayOpen(false)}
          onSaved={() => { setPayOpen(false); setMonthsKey((k) => k + 1); card.reload(); }}
        />
      )}
    </div>
  );
}

/* ---------- tab 1: details + users ---------- */

const yes = (v) => v === 'כן';

function RoleBadges({ user }) {
  const roles = [
    yes(user.isManager) && <StatusPill key="m" tone="info">מנהל</StatusPill>,
    yes(user.isVaad) && <StatusPill key="v" tone="success">ועד</StatusPill>,
    yes(user.isTenant) && <StatusPill key="t" tone="neutral">דייר</StatusPill>,
  ].filter(Boolean);
  return roles.length ? <div className="flex flex-wrap gap-gutter-xs">{roles}</div> : <span className="text-light-on-surface-variant">-</span>;
}

function DetailsTab({ building, onSaved }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getBuildingUsers(building.buildingId)
      .then((rows) => { if (active) setUsers(Array.isArray(rows) ? rows : []); })
      .catch((err) => { if (active) setError(err.message || 'טעינת המשתמשים נכשלה'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [building.buildingId]);

  const sorted = useMemo(
    () => [...users].sort((a, b) => String(a.apartmentNumber ?? '').localeCompare(String(b.apartmentNumber ?? ''), 'he', { numeric: true })),
    [users]
  );
  const lazy = useLazyList(sorted, { resetKeys: [building.buildingId] });
  const dash = (v) => (v === null || v === undefined || v === '' ? '-' : v);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-gutter-lg items-start">
      <section aria-label="פרטי בניין" className={`${cardClass} p-gutter-lg flex flex-col gap-gutter-md`}>
        <h2 className="font-title text-title-lg">פרטי בניין</h2>
        <BuildingDetailsForm building={building} onSaved={onSaved} />
      </section>

      <section aria-label="משתמשי הבניין" className={`${cardClass} flex flex-col overflow-hidden`}>
        <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <h2 className="font-title text-title-lg">
            משתמשים{!loading && <span className="text-light-on-surface-variant tabular-nums"> ({fmtNumber(users.length)})</span>}
          </h2>
        </header>
        {loading ? (
          <SkeletonLoader label="טוען משתמשים..." rows={4} bare />
        ) : error ? (
          <div className="p-gutter-md"><FormError>{error}</FormError></div>
        ) : sorted.length === 0 ? (
          <EmptyState icon="group_off" text="אין משתמשים משויכים לבניין" />
        ) : (
          <ul className="flex flex-col divide-y divide-light-outline-variant max-h-[32rem] overflow-y-auto">
            {lazy.visibleItems.map((u) => (
              <li key={u.userID} className="flex flex-wrap items-center justify-between gap-gutter-sm px-gutter-lg py-gutter-sm">
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-lg truncate">{dash(u.fullName)}</span>
                  <span className="font-label text-label-sm text-light-on-surface-variant truncate">
                    {u.apartmentNumber != null ? `דירה ${u.apartmentNumber}` : 'ללא דירה'}
                    {u.phone ? <> · <span dir="ltr" className="tabular-nums">{u.phone}</span></> : null}
                    {u.email ? <> · <span dir="ltr">{u.email}</span></> : null}
                  </span>
                </div>
                <RoleBadges user={u} />
              </li>
            ))}
            <li><LazyListFooter {...lazy} /></li>
          </ul>
        )}
      </section>
    </div>
  );
}

/* ---------- tab 2: subscription + billing ---------- */

function blockReason(building) {
  const sub = building.subscription;
  if (!sub) return 'לא נמצא מנוי לבניין';
  if (sub.status === 'Suspended') return 'המנוי הושעה';
  if (sub.status === 'Trial') return 'תקופת הניסיון הסתיימה';
  return 'תוקף התשלום פג';
}

const validDate = (v) => v && new Date(v).getFullYear() > 2000;

function InfoItem({ label, children, dir }) {
  return (
    <div className="flex flex-col gap-[2px] min-w-0">
      <dt className="font-label text-label-md text-light-on-surface-variant">{label}</dt>
      <dd className="font-label text-label-lg text-light-on-surface tabular-nums break-words" dir={dir}>{children}</dd>
    </div>
  );
}

function BillingTab({ building, year, onPay, reload, monthsKey, onUnblocked }) {
  const [unblocking, setUnblocking] = useState(false);
  const sub = building.subscription;
  const status = currentStatusOf(building);
  const meta = currentStatusMeta(status);
  const plan = building.plan?.price ? { price: building.plan.price, plan: building.plan.name } : building.numApartments ? getSubscriptionPrice(building.numApartments) : null;
  const subMeta = subscriptionMeta(sub?.status);

  const unblock = async () => {
    const ok = await confirmAction({
      tone: 'primary',
      icon: 'lock_open',
      title: 'ביטול חסימה ידנית',
      message: 'המנוי יסומן כפעיל. אם אין תשלום בתוקף, הגישה לבניין תיפתח ל-30 יום.',
      confirmLabel: 'בטל חסימה',
      confirmIcon: 'lock_open',
    });
    if (!ok) return;
    setUnblocking(true);
    try {
      const res = await unblockBuilding(building.buildingId);
      toast.success('החסימה בוטלה', res?.nextPaymentDue ? `הבניין פעיל עד ${formatDate(res.nextPaymentDue)}` : undefined);
      onUnblocked();
      await reload();
    } catch (err) {
      toast.error('ביטול החסימה נכשל', err.message);
    } finally {
      setUnblocking(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {isBlocked(building) && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md p-gutter-md rounded-xl border border-light-error/30 bg-light-error-container text-light-on-error-container">
          <div className="flex items-start gap-gutter-sm min-w-0">
            <Icon name="lock" className="text-[22px]" />
            <div className="flex flex-col min-w-0">
              <span className="font-title text-title-md">הגישה לבניין חסומה</span>
              <span className="font-body text-body-md">{blockReason(building)}</span>
            </div>
          </div>
          <Button variant="outline" icon="lock_open" onClick={unblock} loading={unblocking} loadingText="מבטל חסימה..." className="w-full sm:w-auto shrink-0">
            בטל חסימה ידנית
          </Button>
        </div>
      )}

      <section aria-label="סטטוס מנוי נוכחי" className={`${cardClass} p-gutter-lg flex flex-col gap-gutter-lg`}>
        <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <div className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${
              meta.tone === 'error' ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-primary-soft text-light-on-primary-soft'
            }`}>
              <Icon name={meta.icon} className="text-[22px]" />
            </div>
            <div className="flex flex-col min-w-0">
              <h2 className="font-title text-title-lg">סטטוס מנוי נוכחי</h2>
              <span className="font-body text-body-md text-light-on-surface-variant truncate">{buildingFullName(building)}</span>
            </div>
          </div>
          <Button icon="add" onClick={onPay} className="w-full sm:w-auto">רישום תשלום</Button>
        </header>

        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          <InfoItem label="סטטוס החודש"><BillingStatusPill status={status} /></InfoItem>
          <InfoItem label="מסלול">
            {plan ? <>{plan.plan} · <span dir="ltr">₪{plan.price}</span></> : sub ? <span dir="ltr">{ils(sub.monthlyPrice)}</span> : '-'}
          </InfoItem>
          <InfoItem label="מצב מנוי">{sub ? <StatusPill tone={subMeta.tone} icon={subMeta.icon}>{subMeta.label}</StatusPill> : 'אין מנוי'}</InfoItem>
          <InfoItem label="תשלום הבא / תוקף עד">{formatDate(sub?.nextPaymentDue)}</InfoItem>
          <InfoItem label="סיום תקופת ניסיון">{sub && validDate(sub.trialEndDate) ? formatDate(sub.trialEndDate) : '-'}</InfoItem>
          <InfoItem label="תשלום אחרון">{formatDate(building.billing?.lastPaymentDate)}</InfoItem>
          <InfoItem label="שולם עד">{formatDate(building.billing?.paidThrough)}</InfoItem>
          <InfoItem label="התקבל החודש" dir="ltr">{ils(building.billing?.paidThisMonth, { empty: '₪0' })}</InfoItem>
        </dl>

        <SubscriptionMonthsPanel buildingId={building.buildingId} initialYear={year} refreshKey={monthsKey} onChanged={reload} />
      </section>
    </div>
  );
}

/* ---------- tab 3: payment history ---------- */

// Period a subscription payment covers, from the server (periodStart / periodEnd, end exclusive - the same spans
// as the billing status). End on the 1st: whole months ("אוגוסט 2026 – יולי 2027"); otherwise up to the exact date.
function paymentPeriod(p) {
  const start = p.periodStart ? new Date(p.periodStart) : null;
  const end = p.periodEnd ? new Date(p.periodEnd) : p.paidThrough ? new Date(p.paidThrough) : null;
  if (!end || Number.isNaN(end.getTime())) return '-';
  if (!start || Number.isNaN(start.getTime())) return `עד ${formatDate(end)}`;
  const label = (d) => `${monthName(d.getMonth() + 1)} ${d.getFullYear()}`;
  if (end.getDate() !== 1) return `${label(start)} – ${formatDate(end)}`;
  const last = new Date(end.getFullYear(), end.getMonth() - 1, 1);
  return last <= start ? label(start) : `${label(start)} – ${label(last)}`;
}

// Subscription payments (PaymentApps) + manual month payments (BuildingPayments) of the building, newest first.
function historyRows(building) {
  const subs = (building.payments || []).map((p) => ({
    key: `app-${p.paymentAppId}`,
    kind: 'subscription',
    date: p.paymentDate,
    amount: p.amount,
    method: paymentMethodLabel(p.paymentMethod),
    period: paymentPeriod(p),
    status: paymentStatusMeta(p.paymentStatus),
    completed: p.paymentStatus === 'Completed',
  }));
  const manual = (building.manualPayments || []).map((m) => ({
    key: `manual-${m.id}`,
    kind: 'manual',
    date: m.createdDate,
    amount: m.money,
    method: 'רישום חודשי ידני',
    period: `${m.monthName} ${m.year}`,
    status: paymentStatusMeta('Completed'),
    completed: true,
    payment: m,
  }));
  return [...subs, ...manual].sort((a, b) => new Date(b.date) - new Date(a.date));
}

const HISTORY_COLUMNS = ['תאריך', 'סכום', 'סוג', 'אמצעי תשלום', 'תקופה', 'סטטוס'];
const kindLabel = (r) => (r.kind === 'manual' ? 'חודשי ידני' : 'מנוי');

// "חיפוש בכל העמודות" drawer
const SEARCH_COLUMNS = [
  { key: 'date', label: 'תאריך', value: (r) => formatDate(r.date) },
  { key: 'amount', label: 'סכום', value: (r) => [ils(r.amount), r.amount] },
  { key: 'kind', label: 'סוג', value: kindLabel, type: 'chips' },
  { key: 'method', label: 'אמצעי תשלום', value: (r) => r.method, type: 'chips' },
  { key: 'period', label: 'תקופה', value: (r) => r.period },
  { key: 'status', label: 'סטטוס', value: (r) => r.status.label, type: 'chips' },
];

function HistoryTab({ building, reload }) {
  const allRows = useMemo(() => historyRows(building), [building]);
  const columnSearch = useColumnSearch(allRows, SEARCH_COLUMNS);
  const { rows } = columnSearch;
  const resetKeys = [building.buildingId, columnSearch.key];
  const pager = usePagination(rows, { resetKeys });
  const lazy = useLazyList(rows, { resetKeys });
  const emptyText = columnSearch.active ? 'לא נמצאו תשלומים התואמים לחיפוש' : 'אין תשלומים עדיין';
  const [editing, setEditing] = useState(null); // manual payment being edited

  const total = useMemo(
    () => rows.filter((r) => r.completed).reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    [rows]
  );
  const rowProps = (r) => (r.kind === 'manual' ? { ...clickableRow(() => setEditing(r.payment), `עריכת תשלום ${r.period}`), className: table.tr } : { className: 'hover:bg-light-surface-container-low transition-colors' });
  const kindPill = (r) => (r.kind === 'manual'
    ? <StatusPill tone="info" icon="edit_calendar">{kindLabel(r)}</StatusPill>
    : <StatusPill tone="neutral" icon="workspace_premium">{kindLabel(r)}</StatusPill>);

  const dialogBuilding = {
    buildingId: building.buildingId, address: building.address, addressNumber: building.addressNumber, city: building.city, numApartments: building.numApartments,
  };

  return (
    <div className="flex-1 md:min-h-0 flex flex-col gap-gutter-md">
      <div className={`${cardClass} flex-1 md:min-h-[18rem] flex flex-col overflow-hidden`}>
        {allRows.length > 0 && (
          <div className="shrink-0 flex justify-end p-gutter-sm border-b border-light-outline-variant">
            <ColumnSearchButton search={columnSearch} />
          </div>
        )}
        {/* Desktop table: fills the card, scrolls inside it (sticky header); the footer stays at the bottom */}
        <div data-scroll-root className="hidden md:block flex-1 min-h-0 overflow-auto bg-light-surface-container-lowest">
          <table className={table.table}>
            <thead className={table.thead}>
              <tr>{HISTORY_COLUMNS.map((h) => <th key={h} scope="col" className={table.th}>{h}</th>)}</tr>
            </thead>
            <tbody className={table.tbody}>
              {pager.pageItems.length === 0 ? (
                <TableEmptyRow colSpan={HISTORY_COLUMNS.length}>{emptyText}</TableEmptyRow>
              ) : pager.pageItems.map((r) => (
                <tr key={r.key} {...rowProps(r)}>
                  <td className={`${table.td} tabular-nums`}>{formatDate(r.date)}</td>
                  <td className={`${table.td} tabular-nums font-label text-label-lg`} dir="ltr">{ils(r.amount)}</td>
                  <td className={table.td}>{kindPill(r)}</td>
                  <td className={`${table.td} text-light-on-surface-variant`}>{r.method}</td>
                  <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>{r.period}</td>
                  <td className={table.td}><StatusPill tone={r.status.tone} icon={r.status.icon}>{r.status.label}</StatusPill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile cards, 50 at a time on scroll */}
        <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
          {lazy.visibleItems.length === 0 ? (
            <EmptyState icon="credit_card" text={emptyText} />
          ) : (
            <>
              {lazy.visibleItems.map((r) => (
                <article
                  key={r.key}
                  {...(r.kind === 'manual' ? clickableRow(() => setEditing(r.payment), `עריכת תשלום ${r.period}`) : {})}
                  className={`flex flex-col gap-gutter-sm p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest ${
                    r.kind === 'manual' ? 'cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex flex-col min-w-0">
                      <span className="font-headline text-title-md tabular-nums" dir="ltr">{ils(r.amount)}</span>
                      <span className="text-light-on-surface-variant tabular-nums">{formatDate(r.date)} · {r.method}</span>
                    </div>
                    <StatusPill tone={r.status.tone} icon={r.status.icon}>{r.status.label}</StatusPill>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant text-light-on-surface-variant">
                    {kindPill(r)}
                    <span className="tabular-nums">{r.period}</span>
                  </div>
                </article>
              ))}
              <LazyListFooter {...lazy} />
            </>
          )}
        </div>

        <PaginationFooter {...pager} unit="תשלומים" summary={total > 0 ? `סה״כ שהתקבל: ${ils(total)}` : undefined} desktopOnly className="mt-auto" />
      </div>

      {editing && (
        <BuildingPaymentDialog
          payment={editing}
          buildings={[dialogBuilding]}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }}
        />
      )}
    </div>
  );
}
