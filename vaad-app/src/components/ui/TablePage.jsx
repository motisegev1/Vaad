// Table-first page building blocks (RTL, Tailwind). One structure for every management table:
//
//   <TablePage>
//     <TableToolbar title="ניהול הוצאות" count={258} search={{ value, onChange, placeholder }}
//                   filters={<SegmentedPills ... />} actions={<>...export... <Button icon="add">הוספה</Button></>} />
//     <TableCard footer={<PaginationFooter {...pager} unit="הוצאות" summary="סה״כ ₪12,400" />}>
//       <table className={table.table}>
//         <thead className={table.thead}><tr><th className={table.th}>...</th></tr></thead>
//         <tbody className={table.tbody}>
//           {pager.pageItems.map((row) => <tr key={row.id} {...clickableRow(() => openEdit(row))} className={table.tr}>...</tr>)}
//         </tbody>
//       </table>
//     </TableCard>
//   </TablePage>
//
// - TablePage fills the height of the app's <main> (Layout.module.css: .contentWrapper:has(> [data-table-page])),
//   so the page itself does not scroll: only the table body scrolls, the pagination footer stays at the bottom.
// - No action column in rows: a row click opens the edit dialog, which holds edit + delete (useConfirm for delete).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, btnOutline } from './kit';
import Spinner from './Spinner';
import { confirmAction } from './feedback';

/* ---------- page shell ---------- */

export function TablePage({ children, className = '' }) {
  return (
    <div data-table-page className={`tw w-full min-w-0 overflow-x-hidden flex-1 min-h-0 flex flex-col gap-gutter-md font-body text-light-on-surface ${className}`} dir="rtl">
      {children}
    </div>
  );
}

/* ---------- unified one-row toolbar ---------- */

export function TableSearch({ value, onChange, placeholder = 'חיפוש...', className = '' }) {
  return (
    <label className={`relative flex items-center w-full sm:w-64 ${className}`}>
      <span className="sr-only">{placeholder}</span>
      <Icon name="search" className="absolute right-3 text-[18px] text-light-on-surface-variant pointer-events-none" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-10 pr-9 pl-3 rounded-full border border-light-outline-variant bg-light-surface-container-lowest text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
      />
    </label>
  );
}

// Desktop: one wrapping row (title · search · filters · actions on the left).
// Mobile: row 1 = title + actions (the actions move to their own line when both do not fit); row 2 = search; row 3 = filters in one
// horizontally scrolling line (no wrapping). Dropdown menus belong in `actions` (the filter row clips overflow).
export function TableToolbar({ title, count, search, filters, actions, children }) {
  const countText = count !== undefined && count !== null ? ` (${Number(count).toLocaleString('he-IL')})` : '';
  const hasFilters = !!(filters || children);
  return (
    <header className="shrink-0 min-w-0 flex flex-col gap-gutter-sm md:flex-row md:flex-wrap md:items-center md:gap-x-gutter-md md:gap-y-gutter-sm">
      <div className="flex flex-wrap items-center gap-gutter-sm min-w-0 md:contents">
        <h1 className="min-w-0 truncate font-headline text-title-lg md:text-headline-md text-light-on-surface md:whitespace-nowrap">
          {title}
          {countText && <span className="text-light-on-surface-variant font-semibold tabular-nums">{countText}</span>}
        </h1>
        {actions && <div className="flex flex-wrap items-center justify-end gap-gutter-sm ms-auto md:order-last">{actions}</div>}
      </div>
      {search && <TableSearch {...search} />}
      {hasFilters && (
        <div className="-mx-gutter-md px-gutter-md md:mx-0 md:px-0 flex items-center gap-gutter-sm flex-nowrap overflow-x-auto md:flex-wrap md:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0">
          {filters}
          {children}
        </div>
      )}
    </header>
  );
}
/*
 * The single "פעולות נוספות" menu for a toolbar's secondary actions. The toolbar keeps only the primary button + this menu.
 *   <ToolbarMenu groups={[
 *     [{ key: 'export-all', icon: 'download', label: 'ייצוא הכל לאקסל', meta: 120, onSelect: ... }],
 *     [{ key: 'columns', icon: 'view_column', label: 'עמודות גלויות', onSelect: ..., desktopOnly: true }],
 *   ]} />
 * Groups are separated by a thin divider; empty groups / falsy items are skipped.
 * Item: { key, icon, label, onSelect, meta?, disabled?, danger?, desktopOnly? }
 * Placed last in `actions` it is the leftmost button (RTL); the menu opens aligned to its left edge.
 */
