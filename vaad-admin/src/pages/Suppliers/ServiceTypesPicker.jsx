import React, { useId, useMemo, useState } from 'react';
import { Icon } from '../../components/ui/kit';
import { commonServiceTypes } from '../../lib/validation';

/*
 * Multi-select for a supplier's service types (replaces the old MultiSelectServiceTypes dropdown).
 * Selected types as removable chips, then a searchable checkbox list with "select all / clear" for the
 * types currently shown. Produces the same value as before: an array of type strings
 * (the dialog joins it with '; ' into `serviceType` for the API).
 * Types saved earlier that are not in commonServiceTypes stay in the list so they are not lost on edit.
 */
export default function ServiceTypesPicker({ value, onChange, label, required = false, error }) {
  const id = useId();
  const descId = `${id}-desc`;
  const [term, setTerm] = useState('');

  const allTypes = useMemo(
    () => [...commonServiceTypes, ...value.filter((t) => !commonServiceTypes.includes(t))],
    [value]
  );
  const q = term.trim().toLowerCase();
  const shown = q ? allTypes.filter((t) => t.toLowerCase().includes(q)) : allTypes;
  const shownSelected = shown.filter((t) => value.includes(t)).length;

  const toggle = (type) => onChange(value.includes(type) ? value.filter((t) => t !== type) : [...value, type]);
  const selectAll = () => onChange([...new Set([...value, ...shown])]);
  const clearShown = () => onChange(value.filter((t) => !shown.includes(t)));

  const linkBtn = 'font-label text-label-md text-light-primary hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed';

  return (
    <fieldset className="flex flex-col gap-gutter-xs min-w-0" aria-describedby={error ? descId : undefined}>
      <legend className="font-label text-label-lg text-light-on-surface mb-gutter-xs">
        {label}
        {required && <span className="text-light-error" aria-hidden="true"> *</span>}
      </legend>

      {value.length > 0 && (
        <ul className="flex flex-wrap gap-gutter-xs" aria-label="סוגי שירות שנבחרו">
          {value.map((t) => (
            <li key={t}>
              <button
                type="button"
                onClick={() => toggle(t)}
                aria-label={`הסר ${t}`}
                className="inline-flex items-center gap-[2px] ps-gutter-sm pe-1 py-[2px] rounded-full border border-light-primary/20 bg-light-primary-soft text-light-on-primary-soft font-label text-label-md hover:bg-light-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
              >
                {t}
                <Icon name="close" className="text-[14px]" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className={`flex flex-col rounded border bg-light-surface-container-lowest overflow-hidden ${error ? 'border-light-error' : 'border-light-outline-variant'}`}>
        <div className="flex items-center gap-gutter-sm p-gutter-sm border-b border-light-outline-variant">
          <label className="relative flex items-center flex-1 min-w-0">
            <span className="sr-only">חפש בסוגי שירות</span>
            <Icon name="search" className="absolute right-2 text-[16px] text-light-on-surface-variant pointer-events-none" />
            <input
              type="search"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="חפש סוג שירות..."
              autoComplete="off"
              className="w-full h-9 pr-8 pl-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
            />
          </label>
          <button type="button" className={linkBtn} onClick={selectAll} disabled={shown.length === 0 || shownSelected === shown.length}>
            בחר הכל{q && ` (${shown.length})`}
          </button>
          <button type="button" className={linkBtn} onClick={clearShown} disabled={shownSelected === 0}>
            נקה הכל{q && shownSelected > 0 && ` (${shownSelected})`}
          </button>
        </div>

        {q && (
          <p className="px-gutter-md pt-gutter-xs font-label text-label-sm text-light-on-surface-variant" aria-live="polite">
            {shown.length > 0 ? `נמצאו ${shown.length} תוצאות מתוך ${allTypes.length}` : 'לא נמצאו תוצאות'}
          </p>
        )}

        {shown.length > 0 ? (
          <div className="max-h-52 overflow-y-auto p-gutter-xs grid grid-cols-1 sm:grid-cols-2 gap-[2px]">
            {shown.map((t) => (
              <label key={t} className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded cursor-pointer hover:bg-light-surface-container-low">
                <input
                  type="checkbox"
                  checked={value.includes(t)}
                  onChange={() => toggle(t)}
                  className="w-4 h-4 shrink-0 accent-light-primary"
                />
                <span className="text-body-md text-light-on-surface">{t}</span>
              </label>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-gutter-xs py-gutter-lg text-center text-light-on-surface-variant" role="status">
            <span className="font-label text-label-md">{`לא נמצאו סוגי שירות התואמים לחיפוש "${term.trim()}"`}</span>
            <button type="button" className={linkBtn} onClick={() => setTerm('')}>נקה חיפוש</button>
          </div>
        )}
      </div>

      {error && (
        <span id={descId} className="inline-flex items-center gap-[2px] font-label text-label-md text-light-error">
          <Icon name="error" className="text-[14px]" />
          {error}
        </span>
      )}
    </fieldset>
  );
}
