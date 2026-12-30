// "חיפוש בכל העמודות": a drawer on the left side of the screen with one free-text field for the whole row and one field per column.
//
//   const columnSearch = useColumnSearch(filteredRows, [
//     { key: 'name', label: 'שם', value: (r) => r.name },
//     { key: 'apartment', label: 'דירה', value: (r) => r.apartment, exact: true },   // "1" finds apartment 1 only, not 10-19
//     { key: 'status', label: 'סטטוס', value: (r) => r.status, type: 'chips' },      // chips from the values in the rows (or `options`)
//   ]);
//   const pager = usePagination(columnSearch.rows, { resetKeys: [search, columnSearch.key] });
//   <TableToolbar ... columnSearch={columnSearch} />
//
// Apply it last, after the page's own search and filters. `value` may return an array (a few chips, or formatted + raw amount).
// Fields are combined with AND; several chips of the same column are combined with OR.
//
// Lists that are paged on the server pass { loadAll, loadKey, total }: the first active field loads all the rows once
// (loadAll() -> { items, total }) and the search then runs on them in the browser. loadKey = the server filters, a new key reloads.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, btnOutline } from './kit';
import Spinner from './Spinner';

const MAX_CHIPS = 12;

/* ---------- matching ---------- */

export const normalizeText = (value) => String(value ?? '')
  .toLowerCase()
  .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/["'`׳״’”“‘]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

// Phones and amounts are found with or without their separators: 0501234567 = 050-123-4567, 1200 = ₪1,200
const compactText = (value) => normalizeText(value).replace(/[\s\-–,₪()]/g, '');

const valuesOf = (column, row) => {
  const value = column.value(row);
  return (Array.isArray(value) ? value : [value]).filter((v) => v !== null && v !== undefined && v !== '');
};

const includesText = (value, query) => {
  if (normalizeText(value).includes(query)) return true;
  const compact = compactText(query);
  return compact !== '' && compactText(value).includes(compact);
};

const matchesField = (column, row, field) => {
  const values = valuesOf(column, row);
  if (Array.isArray(field)) return values.some((v) => field.includes(String(v)));
  const query = normalizeText(field);
  if (column.exact && /^-?\d+$/.test(query)) return values.some((v) => normalizeText(v) === query);
  return values.some((v) => includesText(v, query));
};

const isFilled = (field) => (Array.isArray(field) ? field.length > 0 : normalizeText(field) !== '');

export function filterByColumns(rows, columns, free, fields) {
  const words = normalizeText(free).split(' ').filter(Boolean);
  const active = columns.filter((c) => isFilled(fields[c.key]));
  if (words.length === 0 && active.length === 0) return rows;
  return rows.filter((row) => active.every((c) => matchesField(c, row, fields[c.key]))
    && words.every((word) => columns.some((c) => valuesOf(c, row).some((v) => includesText(v, word)))));
}

/** Chip options of a column, or null when it should be a text field (no values, or too many of them). */
export function chipOptions(column, rows) {
  if (column.type !== 'chips') return null;
  if (column.options) return column.options.map((o) => (typeof o === 'object' ? o : { value: String(o), label: String(o) }));
  const distinct = [...new Set(rows.flatMap((row) => valuesOf(column, row).map(String)))];
  if (distinct.length === 0 || distinct.length > MAX_CHIPS) return null;
  return distinct
    .sort((a, b) => a.localeCompare(b, 'he', { numeric: true }))
    .map((value) => ({ value, label: value }));
}

/* ---------- state ---------- */

export function useColumnSearch(rows, columns, { loadAll, loadKey = '', total } = {}) {
  const [open, setOpen] = useState(false);
  const [free, setFree] = useState('');
  const [fields, setFields] = useState({});
  const [loaded, setLoaded] = useState(null); // { key, items, total, error }

  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const loadAllRef = useRef(loadAll);
  loadAllRef.current = loadAll;

  const columnKeys = columns.map((c) => c.key).join('|');
  // A field of a column that is hidden now does not filter
  const activeCount = (normalizeText(free) ? 1 : 0) + columns.filter((c) => isFilled(fields[c.key])).length;
  const active = activeCount > 0;
  const remote = !!loadAll;
  const ready = !!loaded && loaded.key === loadKey;

  useEffect(() => {
    if (!remote || !active || ready) return undefined;
    let cancelled = false;
    loadAllRef.current()
      .then((result) => { if (!cancelled) setLoaded({ key: loadKey, items: result.items, total: result.total }); })
      .catch(() => { if (!cancelled) setLoaded({ key: loadKey, items: [], error: true }); });
    return () => { cancelled = true; };
  }, [remote, active, ready, loadKey]);

  const source = remote && active ? (ready ? loaded.items : null) : rows;
  const filtered = useMemo(
    () => (source ? filterByColumns(source, columnsRef.current, free, fields) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, free, fields, columnKeys],
  );

  const setField = useCallback((key, value) => setFields((prev) => ({ ...prev, [key]: value })), []);
  const clear = useCallback(() => { setFree(''); setFields({}); }, []);

  return {
    rows: filtered,
    columns,
    sourceRows: source || rows,
    active,
    activeCount,
    key: active ? JSON.stringify([free, fields, columnKeys]) : '',
    open, setOpen, free, setFree, fields, setField, clear,
    loading: remote && active && !ready,
    error: remote && active && ready && !!loaded.error,
    retry: () => setLoaded(null),
    // Set when the list is longer than what was loaded
    loadedOf: remote && active && ready && loaded.total > loaded.items.length ? { loaded: loaded.items.length, total: loaded.total } : null,
    resultCount: !active && total !== undefined && total !== null ? total : filtered.length,
  };
}

/** Reads a server-paged list to its end (up to maxRows). fetchPage(page) -> { items, total }. */
export async function loadAllPages(fetchPage, { pageSize, maxRows = 2000 }) {
  const first = await fetchPage(1);
  let items = first.items;
  const total = first.total ?? items.length;
  const pages = Math.ceil(Math.min(total, maxRows) / pageSize);
  for (let page = 2; page <= pages; page += 1) {
    // One after the other: a long list must not flood the server
    // eslint-disable-next-line no-await-in-loop
    const next = await fetchPage(page);
    if (next.items.length === 0) break;
    items = items.concat(next.items);
  }
  return { items, total };
}

/* ---------- button + drawer ---------- */

const fieldClass = 'w-full h-10 px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20';
const labelClass = 'font-label text-label-md text-light-on-surface';

function Chips({ options, value, onChange, labelledBy }) {
  const selected = Array.isArray(value) ? value : [];
  // A chosen value that is no longer in the rows stays visible, so it can be removed
  const shown = [...options, ...selected.filter((v) => !options.some((o) => o.value === v)).map((v) => ({ value: v, label: v }))];
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-gutter-xs">
      {shown.map((option) => {
        const on = selected.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((v) => v !== option.value) : [...selected, option.value])}
            className={`min-h-[34px] px-gutter-md rounded-full border font-label text-label-md inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
              on
                ? 'border-light-primary bg-light-primary-soft text-light-on-primary-soft'
                : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface hover:border-light-primary'
            }`}
          >
            {on && <Icon name="check" className="!text-[16px]" />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const resultText = (n) => (n === 1 ? 'נמצאה תוצאה אחת' : `נמצאו ${n.toLocaleString('he-IL')} תוצאות`);

function ColumnSearchDrawer({ search, onClose }) {
  const { columns, sourceRows, free, setFree, fields, setField, clear, activeCount, resultCount, loading, error, retry, loadedOf } = search;
  const id = useId();
  const panelRef = useRef(null);
  const freeRef = useRef(null);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    // Desktop: ready to type. Phone: the keyboard would hide the fields, so only move the focus into the drawer.
    if (window.matchMedia?.('(min-width: 768px)').matches) freeRef.current?.focus({ preventScroll: true });
    else panelRef.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setEntered(true), 10);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[data-ui-popover], [role="dialog"][aria-modal="true"], [role="alertdialog"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <aside
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-labelledby={`${id}-title`}
      data-column-search=""
      dir="rtl"
      className={`tw fixed inset-y-0 left-0 z-[950] w-full md:w-[380px] flex flex-col bg-light-surface-container-lowest md:border-r border-light-outline-variant shadow-lg outline-none transition-transform duration-200 motion-reduce:transition-none ${entered ? 'translate-x-0' : '-translate-x-full'}`}
    >
      <header className="shrink-0 px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center gap-gutter-sm">
        <Icon name="manage_search" className="text-light-primary" />
        <h2 id={`${id}-title`} className="flex-1 min-w-0 truncate font-headline text-title-md text-light-on-surface">חיפוש בכל העמודות</h2>
        <button
          type="button"
          onClick={clear}
          disabled={activeCount === 0}
          className="h-9 px-gutter-md rounded font-label text-label-lg text-light-primary hover:bg-light-surface-container-low disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
        >
          נקה
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="סגירת החיפוש"
          className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
        >
          <Icon name="close" />
        </button>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-gutter-lg flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor={`${id}-free`} className={labelClass}>חיפוש חופשי בכל העמודות</label>
          <input
            ref={freeRef}
            id={`${id}-free`}
            type="search"
            autoComplete="off"
            value={free}
            onChange={(e) => setFree(e.target.value)}
            placeholder="למשל: שם, טלפון או סכום"
            className={fieldClass}
          />
        </div>
        <div className="border-t border-light-outline-variant" />
        {columns.map((column) => {
          const options = chipOptions(column, sourceRows);
          const fieldId = `${id}-${column.key}`;
          const value = fields[column.key];
          if (options || Array.isArray(value)) {
            return (
              <div key={column.key} className="flex flex-col gap-gutter-xs">
                <span id={fieldId} className={labelClass}>{column.label}</span>
                <Chips options={options || []} value={value} onChange={(next) => setField(column.key, next)} labelledBy={fieldId} />
              </div>
            );
          }
          return (
            <div key={column.key} className="flex flex-col gap-gutter-xs">
              <label htmlFor={fieldId} className={labelClass}>{column.label}</label>
              <input
                id={fieldId}
                type="search"
                autoComplete="off"
                value={value || ''}
                onChange={(e) => setField(column.key, e.target.value)}
                className={fieldClass}
              />
            </div>
          );
        })}
      </div>

      <footer className="shrink-0 px-gutter-lg py-gutter-md border-t border-light-outline-variant bg-light-surface-container-low flex flex-col gap-gutter-sm">
        <div className="flex items-center justify-between gap-gutter-md min-h-[36px]">
          <span role="status" className="inline-flex items-center gap-gutter-sm font-label text-label-lg text-light-on-surface tabular-nums">
            {loading ? <><Spinner size="sm" decorative />טוען את כל הרשומות...</> : error ? 'טעינת הרשומות נכשלה' : resultText(resultCount)}
          </span>
          {error && <button type="button" onClick={retry} className={btnOutline}>נסה שוב</button>}
          {!error && <button type="button" onClick={onClose} className={`${btnOutline} md:hidden`}>הצג תוצאות</button>}
        </div>
        {loadedOf && (
          <p className="font-body text-label-md text-light-on-surface-variant">
            החיפוש נעשה ב-{loadedOf.loaded.toLocaleString('he-IL')} הרשומות הראשונות מתוך {loadedOf.total.toLocaleString('he-IL')}. לצמצום, השתמשו גם בחיפוש ובסינון שמעל הטבלה.
          </p>
        )}
      </footer>
    </aside>,
    document.body,
  );
}

/** The toolbar button with its drawer. `search` is what useColumnSearch returned. An icon only, the same on every table. */
export function ColumnSearchButton({ search, className = '' }) {
  const { open, setOpen, activeCount } = search;
  const buttonRef = useRef(null);
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  }, [setOpen]);
  const showCount = !open && activeCount > 0;
  const countText = activeCount === 1 ? 'מסנן אחד פעיל' : `${activeCount} מסננים פעילים`;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        data-column-search-button=""
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={showCount ? `חיפוש בכל העמודות, ${countText}` : 'חיפוש בכל העמודות'}
        title={showCount ? countText : 'חיפוש בכל העמודות'}
        className={`${btnOutline} relative shrink-0 whitespace-nowrap ${showCount ? '!border-light-primary' : ''} ${className}`}
      >
        <Icon name="manage_search" className="text-light-primary" />
        {showCount && (
          <span data-column-search-count="" className="min-w-[20px] h-5 px-1 inline-flex items-center justify-center rounded-full bg-light-primary text-light-on-primary font-label text-label-sm tabular-nums">
            {activeCount}
          </span>
        )}
      </button>
      {open && <ColumnSearchDrawer search={search} onClose={close} />}
    </>
  );
}
