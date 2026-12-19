import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, KpiCard, SkeletonLoader } from '../../components/ui/kit';
import {
  TableToolbar, SegmentedPills, TableSearch, table, clickableRow, TableEmptyRow,
  usePagination, PaginationFooter, useLazyList, LazyListFooter, useConfirm,
} from '../../components/ui/TablePage';
import StatusPill from '../../components/StatusPill';
import { FormError } from '../../components/Field';
import BuildingPaymentDialog from '../../components/BuildingPaymentDialog';
import { getAdminDashboard, getBuildingPayments, getBuildingSubscription } from '../../api';
import { fmtNumber, formatDate, ils, matches, subscriptionStatusMeta } from '../../lib/format';

// "Paid" = the subscription's NextPaymentDue is in the future (same rule as the old admin screen).
async function loadDashboard() {
  const [dashboard, payments] = await Promise.all([getAdminDashboard(), getBuildingPayments()]);
  const statuses = dashboard?.buildingPaymentStatuses || [];

  const subs = await Promise.all(
    statuses.map((b) =>
      getBuildingSubscription(b.buildingId)
        .then((r) => (r?.success ? r.data : null))
        .catch(() => null)
    )
  );

  const now = new Date();
  const buildings = statuses.map((b, i) => {
    const sub = subs[i];
    const paid = !!(sub?.nextPaymentDue && new Date(sub.nextPaymentDue) > now);
    return {
      ...b,
      hasPaidThisMonth: paid,
      amountPaid: paid ? sub.monthlyPrice || 0 : 0,
      paymentDate: paid ? sub.lastPaymentDate || null : null,
      nextPaymentDue: paid ? sub.nextPaymentDue : null,
    };
  });

  const paidCount = buildings.filter((b) => b.hasPaidThisMonth).length;
  return {
    totals: {
      buildings: dashboard?.totalBuildings || 0,
      users: dashboard?.totalUsers || 0,
      revenue: dashboard?.totalPaymentsThisMonth || 0,
      paid: paidCount,
      unpaid: buildings.length - paidCount,
    },
    buildings,
    payments: Array.isArray(payments) ? payments : [],
  };
}

