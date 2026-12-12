// Shared building blocks for the redesigned management screens (Tailwind, RTL).
import React from 'react';
import { createPortal } from 'react-dom';

export const Icon = ({ name, className = '' }) => (
  <span className={`material-symbols-outlined text-[18px] leading-none ${className}`} aria-hidden="true">{name}</span>
);

export const btnPrimary =
  'inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm min-h-[40px] rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change disabled:opacity-50 disabled:cursor-not-allowed';
export const btnOutline =
  'inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm min-h-[40px] rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change disabled:opacity-50 disabled:cursor-not-allowed';
export const btnDanger =
  'inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm min-h-[40px] rounded bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change disabled:opacity-50 disabled:cursor-not-allowed';
export const iconButton =
  'inline-flex items-center justify-center w-8 h-8 shrink-0 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container-low transition-colors duration-state-change disabled:opacity-50';
export const inputBase =
  'w-full min-h-[40px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant placeholder:font-body focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 transition-colors duration-state-change disabled:opacity-60';
export const menuItem =
  'w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-right font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 disabled:cursor-not-allowed';

export const Spinner = ({ className = 'w-8 h-8 border-[3px] border-light-primary' }) => (
  <span className={`inline-block rounded-full border-t-transparent animate-spin ${className}`} aria-hidden="true" />
);

// Generic dialog shell: bottom sheet on mobile, centered card on larger screens.
export const Dialog = ({ title, subtitle, icon, iconTone = 'primary', onClose, children, footer, size = 'sm:max-w-md', bodyClassName = 'p-gutter-lg', closeDisabled = false }) =>
  createPortal(
    <div
      className="tw fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-light-inverse-surface/50 sm:p-gutter-lg"
      dir="rtl"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !closeDisabled) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={`w-full ${size} max-h-[90vh] flex flex-col bg-light-surface-container-lowest border border-light-outline-variant rounded-t-lg sm:rounded-lg overflow-hidden font-body text-light-on-surface`}
      >
        <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-md shrink-0">
          <div className="flex items-center gap-gutter-sm min-w-0">
            {icon && (
              <div className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                iconTone === 'error' ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-surface-container text-light-primary'
              }`}>
                <Icon name={icon} className="text-[20px]" />
              </div>
            )}
            <div className="flex flex-col min-w-0">
              <h3 className="font-title text-title-lg text-light-on-surface truncate">{title}</h3>
              {subtitle && <p className="font-body text-body-md text-light-on-surface-variant">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="סגור"
            className="w-9 h-9 shrink-0 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low inline-flex items-center justify-center disabled:opacity-50"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>
        <div className={`flex-1 min-h-0 overflow-y-auto ${bodyClassName}`}>{children}</div>
        {footer && (
          <div className="shrink-0 px-gutter-lg py-gutter-md border-t border-light-outline-variant flex flex-wrap items-center justify-end gap-gutter-sm">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );

// Switch-style row used in settings dialogs
export const ToggleRow = ({ checked, onChange, icon, label, hint, trailing }) => (
  <label className="flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:bg-light-surface-container-low transition-colors duration-state-change">
    <span className="flex items-center gap-gutter-sm min-w-0">
      {icon && <Icon name={icon} className="text-light-on-surface-variant" />}
      <span className="flex flex-col min-w-0">
        <span className="font-label text-label-lg text-light-on-surface">{label}</span>
        {hint && <span className="font-label text-label-sm text-light-on-surface-variant">{hint}</span>}
      </span>
    </span>
    {trailing}
    <input type="checkbox" checked={checked} onChange={onChange} className="sr-only peer" />
    <span
      aria-hidden="true"
      className={`relative w-10 h-6 shrink-0 rounded-full transition-colors duration-state-change peer-focus-visible:ring-2 peer-focus-visible:ring-light-primary/40 ${
        checked ? 'bg-light-primary' : 'bg-light-outline-variant'
      }`}
    >
      <span
        className={`absolute top-1 w-4 h-4 rounded-full bg-light-surface-container-lowest transition-all duration-state-change ${
          checked ? 'left-1' : 'left-5'
        }`}
      />
    </span>
  </label>
);

// KPI card (desktop)
export const KpiCard = ({ label, value, icon, tone = 'neutral', sub, valueDir }) => {
  const valueColor = tone === 'error' ? 'text-light-error' : tone === 'primary' ? 'text-light-primary' : 'text-light-on-surface';
  const iconBox = tone === 'error'
    ? 'bg-light-error-container text-light-on-error-container'
    : tone === 'secondary'
      ? 'bg-light-secondary-container text-light-on-secondary-container'
      : 'bg-light-surface-container text-light-primary';
  return (
    <div className="p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-md">
      <div className="min-w-0 flex flex-col gap-gutter-xs">
        <span className="font-label text-label-md text-light-on-surface-variant">{label}</span>
        <span className={`font-headline text-headline-lg tabular-nums truncate ${valueColor}`} dir={valueDir}>{value}</span>
        {sub && <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">{sub}</span>}
      </div>
      <div className={`w-11 h-11 rounded-md flex items-center justify-center shrink-0 ${iconBox}`}>
        <Icon name={icon} className="text-[22px]" />
      </div>
    </div>
  );
};

export const EmptyState = ({ icon = 'inbox', text, children }) => (
  <div className="flex flex-col items-center gap-gutter-sm py-section text-light-on-surface-variant text-center">
    <Icon name={icon} className="text-[32px]" />
    <span className="font-label text-label-lg">{text}</span>
    {children}
  </div>
);
