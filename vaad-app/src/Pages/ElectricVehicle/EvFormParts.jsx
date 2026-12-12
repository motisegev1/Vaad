// Shared layout pieces for the EV consumption create/edit pages (Tailwind, RTL).
import React from 'react';
import { Icon, btnOutline, btnPrimary, Spinner, inputBase } from '../../components/ui/kit';

export const evInput = `${inputBase} min-h-[44px]`;
export const evNumberInput = `${inputBase} min-h-[44px] font-mono tabular-nums`;
export const evReadOnly = 'bg-light-surface-container-low text-light-on-surface-variant cursor-default focus:ring-0 focus:border-light-outline-variant';

export const EvFormShell = ({ title, subtitle, icon, onBack, error, children }) => (
  <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body max-w-5xl" dir="rtl">
    <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
      <div className="flex items-center gap-gutter-md">
        <div className="w-11 h-11 rounded-md bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
          <Icon name={icon} className="text-[22px]" />
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">{title}</h1>
          {subtitle && <p className="font-body text-body-md text-light-on-surface-variant">{subtitle}</p>}
        </div>
      </div>
      <button type="button" className={btnOutline} onClick={onBack}>
        <Icon name="arrow_forward" />
        חזור לרשימה
      </button>
    </div>
    {error && (
      <div role="alert" className="p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
        <Icon name="error" />
        <span>{error}</span>
      </div>
    )}
    {children}
  </div>
);

export const EvSection = ({ icon, title, children }) => (
  <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
    <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center gap-gutter-sm">
      <Icon name={icon} className="text-light-primary" />
      <h2 className="font-headline text-title-md text-light-on-surface">{title}</h2>
    </div>
    <div className="p-gutter-lg flex flex-col gap-gutter-lg">{children}</div>
  </section>
);

export const EvField = ({ label, htmlFor, required, hint, children }) => (
  <div className="flex flex-col gap-gutter-xs min-w-0">
    <label htmlFor={htmlFor} className="font-label text-label-lg text-light-on-surface">
      {label} {required && <span className="text-light-error">*</span>}
    </label>
    {children}
    {hint && <span className="font-label text-label-sm text-light-on-surface-variant">{hint}</span>}
  </div>
);

const fixed2 = (v) => parseFloat(v || 0).toFixed(2);

// (current − previous) × price = amount
export const EvCalculation = ({ counter, previousCounter, consumption, price, total }) => {
  const Item = ({ label, value, unit }) => (
    <div className="flex flex-col items-center gap-[2px] min-w-[84px]">
      <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
      <span className="font-mono text-mono-md text-light-on-surface tabular-nums" dir="ltr">{unit === '₪' ? `₪${value}` : value}{unit && unit !== '₪' ? ` ${unit}` : ''}</span>
    </div>
  );
  const Op = ({ children }) => <span className="font-mono text-title-md text-light-on-surface-variant" aria-hidden="true">{children}</span>;
  return (
    <div className="p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-center gap-gutter-sm">
      <Item label="מונה נוכחי" value={fixed2(counter)} />
      <Op>−</Op>
      <Item label="מונה קודם" value={fixed2(previousCounter)} />
      <Op>=</Op>
      <Item label="צריכה" value={fixed2(consumption)} unit="kWh" />
      <Op>×</Op>
      <Item label="מחיר לקוט״ש" value={fixed2(price)} unit="₪" />
      <Op>=</Op>
      <div className="flex flex-col items-center gap-[2px] px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary">
        <span className="font-label text-label-sm">סה"כ לתשלום</span>
        <span className="font-mono text-mono-md tabular-nums" dir="ltr">₪{(Number(total) || 0).toFixed(2)}</span>
      </div>
    </div>
  );
};

export const EvBalance = ({ needPay, paid }) => {
  const diff = (Number(needPay) || 0) - (Number(paid) || 0);
  const owes = diff > 0;
  return (
    <div className={`p-gutter-md rounded-md border flex items-center justify-between gap-gutter-sm min-h-[44px] ${owes ? 'border-light-error/40 bg-light-error-container/40' : 'border-light-outline-variant bg-light-surface-container-low'}`}>
      <span className="font-label text-label-lg text-light-on-surface">{owes ? 'יתרה לתשלום' : 'החזר לדייר'}</span>
      <span className={`font-mono text-mono-md tabular-nums ${owes ? 'text-light-error' : 'text-light-primary'}`} dir="ltr">₪{Math.abs(diff).toFixed(2)}</span>
    </div>
  );
};

export const EvActions = ({ loading, submitLabel, onCancel }) => (
  <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm">
    <button type="button" className={btnOutline} onClick={onCancel} disabled={loading}>ביטול</button>
    <button type="submit" className={btnPrimary} disabled={loading}>
      {loading ? <Spinner className="w-4 h-4 border-2 border-light-on-primary" /> : <Icon name="check" />}
      {loading ? 'שומר...' : submitLabel}
    </button>
  </div>
);
