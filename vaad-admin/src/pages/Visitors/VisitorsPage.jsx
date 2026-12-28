import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Dialog, EmptyState, Icon, KpiCard, SkeletonLoader, SpinnerBlock, btnOutline } from '../../components/ui/kit';
import {
  TablePage, TableToolbar, TableCard, table, clickableRow, TableEmptyRow, SegmentedPills, PagerFooter, CompactPager, ToolbarMenu,
  usePagination, useColumnSearch, loadAllPages,
} from '../../components/ui/TablePage';
import StatusPill from '../../components/StatusPill';
import { FormError } from '../../components/Field';
import { fmtNumber } from '../../lib/format';
import { getSiteAnalyticsSummary, getSiteVisitor, getSiteVisitors } from '../../api';

// Anonymous visits to the public site (landing page / registration), from vaad-app's utils/siteAnalytics.js.
// Server: Vaad_Api Controllers/SiteAnalyticsController.cs (system admins only).

const PAGE_SIZE = 50;
const NO_ROWS = [];
const DAY_OPTIONS = [
  { value: 7, label: '7 ימים' },
  { value: 30, label: '30 ימים' },
  { value: 90, label: '90 ימים' },
];
const FILTERS = [
  { value: '', label: 'הכל' },
  { value: 'registered', label: 'נרשמו' },
  { value: 'register_open', label: 'פתחו הרשמה ולא סיימו' },
  { value: 'scrolled', label: 'גללו 50%+' },
  { value: 'returning', label: 'חוזרים' },
  { value: 'users', label: 'מקושרים למשתמש' },
];
const COLUMNS = ['ביקור אחרון', 'מכשיר', 'מיקום', 'מקור', 'ביקורים', 'גלילה', 'סטטוס'];

const DEVICE = {
  desktop: { label: 'מחשב', icon: 'computer' },
  mobile: { label: 'נייד', icon: 'smartphone' },
  tablet: { label: 'טאבלט', icon: 'tablet' },
};
const EVENT_LABELS = {
  pageview: { label: 'צפייה בעמוד', icon: 'visibility' },
  scroll: { label: 'גלילה', icon: 'swipe_vertical' },
  register_open: { label: 'פתח את טופס ההרשמה', icon: 'app_registration' },
  login_open: { label: 'פתח את מסך הכניסה', icon: 'login' },
  contact_open: { label: 'פתח את צור קשר', icon: 'support_agent' },
  registered: { label: 'השלים הרשמה', icon: 'how_to_reg' },
  login: { label: 'נכנס למערכת', icon: 'verified_user' },
};
const PATH_LABELS = { '/': 'דף הבית', '/login': 'כניסה', '/registry': 'הרשמה', '/verification': 'אימות מייל', '/contact': 'צור קשר' };

// The API returns UTC times without a zone suffix
const toDate = (v) => (v ? new Date(/[zZ]|[+-]\d\d:\d\d$/.test(v) ? v : `${v}Z`) : null);
const fmtDateTime = (v) => {
  const d = toDate(v);
  return d ? d.toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '-';
};
const fmtTime = (v) => toDate(v)?.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) ?? '';
const fmtDay = (v) => toDate(v)?.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) ?? '';
const pct = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '0%');
const place = (v) => [v.city, v.country].filter(Boolean).join(', ') || '-';
const source = (v) => (v.utmSource ? `${v.utmSource}${v.utmCampaign ? ` / ${v.utmCampaign}` : ''}` : v.firstReferrer || 'כניסה ישירה');

const STATUS = {
  registered: { label: 'נרשם', tone: 'success', icon: 'how_to_reg' },
  user: { label: 'משתמש קיים', tone: 'info', icon: 'person' },
  opened: { label: 'פתח הרשמה', tone: 'warning', icon: 'app_registration' },
  visitor: { label: 'מבקר', tone: 'neutral', icon: 'visibility' },
};
const statusOf = (v) => STATUS[v.registeredAt ? 'registered' : v.userId ? 'user' : v.registerOpenedAt ? 'opened' : 'visitor'];

