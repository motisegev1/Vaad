import React, { useId } from 'react';
import { Icon } from '../../components/ui/kit';

// Card frame for the settings screen: one title row (icon + title + optional action), body, optional footer.
export function SettingsCard({ title, icon, description, action, footer, children, className = '' }) {
  return (
    <section className={`rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low dark:border-dark-outline-variant ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex items-center gap-gutter-sm min-w-0">
          {icon && (
            <span className="w-9 h-9 shrink-0 rounded-md flex items-center justify-center bg-light-primary-soft text-light-on-primary-soft dark:bg-dark-surface-container dark:text-dark-primary">
              <Icon name={icon} className="text-[20px]" />
            </span>
          )}
          <div className="flex flex-col min-w-0">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">{title}</h2>
            {description && <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">{description}</p>}
          </div>
        </div>
        {action}
      </header>
      <div className="p-gutter-lg">{children}</div>
      {footer && (
        <footer className="flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm px-gutter-lg py-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
          {footer}
        </footer>
      )}
    </section>
  );
}

/*
 * One field: label + value (view mode) or control (edit mode).
 *   <DetailField label="עיר" value={data.city} editing={editing} locked />
 *   <DetailField label="מספר קומות" value={data.numFloors} editing={editing} error={errors.numFloors}>
 *     {(p) => <input {...p} ... />}
 *   </DetailField>
 * `locked`: never editable (shown as read-only text with a lock icon while editing).
 * `wide`: spans both columns of the 2-column grid.
 */
export function DetailField({ label, value, display, editing = false, locked = false, wide = false, error, hint, children }) {
  const id = useId();
  const descId = `${id}-desc`;
  const showControl = editing && !locked && children;
  const empty = value === undefined || value === null || value === '';
  return (
    <div className={`flex flex-col gap-gutter-xs min-w-0 ${wide ? 'col-span-2' : ''}`}>
      <label htmlFor={showControl ? id : undefined} className="flex items-center gap-[3px] font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
        {label}
        {editing && locked && <Icon name="lock" className="text-[14px]" />}
      </label>
      {showControl ? (
        children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? descId : undefined })
      ) : (
        <span className={`min-h-[40px] flex items-center font-label text-label-lg break-words ${empty ? 'text-light-on-surface-variant font-normal' : 'text-light-on-surface dark:text-dark-on-surface'} ${editing && locked ? 'opacity-70' : ''}`}>
          {empty ? 'לא הוגדר' : display ?? value}
        </span>
      )}
      {showControl && (error || hint) && (
        <span id={descId} className={`font-label text-label-md ${error ? 'text-light-error' : 'text-light-on-surface-variant'}`}>{error || hint}</span>
      )}
    </div>
  );
}

// Inline status banner (replaces alert()).
export function Notice({ tone = 'success', children, onClose }) {
  if (!children) return null;
  const styles = tone === 'error'
    ? 'bg-light-error-container text-light-on-error-container'
    : tone === 'info'
      ? 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant'
      : 'bg-light-primary-soft text-light-on-primary-soft';
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-gutter-xs p-gutter-md rounded-md font-label text-label-lg ${styles}`}>
      <Icon name={tone === 'error' ? 'error' : tone === 'info' ? 'info' : 'check_circle'} />
      <span className="flex-1 min-w-0 whitespace-pre-line">{children}</span>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="סגור" className="shrink-0 opacity-70 hover:opacity-100">
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}