export function ToolbarMenu({ groups, label = 'פעולות נוספות', busy = false }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const visibleGroups = groups.map((g) => (g || []).filter(Boolean)).filter((g) => g.length > 0);
  if (visibleGroups.length === 0) return null;

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`${btnOutline} whitespace-nowrap`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={busy || undefined}
      >
        <span>{label}</span>
        {busy ? <Spinner size="sm" decorative /> : <Icon name="expand_more" className={`transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>
      {open && (
        <div
          role="menu"
          data-ui-popover=""
          className="absolute left-0 top-full mt-gutter-xs z-50 w-64 p-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg flex flex-col"
        >
          {visibleGroups.map((group, gi) => (
            <React.Fragment key={group[0].key}>
              {gi > 0 && <div role="separator" className="my-gutter-xs border-t border-light-outline-variant" />}
              {group.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => { setOpen(false); item.onSelect(); }}
                  className={`${item.desktopOnly ? 'hidden md:flex' : 'flex'} w-full items-center gap-gutter-sm px-gutter-md py-gutter-sm min-h-[40px] rounded text-right font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-50 disabled:cursor-not-allowed ${
                    item.danger ? 'text-light-error' : 'text-light-on-surface'
                  }`}
                >
                  <Icon name={item.icon} className={item.danger ? 'text-light-error' : 'text-light-primary'} />
                  <span className="flex-1">{item.label}</span>
                  {item.meta !== undefined && item.meta !== null && (
                    <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">{item.meta}</span>
                  )}
                </button>
              ))}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

export function SegmentedPills({ options, value, onChange, ariaLabel = 'סינון' }) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-light-surface-container-low border border-light-outline-variant">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`h-8 px-3 rounded-full text-label-md font-label whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
              active ? 'bg-light-surface-container-lowest text-light-on-primary-soft shadow-sm border border-light-outline-variant' : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            {opt.label}
            {opt.count !== undefined && <span className="tabular-nums opacity-70"> ({opt.count})</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- table card ---------- */

export function TableCard({ children, footer, className = '' }) {
  return (
    <section className={`flex-1 min-h-[18rem] flex flex-col justify-between overflow-hidden rounded-xl border border-light-outline-variant bg-light-surface-container-lowest ${className}`}>
      <div data-scroll-root className="flex-1 min-h-0 overflow-auto">{children}</div>
      {footer}
    </section>
  );
}

// Shared class names so every table looks the same.
export const table = {
  table: 'w-full text-right border-collapse text-body-md',
  thead: 'sticky top-0 z-10 bg-light-surface-container-low',
  th: 'px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap border-b border-light-outline-variant',
  tbody: 'divide-y divide-light-outline-variant',
  tr: 'cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:bg-light-primary-soft transition-colors',
  td: 'px-gutter-md py-gutter-sm align-middle',
  empty: 'px-gutter-md py-section text-center text-light-on-surface-variant',
};

// Row = button: click / Enter / Space opens the record. Clicks on inner links, buttons or inputs are ignored.
export function clickableRow(onOpen, label) {
  return {
    tabIndex: 0,
    role: 'button',
    'aria-label': label,
    onClick: (e) => {
      if (e.target.closest('a,button,input,select,textarea,label')) return;
      onOpen();
    },
    onKeyDown: (e) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); }
    },
  };
}

export function TableEmptyRow({ colSpan, children = 'לא נמצאו רשומות' }) {
  return (
    <tr>
      <td colSpan={colSpan} className={table.empty}>{children}</td>
    </tr>
  );
}

/* ---------- pagination ---------- */

export function usePagination(items, { initialPageSize = 25, resetKeys = [] } = {}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Back to page 1 when the filters/search change
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, resetKeys);
  // Clamp when the list shrinks
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);

  const pageItems = useMemo(() => items.slice((page - 1) * pageSize, page * pageSize), [items, page, pageSize]);
  const setPageSize = useCallback((size) => { setPageSizeState(size); setPage(1); }, []);

  return { pageItems, page, setPage, pageSize, setPageSize, total, totalPages };
}

