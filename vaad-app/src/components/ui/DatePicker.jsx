import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from './useAnchoredPopover';
import { makeChangeEvent } from './makeChangeEvent';

export const HEBREW_MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];
const HEBREW_WEEKDAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

const pad = (n) => String(n).padStart(2, '0');
const toIso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** 'yyyy-mm-dd' (or ISO datetime) -> 'dd/mm/yyyy'; '' when empty/invalid. */
export function isoToDisplay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** 'dd/mm/yyyy' -> 'yyyy-mm-dd', or null when it is not a real calendar date. */
export function displayToIso(text) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((text || '').trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]) - 1;
  const year = Number(m[3]);
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
  return toIso(year, month, day);
}

/**
 * Keeps typed text in dd/mm/yyyy shape. A full day/month segment overflows into
 * the next one ("05032026" -> "05/03/2026"); a typed slash ends a segment early
 * ("1/5/2026" stays as typed).
 */
export function maskInput(raw) {
  const limits = [2, 2, 4];
  const parts = [''];
  for (const ch of raw) {
    const i = parts.length - 1;
    if (/\d/.test(ch)) {
      if (parts[i].length === limits[i]) {
        if (i === 2) break;
        parts.push(ch);
      } else {
        parts[i] += ch;
      }
    } else if (ch === '/' && parts[i].length > 0 && i < 2) {
      parts.push('');
    }
  }
  return parts.join('/');
}

const todayIso = () => {
  const t = new Date();
  return toIso(t.getFullYear(), t.getMonth(), t.getDate());
};

function addDays(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d + delta);
  return toIso(date.getFullYear(), date.getMonth(), date.getDate());
}

function buildMonthCells(year, month) {
  const firstWeekday = new Date(year, month, 1).getDay(); // 0 = Sunday (א׳)
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = firstWeekday; i > 0; i--) {
    const d = new Date(year, month, 1 - i);
    cells.push({ iso: toIso(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), outside: true });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ iso: toIso(year, month, day), day, outside: false });
  }
  let next = 1;
  while (cells.length % 7 !== 0) {
    const d = new Date(year, month + 1, next++);
    cells.push({ iso: toIso(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), outside: true });
  }
  return cells;
}

const navButton =
  'inline-flex items-center justify-center w-8 h-8 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-primary transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-light-primary dark:border-dark-outline-variant dark:bg-dark-surface-container-lowest dark:text-dark-on-surface-variant dark:hover:bg-dark-surface-container dark:hover:text-dark-primary';

/**
 * Hebrew date picker. Drop-in replacement for <input type="date">:
 * takes and emits 'yyyy-mm-dd' through onChange(e) with e.target.{name,value}.
 * The visible field shows and accepts dd/mm/yyyy.
 */
