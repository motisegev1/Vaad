import React from 'react';
import { Icon } from './ui/kit';
import StatusPill from './StatusPill';
import { HEBREW_MONTHS, ils } from '../lib/format';
import {
  MONTH_LEGEND, currentStatusMeta, currentStatusOf, monthAmount, monthStatusMeta, monthStatuses,
} from '../lib/billingStatus';

// Current-month status chip of a building (billing.currentStatus).
export function BillingStatusPill({ building, status }) {
  const meta = currentStatusMeta(status || currentStatusOf(building));
  return <StatusPill tone={meta.tone} icon={meta.icon}>{meta.label}</StatusPill>;
}

// One month of the annual matrix (status from the server, amount received that month as a hint).
export function MonthCell({ building, monthIndex, year, compact = false }) {
  const status = monthStatuses(building)[monthIndex];
  const meta = monthStatusMeta(status);
  const amount = monthAmount(building, monthIndex);
  const text = `${HEBREW_MONTHS[monthIndex]} ${year}: ${meta.label}${amount ? ` · התקבל ${ils(amount)}` : ''}`;
  return (
    <div
      title={text}
      aria-label={text}
      role="img"
      className={`w-full flex flex-col items-center justify-center gap-[2px] rounded-md px-1 ${compact ? 'min-h-[48px] py-1' : 'min-h-[40px] py-1'} ${meta.cell}`}
    >
      {compact && <span className="font-label text-label-sm text-light-on-surface-variant">{HEBREW_MONTHS[monthIndex]}</span>}
      <Icon name={meta.icon} className={`text-[16px] ${meta.iconClass}`} />
      {amount > 0 && !compact && <span className="font-label text-label-sm tabular-nums" dir="ltr">{ils(amount)}</span>}
    </div>
  );
}

// 12 months in a 6x2 (mobile: 4x3) grid - building card and mobile matrix cards.
export function MonthStrip({ building, year }) {
  return (
    <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1">
      {HEBREW_MONTHS.map((m, i) => <MonthCell key={m} building={building} monthIndex={i} year={year} compact />)}
    </div>
  );
}

export function MonthLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 font-label text-label-md text-light-on-surface-variant">
      {MONTH_LEGEND.map((s) => {
        const meta = monthStatusMeta(s);
        return (
          <span key={s} className="inline-flex items-center gap-1">
            <Icon name={meta.icon} className={`text-[16px] ${meta.iconClass}`} />
            {meta.label}
          </span>
        );
      })}
    </div>
  );
}
