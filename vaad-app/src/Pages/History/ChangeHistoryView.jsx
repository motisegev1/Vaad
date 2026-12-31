import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, Dialog, Button, EmptyState, SkeletonLoader, btnOutline } from '../../components/ui/kit';
import {
  TablePage, TableToolbar, SegmentedPills, TableCard, ScrollTable, table, clickableRow, TableEmptyRow,
  PaginationFooter, LazyListFooter, useConfirm, useIsMdUp, usePagination, useLazyList, useColumnSearch, loadAllPages
} from '../../components/ui/TablePage';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { AUDIT_ACTIONS, ACTION_FILTERS, ENTITY_TYPES, fieldLabel, formatValue, formatWhen, changeSummary } from './auditLabels';

// Change history screen (AuditLogs). Shared by vaad-app (one building) and vaad-admin (all buildings):
// the caller passes how to load a page and how to restore. Same file in vaad-admin/src/components/ChangeHistoryView.jsx.
//
//   <ChangeHistoryView loadPage={(params) => api(params)} restore={(id) => api(id)} reloadKey={buildingId} />
//
// Desktop: server-paged table. Mobile: cards that load the next server page on scroll.

const MOBILE_PAGE = 50;
const ENTITY_OPTIONS = [{ value: '', label: 'כל הסוגים' }, ...ENTITY_TYPES];

const ActionPill = ({ action }) => {
  const meta = AUDIT_ACTIONS[action] || { label: action, icon: 'info', className: 'bg-light-surface-container text-light-on-surface-variant' };
  return (
    <span className={`inline-flex items-center gap-[2px] px-gutter-sm py-[2px] rounded-full font-label text-label-sm whitespace-nowrap ${meta.className}`}>
      <Icon name={meta.icon} className="text-[14px]" />
      {meta.label}
    </span>
  );
};

const itemTitle = (item) => item.entityTitle || `#${item.entityId}`;

// "חיפוש בכל העמודות" drawer
const SEARCH_COLUMNS = [
  { key: 'when', label: 'מתי', value: (i) => formatWhen(i.createdAt) },
  { key: 'who', label: 'מי', value: (i) => i.userName || 'מערכת' },
  { key: 'action', label: 'פעולה', value: (i) => (AUDIT_ACTIONS[i.action] || { label: i.action }).label, type: 'chips', options: Object.values(AUDIT_ACTIONS).map((a) => a.label) },
  { key: 'type', label: 'סוג', value: (i) => i.entityLabel },
  { key: 'item', label: 'פריט', value: itemTitle },
  { key: 'details', label: 'פרטים', value: changeSummary },
];
const BUILDING_COLUMN = { key: 'building', label: 'בניין', value: (i) => i.buildingName };
const SEARCH_PAGE = 200; // the most rows the server returns in one page

