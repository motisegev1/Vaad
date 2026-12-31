// Table-first page building blocks (RTL, Tailwind). One structure for every management table:
//
//   <TablePage>
//     <TableToolbar title="ניהול הוצאות" count={258} search={{ value, onChange, placeholder }}
//                   filters={<SegmentedPills ... />} actions={<><ToolbarMenu ... /><Button icon="add">הוספה</Button></>} />
//     <TableCard footer={<PaginationFooter {...pager} unit="הוצאות" summary="סה״כ ₪12,400" />}>
//       <ScrollTable className="hidden md:flex">
//         <thead className={table.thead}><tr><th className={table.th}>...</th></tr></thead>
//         <tbody className={table.tbody}>
//           {pager.pageItems.map((row) => <tr key={row.id} {...clickableRow(() => openEdit(row))} className={table.tr}>...</tr>)}
//         </tbody>
//       </ScrollTable>
//     </TableCard>
//   </TablePage>
//
// - TablePage fills the height of the app's <main> (Layout.module.css: .contentWrapper:has(> [data-table-page])),
//   so the page itself does not scroll: only the table body scrolls, the pagination footer stays at the bottom.
// - No action column in rows: a row click opens the edit dialog, which holds edit + delete (useConfirm for delete).
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, btnOutline } from './kit';
import Spinner from './Spinner';
import { confirmAction } from './feedback';
import { ColumnSearchButton } from './TableColumnSearch';

export { useColumnSearch, loadAllPages, ColumnSearchButton } from './TableColumnSearch';

/* ---------- page shell ---------- */

export function TablePage({ children, className = '' }) {
  return (
    <div data-table-page className={`tw w-full min-w-0 overflow-x-hidden flex-1 min-h-0 flex flex-col gap-gutter-sm md:gap-2.5 font-body text-light-on-surface ${className}`} dir="rtl">
      {children}
    </div>
  );
}

/* ---------- title row + filter bar ---------- */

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

// Two rows above every table, the same on all screens:
//   1. TableHeader: title + count badge on the right, the actions on the left (ToolbarMenu first, the primary button last,
//      so the primary button is always in the same place).
//   2. TableFilterBar: one white card. Right: search, column search, quick filters. Left: dropdowns and secondary filters.
// TableToolbar renders both. A screen with something between them (summary cards) uses the two parts itself.
export function TableHeader({ title, count, note, actions }) {
  return (
    <header className="shrink-0 min-w-0 flex flex-wrap items-center justify-between gap-4 max-md:gap-gutter-sm">
      <div className="flex items-center gap-gutter-sm min-w-0 max-w-full min-h-[40px]">
        <h1 className="min-w-0 truncate font-headline text-title-lg md:text-headline-md text-light-on-surface">{title}</h1>
        {count !== undefined && count !== null && (
          <span data-count-badge="" className="shrink-0 px-2.5 py-0.5 rounded-full border border-light-outline-variant bg-light-surface-container font-label text-label-md text-light-on-surface-variant tabular-nums">
            {Number(count).toLocaleString('he-IL')}
          </span>
        )}
        {note && <span className="hidden lg:block min-w-0 truncate text-body-md text-light-on-surface-variant">{note}</span>}
      </div>
      {actions && <div className="flex flex-wrap items-center justify-end gap-gutter-sm ms-auto">{actions}</div>}
    </header>
  );
}

// One compact height (36px) and shape for every control in the bar, from tablet width up; phones keep the larger touch targets
const compactControls = 'md:[&_label_input]:h-9 md:[&_[role=group]>button]:h-7 md:[&_[role=group]>button]:px-2.5 md:[&_[role=group]]:p-[3px] '
  + 'md:[&_[role=combobox]]:min-h-[36px] md:[&_[role=combobox]]:py-1.5 [&_[role=combobox]]:rounded-full md:[&_[data-column-search-button]]:min-h-[36px] md:[&_[data-column-search-button]]:py-1.5';

export function TableFilterBar({ search, columnSearch, filters, children }) {
  const secondary = React.Children.toArray(children);
  if (!search && !columnSearch && !filters && secondary.length === 0) return null;
  return (
    <section
      aria-label="חיפוש וסינון"
      data-filter-bar=""
      className={`shrink-0 min-w-0 p-2.5 flex flex-wrap items-center justify-between gap-3 max-md:gap-gutter-sm rounded-xl border border-light-outline-variant bg-light-surface-container-lowest shadow-sm ${compactControls}`}
    >
      <div className="flex flex-wrap items-center gap-gutter-sm min-w-0 max-md:w-full">
        {(search || columnSearch) && (
          <div className="flex items-center gap-gutter-sm min-w-0 max-md:w-full">
            {search && <TableSearch {...search} className={`flex-1 min-w-0 md:flex-none md:w-56 ${search.className || ''}`} />}
            {columnSearch && <ColumnSearchButton search={columnSearch} />}
          </div>
        )}
        {filters}
      </div>
      {secondary.length > 0 && <div className="flex flex-wrap items-center gap-gutter-sm min-w-0 empty:hidden">{secondary}</div>}
    </section>
  );
}

