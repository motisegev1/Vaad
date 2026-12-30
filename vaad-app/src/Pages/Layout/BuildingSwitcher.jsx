import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, inputBase } from '../../components/ui/kit';
import { useAnchoredPopover } from '../../components/ui/useAnchoredPopover';

/*
 * The building in the top bar: a pill with the current building that opens the list of buildings right under it
 * (a bottom sheet on mobile). With a single building it is only a label.
 *   statusOf(building) - 'ok' | 'late' | null (not known yet)
 *   firstChoice        - opened by the app on the first login from this device
 */

const streetOf = (b) => [b.address, b.addressNumber].filter(Boolean).join(' ') || `בניין ${b.buildingID}`;
const normalize = (text) => String(text).toLowerCase().replace(/[,•\s]+/g, ' ').trim();
const matches = (b, words) => {
  const text = normalize([b.address, b.addressNumber, b.city].filter(Boolean).join(' '));
  return words.every((word) => text.includes(word));
};

const STATUS = {
  ok: { dot: 'bg-light-positive', label: 'מנוי תקין' },
  late: { dot: 'bg-light-error', label: 'דורש תשלום' },
};
const UNKNOWN = { dot: 'bg-light-outline-variant', label: 'מצב המנוי לא ידוע' };

const muted = 'text-light-on-surface-variant dark:text-dark-on-surface-variant';

function BuildingList({ buildings, currentId, statusOf, firstChoice, autoFocus, onSelect }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(() => Math.max(0, buildings.findIndex((b) => b.buildingID === currentId)));
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const words = normalize(query).split(' ').filter(Boolean);
    return words.length ? buildings.filter((b) => matches(b, words)) : buildings;
  }, [buildings, query]);

  useEffect(() => { if (autoFocus) inputRef.current?.focus({ preventScroll: true }); }, [autoFocus]);

  // Only the list itself scrolls (scrollIntoView could also move the page)
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector(`[data-index="${active}"]`);
    if (!row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [active]);

  const onKeyDown = (e) => {
    if (!items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + items.length) % items.length); }
    else if (e.key === 'Enter') { e.preventDefault(); onSelect(items[active] || items[0]); }
  };

  return (
    <>
      <div className="shrink-0 p-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-sm">
        {firstChoice && <p className={`font-label text-label-md ${muted}`}>באיזה בניין תרצו לעבוד? הבחירה תישמר במכשיר הזה.</p>}
        <div className="relative">
          <Icon name="search" className="absolute top-1/2 -translate-y-1/2 right-3 text-[20px] text-light-on-surface-variant pointer-events-none" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls="building-switcher-list"
            aria-activedescendant={items.length ? `building-option-${items[active]?.buildingID}` : undefined}
            aria-label="חיפוש בניין לפי כתובת או עיר"
            autoComplete="off"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            onKeyDown={onKeyDown}
            placeholder="חיפוש לפי כתובת או עיר"
            className={`${inputBase} pr-10`}
          />
        </div>
      </div>
      <div ref={listRef} id="building-switcher-list" role="listbox" aria-label="בניינים" className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain p-gutter-xs">
        {items.length === 0 && <p className={`p-gutter-xl text-center font-label text-label-lg ${muted}`}>לא נמצאו בניינים</p>}
        {items.map((b, i) => {
          const current = b.buildingID === currentId;
          const status = STATUS[statusOf(b)] || UNKNOWN;
          return (
            <button
              key={b.buildingID}
              id={`building-option-${b.buildingID}`}
              type="button"
              role="option"
              aria-selected={current}
              data-index={i}
              onMouseEnter={() => setActive(i)}
              onClick={() => onSelect(b)}
              className={`w-full flex items-center gap-gutter-md px-gutter-md py-gutter-sm min-h-[52px] rounded text-right text-light-on-surface dark:text-dark-on-surface ${
                i === active ? 'bg-light-surface-container-low dark:bg-dark-surface-container-low' : ''
              }`}
            >
              <span role="img" aria-label={status.label} title={status.label} className={`w-2 h-2 shrink-0 rounded-full ${status.dot}`} />
              <span className="flex-1 min-w-0 flex flex-col">
                <span className={`font-label text-label-lg truncate ${current ? 'text-light-primary dark:text-dark-primary' : ''}`}>{streetOf(b)}</span>
                <span className={`font-label text-label-md tabular-nums truncate ${muted}`}>
                  {[b.city, b.numApartments ? `${b.numApartments} דירות` : null].filter(Boolean).join(' • ')}
                </span>
              </span>
              {current && <Icon name="check" className="shrink-0 text-[20px] text-light-primary dark:text-dark-primary" />}
            </button>
          );
        })}
      </div>
    </>
  );
}

