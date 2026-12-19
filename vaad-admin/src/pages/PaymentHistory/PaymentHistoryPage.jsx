import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, Icon, SkeletonLoader } from '../../components/ui/kit';
import {
  TablePage, TableToolbar, TableCard, table, TableEmptyRow,
  usePagination, PaginationFooter, useLazyList, LazyListFooter, useConfirm,
} from '../../components/ui/TablePage';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { FormError } from '../../components/Field';
import BuildingPaymentDialog from '../../components/BuildingPaymentDialog';
import { HEBREW_MONTHS, fmtNumber, formatDate, ils, matches } from '../../lib/format';
import { getSubscriptionPrice } from '../../lib/validation';
import { buildRows, loadManualPayments, loadSubscriptionHistory, summarize } from './history';

const THIS_YEAR = new Date().getFullYear();
// Current year + 2 down to current year - 5 (as in the old screen)
const YEAR_OPTIONS = Array.from({ length: 8 }, (_, i) => {
  const y = THIS_YEAR + 2 - i;
  return { value: String(y), label: String(y) };
});

const buildingLabel = (row) => `${row.buildingAddress} ${row.addressNumber}`.trim();

// Tooltip / accessible text of one month cell.
function cellText(payment, manual) {
  const parts = [];
  if (!payment) parts.push('לא שולם');
  else if (payment.coveredByPayment) parts.push(`מכוסה על ידי תשלום מתאריך ${formatDate(payment.originalPaymentDate)} - סכום: ${ils(payment.amount, { empty: '' })}`);
  else parts.push(`שולם: ${ils(payment.amount, { empty: '' })} בתאריך ${formatDate(payment.date)}`);
  if (manual) parts.push(`תשלום ידני: ${ils(manual.money)}`);
  return parts.join(' · ');
}

// One month of a building: subscription payment / covered month / nothing, plus the manual payment if any.
// Clicking it edits the manual payment of that month, or adds one.
function MonthCell({ row, monthIndex, onOpen, compact = false }) {
  const payment = row.payments[monthIndex];
  const manual = row.manual[monthIndex];
  const text = cellText(payment, manual);
  const tone = payment?.isActualPayment
    ? 'bg-light-primary-soft text-light-on-primary-soft'
    : payment?.coveredByPayment
      ? 'bg-light-primary-soft/50 text-light-on-primary-soft'
      : manual
        ? 'bg-sky-50 text-sky-800'
        : 'text-light-on-surface-variant';

  return (
    <button
      type="button"
      title={text}
      aria-label={`${buildingLabel(row)}, ${HEBREW_MONTHS[monthIndex]} ${row.year}: ${text}`}
      onClick={() => onOpen(row, monthIndex)}
      className={`w-full flex flex-col items-center justify-center gap-[2px] rounded-md px-1 ${compact ? 'min-h-[52px] py-1' : 'min-h-[44px] py-1'} hover:ring-1 hover:ring-light-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 transition-shadow ${tone}`}
    >
      {compact && <span className="font-label text-label-sm text-light-on-surface-variant">{HEBREW_MONTHS[monthIndex]}</span>}
      {payment?.isActualPayment ? (
        <>
          <Icon name="check_circle" className="text-[16px]" />
          <span className="font-label text-label-sm tabular-nums" dir="ltr">{ils(payment.amount, { empty: '' })}</span>
        </>
      ) : payment?.coveredByPayment ? (
        <Icon name="check" className="text-[16px] opacity-70" />
      ) : manual ? (
        <Icon name="receipt_long" className="text-[16px]" />
      ) : (
        <Icon name="cancel" className="text-[16px] text-light-error/60" />
      )}
      {manual && (
        <span className="font-label text-label-sm tabular-nums text-sky-800" dir="ltr">{ils(manual.money)}</span>
      )}
    </button>
  );
}