// "חיפוש בכל העמודות" drawer
const SEARCH_COLUMNS = [
  { key: 'last', label: 'ביקור אחרון', value: (v) => fmtDateTime(v.lastSeenAt) },
  { key: 'user', label: 'שם משתמש', value: (v) => v.userName },
  { key: 'device', label: 'מכשיר', value: (v) => (DEVICE[v.deviceType] || {}).label, type: 'chips', options: Object.values(DEVICE).map((d) => d.label) },
  { key: 'browser', label: 'דפדפן ומערכת הפעלה', value: (v) => [v.browser, v.os] },
  { key: 'place', label: 'מיקום', value: place },
  { key: 'source', label: 'מקור', value: source },
  { key: 'visits', label: 'ביקורים', value: (v) => v.visitCount, exact: true },
  { key: 'scroll', label: 'גלילה (%)', value: (v) => v.maxScroll, exact: true },
  { key: 'status', label: 'סטטוס', value: (v) => statusOf(v).label, type: 'chips', options: Object.values(STATUS).map((s) => s.label) },
];
const SEARCH_PAGE = 200; // the most rows the server returns in one page

function VisitorStatus({ v }) {
  const { label, tone, icon } = statusOf(v);
  return <StatusPill tone={tone} icon={icon}>{label}</StatusPill>;
}

function DeviceCell({ v }) {
  const d = DEVICE[v.deviceType] || { label: v.deviceType || '-', icon: 'devices' };
  return (
    <span className="inline-flex items-center gap-gutter-xs">
      <Icon name={d.icon} className="text-light-on-surface-variant" />
      <span>{d.label}</span>
      <span className="text-light-on-surface-variant">· {[v.browser, v.os].filter(Boolean).join(' / ')}</span>
    </span>
  );
}