export default function BuildingSwitcher({ buildings, currentId, statusOf, open, firstChoice, isMobile, onOpen, onClose, onSelect }) {
  const anchorRef = useRef(null);
  const popoverRef = useRef(null);
  const { popoverStyle } = useAnchoredPopover(anchorRef, popoverRef, open && !isMobile, onClose);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose();
      anchorRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const index = buildings.findIndex((b) => b.buildingID === currentId);
  const current = buildings[index];
  if (!current) return null;

  const faint = isMobile ? 'text-chrome-muted' : muted; // on mobile the bar is dark
  const text = (
    <>
      <Icon name="apartment" className={`shrink-0 text-[20px] ${isMobile ? 'text-on-chrome' : 'text-light-primary dark:text-dark-primary'}`} />
      <span className="min-w-0 truncate">
        {streetOf(current)}{current.city && <span className={faint}> • {current.city}</span>}
      </span>
    </>
  );
  const title = [streetOf(current), current.city].filter(Boolean).join(' • ');
  const base = 'min-w-0 max-w-full flex items-center gap-gutter-sm font-label text-label-lg ' + (isMobile ? 'text-white' : 'text-light-on-surface dark:text-dark-on-surface');
  if (buildings.length < 2) return <div className={base} title={title}>{text}</div>;

  const list = (
    <BuildingList buildings={buildings} currentId={currentId} statusOf={statusOf} firstChoice={firstChoice} autoFocus={!isMobile && popoverStyle.visibility !== 'hidden'} onSelect={onSelect} />
  );
  const panel = 'flex flex-col overflow-hidden border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant';

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={open ? onClose : onOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`החלפת בניין. הבניין הנוכחי: ${title}`}
        title={title}
        className={`${base} h-9 px-gutter-md rounded-full focus-visible:ring-2 transition-colors duration-state-change ${isMobile
          ? 'w-full bg-chrome-hover focus-visible:ring-white/70'
          : 'border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low focus-visible:ring-light-primary dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant dark:hover:bg-dark-surface-container-low'}`}
      >
        {text}
        {!isMobile && <span dir="ltr" className={`shrink-0 mr-auto px-gutter-sm rounded-full bg-light-surface-container font-mono text-label-sm tabular-nums dark:bg-dark-surface-container ${muted}`}>{index + 1}/{buildings.length}</span>}
        <Icon name="expand_more" className={`shrink-0 text-[20px] ${isMobile ? 'mr-auto' : ''} ${faint} transition-transform duration-state-change ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && createPortal(
        isMobile ? (
          <div data-ui-popover="" dir="rtl" className="tw fixed inset-0 z-[1100] flex items-end font-body">
            <div className="absolute inset-0 bg-light-inverse-surface/40" onClick={onClose} />
            <div role="dialog" aria-modal="true" aria-label="בחירת בניין" className={`relative w-full max-h-[80vh] rounded-t-lg pb-[env(safe-area-inset-bottom)] ${panel}`}>
              <div className="shrink-0 flex items-center justify-between px-gutter-lg pt-gutter-md">
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">בחירת בניין</h2>
                <button type="button" onClick={onClose} aria-label="סגור" className={`w-9 h-9 inline-flex items-center justify-center rounded ${muted}`}>
                  <Icon name="close" className="text-[20px]" />
                </button>
              </div>
              {list}
            </div>
          </div>
        ) : (
          <div className="tw">
            <div ref={popoverRef} data-ui-popover="" role="dialog" aria-label="בחירת בניין" dir="rtl" style={popoverStyle} className={`w-96 max-h-[min(460px,75vh)] rounded-md shadow-md font-body ${panel}`}>
              {list}
            </div>
          </div>
        ),
        document.body
      )}
    </>
  );
}