export default function DatePicker({
  value,
  onChange,
  onValueChange,
  onBlur,
  name,
  id,
  min,
  max,
  required = false,
  requiredMessage, // shown under the field when it is missing (see fieldErrors.js)
  disabled = false,
  readOnly = false,
  invalid = false,
  className = '',
  inputClassName = '',
  placeholder = 'dd/mm/yyyy',
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
}) {
  const isoValue = (value || '').slice(0, 10);
  const [text, setText] = useState(isoToDisplay(isoValue));
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('days'); // 'days' | 'months'
  const [view, setView] = useState(() => {
    const base = isoValue || todayIso();
    return { year: Number(base.slice(0, 4)), month: Number(base.slice(5, 7)) - 1 };
  });

  const wrapperRef = useRef(null);
  const inputRef = useRef(null);
  const popoverRef = useRef(null);
  const gridRef = useRef(null);
  const calendarButtonRef = useRef(null);
  const pendingFocusIso = useRef(null);

  useEffect(() => {
    setText(isoToDisplay(isoValue));
  }, [isoValue]);

  const close = useCallback(() => {
    setOpen(false);
    setMode('days');
  }, []);

  const { popoverStyle, reposition } = useAnchoredPopover(wrapperRef, popoverRef, open, close);

  // Moving to any other field, by keyboard, click or code, closes the calendar
  useEffect(() => {
    if (!open) return undefined;
    const onFocusIn = (e) => {
      if (wrapperRef.current?.contains(e.target) || popoverRef.current?.contains(e.target)) return;
      close();
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, [open, close]);

  useLayoutEffect(() => {
    if (open) reposition();
  }, [mode, view, open, reposition]);

  useLayoutEffect(() => {
    if (!pendingFocusIso.current || !gridRef.current) return;
    const target = gridRef.current.querySelector(`[data-iso="${pendingFocusIso.current}"]`);
    if (!target) {
      pendingFocusIso.current = null;
      return;
    }
    target.focus();
    // The popover is invisible until positioned; keep trying until focus lands.
    if (document.activeElement === target) pendingFocusIso.current = null;
  });

  const isOutOfRange = (iso) => (min && iso < min.slice(0, 10)) || (max && iso > max.slice(0, 10));

  const emit = (iso) => {
    if (iso === isoValue) return;
    onChange?.(makeChangeEvent({ name, id, value: iso, type: 'date' }));
    onValueChange?.(iso);
  };

  const openCalendar = () => {
    if (disabled || readOnly) return;
    const base = isoValue || todayIso();
    setView({ year: Number(base.slice(0, 4)), month: Number(base.slice(5, 7)) - 1 });
    setMode('days');
    setOpen(true);
    pendingFocusIso.current = base;
  };

  const selectDate = (iso) => {
    if (isOutOfRange(iso)) return;
    setText(isoToDisplay(iso));
    emit(iso);
    close();
    inputRef.current?.focus();
  };

  const handleTextChange = (e) => {
    const masked = maskInput(e.target.value);
    setText(masked);
    const iso = displayToIso(masked);
    if (iso && !isOutOfRange(iso)) emit(iso);
    if (masked === '') emit('');
  };

  const handleTextBlur = (e) => {
    const iso = displayToIso(text);
    if (text === '') emit('');
    else if (!iso || isOutOfRange(iso)) setText(isoToDisplay(isoValue)); // revert invalid input
    onBlur?.(e);
  };

  const handleInputKeyDown = (e) => {
    if (e.key === 'ArrowDown' && (e.altKey || !open)) {
      e.preventDefault();
      openCalendar();
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation(); // the surrounding dialog stays open
      close();
    } else if (e.key === 'Enter' && open) {
      // Confirms the typed date (handleTextChange already sent a full valid one) without submitting the form
      e.preventDefault();
      const iso = displayToIso(text);
      if (iso && !isOutOfRange(iso)) emit(iso);
      else if (text !== '') setText(isoToDisplay(isoValue));
      close();
    } else if (e.key === 'Tab' && open) {
      close();
    }
  };

  // Keys anywhere in the open calendar. Enter / Space keep their normal meaning on the focused button:
  // a day, "היום" and "נקה" also close the calendar; the month and year buttons only browse.
  const handlePopoverKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      inputRef.current?.focus();
    } else if (e.key === 'Tab') {
      // The calendar sits at the end of the page: step back into the field first, so the browser goes on from there
      // to the next field (Tab) or to the previous one (Shift+Tab)
      (e.shiftKey ? inputRef : calendarButtonRef).current?.focus();
      close();
    }
  };

  const shiftMonth = (delta) => {
    setView(({ year, month }) => {
      const d = new Date(year, month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const handleGridKeyDown = (e) => {
    const current = document.activeElement?.dataset?.iso;
    if (!current) return;
    // RTL: visual left is the next day.
    const deltas = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: 7, ArrowUp: -7 };
    if (e.key in deltas) {
      e.preventDefault();
      const target = addDays(current, deltas[e.key]);
      pendingFocusIso.current = target;
      setView({ year: Number(target.slice(0, 4)), month: Number(target.slice(5, 7)) - 1 });
    }
  };

  const today = todayIso();
  const cells = buildMonthCells(view.year, view.month);
  const focusableIso = cells.some((c) => c.iso === isoValue && !c.outside)
    ? isoValue
    : cells.some((c) => c.iso === today && !c.outside)
      ? today
      : toIso(view.year, view.month, 1);

  const dayClass = (cell) => {
    const base = 'h-9 w-full rounded font-mono text-mono-md tabular-nums transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-light-primary';
    if (isOutOfRange(cell.iso)) return `${base} text-light-outline-variant cursor-not-allowed dark:text-dark-outline-variant`;
    if (cell.iso === isoValue) return `${base} bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary`;
    if (cell.iso === today) return `${base} border border-light-primary bg-light-primary-soft text-light-on-primary-soft dark:border-dark-primary dark:bg-dark-surface-container dark:text-dark-primary`;
    if (cell.outside) return `${base} text-light-secondary hover:bg-light-surface-container-low dark:text-dark-secondary dark:hover:bg-dark-surface-container-low`;
    return `${base} text-light-on-surface hover:bg-light-surface-container dark:text-dark-on-surface dark:hover:bg-dark-surface-container`;
  };

  const borderClass = invalid
    ? 'border-light-error focus:border-light-error dark:border-dark-error'
    : 'border-light-outline-variant focus:border-light-primary dark:border-dark-outline-variant dark:focus:border-dark-primary';

  return (
    <div ref={wrapperRef} data-field-box="date" className={`tw relative flex items-center ${className}`}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        dir="ltr"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={handleTextChange}
        onBlur={handleTextBlur}
        onKeyDown={handleInputKeyDown}
        required={required}
        data-required-message={requiredMessage}
        disabled={disabled}
        readOnly={readOnly}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={invalid || undefined}
        className={`w-full pr-gutter-md pl-10 py-gutter-sm rounded border ${borderClass} bg-light-surface-container-lowest font-mono text-mono-md text-light-on-surface text-right tabular-nums placeholder:text-light-on-surface-variant focus:shadow-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-60 disabled:cursor-not-allowed dark:bg-dark-surface-container-lowest dark:text-dark-on-surface dark:placeholder:text-dark-on-surface-variant ${inputClassName}`}
      />
      {/* Carries the ISO value for forms that read FormData. */}
      {name && <input type="hidden" name={name} value={isoValue} />}
      <button
        ref={calendarButtonRef}
        type="button"
        onKeyDown={(e) => { if (open && (e.key === 'Escape' || e.key === 'Tab')) handleInputKeyDown(e); }}
        onClick={() => (open ? close() : openCalendar())}
        disabled={disabled || readOnly}
        aria-label="פתח לוח שנה"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="absolute left-2.5 inline-flex items-center justify-center w-7 h-7 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary transition-colors duration-state-change disabled:opacity-60 dark:text-dark-on-surface-variant dark:hover:bg-dark-surface-container-low dark:hover:text-dark-primary"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">calendar_today</span>
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            data-ui-popover=""
            role="dialog"
            aria-label="בחירת תאריך"
            dir="rtl"
            onKeyDown={handlePopoverKeyDown}
            style={popoverStyle}
            className="tw w-72 rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg overflow-hidden flex flex-col font-body dark:border-dark-outline-variant dark:bg-dark-surface-container-lowest"
          >
            <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-light-outline-variant flex items-center justify-between dark:bg-dark-surface-container-low dark:border-dark-outline-variant">
              <button
                type="button"
                className={navButton}
                aria-label={mode === 'days' ? 'חודש קודם' : 'שנה קודמת'}
                onClick={() => (mode === 'days' ? shiftMonth(-1) : setView((v) => ({ ...v, year: v.year - 1 })))}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>
              </button>
              <button
                type="button"
                aria-live="polite"
                onClick={() => setMode((m) => (m === 'days' ? 'months' : 'days'))}
                className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded hover:bg-light-surface-container font-headline text-title-md text-light-on-surface transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-light-primary dark:text-dark-on-surface dark:hover:bg-dark-surface-container"
              >
                <span className="tabular-nums">
                  {mode === 'days' ? `${HEBREW_MONTHS[view.month]} ${view.year}` : view.year}
                </span>
                <span
                  className={`material-symbols-outlined text-[18px] text-light-on-surface-variant transition-transform dark:text-dark-on-surface-variant ${mode === 'months' ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                >
                  expand_more
                </span>
              </button>
              <button
                type="button"
                className={navButton}
                aria-label={mode === 'days' ? 'חודש הבא' : 'שנה הבאה'}
                onClick={() => (mode === 'days' ? shiftMonth(1) : setView((v) => ({ ...v, year: v.year + 1 })))}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
              </button>
            </div>

            {mode === 'days' ? (
              <>
                <div className="px-gutter-md pt-gutter-md pb-gutter-xs grid grid-cols-7 gap-gutter-xs text-center" aria-hidden="true">
                  {HEBREW_WEEKDAYS.map((w) => (
                    <span key={w} className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {w}
                    </span>
                  ))}
                </div>
                <div
                  ref={gridRef}
                  role="grid"
                  onKeyDown={handleGridKeyDown}
                  className="px-gutter-md pb-gutter-md grid grid-cols-7 gap-gutter-xs text-center"
                >
                  {cells.map((cell) => (
                    <button
                      key={cell.iso}
                      type="button"
                      role="gridcell"
                      data-iso={cell.iso}
                      tabIndex={cell.iso === focusableIso ? 0 : -1}
                      aria-selected={cell.iso === isoValue}
                      aria-current={cell.iso === today ? 'date' : undefined}
                      aria-label={`${cell.day} ${HEBREW_MONTHS[Number(cell.iso.slice(5, 7)) - 1]} ${cell.iso.slice(0, 4)}`}
                      disabled={!!isOutOfRange(cell.iso)}
                      onClick={() => selectDate(cell.iso)}
                      className={dayClass(cell)}
                    >
                      {cell.day}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="p-gutter-md grid grid-cols-3 gap-gutter-sm">
                {HEBREW_MONTHS.map((label, month) => {
                  const active = month === view.month;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        pendingFocusIso.current = toIso(view.year, month, 1); // this button disappears
                        setView((v) => ({ ...v, month }));
                        setMode('days');
                      }}
                      className={`py-gutter-sm rounded font-body text-body-md transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-light-primary ${
                        active
                          ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                          : 'text-light-on-surface hover:bg-light-surface-container dark:text-dark-on-surface dark:hover:bg-dark-surface-container'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-t border-light-outline-variant flex items-center justify-between dark:bg-dark-surface-container-low dark:border-dark-outline-variant">
              <button
                type="button"
                onClick={() => selectDate(today)}
                disabled={!!isOutOfRange(today)}
                className="px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors duration-state-change disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-light-primary dark:bg-dark-primary dark:text-dark-on-primary"
              >
                היום
              </button>
              <button
                type="button"
                onClick={() => {
                  setText('');
                  emit('');
                  close();
                  inputRef.current?.focus();
                }}
                className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant font-label text-label-md hover:bg-light-surface-container hover:text-light-error transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-light-primary dark:border-dark-outline-variant dark:bg-dark-surface-container-lowest dark:text-dark-on-surface-variant dark:hover:text-dark-error"
              >
                נקה
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