function Legend() {
  const item = (icon, cls, label) => (
    <span className="inline-flex items-center gap-1">
      <Icon name={icon} className={`text-[16px] ${cls}`} />
      {label}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-gutter-md font-label text-label-md text-light-on-surface-variant">
      {item('check_circle', 'text-light-primary', 'שולם')}
      {item('check', 'text-light-primary opacity-70', 'מכוסה על ידי תשלום קודם')}
      {item('receipt_long', 'text-sky-800', 'תשלום ידני')}
      {item('cancel', 'text-light-error/60', 'לא שולם')}
    </div>
  );
}

function SummaryStrip({ s }) {
  const stat = (label, value, ltr = false) => (
    <span className="inline-flex items-center gap-1">
      <span className="text-light-on-surface-variant">{label}</span>
      <span className="font-semibold text-light-on-surface tabular-nums" dir={ltr ? 'ltr' : undefined}>{value}</span>
    </span>
  );
  return (
    <section aria-label="סיכום שנתי" className="shrink-0 flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-xs px-gutter-md py-gutter-sm rounded-xl border border-light-outline-variant bg-light-surface-container-lowest text-body-md">
      <span className="font-title text-title-md">סיכום שנתי</span>
      {stat('בניינים במערכת:', fmtNumber(s.buildings))}
      {stat('סה״כ תשלומים:', fmtNumber(s.payments))}
      {stat('סה״כ סכום:', ils(s.amount, { empty: '₪0' }), true)}
      {stat('חודשים מכוסים:', fmtNumber(s.covered))}
      {s.manualCount > 0 && stat('תשלומים ידניים:', `${fmtNumber(s.manualCount)} · ${ils(s.manualAmount)}`)}
    </section>
  );
}