const currentMonthLabel = () => new Date().toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // all | paid | unpaid
  const [dialog, setDialog] = useState(null); // { payment } | null
  const [confirm, confirmDialog] = useConfirm();

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await loadDashboard());
    } catch (err) {
      setError(err.message || 'טעינת הנתונים נכשלה');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const filtered = useMemo(
    () => (data?.buildings || []).filter((b) =>
      matches(search, b.address, b.city, b.addressNumber) &&
      (filter === 'all' || (filter === 'paid' ? b.hasPaidThisMonth : !b.hasPaidThisMonth))
    ),
    [data, search, filter]
  );
  const pager = usePagination(filtered, { resetKeys: [search, filter] });
  const lazy = useLazyList(filtered, { resetKeys: [search, filter] });

  const dialogBuildings = useMemo(
    () => (data?.buildings || []).map(({ buildingId, address, addressNumber, city }) => ({ buildingId, address, addressNumber, city })),
    [data]
  );

  // Row click: edit this month's payment if there is one, otherwise a new payment prefilled for this building.
  const openBuilding = (b) => {
    const month = new Date().getMonth() + 1;
    const year = new Date().getFullYear();
    const existing = b.hasPaidThisMonth && data.payments.find((p) => p.buildingId === b.buildingId && p.month === month && p.year === year);
    setDialog({ payment: existing?.id ? existing : { buildingId: b.buildingId, year, month, money: b.hasPaidThisMonth ? b.amountPaid || '' : '' } });
  };

  const t = data?.totals;
  const recent = (data?.payments || []).slice(0, 10);

  return (
    <div className="flex flex-col gap-gutter-xl" dir="rtl">
      <TableToolbar
        title="דשבורד כללי"
        actions={
          <>
            <Button variant="outline" icon="refresh" onClick={reload} loading={loading && !!data} loadingText="מרענן..." disabled={loading}>רענון</Button>
            <Button icon="add" onClick={() => setDialog({ payment: null })} disabled={!data}>הוספת תשלום</Button>
          </>
        }
      />

      <FormError>{error}</FormError>

      {loading && !data ? (
        <SkeletonLoader label="טוען נתוני ניהול מערכת..." kpis={4} variant="table" columns={7} rows={8} />
      ) : data && (
        <>
          <section aria-label="סיכום" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-gutter-md">
            <KpiCard label="סה״כ בניינים" value={fmtNumber(t.buildings)} icon="apartment" />
            <KpiCard label="סה״כ משתמשים" value={fmtNumber(t.users)} icon="group" tone="secondary" />
            <KpiCard label="הכנסות החודש" value={ils(t.revenue, { empty: '₪0' })} icon="payments" tone="primary" valueDir="ltr" />
            <KpiCard label="שילמו החודש" value={fmtNumber(t.paid)} icon="check_circle" tone="primary" sub={`מתוך ${fmtNumber(t.buildings)} בניינים`} />
            <KpiCard label="לא שילמו" value={fmtNumber(t.unpaid)} icon="warning" tone="error" sub={t.buildings > 0 ? `${Math.round((t.unpaid / t.buildings) * 100)}% מהבניינים` : '0%'} />
          </section>

          {/* Building payment status, current month */}
          <section className="flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-center gap-gutter-md">
              <h2 className="font-title text-title-lg whitespace-nowrap">סטטוס תשלומים · {currentMonthLabel()}</h2>
              <TableSearch value={search} onChange={setSearch} placeholder="חיפוש בניין או עיר..." />
              <SegmentedPills
                ariaLabel="סינון לפי תשלום"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'הכל', count: data.buildings.length },
                  { value: 'paid', label: 'שילמו', count: t.paid },
                  { value: 'unpaid', label: 'לא שילמו', count: t.unpaid },
                ]}
              />
            </header>

            <div className="flex flex-col overflow-hidden rounded-xl border border-light-outline-variant bg-light-surface-container-lowest">
              <div className="overflow-x-auto">
                <table className={`${table.table} hidden md:table`}>
                  <thead className={table.thead}>
                    <tr>
                      {['בניין', 'עיר', 'תשלום החודש', 'סטטוס מנוי', 'סוף ניסיון', 'סכום', 'תאריך תשלום', 'תשלום הבא'].map((h) => (
                        <th key={h} scope="col" className={table.th}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className={table.tbody}>
                    {pager.pageItems.length === 0 ? (
                      <TableEmptyRow colSpan={8}>לא נמצאו בניינים התואמים את החיפוש</TableEmptyRow>
                    ) : pager.pageItems.map((b) => {
                      const sub = subscriptionStatusMeta(b.subscriptionStatus);
                      return (
                        <tr key={b.buildingId} {...clickableRow(() => openBuilding(b), `${b.address} ${b.addressNumber}`)} className={table.tr}>
                          <td className={`${table.td} font-label text-label-lg`}>{b.address} {b.addressNumber}</td>
                          <td className={`${table.td} text-light-on-surface-variant`}>{b.city}</td>
                          <td className={table.td}><PaidPill paid={b.hasPaidThisMonth} /></td>
                          <td className={table.td}><StatusPill tone={sub.tone}>{sub.label}</StatusPill></td>
                          <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>{formatDate(b.trialEndDate)}</td>
                          <td className={`${table.td} tabular-nums font-label`} dir="ltr">{b.hasPaidThisMonth ? ils(b.amountPaid) : '-'}</td>
                          <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>{formatDate(b.paymentDate)}</td>
                          <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>{formatDate(b.nextPaymentDue)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards, 50 at a time on scroll */}
              <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
                {lazy.visibleItems.length === 0 ? (
                  <EmptyState icon="search_off" text="לא נמצאו בניינים התואמים את החיפוש" />
                ) : (
                  <>
                    {lazy.visibleItems.map((b) => {
                      const sub = subscriptionStatusMeta(b.subscriptionStatus);
                      return (
                        <article key={b.buildingId} {...clickableRow(() => openBuilding(b), `${b.address} ${b.addressNumber}`)}
                          className="flex flex-col gap-gutter-sm p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40">
                          <div className="flex items-start justify-between gap-gutter-sm">
                            <div className="flex flex-col min-w-0">
                              <span className="font-title text-title-md truncate">{b.address} {b.addressNumber}</span>
                              <span className="text-light-on-surface-variant">{b.city}</span>
                            </div>
                            <PaidPill paid={b.hasPaidThisMonth} />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
                            <StatusPill tone={sub.tone}>{sub.label}</StatusPill>
                            <span className="tabular-nums text-light-on-surface-variant">
                              {b.hasPaidThisMonth ? <>הבא: {formatDate(b.nextPaymentDue)} · <span dir="ltr">{ils(b.amountPaid)}</span></> : `סוף ניסיון: ${formatDate(b.trialEndDate)}`}
                            </span>
                          </div>
                        </article>
                      );
                    })}
                    <LazyListFooter {...lazy} />
                  </>
                )}
              </div>

              <PaginationFooter {...pager} unit="בניינים" desktopOnly />
            </div>
          </section>

          {/* Recent payments */}
          <section className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg">תשלומים אחרונים</h2>
            <div className="overflow-hidden rounded-xl border border-light-outline-variant bg-light-surface-container-lowest">
              {recent.length === 0 ? (
                <EmptyState icon="receipt_long" text="אין תשלומים עדיין" />
              ) : (
                <ul className="divide-y divide-light-outline-variant">
                  {recent.map((p) => (
                    <li key={p.id}>
                      <div {...clickableRow(() => setDialog({ payment: p }), `תשלום ${p.buildingAddress} ${p.monthName} ${p.year}`)}
                        className="flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:bg-light-primary-soft">
                        <div className="flex flex-col min-w-0">
                          <span className="font-label text-label-lg truncate">{p.buildingAddress}</span>
                          <span className="text-light-on-surface-variant truncate">{p.buildingCity} · {p.monthName} {p.year}</span>
                        </div>
                        <div className="flex flex-col items-end shrink-0">
                          <span className="font-headline text-title-md tabular-nums" dir="ltr">{ils(p.money)}</span>
                          <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">{formatDate(p.createdDate)}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}

      {dialog && (
        <BuildingPaymentDialog
          payment={dialog.payment}
          buildings={dialogBuildings}
          confirm={confirm}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); reload(); }}
        />
      )}
      {confirmDialog}
    </div>
  );
}

function PaidPill({ paid }) {
  return paid
    ? <StatusPill tone="success" icon="check_circle">שולם</StatusPill>
    : <StatusPill tone="error" icon="cancel">לא שולם</StatusPill>;
}