// `columnSearch` (from useColumnSearch) adds the "חיפוש בכל העמודות" button and its drawer next to the search.
export function TableToolbar({ title, count, note, actions, ...bar }) {
  return (
    <>
      <TableHeader title={title} count={count} note={note} actions={actions} />
      <TableFilterBar {...bar} />
    </>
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
 * compact: an icon-only button (phones, MobileHeader).
 * Placed first in `actions`: the primary button after it stays the leftmost one (RTL). The menu opens aligned to its left edge.
 */
export function ToolbarMenu({ groups, label = 'פעולות נוספות', busy = false, compact = false }) {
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
        className={compact
          ? 'w-9 h-9 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40'
          : `${btnOutline} whitespace-nowrap`}
        aria-label={compact ? label : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={busy || undefined}
      >
        {!compact && <span>{label}</span>}
        {busy ? <Spinner size="sm" decorative /> : compact ? <Icon name="more_vert" /> : <Icon name="expand_more" className={`transition-transform ${open ? 'rotate-180' : ''}`} />}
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
                  data-edit={item.edit ? '' : undefined}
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
    <div role="group" aria-label={ariaLabel} className="inline-flex max-w-full items-center gap-1 p-1 rounded-full bg-light-surface-container-low border border-light-outline-variant overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`shrink-0 h-8 px-3 rounded-full text-label-md font-label whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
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

/* ---------- table with a fixed header ---------- */

const allCells = (row) => [...row.cells].filter((cell) => cell.getClientRects().length > 0); // without columns hidden by CSS

// Natural column widths of a table: 'min-content' (as narrow as the text allows) or 'max-content' (nothing wraps)
function naturalWidths(tableEl, size) {
  const row = [...tableEl.rows].find((r) => [...r.cells].every((cell) => cell.colSpan === 1));
  if (!row) return [];
  tableEl.style.setProperty('width', size, 'important'); // the w-full class is !important as well
  return allCells(row).map((cell) => cell.getBoundingClientRect().width);
}

const widest = (a, b) => a.map((width, i) => Math.ceil(Math.max(width, b[i] || 0)));
const sum = (list) => list.reduce((total, n) => total + n, 0);

// Shares the available width between the columns the way the browser does for a regular table
function shareWidth(min, max, available) {
  const [minTotal, maxTotal] = [sum(min), sum(max)];
  if (available >= maxTotal) return max.map((w) => (w * available) / maxTotal);
  if (available <= minTotal) return min;
  return min.map((w, i) => w + ((max[i] - w) * (available - minTotal)) / (maxTotal - minTotal));
}

/*
 * A table whose header stays above the scrolled rows, so the scrollbar starts under the header and not beside it.
 * Children: one <thead> and one <tbody>. They are rendered as two table-fixed tables with the same <colgroup>; its widths
 * come from the content of both. When the columns do not fit, header and rows scroll sideways together.
 * className: when to show it, e.g. "hidden md:flex" (it is a flex column). Needs a parent with a height (TableCard).
 */
export function ScrollTable({ children, className = 'flex' }) {
  const [head, ...body] = React.Children.toArray(children);
  const outerRef = useRef(null);
  const innerRef = useRef(null);
  const headRef = useRef(null);
  const bodyRef = useRef(null);

  const layout = useCallback(() => {
    const [outer, inner, headBox, bodyBox] = [outerRef.current, innerRef.current, headRef.current, bodyRef.current];
    if (!outer?.offsetWidth) return; // hidden (mobile)
    const tables = [headBox.firstElementChild, bodyBox.firstElementChild];
    const { scrollTop } = bodyBox;
    const { scrollLeft } = outer;

    tables.forEach((t) => { t.style.tableLayout = 'auto'; t.firstElementChild.replaceChildren(); });
    const max = widest(...tables.map((t) => naturalWidths(t, 'max-content')));
    const min = widest(...tables.map((t) => naturalWidths(t, 'min-content')));
    tables.forEach((t) => {
      t.style.tableLayout = 'fixed';
      t.style.removeProperty('width');
      t.firstElementChild.replaceChildren(...min.map(() => document.createElement('col')));
    });

    // Twice: the final widths can change the row heights, and with them whether there is a scrollbar
    for (let i = 0; i < 2; i += 1) {
      const gutter = bodyBox.offsetWidth - bodyBox.clientWidth;
      headBox.style.paddingInlineEnd = `${gutter}px`;
      inner.style.minWidth = `${sum(min) + gutter}px`;
      const widths = shareWidth(min, max, bodyBox.clientWidth);
      tables.forEach((t) => [...t.firstElementChild.children].forEach((col, c) => { col.style.width = `${widths[c]}px`; }));
    }
    bodyBox.scrollTop = scrollTop;
    outer.scrollLeft = scrollLeft;
  }, []);

  useLayoutEffect(layout); // every render: rows, columns or their content may have changed

  useEffect(() => {
    let width = outerRef.current.offsetWidth;
    let height = outerRef.current.offsetHeight;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      const { offsetWidth, offsetHeight } = outerRef.current || {};
      if (offsetWidth === width && offsetHeight === height) return;
      width = offsetWidth;
      height = offsetHeight;
      // In the next frame: resizing inside the callback raises "ResizeObserver loop completed with undelivered notifications"
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    });
    observer.observe(outerRef.current);
    document.fonts?.addEventListener?.('loadingdone', layout);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); document.fonts?.removeEventListener?.('loadingdone', layout); };
  }, [layout]);

  return (
    <div ref={outerRef} data-scroll-table className={`w-full h-full min-h-0 flex-col overflow-x-auto overflow-y-hidden ${className}`}>
      <div ref={innerRef} className="flex-1 min-h-0 w-full flex flex-col">
        <div ref={headRef} className="shrink-0 bg-light-surface-container-low border-b border-light-outline-variant [&_th]:border-b-0">
          <table className={table.table}><colgroup />{head}</table>
        </div>
        <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          <table className={table.table}><colgroup />{body}</table>
        </div>
      </div>
    </div>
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
