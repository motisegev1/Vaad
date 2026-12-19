import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, EmptyState, SkeletonLoader } from '../../components/ui/kit';
import {
  TablePage, TableToolbar, TableCard, table, clickableRow, TableEmptyRow,
  CompactPager, PagerFooter, LazyListFooter, LAZY_STEP, useIsMdUp,
} from '../../components/ui/TablePage';
import { FormError } from '../../components/Field';
import { fetchBuildings } from '../../api';
import { formatDate, fmtNumber } from '../../lib/format';
import { getSubscriptionPrice } from '../../lib/validation';
import BuildingDialog from './BuildingDialog';

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const COLUMNS = ['כתובת', 'עיר', 'קומות', 'דירות', 'מחיר מנוי', 'מיקוד', 'תאריך יצירה'];

const buildingLabel = (b) => `${b.address || ''} ${b.addressNumber || ''}`.trim();

// Server-paged list (GET /api/Building/admin/buildings?page&pageSize&search -> { items, totalCount, totalPages }).
// Desktop: one server page at a time + compact pager. Mobile: server pages of 50 appended on scroll.
export default function BuildingsPage() {
  const isMdUp = useIsMdUp();

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [reloadKey, setReloadKey] = useState(0);

  const [items, setItems] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const requestId = useRef(0);

  const size = isMdUp ? pageSize : LAZY_STEP;
  const appending = !isMdUp && page > 1;

  // Debounced server search; back to the first page (first chunk on mobile) with it.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Switching between table and cards starts over from page 1.
  useEffect(() => { setPage(1); }, [isMdUp]);

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    fetchBuildings(page, size, query)
      .then((res) => {
        if (id !== requestId.current) return;
        const rows = Array.isArray(res?.items) ? res.items : [];
        setItems((prev) => (appending ? [...prev, ...rows] : rows));
        setTotalCount(Number(res?.totalCount ?? rows.length) || 0);
        setTotalPages(Math.max(1, Number(res?.totalPages) || 1));
      })
      .catch((err) => {
        if (id === requestId.current) setError(err.message || 'טעינת הבניינים נכשלה');
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [page, size, query, appending, reloadKey]);

  const reload = () => {
    setPage(1);
    setReloadKey((k) => k + 1);
  };

  const loadNextPage = useCallback(() => setPage((p) => p + 1), []);

  const handleSaved = (updated) => {
    setSelected(null);
    if (isMdUp) {
      setReloadKey((k) => k + 1); // refetch the current page, as the old screen did
    } else {
      // keep the scroll position of the mobile list: patch the card in place
      setItems((prev) => prev.map((b) => (b.buildingID === updated.buildingID ? updated : b)));
    }
  };

  const changePageSize = (n) => {
    setPageSize(n);
    setPage(1);
  };

  const showSkeleton = loading && !appending;
  const hasMore = !isMdUp && !error && items.length < totalCount;

  return (
    <TablePage>
      <TableToolbar
        title="ניהול בניינים"
        count={loading && !items.length ? undefined : totalCount}
        search={{ value: search, onChange: setSearch, placeholder: 'חפש בניין...' }}
        actions={
          <Button variant="outline" icon="refresh" onClick={reload} loading={loading && !appending && items.length > 0} loadingText="מרענן..." disabled={loading}>
            רענון
          </Button>
        }
      />

      <FormError>{error}</FormError>

      <TableCard
        footer={
          <PagerFooter
            className="hidden md:grid"
            pager={
              <CompactPager page={page} totalPages={totalPages} pageSize={pageSize} total={totalCount} onPageChange={setPage} disabled={loading} />
            }
            middle={
              <label className="inline-flex items-center gap-1.5">
                <span>שורות בעמוד</span>
                <select
                  value={pageSize}
                  onChange={(e) => changePageSize(Number(e.target.value))}
                  className="h-8 px-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface tabular-nums focus:outline-none focus:border-light-primary"
                >
                  {PAGE_SIZE_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            }
          >
            <span>
              סה״כ <span className="tabular-nums">{fmtNumber(totalCount)}</span> בניינים
            </span>
          </PagerFooter>
        }
      >
        {showSkeleton ? (
          <SkeletonLoader label="טוען בניינים..." variant={isMdUp ? 'table' : 'cards'} columns={COLUMNS.length} rows={8} bare />
        ) : (
          <>
            {/* Desktop table */}
            <table className={`${table.table} hidden md:table`}>
              <thead className={table.thead}>
                <tr>
                  {COLUMNS.map((h) => <th key={h} scope="col" className={table.th}>{h}</th>)}
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {!isMdUp ? null : items.length === 0 ? (
                  <TableEmptyRow colSpan={COLUMNS.length}>{query ? 'לא נמצאו בניינים התואמים את החיפוש' : 'אין בניינים להצגה'}</TableEmptyRow>
                ) : items.map((b) => {
                  const { price, plan } = getSubscriptionPrice(b.numApartments);
                  return (
                    <tr key={b.buildingID} {...clickableRow(() => setSelected(b), `עריכת בניין ${buildingLabel(b)}`)} className={table.tr}>
                      <td className={`${table.td} font-label text-label-lg`}>{buildingLabel(b)}</td>
                      <td className={`${table.td} text-light-on-surface-variant`}>{b.city}</td>
                      <td className={`${table.td} tabular-nums`}>{b.numFloors}</td>
                      <td className={`${table.td} tabular-nums`}>{b.numApartments}</td>
                      <td className={table.td}>
                        <div className="flex flex-col">
                          <span className="font-label text-label-lg tabular-nums" dir="ltr">₪{price}</span>
                          <span className="font-label text-label-sm text-light-on-surface-variant">{plan}</span>
                        </div>
                      </td>
                      <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>{b.zipCode || '-'}</td>
                      <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>{formatDate(b.createDate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Mobile cards: next server page of 50 on scroll */}
            <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
              {isMdUp ? null : items.length === 0 ? (
                <EmptyState icon="search_off" text={query ? 'לא נמצאו בניינים התואמים את החיפוש' : 'אין בניינים להצגה'} />
              ) : (
                <>
                  {items.map((b) => {
                    const { price, plan } = getSubscriptionPrice(b.numApartments);
                    return (
                      <article
                        key={b.buildingID}
                        {...clickableRow(() => setSelected(b), `עריכת בניין ${buildingLabel(b)}`)}
                        className="flex flex-col gap-gutter-sm p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
                      >
                        <div className="flex items-start justify-between gap-gutter-sm">
                          <div className="flex flex-col min-w-0">
                            <span className="font-title text-title-md truncate">{buildingLabel(b)}</span>
                            <span className="text-light-on-surface-variant">{b.city}{b.zipCode ? ` · ${b.zipCode}` : ''}</span>
                          </div>
                          <div className="flex flex-col items-end shrink-0">
                            <span className="font-headline text-title-md tabular-nums" dir="ltr">₪{price}</span>
                            <span className="font-label text-label-sm text-light-on-surface-variant">{plan}</span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant text-light-on-surface-variant tabular-nums">
                          <span>{b.numFloors} קומות · {b.numApartments} דירות</span>
                          <span>נוצר: {formatDate(b.createDate)}</span>
                        </div>
                      </article>
                    );
                  })}
                  <LazyListFooter
                    visible={items.length}
                    total={totalCount}
                    hasMore={hasMore}
                    onLoadMore={loadNextPage}
                    loading={loading}
                  />
                </>
              )}
            </div>
          </>
        )}
      </TableCard>

      {selected && (
        <BuildingDialog
          key={selected.buildingID}
          building={selected}
          onClose={() => setSelected(null)}
          onSaved={handleSaved}
        />
      )}
    </TablePage>
  );
}