// Compact RTL pager: « ‹ 1-25 › »  (right to left: first, previous, range, next, last).
// No page numbers and no text buttons. Range end comes from `total` when known, else from `itemCount`
// (the rows on the current page, for server-paged lists that don't report a total).
export function CompactPager({ page, totalPages, pageSize, total, itemCount, onPageChange, disabled = false, className = '' }) {
  const pages = Math.max(1, totalPages || 1);
  const hasRows = total != null ? total > 0 : (itemCount ?? 0) > 0;
  const from = hasRows ? (page - 1) * pageSize + 1 : 0;
  const to = !hasRows ? 0 : total != null ? Math.min(page * pageSize, total) : from + itemCount - 1;
  const atFirst = disabled || page <= 1;
  const atLast = disabled || page >= pages;
  const btn = (off) => `tw inline-flex items-center justify-center w-7 h-7 rounded-md text-brand text-[15px] leading-none transition-colors hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${off ? 'opacity-50 cursor-not-allowed pointer-events-none' : ''}`;
  // Guillemets are bidi-mirrored: pin them LTR so the glyph shown is the one written.
  const glyph = (ch) => <span aria-hidden="true" dir="ltr">{ch}</span>;
  return (
    <nav aria-label="דפדוף" dir="rtl" className={`tw inline-flex items-center gap-1 ${className}`}>
      <button type="button" aria-label="ראשון" className={btn(atFirst)} disabled={atFirst} onClick={() => onPageChange(1)}>{glyph('»')}</button>
      <button type="button" aria-label="הקודם" className={btn(atFirst)} disabled={atFirst} onClick={() => onPageChange(page - 1)}>{glyph('›')}</button>
      <span className="min-w-[3.5rem] px-1 text-center text-label-md font-label text-light-on-surface tabular-nums" dir="ltr" aria-live="polite">
        {totalPages ? `${page} / ${pages}` : hasRows ? `${from}-${to}` : '0'}
      </span>
      <button type="button" aria-label="הבא" className={btn(atLast)} disabled={atLast} onClick={() => onPageChange(page + 1)}>{glyph('‹')}</button>
      <button type="button" aria-label="אחרון" className={btn(atLast)} disabled={atLast} onClick={() => onPageChange(pages)}>{glyph('«')}</button>
    </nav>
  );
}

// Footer pinned to the bottom of a table card (shrink-0 border-t). Always rendered, also with a single page.
// Three slots (RTL): info on the right, `middle` centered, pager on the left. Stacks on narrow screens.
export function PagerFooter({ children, middle, pager, className = '' }) {
  return (
    <footer dir="rtl" className={`tw shrink-0 border-t border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-gutter-sm ${className}`}>
      <div className="flex flex-wrap items-center gap-gutter-md text-body-md text-light-on-surface-variant">{children}</div>
      <div className="flex items-center justify-center text-body-md text-light-on-surface-variant">{middle}</div>
      <div className="flex items-center justify-end">{pager}</div>
    </footer>
  );
}

