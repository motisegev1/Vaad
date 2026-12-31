// Shared building blocks for the redesigned management screens (Tailwind, RTL).
import React from 'react';
import { createPortal } from 'react-dom';
import SpinnerComponent from './Spinner';

export const Icon = ({ name, className = '' }) => (
  <span className={`material-symbols-outlined text-[18px] leading-none ${className}`} aria-hidden="true">{name}</span>
);

export const btnPrimary =
  'inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm min-h-[40px] rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change disabled:opacity-50 disabled:cursor-not-allowed [&[aria-busy=true]:disabled]:cursor-wait [&[aria-busy=true]:disabled]:opacity-90';
export const btnOutline =
  'inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm min-h-[40px] rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change disabled:opacity-50 disabled:cursor-not-allowed [&[aria-busy=true]:disabled]:cursor-wait [&[aria-busy=true]:disabled]:opacity-90';
// A destructive action that is not the main one
export const btnDangerOutline = btnOutline
  .replace('text-light-on-surface ', 'text-light-error ')
  .replace('hover:bg-light-surface-container-low ', 'hover:bg-light-error-container ');
export const btnDanger =
  'inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm min-h-[40px] rounded bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change disabled:opacity-50 disabled:cursor-not-allowed [&[aria-busy=true]:disabled]:cursor-wait [&[aria-busy=true]:disabled]:opacity-90';
// Dark green: done / sending on WhatsApp (white on #065F46 is 7.7:1)
export const btnSuccess = btnDanger
  .replace('bg-light-error ', 'bg-light-on-positive-soft ')
  .replace('hover:opacity-90 transition-opacity ', 'hover:bg-[#064E3B] transition-colors ');
export const iconButton =
  'inline-flex items-center justify-center w-8 h-8 shrink-0 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container-low transition-colors duration-state-change disabled:opacity-50';
export const inputBase =
  'w-full min-h-[40px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant placeholder:font-body focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 transition-colors duration-state-change disabled:opacity-60';
export const menuItem =
  'w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-right font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 disabled:cursor-not-allowed';

// Loading system: clean ring spinner + spinner/skeleton card (see the files for usage).
export { default as Spinner, SpinnerBlock } from './Spinner';
export { default as SkeletonLoader, SkeletonBar, skeletonBar } from './SkeletonLoader';

/*
 * Action button with a built-in loading state.
 *   <Button loading={saving} loadingText="שומר שינויים..." icon="check" type="submit">שמירה</Button>
 * While loading: disabled (no double submit), cursor-wait, aria-busy, a small ring spinner
 * instead of the icon and `loadingText` instead of the label. Height stays the same (min-h-[40px]).
 * variant: 'primary' | 'outline' | 'success' | 'danger' | 'dangerOutline'
 */
const BUTTON_VARIANTS = { primary: [btnPrimary, 'onPrimary'], outline: [btnOutline, 'primary'], success: [btnSuccess, 'onPrimary'], danger: [btnDanger, 'onError'], dangerOutline: [btnDangerOutline, 'primary'] };

export const Button = React.forwardRef(function Button(
  { variant = 'primary', loading = false, loadingText, icon, iconClassName = '', children, className = '', disabled, type = 'button', ...rest },
  ref
) {
  const [base, tone] = BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${base} ${className}`}
      {...rest}
    >
      {loading ? <SpinnerRing tone={tone} /> : icon ? <Icon name={icon} className={iconClassName} /> : null}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  );
});

const SpinnerRing = ({ tone }) => <SpinnerComponent size="sm" tone={tone} decorative />;

// Drag handle of a bottom sheet (phones only). Put it first inside the panel: the panel follows the finger,
// and dragging it more than SHEET_CLOSE_AT pixels down closes it.
const SHEET_CLOSE_AT = 90;
export const SheetHandle = ({ onClose, disabled = false }) => {
  const start = React.useRef(null);
  const move = (e, offset) => { e.currentTarget.parentElement.style.transform = offset > 0 ? `translateY(${offset}px)` : ''; };
  const end = (e, close) => {
    if (start.current === null) return;
    start.current = null;
    move(e, 0);
    if (close) onClose();
  };
  return (
    <div
      data-sheet-handle
      aria-hidden="true"
      className="sm:hidden shrink-0 h-6 flex items-center justify-center touch-none cursor-grab"
      onPointerDown={(e) => { if (disabled) return; start.current = e.clientY; e.currentTarget.setPointerCapture?.(e.pointerId); }}
      onPointerMove={(e) => { if (start.current !== null) move(e, e.clientY - start.current); }}
      onPointerUp={(e) => end(e, e.clientY - start.current > SHEET_CLOSE_AT)}
      onPointerCancel={(e) => end(e, false)}
    >
      <span className="w-10 h-1 rounded-full bg-light-surface-container-highest" />
    </div>
  );
};

// Generic dialog shell: bottom sheet on mobile, centered card on larger screens.
// zClass: stacking level of the overlay (confirmations opened from another dialog use a higher one).
// badge: a tag beside the title; actions: buttons in the header, beside the X
// Phones get a drag handle above the header - dragging it down closes the dialog
export const Dialog = ({ title, badge, subtitle, icon, iconTone = 'primary', onClose, children, footer, size = 'sm:max-w-md', bodyClassName = 'p-gutter-lg', closeDisabled = false, zClass = 'z-[1000]', actions }) => {
  return createPortal(
    <div
      className={`tw fixed inset-0 ${zClass} flex items-end sm:items-center justify-center bg-light-inverse-surface/50 sm:p-gutter-lg`}
      dir="rtl"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !closeDisabled) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={`w-full ${size} max-h-[90vh] flex flex-col bg-light-surface-container-lowest border border-light-outline-variant rounded-t-lg sm:rounded-lg overflow-hidden font-body text-light-on-surface`}
      >
        <SheetHandle onClose={onClose} disabled={closeDisabled} />
        <header className="px-gutter-lg py-gutter-md pt-0 sm:pt-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-md shrink-0">
          <div className="flex-1 flex items-center gap-gutter-sm min-w-0">
            {icon && (
              <div className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                iconTone === 'error' ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-primary-soft text-light-on-primary-soft'
              }`}>
                <Icon name={icon} className="text-[20px]" />
              </div>
            )}
            <div className="flex flex-col min-w-0">
              <div className="min-w-0 flex items-center gap-gutter-sm">
                <h3 className="min-w-0 font-title text-title-lg text-light-on-surface truncate">{title}</h3>
                {badge && <span className="shrink-0">{badge}</span>}
              </div>
              {subtitle && <p className="font-body text-body-md text-light-on-surface-variant">{subtitle}</p>}
            </div>
          </div>
          {actions}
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
          <div className="shrink-0 px-gutter-lg py-gutter-md pb-[max(12px,env(safe-area-inset-bottom))] sm:pb-gutter-md border-t border-light-outline-variant flex flex-wrap items-center justify-end gap-gutter-sm">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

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
      : 'bg-light-primary-soft text-light-on-primary-soft';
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
