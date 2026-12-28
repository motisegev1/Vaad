import React, { useCallback, useEffect, useState } from 'react';
import { Button, EmptyState, SkeletonLoader } from '../../components/ui/kit';
import {
  TablePage, TableToolbar, TableCard, table, clickableRow, TableEmptyRow,
  PagerFooter, CompactPager, LazyListFooter, LAZY_STEP, useIsMdUp,
  usePagination, useLazyList, useColumnSearch, loadAllPages,
} from '../../components/ui/TablePage';
import StatusPill from '../../components/StatusPill';
import { FormError } from '../../components/Field';
import { getSuppliers } from '../../api';
import { fmtNumber } from '../../lib/format';
import SupplierDialog, { splitServiceTypes } from './SupplierDialog';

// Server-paged list (api/Supplier?page&pageSize&search -> { items, totalCount, totalPages }).
// Desktop: one page at a time + compact pager. Mobile: cards, the next server page is appended on scroll.
const DESKTOP_PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

// "חיפוש בכל העמודות" drawer
const SEARCH_COLUMNS = [
  { key: 'name', label: 'שם הספק', value: (s) => s.name },
  { key: 'contact', label: 'איש קשר', value: (s) => s.contactPerson },
  { key: 'phone', label: 'טלפון', value: (s) => s.phone },
  { key: 'email', label: 'אימייל', value: (s) => s.email },
  { key: 'service', label: 'סוגי שירות', value: (s) => splitServiceTypes(s.serviceType) },
  { key: 'priority', label: 'עדיפות', value: (s) => s.priority, exact: true },
];
const SEARCH_PAGE = 200;

const priorityTone = (p) => (p <= 3 ? 'error' : p <= 6 ? 'warning' : 'neutral');

function PriorityPill({ value }) {
  return (
    <StatusPill tone={priorityTone(value)} className="tabular-nums">
      <span className="sr-only">עדיפות </span>{value}
    </StatusPill>
  );
}

function ServiceTypeTags({ value }) {
  const types = splitServiceTypes(value);
  if (types.length === 0) return <span className="text-light-on-surface-variant">-</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {types.map((t, i) => <StatusPill key={`${t}-${i}`} tone="info">{t}</StatusPill>)}
    </div>
  );
}

