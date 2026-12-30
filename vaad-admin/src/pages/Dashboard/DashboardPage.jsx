import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { EmptyState, Icon, SkeletonLoader } from '../../components/ui/kit';
import {
  TablePage, TableToolbar, TableSearch, SegmentedPills, TableCard, ToolbarMenu, table, clickableRow, TableEmptyRow,
  usePagination, PaginationFooter, useLazyList, LazyListFooter, useColumnSearch, ColumnSearchButton,
} from '../../components/ui/TablePage';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { FormError } from '../../components/Field';
import StatusPill from '../../components/StatusPill';
import { BillingStatusPill, MonthCell, MonthLegend, MonthStrip } from '../../components/BillingMonths';
import { getBillingOverview } from '../../api';
import { HEBREW_MONTHS, fmtNumber, formatDate, ils, matches } from '../../lib/format';
import {
  STATUS_FILTERS, buildingName, currentStatusMeta, currentStatusOf, monthStatusMeta, monthStatuses, subscriptionMeta, summarizeBilling,
} from '../../lib/billingStatus';

const THIS_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 7 }, (_, i) => {
  const y = THIS_YEAR + 1 - i;
  return { value: String(y), label: String(y) };
});

const VIEW_OPTIONS = [
  { value: 'month', label: 'חודש נוכחי' },
  { value: 'matrix', label: 'מטריצה שנתית' },
];

const MONTH_COLUMNS = ['בניין', 'עיר', 'סטטוס החודש', 'מצב מנוי', 'תוקף עד', 'התקבל החודש', 'תשלום אחרון'];

// "חיפוש בכל העמודות" drawer: the columns of each view
const BUILDING_SEARCH = [
  { key: 'building', label: 'בניין', value: buildingName },
  { key: 'city', label: 'עיר', value: (b) => b.city },
];
const SEARCH_COLUMNS = {
  month: [
    ...BUILDING_SEARCH,
    { key: 'status', label: 'סטטוס החודש', value: (b) => currentStatusMeta(currentStatusOf(b)).label, type: 'chips' },
    { key: 'subscription', label: 'מצב מנוי', value: (b) => (b.subscription ? subscriptionMeta(b.subscription.status).label : 'אין מנוי'), type: 'chips' },
    { key: 'due', label: 'תוקף עד', value: (b) => formatDate(b.subscription?.nextPaymentDue) },
    { key: 'paid', label: 'התקבל החודש', value: (b) => (b.billing?.paidThisMonth ? [ils(b.billing.paidThisMonth), b.billing.paidThisMonth] : '') },
    { key: 'last', label: 'תשלום אחרון', value: (b) => formatDate(b.billing?.lastPaymentDate) },
  ],
  matrix: [
    ...BUILDING_SEARCH,
    ...HEBREW_MONTHS.map((label, i) => ({ key: `month${i}`, label, value: (b) => monthStatusMeta(monthStatuses(b)[i]).label, type: 'chips' })),
  ],
};

const currentMonthLabel = () => new Date().toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });

