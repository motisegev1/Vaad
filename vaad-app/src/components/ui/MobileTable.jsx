// Phone version (below md) of a table page's top part: it takes as little height as possible, so the cards start high.
//   <MobileHeader title count sub={<year pills>} actions={<><ToolbarMenu compact .../><MobileAddButton .../></>} />
//   <MobileFilters search columnSearch tabs={[{ value, label, count, ariaLabel }]} value onChange ariaLabel />
//   <TableCard className={bareOnMobile}>...cards...</TableCard>
import React from 'react';
import { Icon } from './kit';
import { ColumnSearchButton } from './TableColumnSearch';

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40';

/** For TableCard: no frame around the list, the cards have their own */
export const bareOnMobile = 'max-md:border-0 max-md:rounded-none max-md:bg-transparent';

export function MobileHeader({ title, count, sub, actions }) {
  return (
    <header className="shrink-0 flex items-center justify-between gap-gutter-sm">
      <div className="min-w-0 flex flex-col items-start gap-[2px]">
        <div className="max-w-full flex items-center gap-gutter-xs">
          <h1 className="m-0 min-w-0 truncate font-headline text-title-lg text-light-on-surface">{title}</h1>
          {count !== undefined && count !== null && (
            <span className="shrink-0 px-gutter-sm rounded-full bg-light-surface-container-high font-label text-label-sm text-light-on-surface-variant tabular-nums">{Number(count).toLocaleString('he-IL')}</span>
          )}
        </div>
        {sub}
      </div>
      <div className="shrink-0 flex items-center gap-gutter-xs">{actions}</div>
    </header>
  );
}

export function MobileAddButton({ children, ...rest }) {
  return (
    <button type="button" className={`h-9 px-gutter-md inline-flex items-center gap-gutter-xs rounded border-0 bg-light-primary text-light-on-primary font-label text-label-md whitespace-nowrap disabled:opacity-50 ${ring}`} {...rest}>
      <Icon name="add" className="!text-[18px]" />{children}
    </button>
  );
}

export function MobileFilters({ search, columnSearch, tabs, value, onChange, ariaLabel, children }) {
  return (
    <section aria-label="חיפוש וסינון" className="shrink-0 flex flex-col gap-gutter-sm">
      <div className="flex items-center gap-gutter-xs [&_[data-column-search-button]]:min-h-[36px] [&_[data-column-search-button]]:py-0 [&_[data-column-search-button]]:px-gutter-sm">
        <label className="relative flex-1 min-w-0 flex items-center">
          <span className="sr-only">{search.placeholder}</span>
          <Icon name="search" className="absolute right-3 !text-[18px] text-light-on-surface-variant pointer-events-none" />
          <input type="search" value={search.value} onChange={(e) => search.onChange(e.target.value)} placeholder={search.placeholder}
            className="w-full h-9 pr-9 pl-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20" />
        </label>
        <ColumnSearchButton search={columnSearch} />
      </div>
      <div role="group" aria-label={ariaLabel} className="grid grid-cols-3 gap-gutter-xs p-gutter-xs rounded bg-light-surface-container-high">
        {tabs.map((tab) => {
          const active = tab.value === value;
          return (
            <button key={tab.value} type="button" aria-pressed={active} aria-label={tab.ariaLabel} onClick={() => onChange(tab.value)}
              className={`min-w-0 h-8 px-gutter-xs rounded-sm border-0 font-label text-label-sm whitespace-nowrap ${ring} ${active ? 'bg-light-surface-container-lowest text-light-primary shadow-sm' : 'bg-transparent text-light-on-surface-variant'}`}>
              {tab.label}{tab.count !== undefined && <span className="tabular-nums"> ({tab.count.toLocaleString('he-IL')})</span>}
            </button>
          );
        })}
      </div>
      {children}
    </section>
  );
}

/** The text button at the end of a card's last row. The negative margin gives a larger touch area without a taller card. */
export function CardAction({ icon, children, onClick, label, ...rest }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} {...rest}
      className={`shrink-0 min-h-[40px] -my-gutter-sm -ml-gutter-sm px-gutter-sm inline-flex items-center gap-gutter-xs rounded border-0 bg-transparent text-light-primary font-label text-label-md whitespace-nowrap ${ring}`}>
      <Icon name={icon} className="!text-[18px]" />{children}
    </button>
  );
}