export default function VisitorsPage() {
  const [days, setDays] = useState(30);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);
  const [summary, setSummary] = useState(null);
  const [list, setList] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => { setPage(1); }, [days, filter, debounced]);

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await getSiteAnalyticsSummary(days));
    } catch (err) {
      setError('שגיאה בטעינת הנתונים: ' + (err.message || ''));
    }
  }, [days]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setList(await getSiteVisitors({ page, pageSize: PAGE_SIZE, days, filter: filter || undefined, search: debounced || undefined }));
    } catch (err) {
      setError('שגיאה בטעינת המבקרים: ' + (err.message || ''));
    } finally {
      setLoading(false);
    }
  }, [page, days, filter, debounced]);

  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { loadList(); }, [loadList]);

  // The drawer searches all the visitors that match the filters, so with an active field they are loaded once and paged here
  const listQuery = { days, filter: filter || undefined, search: debounced || undefined };
  const columnSearch = useColumnSearch(list?.items || NO_ROWS, SEARCH_COLUMNS, {
    total: list?.total ?? 0,
    loadKey: JSON.stringify([days, filter, debounced, refreshTick]),
    loadAll: () => loadAllPages(async (n) => {
      const data = await getSiteVisitors({ page: n, pageSize: SEARCH_PAGE, ...listQuery });
      return { items: data?.items || [], total: data?.total ?? 0 };
    }, { pageSize: SEARCH_PAGE }),
  });
  const searching = columnSearch.active;
  const found = usePagination(columnSearch.rows, { initialPageSize: PAGE_SIZE, resetKeys: [columnSearch.key] });
  const items = searching ? found.pageItems : columnSearch.rows;
  const total = searching ? found.total : list?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const showSkeleton = searching ? columnSearch.loading : loading && !list;
  const emptyText = columnSearch.error ? 'טעינת המבקרים נכשלה' : debounced || filter || searching ? 'לא נמצאו מבקרים התואמים את הסינון' : 'עדיין אין ביקורים בתקופה זו';

  return (
    <TablePage>
      <TableToolbar
        title="ביקורים באתר"
        count={list ? total : undefined}
        search={{ value: search, onChange: setSearch, placeholder: 'חיפוש לפי עיר, מקור, שם או מייל' }}
        columnSearch={columnSearch}
        filters={
          <>
            <SegmentedPills options={DAY_OPTIONS} value={days} onChange={setDays} ariaLabel="תקופה" />
            <SegmentedPills options={FILTERS} value={filter} onChange={setFilter} ariaLabel="סינון מבקרים" />
          </>
        }
        actions={
          <ToolbarMenu
            busy={loading && !!list}
            groups={[[{ key: 'refresh', icon: 'refresh', label: 'רענון', onSelect: () => { loadSummary(); loadList(); setRefreshTick((t) => t + 1); }, disabled: loading }]]}
          />
        }
      />

      <FormError>{error}</FormError>

      <SummarySection summary={summary} />

      <TableCard
        footer={!showSkeleton && (
          <PagerFooter pager={<CompactPager page={searching ? found.page : page} totalPages={totalPages} pageSize={PAGE_SIZE} total={total} onPageChange={searching ? found.setPage : setPage} disabled={!searching && loading} />}>
            <span className="tabular-nums">{fmtNumber(total)} מבקרים</span>
          </PagerFooter>
        )}
      >
        {showSkeleton ? (
          <SkeletonLoader label="טוען ביקורים..." variant="table" columns={COLUMNS.length} rows={8} bare />
        ) : (
          <>
            <table className={`${table.table} hidden md:table`}>
              <thead className={table.thead}>
                <tr>{COLUMNS.map((h) => <th key={h} scope="col" className={table.th}>{h}</th>)}</tr>
              </thead>
              <tbody className={table.tbody}>
                {items.length === 0 ? (
                  <TableEmptyRow colSpan={COLUMNS.length}>{emptyText}</TableEmptyRow>
                ) : items.map((v) => (
                  <tr key={v.visitorId} {...clickableRow(() => setSelected(v), `פרטי מבקר מ${place(v)}`)} className={table.tr}>
                    <td className={`${table.td} tabular-nums whitespace-nowrap`}>
                      {fmtDateTime(v.lastSeenAt)}
                      {v.userName && <div className="font-label text-label-sm text-light-on-surface-variant truncate max-w-[14rem]">{v.userName}</div>}
                    </td>
                    <td className={table.td}><DeviceCell v={v} /></td>
                    <td className={table.td}>{place(v)}</td>
                    <td className={`${table.td} text-light-on-surface-variant max-w-[14rem] truncate`} dir="auto">{source(v)}</td>
                    <td className={`${table.td} tabular-nums`}>{fmtNumber(v.visitCount)} <span className="text-light-on-surface-variant">· {fmtNumber(v.pageViews)} צפיות</span></td>
                    <td className={`${table.td} tabular-nums`}>{v.maxScroll}%</td>
                    <td className={table.td}><VisitorStatus v={v} /></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
              {items.length === 0 ? (
                <EmptyState icon="travel_explore" text={emptyText} />
              ) : items.map((v) => (
                <article
                  key={v.visitorId}
                  {...clickableRow(() => setSelected(v), `פרטי מבקר מ${place(v)}`)}
                  className="flex flex-col gap-gutter-xs p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
                >
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <span className="font-title text-title-md tabular-nums">{fmtDateTime(v.lastSeenAt)}</span>
                    <VisitorStatus v={v} />
                  </div>
                  <DeviceCell v={v} />
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm mt-gutter-xs border-t border-light-outline-variant text-light-on-surface-variant">
                    <span className="truncate">{place(v)} · {source(v)}</span>
                    <span className="tabular-nums">גלילה {v.maxScroll}%</span>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </TableCard>

      {selected && <VisitorDialog visitorId={selected.visitorId} onClose={() => setSelected(null)} />}
    </TablePage>
  );
}

/* ---------- KPIs, daily chart, breakdowns ---------- */

function SummarySection({ summary }) {
  if (!summary) return <SkeletonLoader label="טוען נתונים..." variant="cards" rows={1} />;
  const s = summary;
  return (
    <section aria-label="סיכום ביקורים" className="shrink-0 flex flex-col gap-gutter-sm lg:gap-gutter-md">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-gutter-sm lg:gap-gutter-md">
        <KpiCard label="מבקרים" value={fmtNumber(s.visitors)} icon="group" tone="primary" sub={`${fmtNumber(s.newVisitors)} חדשים · ${fmtNumber(s.returningVisitors)} חוזרים`} />
        <KpiCard label="צפיות בעמודים" value={fmtNumber(s.pageViews)} icon="visibility" />
        <KpiCard label="גללו 50%+" value={fmtNumber(s.scrolled50)} icon="swipe_vertical" sub={`${pct(s.scrolled50, s.visitors)} מהמבקרים`} />
        <KpiCard label="פתחו הרשמה" value={fmtNumber(s.registerOpened)} icon="app_registration" tone="secondary" sub={`${pct(s.registerOpened, s.visitors)} מהמבקרים`} />
        <KpiCard label="נרשמו" value={fmtNumber(s.registered)} icon="how_to_reg" tone="secondary" sub={`${pct(s.registered, s.visitors)} המרה · ${fmtNumber(s.logins)} כניסות`} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-sm lg:gap-gutter-md">
        <DailyChart daily={s.daily} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-gutter-sm lg:gap-gutter-md">
          <Breakdown title="מקורות הגעה" icon="link" rows={s.campaigns?.length ? [...s.campaigns, ...s.referrers].slice(0, 6) : s.referrers} />
          <Breakdown title="מכשירים וערים" icon="devices" rows={[...(s.devices || []).map((d) => ({ ...d, name: DEVICE[d.name]?.label || d.name })), ...(s.cities || []).slice(0, 4)]} />
        </div>
      </div>
    </section>
  );
}

// One series (unique visitors per day): single hue, thin bars rounded at the top, hover tooltip per bar.
function DailyChart({ daily = [] }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...daily.map((d) => d.visitors));
  const active = hover != null ? daily[hover] : null;
  const labelEvery = Math.ceil(daily.length / 7);
  return (
    <div className="lg:col-span-2 p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm min-h-[14rem]">
      <div className="flex items-baseline justify-between gap-gutter-sm">
        <h2 className="font-title text-title-md">מבקרים לפי יום</h2>
        <span className="font-label text-label-md text-light-on-surface-variant tabular-nums min-h-[1.25rem]" aria-live="polite">
          {active ? `${new Date(active.date).toLocaleDateString('he-IL', { day: 'numeric', month: 'short' })}: ${fmtNumber(active.visitors)} מבקרים · ${fmtNumber(active.pageViews)} צפיות${active.registered ? ` · ${active.registered} נרשמו` : ''}` : `שיא: ${fmtNumber(max)}`}
        </span>
      </div>
      <div className="relative flex-1 min-h-[8rem] flex items-end gap-[2px] border-b border-light-outline-variant" dir="ltr" onMouseLeave={() => setHover(null)}>
        {daily.map((d, i) => (
          <div
            key={d.date}
            className="flex-1 h-full flex items-end cursor-default"
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            tabIndex={-1}
            aria-label={`${d.date}: ${d.visitors} מבקרים`}
          >
            <div
              className={`w-full max-w-[18px] mx-auto rounded-t-[4px] transition-colors ${hover === i ? 'bg-light-primary' : 'bg-light-primary/70'}`}
              style={{ height: d.visitors ? `${Math.max(3, (d.visitors / max) * 100)}%` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-[2px] font-label text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">
        {daily.map((d, i) => (
          <span key={d.date} className="flex-1 text-center overflow-visible whitespace-nowrap">
            {i % labelEvery === 0 ? new Date(d.date).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }) : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

function Breakdown({ title, icon, rows = [] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
      <h2 className="font-title text-title-md flex items-center gap-gutter-xs"><Icon name={icon} className="text-light-on-surface-variant" />{title}</h2>
      {rows.length === 0 ? (
        <span className="text-light-on-surface-variant">אין נתונים</span>
      ) : (
        <ul className="flex flex-col gap-gutter-xs">
          {rows.map((r, i) => (
            <li key={`${r.name}-${i}`} className="flex flex-col gap-[2px]">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="truncate" dir="auto">{r.name}</span>
                <span className="tabular-nums text-light-on-surface-variant">{fmtNumber(r.count)}</span>
              </div>
              <div className="h-1.5 rounded-full bg-light-surface-container-low overflow-hidden">
                <div className="h-full rounded-full bg-light-primary/70" style={{ width: `${(r.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- one visitor: details + timeline ---------- */

function InfoRow({ icon, label, children }) {
  return (
    <div className="flex items-center gap-gutter-sm min-w-0">
      <Icon name={icon} className="text-light-on-surface-variant" />
      <span className="font-label text-label-md text-light-on-surface-variant shrink-0">{label}</span>
      <span className="min-w-0 truncate tabular-nums" dir="auto">{children}</span>
    </div>
  );
}

function VisitorDialog({ visitorId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    getSiteVisitor(visitorId)
      .then((d) => alive && setData(d))
      .catch((err) => alive && setError('שגיאה בטעינת המבקר: ' + (err.message || '')));
    return () => { alive = false; };
  }, [visitorId]);

  const v = data?.visitor;
  // Events come newest first; group them by local day
  const groups = [];
  (data?.events || []).forEach((e) => {
    const day = fmtDay(e.createdAt);
    if (groups.length === 0 || groups[groups.length - 1].day !== day) groups.push({ day, events: [] });
    groups[groups.length - 1].events.push(e);
  });

  return (
    <Dialog
      title={data?.user?.fullName || 'מבקר אנונימי'}
      subtitle={v ? `${place(v)} · ${DEVICE[v.deviceType]?.label || ''}` : undefined}
      icon="travel_explore"
      size="sm:max-w-xl"
      onClose={onClose}
      footer={<button type="button" className={btnOutline} onClick={onClose}>סגירה</button>}
    >
      <FormError>{error}</FormError>
      {!data && !error && <SpinnerBlock className="py-gutter-xl" />}
      {v && (
        <div className="flex flex-col gap-gutter-lg">
          <section className="flex flex-col gap-gutter-sm">
            {data.user && (
              <InfoRow icon="person" label="משתמש">
                {data.user.fullName} · <span dir="ltr">{data.user.email}</span>
              </InfoRow>
            )}
            <InfoRow icon="schedule" label="ביקור ראשון">{fmtDateTime(v.firstSeenAt)}</InfoRow>
            <InfoRow icon="update" label="ביקור אחרון">{fmtDateTime(v.lastSeenAt)}</InfoRow>
            <InfoRow icon="repeat" label="ביקורים / צפיות">{fmtNumber(v.visitCount)} / {fmtNumber(v.pageViews)}</InfoRow>
            <InfoRow icon="swipe_vertical" label="גלילה מקסימלית">{v.maxScroll}%</InfoRow>
            <InfoRow icon="devices" label="מכשיר">{[DEVICE[v.deviceType]?.label, v.browser, v.os, v.language].filter(Boolean).join(' · ')}</InfoRow>
            <InfoRow icon="link" label="מקור">{source(v)}</InfoRow>
            {v.registeredAt && <InfoRow icon="how_to_reg" label="נרשם">{fmtDateTime(v.registeredAt)}</InfoRow>}
            {data.user && <Link to="/users" className="font-label text-label-md text-light-primary hover:underline">לניהול משתמשים</Link>}
          </section>

          <section className="flex flex-col gap-gutter-sm">
            <h4 className="font-title text-title-md">ציר זמן</h4>
            {groups.length === 0 ? (
              <span className="text-light-on-surface-variant">אין אירועים</span>
            ) : groups.map((g) => (
              <div key={g.day} className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">{g.day}</span>
                <ul className="flex flex-col divide-y divide-light-outline-variant rounded-md border border-light-outline-variant">
                  {g.events.map((e) => {
                    const meta = EVENT_LABELS[e.type] || { label: e.type, icon: 'circle' };
                    const detail = e.type === 'scroll' ? `${e.value}%` : PATH_LABELS[e.path] || e.path;
                    return (
                      <li key={e.id} className="flex items-center gap-gutter-sm px-gutter-md py-gutter-xs">
                        <span className="tabular-nums text-light-on-surface-variant w-12 shrink-0">{fmtTime(e.createdAt)}</span>
                        <Icon name={meta.icon} className={e.type === 'registered' ? 'text-light-primary' : 'text-light-on-surface-variant'} />
                        <span className="min-w-0 truncate">{meta.label}</span>
                        {detail && <span className="ms-auto text-light-on-surface-variant truncate" dir="auto">{detail}</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </div>
      )}
    </Dialog>
  );
}