export default function PaymentHistoryPage() {
  const [base, setBase] = useState(null); // { buildings, perBuilding }
  const [manual, setManual] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [year, setYear] = useState(String(THIS_YEAR));
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null); // { payment } | null
  const [confirm, confirmDialog] = useConfirm();

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [history, payments] = await Promise.all([loadSubscriptionHistory(), loadManualPayments()]);
      setBase(history);
      setManual(payments);
    } catch (err) {
      setError('שגיאה בטעינת היסטוריית תשלומים: ' + (err.message || ''));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  // After add / edit / delete only the manual payments changed.
  const reloadManual = useCallback(async () => {
    try {
      setManual(await loadManualPayments());
    } catch (err) {
      setError('שגיאה בטעינת היסטוריית תשלומים: ' + (err.message || ''));
    }
  }, []);

  const allRows = useMemo(() => (base ? buildRows(base, manual) : []), [base, manual]);
  const rows = useMemo(
    () => allRows.filter((r) =>
      r.year === Number(year) &&
      matches(search, r.buildingAddress, r.city, r.addressNumber)
    ),
    [allRows, year, search]
  );
  const summary = useMemo(() => summarize(rows), [rows]);
  const pager = usePagination(rows, { resetKeys: [search, year] });
  const lazy = useLazyList(rows, { resetKeys: [search, year] });

  const dialogBuildings = useMemo(
    () => (base?.buildings || []).map((b) => ({
      buildingId: b.buildingID, address: b.address, addressNumber: b.addressNumber, city: b.city, numApartments: b.numApartments,
    })),
    [base]
  );

  const openMonth = (row, monthIndex) => {
    const existing = row.manual[monthIndex];
    if (existing?.id) { setDialog({ payment: existing }); return; }
    // New payment for this building and month, prefilled with the plan price when known.
    const building = dialogBuildings.find((b) => b.buildingId === row.buildingId);
    const price = building?.numApartments ? getSubscriptionPrice(building.numApartments).price : 0;
    setDialog({ payment: { buildingId: row.buildingId, year: row.year, month: monthIndex + 1, money: price || '' } });
  };

  const emptyText = search ? 'לא נמצאו בניינים התואמים את החיפוש' : `אין נתוני תשלומים עבור שנת ${year}`;
  const showSkeleton = loading && !base;

  return (
    <TablePage>
      <TableToolbar
        title="היסטוריית תשלומים"
        count={base ? rows.length : undefined}
        search={{ value: search, onChange: setSearch, placeholder: 'חפש בניין...' }}
        filters={
          <SearchableSelect
            aria-label="שנה"
            value={year}
            onValueChange={setYear}
            options={YEAR_OPTIONS}
            mono
            searchPlaceholder="חיפוש שנה..."
            className="w-full sm:w-28"
          />
        }
        actions={
          <>
            <Button variant="outline" icon="refresh" onClick={reload} loading={loading && !!base} loadingText="מרענן..." disabled={loading}>רענן</Button>
            <Button icon="add" onClick={() => setDialog({ payment: null })} disabled={!base}>הוספת תשלום</Button>
          </>
        }
      />

      <FormError>{error}</FormError>

      {base && rows.length > 0 && <SummaryStrip s={summary} />}

      <TableCard
        footer={!showSkeleton && (
          <PaginationFooter {...pager} unit="בניינים" desktopOnly summary={rows.length > 0 ? <Legend /> : null} />
        )}
      >
        {showSkeleton ? (
          <SkeletonLoader label="טוען היסטוריית תשלומים..." variant="table" columns={7} rows={8} bare />
        ) : (
          <>
            {/* Desktop: building × 12 months */}
            <table className={`${table.table} hidden md:table`}>
              <thead className={table.thead}>
                <tr>
                  <th scope="col" className={`${table.th} sticky right-0 z-20 bg-light-surface-container-low min-w-[11rem]`}>בניין</th>
                  {HEBREW_MONTHS.map((m) => (
                    <th key={m} scope="col" className={`${table.th} text-center min-w-[4.5rem]`}>{m}</th>
                  ))}
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {pager.pageItems.length === 0 ? (
                  <TableEmptyRow colSpan={13}>{emptyText}</TableEmptyRow>
                ) : pager.pageItems.map((row) => (
                  <tr key={row.key} className="hover:bg-light-surface-container-low transition-colors">
                    <th scope="row" className={`${table.td} sticky right-0 z-[1] bg-light-surface-container-lowest text-right font-normal`}>
                      <span className="block font-label text-label-lg">{buildingLabel(row)}</span>
                      <span className="block text-light-on-surface-variant">{row.city}</span>
                    </th>
                    {HEBREW_MONTHS.map((m, i) => (
                      <td key={m} className="px-1 py-1 align-middle">
                        <MonthCell row={row} monthIndex={i} onOpen={openMonth} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile cards, 50 at a time on scroll */}
            <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
              {lazy.visibleItems.length === 0 ? (
                <EmptyState icon="receipt_long" text={emptyText} />
              ) : (
                <>
                  <Legend />
                  {lazy.visibleItems.map((row) => {
                    const paid = row.payments.reduce((t, p) => t + (p?.isActualPayment ? Number(p.amount) || 0 : 0), 0);
                    return (
                      <article key={row.key} className="flex flex-col gap-gutter-sm p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest">
                        <div className="flex items-start justify-between gap-gutter-sm">
                          <div className="flex flex-col min-w-0">
                            <span className="font-title text-title-md truncate">{buildingLabel(row)}</span>
                            <span className="text-light-on-surface-variant">{row.city}</span>
                          </div>
                          <span className="font-headline text-title-md tabular-nums shrink-0" dir="ltr">{ils(paid, { empty: '₪0' })}</span>
                        </div>
                        <div className="grid grid-cols-4 gap-1 pt-gutter-sm border-t border-light-outline-variant">
                          {HEBREW_MONTHS.map((m, i) => (
                            <MonthCell key={m} row={row} monthIndex={i} onOpen={openMonth} compact />
                          ))}
                        </div>
                      </article>
                    );
                  })}
                  <LazyListFooter {...lazy} />
                </>
              )}
            </div>
          </>
        )}
      </TableCard>

      {dialog && (
        <BuildingPaymentDialog
          payment={dialog.payment}
          buildings={dialogBuildings}
          confirm={confirm}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); reloadManual(); }}
        />
      )}
      {confirmDialog}
    </TablePage>
  );
}