function ChangeDetailsDialog({ item, onClose, onRestore, showBuilding }) {
  const changes = item.changes || [];
  const isUpdate = item.action !== 'Deleted' && item.action !== 'Created'; // before / after columns
  const valueHeader = item.action === 'Deleted' ? 'ערך לפני המחיקה' : 'ערך';

  return (
    <Dialog
      title={`${item.entityLabel}: ${itemTitle(item)}`}
      subtitle={`${formatWhen(item.createdAt)} · ${item.userName || 'מערכת'}${showBuilding && item.buildingName ? ` · ${item.buildingName}` : ''}`}
      icon={(AUDIT_ACTIONS[item.action] || {}).icon || 'history'}
      iconTone={item.action === 'Deleted' || item.action === 'Removed' ? 'error' : 'primary'}
      onClose={onClose}
      size="sm:max-w-2xl"
      footer={(
        <div className="w-full flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-gutter-sm">
          <button type="button" onClick={onClose} className={btnOutline}>סגור</button>
          {item.canRestore && <Button data-edit icon="restore" onClick={() => onRestore(item)}>שחזר</Button>}
        </div>
      )}
    >
      <div className="flex flex-col gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <ActionPill action={item.action} />
          <span className="font-label text-label-md text-light-on-surface-variant">מזהה רשומה: <span className="font-mono tabular-nums">{item.entityId}</span></span>
        </div>

        {changes.length === 0 ? (
          <p className="font-body text-body-md text-light-on-surface-variant">
            {item.action === 'Restored' ? 'הרשומה שוחזרה מהמחיקה.' : 'אין פירוט שדות לפעולה זו.'}
          </p>
        ) : (
          <div className="rounded-md border border-light-outline-variant overflow-x-auto">
            <table className="w-full text-right font-body text-body-md">
              <thead className="bg-light-surface-container-low text-light-on-surface-variant font-label text-label-md">
                <tr>
                  <th className="px-gutter-md py-gutter-sm font-medium">שדה</th>
                  {isUpdate ? (
                    <>
                      <th className="px-gutter-md py-gutter-sm font-medium">לפני</th>
                      <th className="px-gutter-md py-gutter-sm font-medium">אחרי</th>
                    </>
                  ) : (
                    <th className="px-gutter-md py-gutter-sm font-medium">{valueHeader}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {changes.map((c) => (
                  <tr key={c.field} className="align-top">
                    <td className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface whitespace-nowrap">{fieldLabel(c.field)}</td>
                    {isUpdate ? (
                      <>
                        <td className="px-gutter-md py-gutter-sm text-light-error break-words line-through decoration-light-error/40">{formatValue(c.old)}</td>
                        <td className="px-gutter-md py-gutter-sm text-light-primary break-words">{formatValue(c.new)}</td>
                      </>
                    ) : (
                      <td className="px-gutter-md py-gutter-sm text-light-on-surface break-words">{formatValue(item.action === 'Deleted' ? c.old : c.new)}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Dialog>
  );
}

const restoreMessage = (item) => {
  if (item.action !== 'Removed') return `${item.entityLabel} "${itemTitle(item)}" ישוחזר, יחד עם כל מה שנמחק איתו באותה פעולה.`;
  const others = item.currentResidents || [];
  const base = `"${itemTitle(item)}" יוחזר, יחד עם כל השיוכים שהוסרו באותה פעולה.`;
  return others.length > 0 ? `${base} שים לב: בדירה רשומים כרגע ${others.join(', ')}. הם יישארו, והדייר יתווסף אליהם.` : base;
};

export default function ChangeHistoryView({ loadPage, restore, reloadKey, showBuilding = false, toolbarExtra = null, title = 'היסטוריית שינויים' }) {
  const isMdUp = useIsMdUp();
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [serverItems, setItems] = useState([]);
  const [serverTotal, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [confirm, confirmDialog] = useConfirm();
  const requestId = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Back to the first page when anything but the page changes
  useEffect(() => { setPage(1); }, [action, entityType, debouncedSearch, pageSize, isMdUp, reloadKey]);

  const effectivePageSize = isMdUp ? pageSize : MOBILE_PAGE;

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    loadPage({ page, pageSize: effectivePageSize, action, entityType, search: debouncedSearch })
      .then((data) => {
        if (id !== requestId.current) return;
        const rows = data?.items || [];
        // Mobile appends the next page under the cards it already shows
        setItems((prev) => (!isMdUp && page > 1 ? [...prev, ...rows] : rows));
        setTotal(data?.total || 0);
      })
      .catch((err) => { if (id === requestId.current) setError(err.message || 'שגיאה בטעינת ההיסטוריה'); })
      .finally(() => { if (id === requestId.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, effectivePageSize, action, entityType, debouncedSearch, reloadKey, refreshTick]);

  const handleRestore = useCallback(async (item) => {
    const ok = await confirm({
      tone: 'primary',
      icon: 'restore',
      title: item.action === 'Removed' ? 'החזרת דייר' : 'שחזור רשומה',
      message: restoreMessage(item),
      confirmLabel: 'שחזר'
    });
    if (!ok) return;
    try {
      const result = await restore(item.id);
      setSelected(null);
      setNotice(result?.message || 'הרשומה שוחזרה בהצלחה');
      setPage(1);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setNotice('');
      setError(err.message || 'שגיאה בשחזור הרשומה');
    }
  }, [confirm, restore]);

  // The drawer searches all the rows that match the filters above, so with an active field they are loaded and paged here
  const columnSearch = useColumnSearch(serverItems, showBuilding ? [...SEARCH_COLUMNS, BUILDING_COLUMN] : SEARCH_COLUMNS, {
    total: serverTotal,
    loadKey: JSON.stringify([action, entityType, debouncedSearch, reloadKey, refreshTick]),
    loadAll: () => loadAllPages(async (n) => {
      const data = await loadPage({ page: n, pageSize: SEARCH_PAGE, action, entityType, search: debouncedSearch });
      return { items: data?.items || [], total: data?.total || 0 };
    }, { pageSize: SEARCH_PAGE })
  });
  const found = usePagination(columnSearch.rows, { resetKeys: [columnSearch.key, columnSearch.loading] });
  const foundLazy = useLazyList(columnSearch.rows, { resetKeys: [columnSearch.key, columnSearch.loading] });
  const searching = columnSearch.active;
  const items = !searching ? serverItems : isMdUp ? found.pageItems : foundLazy.visibleItems;
  const total = searching ? found.total : serverTotal;

  const hasFilters = !!(action || entityType || debouncedSearch || searching);
  const clearFilters = () => { columnSearch.clear(); setAction(''); setEntityType(''); setSearch(''); };
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const firstLoad = searching ? columnSearch.loading : loading && items.length === 0;
  const emptyText = columnSearch.error ? 'טעינת ההיסטוריה נכשלה' : hasFilters ? 'לא נמצאו שינויים התואמים לסינון' : 'עדיין לא נרשמו שינויים';
  const colCount = showBuilding ? 7 : 6;

  return (
    <TablePage>
      <TableToolbar
        title={title}
        count={firstLoad ? undefined : total}
        search={{ value: search, onChange: setSearch, placeholder: 'חיפוש לפי שם הפריט או מזהה...' }}
        columnSearch={columnSearch}
        filters={<SegmentedPills ariaLabel="סינון לפי פעולה" options={ACTION_FILTERS} value={action} onChange={setAction} />}
      >
        <SearchableSelect
          value={entityType}
          onValueChange={setEntityType}
          options={ENTITY_OPTIONS}
          aria-label="סינון לפי סוג"
          searchPlaceholder="חיפוש סוג..."
          className="w-40"
          triggerClassName="!rounded-full"
        />
        {toolbarExtra}
        {hasFilters && (
          <button type="button" onClick={clearFilters} className={`${btnOutline} !min-h-0 h-10 rounded-full text-light-on-surface-variant`} aria-label="נקה מסננים">
            <Icon name="filter_alt_off" />
            <span className="font-label text-label-md">נקה</span>
          </button>
        )}
      </TableToolbar>

      {(notice || error) && (
        <div
          role={error ? 'alert' : 'status'}
          className={`shrink-0 px-gutter-md py-gutter-sm rounded-md font-label text-label-lg flex items-center gap-gutter-sm ${
            error ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-primary-soft text-light-on-primary-soft'
          }`}
        >
          <Icon name={error ? 'error' : 'check_circle'} />
          <span className="flex-1">{error || notice}</span>
          <button type="button" onClick={() => { setError(''); setNotice(''); }} aria-label="סגור הודעה" className="inline-flex">
            <Icon name="close" />
          </button>
        </div>
      )}

      <TableCard
        footer={(
          <PaginationFooter
            page={page}
            pageSize={pageSize}
            total={total}
            totalPages={totalPages}
            setPage={setPage}
            setPageSize={setPageSize}
            {...(searching ? found : {})}
            unit="שינויים"
            desktopOnly
          />
        )}
      >
        {firstLoad ? (
          <>
            <SkeletonLoader label="טוען היסטוריית שינויים..." variant="table" columns={colCount} rows={10} bare className="hidden md:flex" />
            <SkeletonLoader label="טוען היסטוריית שינויים..." rows={6} bare className="md:hidden" />
          </>
        ) : (
          <>
            {/* Desktop table */}
            <ScrollTable className="hidden md:flex">
              <thead className={table.thead}>
                <tr>
                  <th className={table.th}>מתי</th>
                  <th className={table.th}>מי</th>
                  <th className={table.th}>פעולה</th>
                  <th className={table.th}>סוג</th>
                  <th className={table.th}>פריט</th>
                  <th className={table.th}>פרטים</th>
                  {showBuilding && <th className={table.th}>בניין</th>}
                </tr>
              </thead>
              <tbody className={`${table.tbody} ${loading && !searching ? 'opacity-60' : ''}`}>
                {items.length === 0 ? (
                  <TableEmptyRow colSpan={colCount}>{emptyText}</TableEmptyRow>
                ) : items.map((item) => (
                  <tr key={item.id} {...clickableRow(() => setSelected(item), `פרטי שינוי: ${itemTitle(item)}`)} className={table.tr}>
                    <td className={`${table.td} font-mono text-mono-md tabular-nums whitespace-nowrap`} dir="ltr">{formatWhen(item.createdAt)}</td>
                    <td className={table.td}>{item.userName || <span className="text-light-on-surface-variant">מערכת</span>}</td>
                    <td className={table.td}><ActionPill action={item.action} /></td>
                    <td className={`${table.td} whitespace-nowrap`}>{item.entityLabel}</td>
                    <td className={`${table.td} font-label text-label-lg text-light-on-surface max-w-[220px] truncate`}>{itemTitle(item)}</td>
                    <td className={`${table.td} text-light-on-surface-variant max-w-[260px] truncate`}>{changeSummary(item)}</td>
                    {showBuilding && <td className={`${table.td} text-light-on-surface-variant max-w-[200px] truncate`}>{item.buildingName || '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </ScrollTable>

            {/* Mobile cards */}
            <div className="md:hidden flex flex-col divide-y divide-light-outline-variant">
              {items.length === 0 ? (
                <EmptyState icon={hasFilters ? 'search_off' : 'history'} text={emptyText} />
              ) : items.map((item) => (
                <div key={item.id} {...clickableRow(() => setSelected(item), `פרטי שינוי: ${itemTitle(item)}`)} className="px-gutter-md py-gutter-sm flex flex-col gap-[2px] cursor-pointer hover:bg-light-surface-container-low">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-label text-label-lg text-light-on-surface truncate">{item.entityLabel}: {itemTitle(item)}</span>
                    <ActionPill action={item.action} />
                  </div>
                  <span className="font-label text-label-sm text-light-on-surface-variant truncate">{changeSummary(item)}</span>
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {formatWhen(item.createdAt)} · {item.userName || 'מערכת'}{showBuilding && item.buildingName ? ` · ${item.buildingName}` : ''}
                  </span>
                </div>
              ))}
              <LazyListFooter
                visible={items.length}
                total={total}
                hasMore={items.length < total}
                onLoadMore={() => setPage((p) => p + 1)}
                loading={loading}
                {...(searching ? { visible: foundLazy.visible, hasMore: foundLazy.hasMore, onLoadMore: foundLazy.loadMore, loading: false } : {})}
              />
            </div>
          </>
        )}
      </TableCard>

      {selected && (
        <ChangeDetailsDialog item={selected} onClose={() => setSelected(null)} onRestore={handleRestore} showBuilding={showBuilding} />
      )}
      {confirmDialog}
    </TablePage>
  );
}
