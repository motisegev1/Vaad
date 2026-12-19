import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState, SkeletonLoader } from '../../components/ui/kit';
import {
  table, TableEmptyRow, usePagination, PaginationFooter, useLazyList, LazyListFooter,
} from '../../components/ui/TablePage';
import StatusPill from '../../components/StatusPill';
import { FormError } from '../../components/Field';
import { getSubscriptionPayments } from '../../api';
import { formatDate, ils } from '../../lib/format';
import { paymentMethodLabel, paymentStatusMeta } from './billingMeta';

const COLUMNS = ['תאריך', 'סכום', 'אמצעי תשלום', 'סטטוס', 'מזהה עסקה'];
const EMPTY_TEXT = 'אין תשלומים עדיין';

/*
 * Subscription payments of one building (GET /api/Subscription/payments/{id}, newest first).
 * Desktop: paged table. Mobile: cards, 50 at a time on scroll.
 * `reloadKey`: change it to fetch again (e.g. after a payment was recorded).
 */
export default function SubscriptionPaymentsList({ buildingId, reloadKey = 0, onLoaded }) {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setPayments([]);
    getSubscriptionPayments(buildingId)
      .then((response) => {
        if (!active) return;
        if (response?.success) {
          const rows = response.payments || [];
          setPayments(rows);
          onLoadedRef.current?.(rows);
        } else {
          setError('שגיאה בטעינת היסטוריית התשלומים');
        }
      })
      .catch(() => { if (active) setError('שגיאה בטעינת היסטוריית התשלומים'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [buildingId, reloadKey]);

  const pager = usePagination(payments, { resetKeys: [buildingId] });
  const lazy = useLazyList(payments, { resetKeys: [buildingId] });

  const completedTotal = useMemo(
    () => payments.filter((p) => p.paymentStatus === 'Completed').reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    [payments]
  );

  if (loading) {
    return <SkeletonLoader label="טוען היסטוריית תשלומים..." variant="table" columns={5} rows={5} />;
  }
  if (error) return <FormError>{error}</FormError>;

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-light-outline-variant bg-light-surface-container-lowest">
      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto">
        <table className={table.table}>
          <thead className={table.thead}>
            <tr>
              {COLUMNS.map((h) => <th key={h} scope="col" className={table.th}>{h}</th>)}
            </tr>
          </thead>
          <tbody className={table.tbody}>
            {pager.pageItems.length === 0 ? (
              <TableEmptyRow colSpan={COLUMNS.length}>{EMPTY_TEXT}</TableEmptyRow>
            ) : pager.pageItems.map((p) => {
              const status = paymentStatusMeta(p.paymentStatus);
              return (
                <tr key={p.paymentAppId} className="hover:bg-light-surface-container-low transition-colors">
                  <td className={`${table.td} tabular-nums`}>{formatDate(p.paymentDate)}</td>
                  <td className={`${table.td} tabular-nums font-label text-label-lg`} dir="ltr">{ils(p.amount)}</td>
                  <td className={`${table.td} text-light-on-surface-variant`}>{paymentMethodLabel(p.paymentMethod)}</td>
                  <td className={table.td}><StatusPill tone={status.tone} icon={status.icon}>{status.label}</StatusPill></td>
                  <td className={`${table.td} max-w-[16rem]`}>
                    <span className="block truncate font-mono text-label-md text-light-on-surface-variant" dir="ltr" title={p.transactionId || undefined}>
                      {p.transactionId || 'לא זמין'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards, 50 at a time on scroll */}
      <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
        {lazy.visibleItems.length === 0 ? (
          <EmptyState icon="credit_card" text={EMPTY_TEXT}>
            <p className="font-body text-body-md">כאשר יבוצעו תשלומים, הם יופיעו כאן</p>
          </EmptyState>
        ) : (
          <>
            {lazy.visibleItems.map((p) => {
              const status = paymentStatusMeta(p.paymentStatus);
              return (
                <article key={p.paymentAppId} className="flex flex-col gap-gutter-sm p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest">
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex flex-col min-w-0">
                      <span className="font-headline text-title-md tabular-nums" dir="ltr">{ils(p.amount)}</span>
                      <span className="text-light-on-surface-variant tabular-nums">{formatDate(p.paymentDate)} · {paymentMethodLabel(p.paymentMethod)}</span>
                    </div>
                    <StatusPill tone={status.tone} icon={status.icon}>{status.label}</StatusPill>
                  </div>
                  <div className="pt-gutter-sm border-t border-light-outline-variant flex items-center gap-gutter-xs min-w-0 text-light-on-surface-variant">
                    <span className="font-label text-label-md shrink-0">מזהה עסקה:</span>
                    <span className="truncate font-mono text-label-md" dir="ltr">{p.transactionId || 'לא זמין'}</span>
                  </div>
                </article>
              );
            })}
            <LazyListFooter {...lazy} />
          </>
        )}
      </div>

      <PaginationFooter {...pager} unit="תשלומים" summary={completedTotal > 0 ? `הושלמו: ${ils(completedTotal)}` : undefined} desktopOnly />
    </div>
  );
}