// Always visible (also with one page: all arrows are just disabled).
// `desktopOnly`: hidden below md, for lists whose mobile cards lazy-load on scroll (useLazyList + LazyListFooter).
export function PaginationFooter({ page, pageSize, total, totalPages, setPage, setPageSize, pageSizeOptions = [10, 25, 50], unit = 'רשומות', summary, desktopOnly = false, className = '' }) {
  return (
    <PagerFooter
      className={`${desktopOnly ? 'hidden md:grid' : ''} ${className}`}
      pager={<CompactPager page={page} totalPages={totalPages} pageSize={pageSize} total={total} onPageChange={setPage} />}
      middle={
        <label className="inline-flex items-center gap-1.5">
          <span>שורות בעמוד</span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="h-8 px-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface tabular-nums focus:outline-none focus:border-light-primary"
          >
            {pageSizeOptions.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      }
    >
      <span>
        סה״כ <span className="tabular-nums">{total.toLocaleString('he-IL')}</span> {unit}
      </span>
      {summary && <span className="font-semibold text-light-on-surface">{summary}</span>}
    </PagerFooter>
  );
}

/* ---------- mobile lazy load (below md) ---------- */
//
// Desktop keeps the paged table + <PaginationFooter desktopOnly />. Mobile shows cards that grow on scroll:
//
//   const lazy = useLazyList(filteredRows, { resetKeys: [search, filter, sort] });
//   <div className="md:hidden ...">
//     {lazy.visibleItems.map(...)}
//     <LazyListFooter {...lazy} />
//   </div>

export const LAZY_STEP = 50;

export function useMediaQuery(query) {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener ? mql.addEventListener('change', onChange) : mql.addListener(onChange);
    return () => (mql.removeEventListener ? mql.removeEventListener('change', onChange) : mql.removeListener(onChange));
  }, [query]);
  return matches;
}

// Tailwind `md` (768px) and up.
export const useIsMdUp = () => useMediaQuery('(min-width: 768px)');

// Client-side progressive list: first `step` items, then `step` more each time loadMore() runs.
// Back to the first chunk when any of `resetKeys` changes (search, filters, sort).
export function useLazyList(items, { step = LAZY_STEP, resetKeys = [] } = {}) {
  const [visibleCount, setVisibleCount] = useState(step);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setVisibleCount(step); }, resetKeys);

  const total = items.length;
  const visibleItems = useMemo(() => items.slice(0, visibleCount), [items, visibleCount]);
  const loadMore = useCallback(() => setVisibleCount((prev) => prev + step), [step]);

  return { visibleItems, visible: Math.min(visibleCount, total), total, hasMore: visibleCount < total, loadMore };
}

// Nearest ancestor that really scrolls; null (the viewport) when none does.
function scrollParentOf(el) {
  for (let node = el?.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

// Bottom of a mobile card list: a sentinel that calls onLoadMore() ~200px before it scrolls into view,
// plus a quiet status line. `loading` (for lists fed page by page from an API) pauses the sentinel.
export function LazyListFooter({ visible, total, hasMore, loadMore, onLoadMore, loading = false, rootMargin = '200px', className = '' }) {
  const ref = useRef(null);
  const load = onLoadMore || loadMore;

  useEffect(() => {
    const el = ref.current;
    if (!el || !hasMore || loading || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) load(); },
      { root: scrollParentOf(el), rootMargin }
    );
    observer.observe(el);
    return () => observer.disconnect();
    // `visible` in the deps re-observes after each chunk: if the sentinel is still in range, the next chunk loads too.
  }, [hasMore, loading, load, rootMargin, visible]);

  if (!total) return null;
  const fmt = (n) => Number(n).toLocaleString('he-IL');

  return (
    <div ref={ref} dir="rtl" className={`tw flex items-center justify-center gap-gutter-xs py-gutter-sm text-label-md font-label text-light-on-surface-variant ${className}`}>
      {hasMore ? (
        <>
          <Spinner size="sm" decorative />
          <span aria-live="polite">
            מציג <span className="tabular-nums">{fmt(visible)}</span> מתוך <span className="tabular-nums">{fmt(total)}</span> • גלול לטעינת המקטע הבא
          </span>
        </>
      ) : (
        <span aria-live="polite">
          מציג <span className="tabular-nums">{fmt(total)}</span> מתוך <span className="tabular-nums">{fmt(total)}</span>
        </span>
      )}
    </div>
  );
}

/* ---------- delete confirmation (replaces window.confirm) ---------- */

// const [confirm, confirmDialog] = useConfirm();
// if (await confirm({ title: 'מחיקת הוצאה', message: 'ההוצאה תימחק לצמיתות.', confirmLabel: 'מחק הוצאה' })) { ... }
// Non-destructive confirmation: confirm({ tone: 'primary', icon: 'help', title, message, confirmLabel }).
// Kept for existing screens: it now opens the global branded dialog (feedback.jsx -> confirmAction), so
// `confirmDialog` is always null and rendering it is harmless. New code can call confirmAction directly.
export function useConfirm() {
  return [confirmAction, null];
}
