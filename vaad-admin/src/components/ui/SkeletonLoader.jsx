import React from 'react';
import Spinner from './Spinner';

/*
 * Spinner + skeleton loading card (Vaad AI loading system).
 * A soft status strip (small spinner + what is loading) above a shimmering outline of the content,
 * so the screen keeps its shape and nothing jumps when the data arrives.
 *
 *   <SkeletonLoader label="טוען נתוני תשלומים..." kpis={4} rows={6} />
 *   <SkeletonLoader label="טוען דוח..." variant="table" columns={5} />
 *   <SkeletonLoader label="מכין רשימת דיירים..." variant="cards" rows={6} />
 *   <SkeletonLoader label="..." bare />      inside an existing card (no own border/background)
 */

// Shimmering bar. Use it for custom skeleton shapes.
export const skeletonBar =
  'bg-[linear-gradient(90deg,#F1F5F9_25%,#E2E8F0_50%,#F1F5F9_75%)] bg-[length:200%_100%] animate-shimmer motion-reduce:animate-none dark:bg-[linear-gradient(90deg,#102034_25%,#1B2B3F_50%,#102034_75%)]';

// A <span> (display:block) so it is also valid inside text elements such as KPI values.
export const SkeletonBar = ({ className = '' }) => <span className={`block ${skeletonBar} ${className}`} aria-hidden="true" />;

const WIDTHS = ['w-28', 'w-36', 'w-24', 'w-32', 'w-40', 'w-20'];
const SUB_WIDTHS = ['w-16', 'w-20', 'w-12', 'w-24'];

const KpiSkeleton = () => (
  <div className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant">
    <div className="flex items-center justify-between gap-gutter-sm">
      <SkeletonBar className="h-3 w-24 rounded-sm" />
      <SkeletonBar className="h-8 w-8 rounded-md" />
    </div>
    <SkeletonBar className="h-7 w-28 rounded-sm" />
    <SkeletonBar className="h-2.5 w-20 rounded-sm" />
  </div>
);

const ListRow = ({ i }) => (
  <div className="px-gutter-lg py-3.5 flex items-center justify-between gap-gutter-md">
    <div className="flex items-center gap-gutter-md min-w-0">
      <SkeletonBar className="w-8 h-8 rounded-full shrink-0" />
      <div className="flex flex-col gap-1.5">
        <SkeletonBar className={`h-3.5 rounded-sm ${WIDTHS[i % WIDTHS.length]}`} />
        <SkeletonBar className={`h-2.5 rounded-sm ${SUB_WIDTHS[i % SUB_WIDTHS.length]}`} />
      </div>
    </div>
    <SkeletonBar className="h-6 w-14 rounded-full shrink-0" />
  </div>
);

const TableRows = ({ rows, columns }) => (
  <div className="overflow-hidden">
    <div className="grid gap-gutter-lg px-gutter-lg py-gutter-md bg-light-surface-container-low dark:bg-dark-surface-container-low" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {Array.from({ length: columns }, (_, c) => <SkeletonBar key={c} className="h-3 w-16 rounded-sm" />)}
    </div>
    <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-gutter-lg px-gutter-lg py-3.5 items-center" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }, (_, c) => (
            <SkeletonBar key={c} className={`h-3.5 rounded-sm ${c === 0 ? 'w-4/5' : (r + c) % 3 === 0 ? 'w-1/2' : 'w-3/4'}`} />
          ))}
        </div>
      ))}
    </div>
  </div>
);

const CardGrid = ({ rows }) => (
  <div className="p-gutter-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="rounded-md border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-sm dark:border-dark-outline-variant">
        <div className="flex items-center gap-gutter-md">
          <SkeletonBar className="w-10 h-10 rounded-full shrink-0" />
          <div className="flex flex-col gap-1.5 flex-1">
            <SkeletonBar className={`h-3.5 rounded-sm ${WIDTHS[i % WIDTHS.length]}`} />
            <SkeletonBar className="h-2.5 w-16 rounded-sm" />
          </div>
        </div>
        <SkeletonBar className="h-2.5 w-full rounded-sm" />
        <SkeletonBar className="h-2.5 w-2/3 rounded-sm" />
      </div>
    ))}
  </div>
);

export default function SkeletonLoader({
  label = 'טוען נתונים...',
  hint = 'רק רגע',
  kpis = 0, // KPI cards above the list (0 = none)
  rows = 4,
  variant = 'list', // 'list' | 'table' | 'cards'
  columns = 4, // for variant="table"
  summary = false, // a summary strip (title + big number) above the rows
  bare = false, // no own border/background: when placed inside an existing card
  className = '',
}) {
  const shell = bare
    ? ''
    : 'bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant';

  return (
    <div dir="rtl" className={`w-full flex flex-col gap-gutter-lg font-body ${className}`} role="status" aria-busy="true" aria-label={label.replace(/\.+$/, '')}>
      {kpis > 0 && (
        <div className={`grid gap-gutter-md lg:gap-gutter-lg ${kpis >= 4 ? 'grid-cols-2 lg:grid-cols-4' : kpis === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'}`}>
          {Array.from({ length: kpis }, (_, i) => <KpiSkeleton key={i} />)}
        </div>
      )}

      <div className={shell}>
        {/* Status strip */}
        <div className="bg-light-surface-container-low border-b border-light-outline-variant px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md dark:bg-dark-surface-container-low dark:border-dark-outline-variant">
          <div className="flex items-center gap-2.5 min-w-0">
            <Spinner size="sm" decorative />
            <span className="font-title text-label-lg text-light-on-surface truncate dark:text-dark-on-surface">{label}</span>
          </div>
          {hint && <span className="font-label text-label-sm text-light-on-surface-variant shrink-0 dark:text-dark-on-surface-variant">{hint}</span>}
        </div>

        {summary && (
          <div className="p-gutter-lg border-b border-light-outline-variant flex flex-col gap-2.5 dark:border-dark-outline-variant">
            <div className="flex items-center justify-between">
              <SkeletonBar className="h-3 w-24 rounded-sm" />
              <SkeletonBar className="h-5 w-14 rounded-full" />
            </div>
            <SkeletonBar className="h-6 w-28 rounded-sm" />
          </div>
        )}

        {variant === 'table' ? (
          <TableRows rows={rows} columns={columns} />
        ) : variant === 'cards' ? (
          <CardGrid rows={rows} />
        ) : (
          <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {Array.from({ length: rows }, (_, i) => <ListRow key={i} i={i} />)}
          </div>
        )}
      </div>
    </div>
  );
}