export default function SuppliersPage() {
  const isMdUp = useIsMdUp();
  const [searchInput, setSearchInput] = useState('');
  // One state object so a search / mode change resets the page in the same update (no double fetch).
  // append: mobile lazy load, the fetched page is added to the list instead of replacing it.
  const [params, setParams] = useState(() => ({
    query: '', page: 1, pageSize: isMdUp ? DESKTOP_PAGE_SIZE : LAZY_STEP, append: false,
  }));
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState({ items: [], totalCount: 0, totalPages: 0 });
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // { supplier } | null

  // Debounced server search, back to the first page / chunk
  useEffect(() => {
    const query = searchInput.trim();
    const timer = setTimeout(() => {
      setParams((p) => (p.query === query ? p : { ...p, query, page: 1, append: false }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Crossing the md breakpoint switches between paged table and lazy cards
  useEffect(() => {
    const pageSize = isMdUp ? DESKTOP_PAGE_SIZE : LAZY_STEP;
    setParams((p) => (p.pageSize === pageSize ? p : { ...p, pageSize, page: 1, append: false }));
  }, [isMdUp]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getSuppliers(params.page, params.pageSize, params.query)
      .then((result) => {
        if (cancelled) return;
        const items = Array.isArray(result?.items) ? result.items : [];
        setData((prev) => {
          let merged = items;
          if (params.append) {
            const seen = new Set(prev.items.map((s) => s.supplierID));
            merged = [...prev.items, ...items.filter((s) => !seen.has(s.supplierID))];
          }
          return {
            items: merged,
            totalCount: result?.totalCount ?? merged.length,
            totalPages: result?.totalPages ?? 0,
          };
        });
        setLoaded(true);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'טעינת הספקים נכשלה');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [params, reloadKey]);

  // Desktop: stay inside the range after a delete shrank the list
  useEffect(() => {
    if (!loading && !params.append && params.page > Math.max(1, data.totalPages)) {
      setParams((p) => ({ ...p, page: Math.max(1, data.totalPages) }));
    }
  }, [loading, params.append, params.page, data.totalPages]);

  const setPage = (page) => setParams((p) => ({ ...p, page, append: false }));
  const loadNextChunk = useCallback(() => {
    setParams((p) => ({ ...p, page: p.page + 1, append: true }));
  }, []);

  // After save / delete: desktop reloads the current page, mobile starts over from the first chunk.
  const reload = () => {
    setParams((p) => (p.append ? { ...p, page: 1, append: false } : p));
    setReloadKey((k) => k + 1);
  };

  // The drawer searches all the suppliers, so with an active field they are loaded once and paged here
  const columnSearch = useColumnSearch(data.items, SEARCH_COLUMNS, {
    total: data.totalCount,
    loadKey: JSON.stringify([params.query, reloadKey]),
    loadAll: () => loadAllPages(async (n) => {
      const result = await getSuppliers(n, SEARCH_PAGE, params.query);
      const rows = Array.isArray(result?.items) ? result.items : [];
      return { items: rows, total: result?.totalCount ?? rows.length };
    }, { pageSize: SEARCH_PAGE }),
  });
  const searching = columnSearch.active;
  const found = usePagination(columnSearch.rows, { initialPageSize: DESKTOP_PAGE_SIZE, resetKeys: [columnSearch.key] });
  const foundLazy = useLazyList(columnSearch.rows, { resetKeys: [columnSearch.key] });
  const items = !searching ? data.items : isMdUp ? found.pageItems : foundLazy.visibleItems;
  const totalCount = searching ? found.total : data.totalCount;
  const totalPages = searching ? found.totalPages : data.totalPages;
  const showSkeleton = searching ? columnSearch.loading : loading && !params.append;
  const hasMore = items.length < totalCount && !error;
  const emptyText = columnSearch.error ? 'טעינת הספקים נכשלה' : params.query || searching ? 'לא נמצאו ספקים התואמים את החיפוש' : 'אין ספקים להצגה';
  const open = (supplier) => setDialog({ supplier });

  return (
    <TablePage>
      <TableToolbar
        title="ניהול ספקים"
        count={loaded ? totalCount : undefined}
        search={{ value: searchInput, onChange: setSearchInput, placeholder: 'חפש ספק...' }}
        columnSearch={columnSearch}
        actions={<Button icon="add" onClick={() => setDialog({ supplier: null })}>הוסף ספק</Button>}
      />

      <FormError>{error}</FormError>

      <TableCard
        footer={
          <PagerFooter
            className="hidden md:grid"
            pager={
              <CompactPager
                page={searching ? found.page : params.page}
                totalPages={totalPages}
                pageSize={searching ? found.pageSize : params.pageSize}
                total={totalCount}
                itemCount={items.length}
                onPageChange={searching ? found.setPage : setPage}
                disabled={searching ? columnSearch.loading : loading}
              />
            }
          >
            <span>סה״כ <span className="tabular-nums">{fmtNumber(totalCount)}</span> ספקים</span>
          </PagerFooter>
        }
      >
        {showSkeleton ? (
          <SkeletonLoader bare label="טוען ספקים..." variant="table" columns={6} rows={8} />
        ) : (
          <>
            {/* Desktop table */}
            <table className={`${table.table} hidden md:table`}>
              <thead className={table.thead}>
                <tr>
                  {['שם הספק', 'איש קשר', 'טלפון', 'אימייל', 'סוגי שירות', 'עדיפות'].map((h) => (
                    <th key={h} scope="col" className={table.th}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {items.length === 0 ? (
                  <TableEmptyRow colSpan={6}>{emptyText}</TableEmptyRow>
                ) : items.map((s) => (
                  <tr key={s.supplierID} {...clickableRow(() => open(s), `עריכת ספק ${s.name}`)} className={table.tr}>
                    <td className={`${table.td} font-label text-label-lg`}>{s.name}</td>
                    <td className={`${table.td} text-light-on-surface-variant`}>{s.contactPerson || '-'}</td>
                    <td className={`${table.td} tabular-nums`}>
                      {s.phone ? <a href={`tel:${s.phone}`} dir="ltr" className="hover:underline">{s.phone}</a> : '-'}
                    </td>
                    <td className={table.td}>
                      {s.email ? <a href={`mailto:${s.email}`} dir="ltr" className="hover:underline break-all">{s.email}</a> : '-'}
                    </td>
                    <td className={`${table.td} max-w-xs`}><ServiceTypeTags value={s.serviceType} /></td>
                    <td className={table.td}><PriorityPill value={s.priority} /></td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile cards, next server page appended on scroll */}
            <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
              {items.length === 0 ? (
                <EmptyState icon="search_off" text={emptyText} />
              ) : (
                <>
                  {items.map((s) => (
                    <article
                      key={s.supplierID}
                      {...clickableRow(() => open(s), `עריכת ספק ${s.name}`)}
                      className="flex flex-col gap-gutter-sm p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
                    >
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <div className="flex flex-col min-w-0">
                          <span className="font-title text-title-md truncate">{s.name}</span>
                          {s.contactPerson && <span className="text-light-on-surface-variant truncate">{s.contactPerson}</span>}
                        </div>
                        <PriorityPill value={s.priority} />
                      </div>
                      <ServiceTypeTags value={s.serviceType} />
                      {(s.phone || s.email) && (
                        <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 pt-gutter-sm border-t border-light-outline-variant text-light-on-surface-variant">
                          {s.phone && <a href={`tel:${s.phone}`} dir="ltr" className="tabular-nums hover:underline">{s.phone}</a>}
                          {s.email && <a href={`mailto:${s.email}`} dir="ltr" className="break-all hover:underline">{s.email}</a>}
                        </div>
                      )}
                    </article>
                  ))}
                  <LazyListFooter
                    visible={items.length}
                    total={totalCount}
                    hasMore={hasMore}
                    onLoadMore={searching ? foundLazy.loadMore : loadNextChunk}
                    loading={!searching && loading}
                  />
                </>
              )}
            </div>
          </>
        )}
      </TableCard>

      {dialog && (
        <SupplierDialog
          supplier={dialog.supplier}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); reload(); }}
        />
      )}
    </TablePage>
  );
}