// Compact KPI: 2x2 on mobile (no icon, smaller value), 4 in a row on desktop.
function Kpi({ label, value, sub, icon, tone = 'neutral', valueDir }) {
  const valueColor = tone === 'error' ? 'text-light-error' : tone === 'primary' ? 'text-light-primary' : 'text-light-on-surface';
  const iconBox = tone === 'error' ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-primary-soft text-light-on-primary-soft';
  return (
    <div className="min-w-0 p-gutter-md lg:p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
      <div className="min-w-0 flex flex-col gap-[2px]">
        <span className="font-label text-label-md text-light-on-surface-variant truncate">{label}</span>
        <span className={`font-headline text-title-lg lg:text-headline-md tabular-nums truncate ${valueColor}`} dir={valueDir}>{value}</span>
        {sub && <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums truncate">{sub}</span>}
      </div>
      <div className={`hidden sm:flex w-10 h-10 rounded-md items-center justify-center shrink-0 ${iconBox}`}>
        <Icon name={icon} className="text-[22px]" />
      </div>
    </div>
  );
}

const cardClass = 'flex flex-col gap-gutter-sm p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40';

export default function DashboardPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'matrix' ? 'matrix' : 'month';
  const [year, setYear] = useState(String(THIS_YEAR));
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [data, setData] = useState(null); // { year, buildings }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const res = await getBillingOverview({ year: Number(year) });
      if (id !== requestId.current) return;
      setData({ year: res?.year ?? Number(year), buildings: Array.isArray(res?.buildings) ? res.buildings : [] });
    } catch (err) {
      if (id === requestId.current) setError(err.message || 'טעינת נתוני הגבייה נכשלה');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [year]);

  useEffect(() => { load(); }, [load]);

  const setView = (value) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === 'matrix') next.set('view', 'matrix');
      else next.delete('view');
      return next;
    }, { replace: true });
  };

  const buildings = useMemo(() => data?.buildings || [], [data]);
  const kpi = useMemo(() => summarizeBilling(buildings), [buildings]);
  const searched = useMemo(
    () => buildings.filter((b) => matches(search, b.address, b.city, b.addressNumber) && (STATUS_FILTERS[filter] || STATUS_FILTERS.all)(b)),
    [buildings, search, filter]
  );
  const columnSearch = useColumnSearch(searched, SEARCH_COLUMNS[view]);
  const filtered = columnSearch.rows;
  const resetKeys = [search, filter, view, year, columnSearch.key];
  const pager = usePagination(filtered, { resetKeys });
  const lazy = useLazyList(filtered, { resetKeys });

  const open = (b, tab) => navigate(`/buildings/${b.buildingId}${tab ? `?tab=${tab}` : ''}`);
  const shownYear = data?.year ?? Number(year);
  const emptyText = search || columnSearch.active || filter !== 'all' ? 'לא נמצאו בניינים התואמים את הסינון' : 'אין בניינים במערכת';
  const showSkeleton = loading && !data;
  const reloading = loading && !!data;

  return (
    <TablePage>
      <TableToolbar
        title="דשבורד וגבייה"
        actions={
          <ToolbarMenu
            busy={reloading}
            groups={[[{ key: 'refresh', icon: 'refresh', label: 'רענון נתונים', onSelect: load, disabled: loading }]]}
          />
        }
      />

      <FormError>{error}</FormError>

      {showSkeleton ? (
        <SkeletonLoader label="טוען נתוני גבייה..." kpis={4} variant="table" columns={7} rows={8} />
      ) : (
        <>
          <section aria-label="סיכום" className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md">
            <Kpi label="סה״כ בניינים" value={fmtNumber(kpi.total)} icon="apartment" sub={kpi.trial ? `${fmtNumber(kpi.trial)} בתקופת ניסיון` : undefined} />
            <Kpi label="שילמו החודש" value={fmtNumber(kpi.paid)} icon="check_circle" tone="primary" sub={`מתוך ${fmtNumber(kpi.total)} בניינים`} />
            <Kpi label="לא שילמו / חסומים" value={fmtNumber(kpi.notPaid)} icon="warning" tone="error" sub={`${fmtNumber(kpi.blocked)} חסומים`} />
            <Kpi label="הכנסות החודש" value={ils(kpi.revenue, { empty: '₪0' })} icon="payments" tone="primary" valueDir="ltr" sub={currentMonthLabel()} />
          </section>

          {/* View toggle + filters: one horizontally scrolling line on mobile */}
          <div className="shrink-0 flex flex-col gap-gutter-sm md:flex-row md:items-center md:flex-wrap">
            <div className="-mx-gutter-md px-gutter-md md:mx-0 md:px-0 flex items-center gap-gutter-sm flex-nowrap overflow-x-auto md:flex-wrap md:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0">
              <SegmentedPills ariaLabel="תצוגה" value={view} onChange={setView} options={VIEW_OPTIONS} />
              {view === 'matrix' && (
                <SearchableSelect
                  aria-label="שנה"
                  value={year}
                  onValueChange={setYear}
                  options={YEAR_OPTIONS}
                  searchable={false}
                  mono
                  className="w-28"
                  triggerClassName="!rounded-full"
                />
              )}
              <SegmentedPills
                ariaLabel="סינון לפי סטטוס"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'הכל', count: kpi.total },
                  { value: 'paid', label: 'שילמו', count: kpi.paid },
                  { value: 'unpaid', label: 'לא שילמו', count: kpi.notPaid },
                  { value: 'blocked', label: 'חסומים', count: kpi.blocked },
                  { value: 'trial', label: 'ניסיון', count: kpi.trial },
                ]}
              />
            </div>
            <div className="flex items-center gap-gutter-sm md:ms-auto">
              <TableSearch value={search} onChange={setSearch} placeholder="חיפוש בניין או עיר..." className="flex-1 min-w-0 md:flex-none" />
              <ColumnSearchButton search={columnSearch} />
            </div>
          </div>

          <TableCard
            footer={
              <PaginationFooter
                {...pager}
                unit="בניינים"
                desktopOnly
                summary={view === 'matrix' ? <MonthLegend /> : null}
              />
            }
          >
            {reloading && view === 'matrix' ? (
              <SkeletonLoader label={`טוען את שנת ${year}...`} variant="table" columns={13} rows={8} bare />
            ) : view === 'month' ? (
              <>
                <table className={`${table.table} hidden md:table`}>
                  <thead className={table.thead}>
                    <tr>{MONTH_COLUMNS.map((h) => <th key={h} scope="col" className={table.th}>{h}</th>)}</tr>
                  </thead>
                  <tbody className={table.tbody}>
                    {pager.pageItems.length === 0 ? (
                      <TableEmptyRow colSpan={MONTH_COLUMNS.length}>{emptyText}</TableEmptyRow>
                    ) : pager.pageItems.map((b) => {
                      const sub = b.subscription ? subscriptionMeta(b.subscription.status) : null;
                      return (
                        <tr key={b.buildingId} {...clickableRow(() => open(b), `כרטיס בניין ${buildingName(b)}`)} className={table.tr}>
                          <td className={`${table.td} font-label text-label-lg`}>{buildingName(b)}</td>
                          <td className={`${table.td} text-light-on-surface-variant`}>{b.city}</td>
                          <td className={table.td}><BillingStatusPill building={b} /></td>
                          <td className={table.td}>{sub ? <StatusPill tone={sub.tone}>{sub.label}</StatusPill> : <span className="text-light-on-surface-variant">אין מנוי</span>}</td>
                          <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>{formatDate(b.subscription?.nextPaymentDue)}</td>
                          <td className={`${table.td} tabular-nums font-label`} dir="ltr">{b.billing?.paidThisMonth ? ils(b.billing.paidThisMonth) : '-'}</td>
                          <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>{formatDate(b.billing?.lastPaymentDate)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
                  {lazy.visibleItems.length === 0 ? (
                    <EmptyState icon="search_off" text={emptyText} />
                  ) : (
                    <>
                      {lazy.visibleItems.map((b) => (
                        <article key={b.buildingId} {...clickableRow(() => open(b), `כרטיס בניין ${buildingName(b)}`)} className={cardClass}>
                          <div className="flex items-start justify-between gap-gutter-sm">
                            <div className="flex flex-col min-w-0">
                              <span className="font-title text-title-md truncate">{buildingName(b)}</span>
                              <span className="text-light-on-surface-variant truncate">{b.city}</span>
                            </div>
                            <BillingStatusPill building={b} />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant text-light-on-surface-variant tabular-nums">
                            <span>תוקף עד: {formatDate(b.subscription?.nextPaymentDue)}</span>
                            {b.billing?.paidThisMonth ? <span dir="ltr">{ils(b.billing.paidThisMonth)}</span> : null}
                          </div>
                        </article>
                      ))}
                      <LazyListFooter {...lazy} />
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <table className={`${table.table} hidden md:table`}>
                  <thead className={table.thead}>
                    <tr>
                      <th scope="col" className={`${table.th} sticky right-0 z-20 bg-light-surface-container-low min-w-[11rem]`}>בניין · {shownYear}</th>
                      {HEBREW_MONTHS.map((m) => <th key={m} scope="col" className={`${table.th} text-center min-w-[4.25rem]`}>{m}</th>)}
                    </tr>
                  </thead>
                  <tbody className={table.tbody}>
                    {pager.pageItems.length === 0 ? (
                      <TableEmptyRow colSpan={13}>{emptyText}</TableEmptyRow>
                    ) : pager.pageItems.map((b) => (
                      <tr key={b.buildingId} {...clickableRow(() => open(b, 'billing'), `כרטיס בניין ${buildingName(b)}`)} className={table.tr}>
                        <th scope="row" className={`${table.td} sticky right-0 z-[1] bg-light-surface-container-lowest text-right font-normal`}>
                          <span className="block font-label text-label-lg truncate">{buildingName(b)}</span>
                          <span className="block text-light-on-surface-variant truncate">{b.city}</span>
                        </th>
                        {HEBREW_MONTHS.map((m, i) => (
                          <td key={m} className="px-1 py-1 align-middle">
                            <MonthCell building={b} monthIndex={i} year={shownYear} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
                  {lazy.visibleItems.length === 0 ? (
                    <EmptyState icon="search_off" text={emptyText} />
                  ) : (
                    <>
                      <MonthLegend />
                      {lazy.visibleItems.map((b) => (
                        <article key={b.buildingId} {...clickableRow(() => open(b, 'billing'), `כרטיס בניין ${buildingName(b)}`)} className={cardClass}>
                          <div className="flex items-start justify-between gap-gutter-sm">
                            <div className="flex flex-col min-w-0">
                              <span className="font-title text-title-md truncate">{buildingName(b)}</span>
                              <span className="text-light-on-surface-variant truncate">{b.city}</span>
                            </div>
                            <BillingStatusPill building={b} />
                          </div>
                          <MonthStrip building={b} year={shownYear} />
                        </article>
                      ))}
                      <LazyListFooter {...lazy} />
                    </>
                  )}
                </div>
              </>
            )}
          </TableCard>
        </>
      )}
    </TablePage>
  );
}
