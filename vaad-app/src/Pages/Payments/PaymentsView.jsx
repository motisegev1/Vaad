import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { useAnchoredPopover } from '../../components/ui/useAnchoredPopover';

/*
 * Visual layer of the vaad payments page (2026 redesign, Stitch screens vaad_3 / vaad_4).
 * Pure presentation: Payment.jsx owns all state, API calls and handlers and passes them in.
 *  - PaymentsListView    – page header, KPI cards, toolbar + filters, table (desktop) / cards (mobile), pagination
 *  - PaymentFormModal    – new / edit payment form inside a modal
 *  - PaymentSuccessModal – confirmation after a successful payment
 */

const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

export const ils = (n) => {
  const value = Number(n) || 0;
  const abs = Math.abs(value).toLocaleString('he-IL', { maximumFractionDigits: 2 });
  return value < 0 ? `-₪${abs}` : `₪${abs}`;
};

const Icon = ({ name, className = '' }) => (
  <span className={`material-symbols-outlined text-[20px] leading-none ${className}`} aria-hidden="true">
    {name}
  </span>
);

const card =
  'bg-light-surface-container-lowest border border-light-outline-variant rounded-md dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant';
const muted = 'text-light-on-surface-variant dark:text-dark-on-surface-variant';
const strong = 'text-light-on-surface dark:text-dark-on-surface';
const divider = 'border-light-outline-variant dark:border-dark-outline-variant';
const pill = 'inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-md whitespace-nowrap';
const neutralPill = `${pill} bg-light-surface-container text-light-on-surface-variant dark:bg-dark-surface-container dark:text-dark-on-surface-variant`;
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary';
const secondaryBtn = `inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-state-change ${focusRing} dark:bg-dark-surface-container-lowest dark:text-dark-on-surface dark:border-dark-outline-variant`;
const primaryBtn = `inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-primary bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-state-change ${focusRing} dark:bg-dark-primary dark:text-dark-on-primary dark:border-dark-primary`;
const smallBtn = `inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md whitespace-nowrap disabled:opacity-50 ${focusRing} dark:bg-dark-surface-container-lowest dark:text-dark-on-surface dark:border-dark-outline-variant`;
const inputBase = `w-full py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:shadow-none ${focusRing} dark:bg-dark-surface-container-lowest dark:text-dark-on-surface dark:border-dark-outline-variant`;
const labelCls = `font-label text-label-md ${strong}`;
const Required = () => <span className="text-light-error dark:text-dark-error"> *</span>;

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

/** 12 month cells, January on the left (dir=ltr), like a calendar strip. */
function MonthsBar({ months, year }) {
  const paid = new Set((months || []).map(Number));
  const now = new Date();
  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth() + 1;
  const y = Number(year);
  const count = paid.size;
  return (
    <div className="flex flex-col gap-gutter-xs w-full lg:w-56">
      <div className="flex items-center justify-between">
        <span className={`font-label text-label-md tabular-nums ${strong}`}>{count}/12 חודשים</span>
        {count >= 12 && <span className="font-label text-label-md text-light-primary dark:text-dark-primary">שולם מלא</span>}
      </div>
      <div className="grid grid-cols-12 gap-0.5" dir="ltr" aria-label={`${count} מתוך 12 חודשים שולמו`}>
        {MONTH_NAMES.map((name, i) => {
          const m = i + 1;
          const isPaid = paid.has(m);
          const isDue = y < thisYear || (y === thisYear && m <= thisMonth);
          const tone = isPaid
            ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
            : isDue
              ? 'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container'
              : 'bg-light-surface-container text-light-on-surface-variant dark:bg-dark-surface-container dark:text-dark-on-surface-variant';
          return (
            <span
              key={m}
              title={`${name}${isPaid ? ' – שולם' : isDue ? ' – לא שולם' : ''}`}
              className={`h-5 rounded-sm flex items-center justify-center font-mono text-[11px] leading-none tabular-nums ${tone}`}
            >
              {m}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function ReceiptBadges({ group }) {
  return (
    <div className="flex flex-wrap gap-gutter-xs">
      {group.hasReceipts ? (
        <span className={`${pill} bg-light-surface-container text-light-primary dark:bg-dark-surface-container dark:text-dark-primary`}>
          <Icon name="receipt" className="!text-[14px]" />
          יש קבלות
        </span>
      ) : (
        <span className={`${pill} bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container`}>
          אין קבלות
        </span>
      )}
      {group.hasEmailFiles && (
        <span className={neutralPill} title="יש קבצי אימייל">
          <Icon name="mail" className="!text-[14px]" />
          אימייל
        </span>
      )}
    </div>
  );
}

/** Small anchored menu (portal), used for row actions and the page's extra actions. */
function MenuButton({ label, icon = 'more_horiz', items, buttonClassName, showLabel = false, disabled = false }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  const close = React.useCallback(() => setOpen(false), []);
  const { popoverStyle } = useAnchoredPopover(anchorRef, menuRef, open, close, { minWidth: 200 });

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        anchorRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={buttonClassName}
      >
        <Icon name={icon} className="!text-[18px]" />
        {showLabel && <span>{label}</span>}
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            data-ui-popover=""
            dir="rtl"
            style={popoverStyle}
            onClick={(e) => e.stopPropagation()}
            className="tw min-w-[200px] py-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant"
          >
            {items.filter(Boolean).map((item) =>
              item.separator ? (
                <div key={item.key} className={`my-gutter-xs border-t ${divider}`} role="separator" />
              ) : (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`w-full px-gutter-md py-gutter-sm flex items-center gap-gutter-sm text-right font-body text-body-md ${strong} hover:bg-light-surface-container-low disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low`}
                >
                  <Icon name={item.icon} className={`!text-[18px] ${muted}`} />
                  <span>{item.label}</span>
                </button>
              )
            )}
          </div>,
          document.body
        )}
    </>
  );
}

const rowMenuItems = (group, a, loading) => [
  { key: 'view', icon: 'visibility', label: 'צפה בפרטים', onClick: () => a.onView(group), disabled: loading },
  { key: 'edit', icon: 'edit', label: 'ערוך תשלום', onClick: () => a.onEdit(group), disabled: loading },
  group.hasReceipts && { key: 'receipts', icon: 'receipt_long', label: 'צפה בקבלות', onClick: () => a.onReceipts(group), disabled: loading },
  group.hasEmailFiles && { key: 'emails', icon: 'mail', label: 'צפה בקבצי אימייל', onClick: () => a.onEmails(group), disabled: loading },
  { key: 'whatsapp', icon: 'chat', label: 'שלח ב-WhatsApp', onClick: () => a.onWhatsApp(group), disabled: loading },
];

const rowMenuBtn = `w-8 h-8 inline-flex items-center justify-center rounded ${muted} hover:bg-light-surface-container ${focusRing} dark:hover:bg-dark-surface-container`;

function pageList(page, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(`gap-${p}`);
    out.push(p);
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* List view                                                           */
/* ------------------------------------------------------------------ */

export function PaymentsListView({
  stats,
  search,
  onSearch,
  years,
  yearFilter,
  onYearFilter,
  filters,
  onToggleFilter,
  onClearFilters,
  isLoading,
  error,
  onRetry,
  groups,
  pagination,
  rowActions,
  pageActions,
  unpaidOneTime,
}) {
  const activeFilters = [filters.oneTimeOnly, filters.unpaidOnly, filters.unpaidOneTimeOnly].filter(Boolean).length;
  const filterChips = [
    { key: 'oneTimeOnly', label: 'תשלומים חד פעמיים' },
    { key: 'unpaidOnly', label: 'לא שילמו החודש' },
    { key: 'unpaidOneTimeOnly', label: 'לא שילמו חד פעמי' },
  ];
  const chipCls = (active) =>
    `px-gutter-md py-gutter-xs rounded font-label text-label-md whitespace-nowrap ${focusRing} ${
      active
        ? 'bg-light-surface-container text-light-primary dark:bg-dark-surface-container dark:text-dark-primary'
        : `${muted} hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low`
    }`;

  const kpis = [
    { label: 'קבוצות תשלום', value: stats.groups, icon: 'format_list_bulleted', tone: 'text-light-primary dark:text-dark-primary' },
    { label: 'סה״כ תשלומים', value: stats.payments, icon: 'payments', tone: 'text-light-secondary dark:text-dark-secondary' },
    { label: 'קבוצות עם קבלות', value: stats.withReceipts, icon: 'receipt', tone: muted, desktopOnly: true },
    { label: 'עם קבצי אימייל', value: stats.withEmails, icon: 'mail', tone: 'text-light-secondary dark:text-dark-secondary', desktopOnly: true },
  ];

  return (
    <div className="tw flex flex-col gap-gutter-xl lg:gap-section" dir="rtl">
      {/* Header */}
      <section aria-label="כותרת ניהול תשלומים" className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md lg:gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className={`font-headline text-headline-md lg:text-headline-lg ${strong}`}>ניהול תשלומי וועד</h1>
          <p className={`hidden sm:block font-body text-body-md ${muted}`}>מעקב גבייה שנתי וחודשי לפי דייר, אמצעי תשלום וקבלות</p>
        </div>
        <div className="flex items-center gap-gutter-sm lg:gap-gutter-md">
          <button type="button" className={`${secondaryBtn} hidden sm:inline-flex`} onClick={pageActions.onExportAll} disabled={pageActions.isExporting || pagination.total === 0}>
            <Icon name={pageActions.isExporting ? 'progress_activity' : 'download'} className={`!text-[18px] ${pageActions.isExporting ? 'animate-spin' : ''}`} />
            <span>ייצא לאקסל</span>
          </button>
          <button type="button" className={`${primaryBtn} flex-1 sm:flex-none`} onClick={pageActions.onNewPayment}>
            <Icon name="add" className="!text-[18px]" />
            <span>הוסף תשלום</span>
          </button>
          <MenuButton
            label="פעולות נוספות"
            icon="more_vert"
            buttonClassName={`${secondaryBtn} !px-gutter-sm`}
            items={[
              { key: 'yearly', icon: 'calendar_month', label: 'הצגה שנתית', onClick: pageActions.onOpenYearly },
              { key: 'upload', icon: 'upload_file', label: 'העלה מ-Excel', onClick: pageActions.onOpenExcelUpload },
              { key: 'sep', separator: true },
              { key: 'export-page', icon: 'download', label: 'ייצא עמוד נוכחי', onClick: pageActions.onExportPage, disabled: pageActions.isExporting || groups.length === 0 },
              { key: 'export-all', icon: 'table_view', label: 'ייצא את כל הנתונים', onClick: pageActions.onExportAll, disabled: pageActions.isExporting || pagination.total === 0 },
            ]}
          />
        </div>
      </section>

      {/* KPI cards: 2 on mobile, 4 on desktop */}
      <section aria-label="סיכום תשלומים" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-lg items-stretch">
        {kpis.map((k) => (
          <article key={k.label} className={`${card} ${k.desktopOnly ? 'hidden lg:flex' : 'flex'} h-full p-gutter-md lg:p-gutter-xl flex-col justify-between gap-gutter-xs lg:gap-gutter-sm`}>
            <header className="flex items-center justify-between gap-gutter-sm">
              <span className={`font-label text-label-md lg:text-label-lg ${muted}`}>{k.label}</span>
              <Icon name={k.icon} className={`hidden lg:inline ${k.tone}`} />
            </header>
            <p className={`font-headline text-title-lg lg:text-headline-lg tabular-nums text-right ${strong}`} dir="ltr">
              {Number(k.value || 0).toLocaleString('he-IL')}
            </p>
          </article>
        ))}
      </section>

      {/* Table card */}
      <section className={`${card} flex flex-col`} aria-label="רשימת תשלומים">
        <div className={`p-gutter-md lg:p-gutter-xl border-b ${divider} flex flex-col gap-gutter-sm`}>
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-sm lg:gap-gutter-md">
            <div className="relative w-full lg:w-80">
              <Icon name="search" className={`!text-[18px] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none ${muted}`} />
              <input
                type="search"
                value={search}
                onChange={(e) => onSearch(e.target.value)}
                aria-label="חיפוש לפי שם דייר, דירה, סכום או אמצעי תשלום"
                placeholder="חיפוש לפי שם דייר או דירה..."
                className={`${inputBase} pr-10 pl-gutter-md bg-light-surface-container-low dark:bg-dark-surface-container-low`}
              />
            </div>
            <div className="flex items-center gap-gutter-xs overflow-x-auto" role="group" aria-label="סינון לפי שנה">
              <button type="button" aria-pressed={yearFilter === 'all'} className={chipCls(yearFilter === 'all')} onClick={() => onYearFilter('all')}>
                כל השנים
              </button>
              {years.map((y) => (
                <button
                  key={y}
                  type="button"
                  aria-pressed={yearFilter === String(y)}
                  className={`${chipCls(yearFilter === String(y))} font-mono tabular-nums`}
                  onClick={() => onYearFilter(String(y))}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-gutter-xs overflow-x-auto" role="group" aria-label="סינונים נוספים">
            <Icon name="filter_list" className={`!text-[18px] shrink-0 ${muted}`} />
            {filterChips.map((c) => (
              <button key={c.key} type="button" aria-pressed={!!filters[c.key]} className={chipCls(!!filters[c.key])} onClick={() => onToggleFilter(c.key)}>
                {filters[c.key] && <Icon name="check" className="!text-[14px] ml-1" />}
                {c.label}
              </button>
            ))}
            {(activeFilters > 0 || search) && (
              <button type="button" className={`font-label text-label-md text-light-primary hover:underline whitespace-nowrap px-gutter-sm dark:text-dark-primary ${focusRing}`} onClick={onClearFilters}>
                נקה הכל
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className={`flex items-center justify-center gap-gutter-sm py-section font-body text-body-md ${muted}`} role="status">
            <Icon name="progress_activity" className="animate-spin" />
            טוען תשלומים...
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-gutter-md py-section" role="alert">
            <span className="font-body text-body-md text-light-error dark:text-dark-error">{error}</span>
            <button type="button" className={secondaryBtn} onClick={onRetry}>
              נסה שוב
            </button>
          </div>
        ) : filters.unpaidOneTimeOnly ? (
          <UnpaidOneTimeSection {...unpaidOneTime} />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden lg:block w-full overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead className={`bg-light-surface-container-low border-b ${divider} dark:bg-dark-surface-container-low`}>
                  <tr>
                    {['שנה', 'דייר', 'דירה', 'חודשים ששולמו', 'סה״כ סכום', 'אמצעי תשלום', 'קבלות'].map((h) => (
                      <th key={h} scope="col" className={`px-gutter-lg py-gutter-md font-label text-label-md font-normal ${muted}`}>
                        {h}
                      </th>
                    ))}
                    <th scope="col" className="px-gutter-sm py-gutter-md w-12">
                      <span className="sr-only">פעולות</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {groups.length === 0 ? (
                    <tr>
                      <td colSpan={8} className={`px-gutter-lg py-section text-center font-body text-body-md ${muted}`}>
                        {search || activeFilters ? 'לא נמצאו תוצאות' : 'לא נמצאו תשלומים'}
                      </td>
                    </tr>
                  ) : (
                    groups.map((g) => (
                      <tr
                        key={`${g.apartmentNumber}-${g.year}`}
                        tabIndex={0}
                        onClick={() => rowActions.onView(g)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && e.target === e.currentTarget) rowActions.onView(g);
                        }}
                        className="cursor-pointer hover:bg-light-surface-container-low focus:outline-none focus-visible:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                      >
                        <td className={`px-gutter-lg py-gutter-md font-mono text-mono-md tabular-nums ${strong}`}>{g.year}</td>
                        <td className={`px-gutter-lg py-gutter-md font-label text-label-lg ${strong}`}>{g.tenantName || g.tenantEmail}</td>
                        <td className={`px-gutter-lg py-gutter-md font-mono text-mono-md tabular-nums ${muted}`}>
                          {g.apartmentNumber}
                          {g.buildingNumber && <span className="font-body text-label-md"> (בניין {g.buildingNumber})</span>}
                        </td>
                        <td className="px-gutter-lg py-gutter-md">
                          <MonthsBar months={g.months} year={g.year} />
                        </td>
                        <td className={`px-gutter-lg py-gutter-md font-headline text-title-md tabular-nums text-right ${strong}`} dir="ltr">
                          {ils(g.totalAmount)}
                        </td>
                        <td className="px-gutter-lg py-gutter-md">
                          <div className="flex flex-wrap gap-gutter-xs">
                            {g.paymentMethods.filter(Boolean).map((m) => (
                              <span key={m} className={neutralPill}>
                                {m}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-gutter-lg py-gutter-md">
                          <ReceiptBadges group={g} />
                        </td>
                        <td className="px-gutter-sm py-gutter-md">
                          <MenuButton label="פעולות" buttonClassName={rowMenuBtn} items={rowMenuItems(g, rowActions, isLoading)} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="lg:hidden flex flex-col gap-gutter-md p-gutter-md">
              {groups.length === 0 ? (
                <p className={`py-section text-center font-body text-body-md ${muted}`}>{search || activeFilters ? 'לא נמצאו תוצאות' : 'לא נמצאו תשלומים'}</p>
              ) : (
                groups.map((g) => (
                  <article key={`${g.apartmentNumber}-${g.year}`} className={`${card} p-gutter-lg flex flex-col gap-gutter-md`}>
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <button type="button" className={`flex flex-col text-right min-w-0 ${focusRing} rounded`} onClick={() => rowActions.onView(g)}>
                        <span className={`font-title text-title-md truncate ${strong}`}>{g.tenantName || g.tenantEmail}</span>
                        <span className={`font-body text-body-md tabular-nums ${muted}`}>
                          דירה {g.apartmentNumber}
                          {g.buildingNumber ? ` (בניין ${g.buildingNumber})` : ''} · שנת {g.year}
                        </span>
                      </button>
                      <div className="flex items-start gap-gutter-xs shrink-0">
                        <span className={`font-headline text-title-md tabular-nums ${strong}`} dir="ltr">
                          {ils(g.totalAmount)}
                        </span>
                        <MenuButton label="פעולות" buttonClassName={`${rowMenuBtn} -mt-1`} items={rowMenuItems(g, rowActions, isLoading)} />
                      </div>
                    </div>
                    <MonthsBar months={g.months} year={g.year} />
                    <div className={`flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t ${divider}`}>
                      <span className={`${neutralPill} truncate`}>{g.paymentMethods.filter(Boolean).join(' · ') || '—'}</span>
                      <ReceiptBadges group={g} />
                    </div>
                  </article>
                ))
              )}
            </div>

            {pagination.total > 0 && <Pagination {...pagination} />}
          </>
        )}
      </section>
    </div>
  );
}

function Pagination({ page, totalPages, pageSize, pageSizes, onPageSize, onPage, from, to, total }) {
  const navBtn = `inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded border border-light-outline-variant font-label text-label-md ${strong} hover:bg-light-surface-container-low disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent ${focusRing} dark:border-dark-outline-variant`;
  return (
    <footer className={`px-gutter-md lg:px-gutter-xl py-gutter-md border-t ${divider} flex flex-col lg:flex-row items-center justify-between gap-gutter-md`}>
      <div className="flex flex-wrap items-center justify-center gap-gutter-md lg:gap-gutter-lg">
        <span className={`font-body text-body-md tabular-nums ${muted}`}>
          מציג {from}–{to} מתוך {total} קבוצות תשלום
        </span>
        <div className="flex items-center gap-gutter-xs">
          <span id="payments-page-size-label" className={`font-label text-label-md ${muted}`}>
            שורות בעמוד:
          </span>
          <SearchableSelect
            value={String(pageSize)}
            onValueChange={(v) => onPageSize(Number(v))}
            aria-labelledby="payments-page-size-label"
            size="sm"
            mono
            className="w-[72px]"
            options={pageSizes.map((n) => ({ value: String(n), label: String(n) }))}
          />
        </div>
      </div>
      <nav aria-label="דפדוף עמודים" className="flex items-center gap-gutter-xs">
        <button type="button" className={navBtn} disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <Icon name="chevron_right" className="!text-[16px]" />
          <span>הקודם</span>
        </button>
        <div className="hidden sm:flex items-center gap-gutter-xs">
          {pageList(page, totalPages).map((p) =>
            typeof p === 'string' ? (
              <span key={p} className={`px-gutter-xs font-mono text-label-md ${muted}`}>
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                aria-current={p === page ? 'page' : undefined}
                onClick={() => onPage(p)}
                className={`w-8 h-8 rounded font-mono text-label-md tabular-nums ${focusRing} ${
                  p === page
                    ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                    : `border border-light-outline-variant ${strong} hover:bg-light-surface-container-low dark:border-dark-outline-variant`
                }`}
              >
                {p}
              </button>
            )
          )}
        </div>
        <span className={`sm:hidden font-mono text-label-md tabular-nums px-gutter-sm ${muted}`}>
          {page}/{totalPages}
        </span>
        <button type="button" className={navBtn} disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          <span>הבא</span>
          <Icon name="chevron_left" className="!text-[16px]" />
        </button>
      </nav>
    </footer>
  );
}

function UnpaidOneTimeSection({ isLoading, users, onPrint, onWhatsApp }) {
  const nameOf = (u) => u.FullName || u.fullName || `${u.FirstName || u.firstName || ''} ${u.LastName || u.lastName || ''}`.trim() || '-';
  return (
    <div className="flex flex-col">
      <div className={`px-gutter-md lg:px-gutter-xl py-gutter-md border-b ${divider} flex flex-wrap items-center justify-between gap-gutter-sm`}>
        <h2 className={`font-headline text-title-md ${strong}`}>
          דיירים שלא שילמו תשלום חד פעמי <span className="tabular-nums">({isLoading ? '…' : users.length})</span>
        </h2>
        {!isLoading && users.length > 0 && (
          <div className="flex items-center gap-gutter-xs">
            <button type="button" className={smallBtn} onClick={onPrint}>
              <Icon name="print" className="!text-[16px]" />
              הדפסה
            </button>
            <MenuButton
              label="שליחה ב-WhatsApp"
              icon="chat"
              showLabel
              buttonClassName={smallBtn}
              items={[
                { key: 'no-phones', icon: 'chat', label: 'ללא מספרי טלפון', onClick: () => onWhatsApp(false) },
                { key: 'phones', icon: 'contact_phone', label: 'כולל מספרי טלפון', onClick: () => onWhatsApp(true) },
              ]}
            />
          </div>
        )}
      </div>
      {isLoading ? (
        <div className={`flex items-center justify-center gap-gutter-sm py-section font-body text-body-md ${muted}`} role="status">
          <Icon name="progress_activity" className="animate-spin" />
          טוען רשימת דיירים...
        </div>
      ) : users.length === 0 ? (
        <p className={`py-section text-center font-body text-body-md ${muted}`}>כל הדיירים שילמו תשלום חד פעמי</p>
      ) : (
        <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
          {users.map((u, i) => (
            <li key={u.id || u.userId || i} className="px-gutter-md lg:px-gutter-xl py-gutter-md grid grid-cols-[1fr_auto] lg:grid-cols-[2fr_80px_1fr_2fr] gap-x-gutter-lg gap-y-gutter-xs items-center">
              <span className={`font-label text-label-lg ${strong}`}>{nameOf(u)}</span>
              <span className={`font-mono text-mono-md tabular-nums ${muted}`}>דירה {u.ApartmentNumber || u.apartmentNumber}</span>
              <span className={`font-mono text-mono-md tabular-nums text-right ${muted}`} dir="ltr">
                {u.Phone || u.phone || '-'}
              </span>
              <span className={`font-mono text-mono-md truncate text-right ${muted}`} dir="ltr">
                {u.Email || u.email || '-'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal frame                                                         */
/* ------------------------------------------------------------------ */

function ModalFrame({ labelledBy, onEscape, children, maxWidth = 'sm:max-w-3xl' }) {
  const panelRef = useRef(null);
  const escRef = useRef(onEscape);
  escRef.current = onEscape;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    const onKey = (e) => {
      if (e.key !== 'Escape' || !escRef.current) return;
      // Let open dropdowns / calendars and stacked legacy modals handle Escape first.
      if (document.querySelector('[data-ui-popover]')) return;
      escRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // z-index sits under the legacy modals (99999) and the success animation (9999) that can open on top of it.
  return createPortal(
    <div className="tw fixed inset-0 z-[9000] flex items-stretch sm:items-center justify-center sm:p-gutter-xl" dir="rtl" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
      <div className="fixed inset-0 bg-light-on-surface/40" aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative w-full ${maxWidth} h-full sm:h-auto sm:max-h-[92vh] bg-light-surface-container-lowest sm:border border-light-outline-variant sm:rounded-md shadow-xl overflow-hidden flex flex-col focus:outline-none dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

/* ------------------------------------------------------------------ */
/* Payment form modal                                                  */
/* ------------------------------------------------------------------ */

export function PaymentFormModal({
  isEdit,
  onClose,
  canEscape,
  tenants,
  paymentType,
  onPaymentType,
  paymentYear,
  onPaymentYear,
  yearOptions,
  months,
  alreadyPaidMonths,
  selectedMonths,
  onToggleMonth,
  onSelectAllMonths,
  selectAllLabel,
  onDeletePaidMonth,
  isProcessing,
  amount,
  onAmount,
  amountInfo,
  summary,
  paymentMethod,
  paymentMethods,
  onPaymentMethod,
  checkNumber,
  onCheckNumber,
  email,
  onEmail,
  notes,
  onNotes,
  submitLabel,
  submitDisabled,
  onSubmit,
}) {
  const paid = new Set(alreadyPaidMonths);
  const selected = new Set(selectedMonths);

  return (
    <ModalFrame labelledBy="payment-modal-title" onEscape={canEscape ? onClose : null}>
      <header className={`px-gutter-lg sm:px-gutter-xl py-gutter-md border-b ${divider} flex items-center justify-between gap-gutter-md`}>
        <div className="flex items-center gap-gutter-md min-w-0">
          <div className="hidden sm:flex w-9 h-9 shrink-0 rounded-md bg-light-surface-container items-center justify-center text-light-primary dark:bg-dark-surface-container dark:text-dark-primary">
            <Icon name={isEdit ? 'edit' : 'apartment'} />
          </div>
          <div className="flex flex-col min-w-0">
            <h2 id="payment-modal-title" className={`font-headline text-title-lg ${strong}`}>
              {isEdit ? 'עריכת תשלום' : 'תשלום חדש לוועד בית'}
            </h2>
            <p className={`hidden sm:block font-body text-body-md ${muted}`}>
              {isEdit ? 'ערוך את פרטי התשלום' : 'מלא את הפרטים כדי לבצע תשלום ולקבל קבלה'}
            </p>
          </div>
        </div>
        <button type="button" className={`${smallBtn} shrink-0`} onClick={onClose}>
          <Icon name="chevron_right" className="!text-[16px]" />
          <span className="hidden sm:inline">{isEdit ? 'בטל עריכה' : 'חזרה לרשימת התשלומים'}</span>
          <span className="sm:hidden">{isEdit ? 'ביטול' : 'חזרה'}</span>
        </button>
      </header>

      <form
        className="flex-1 p-gutter-lg sm:p-gutter-xl overflow-y-auto flex flex-col gap-gutter-lg"
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitDisabled) onSubmit();
        }}
        noValidate
      >
        {/* Part 1 – resident & period */}
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span id="payment-tenant-label" className={`font-label text-label-lg ${strong}`}>
              {isEdit ? 'דייר' : 'בחר דייר'}
              <Required />
            </span>
            <SearchableSelect
              value={tenants.selectedKey}
              onValueChange={tenants.onSelect}
              options={tenants.options}
              aria-labelledby="payment-tenant-label"
              placeholder={tenants.isLoading ? 'טוען דיירים...' : 'בחר דייר...'}
              searchable
              searchPlaceholder="חיפוש דייר או דירה..."
              noResultsText="לא נמצאו דיירים"
              disabled={tenants.isLoading}
              required
            />
            {tenants.error && <span className="font-body text-body-md text-light-error dark:text-dark-error">{tenants.error}</span>}
          </div>

          <div className={`p-gutter-md sm:p-gutter-lg rounded-md bg-light-surface-container-low border ${divider} flex flex-col gap-gutter-md dark:bg-dark-surface-container-low`}>
            <h3 className={`font-headline text-title-md ${strong}`}>תקופת התשלום</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span id="payment-type-label" className={labelCls}>
                  סוג תשלום
                  <Required />
                </span>
                <SearchableSelect
                  value={paymentType}
                  onValueChange={onPaymentType}
                  aria-labelledby="payment-type-label"
                  options={[
                    { value: 'regular', label: 'תשלום וועד בית' },
                    { value: 'one_time', label: 'תשלום חד פעמי' },
                  ]}
                  required
                />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <span id="payment-year-label" className={labelCls}>
                  שנת תשלום
                  <Required />
                </span>
                <SearchableSelect
                  value={String(paymentYear)}
                  onValueChange={onPaymentYear}
                  aria-labelledby="payment-year-label"
                  mono
                  searchPlaceholder="חיפוש שנה..."
                  options={yearOptions.map((y) => ({ value: String(y), label: String(y) }))}
                  required
                />
              </div>
            </div>

            <fieldset className="flex flex-col gap-gutter-xs min-w-0" disabled={isProcessing} aria-labelledby="payment-months-label">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span id="payment-months-label" className={labelCls}>
                  חודשים לתשלום
                  <Required />
                </span>
                {!isEdit && (
                  <button
                    type="button"
                    onClick={onSelectAllMonths}
                    className={`px-gutter-md py-gutter-xs rounded border border-light-primary text-light-primary font-label text-label-md hover:bg-light-surface-container whitespace-nowrap ${focusRing} dark:border-dark-primary dark:text-dark-primary`}
                  >
                    {selectAllLabel}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-xs">
                {months.map((m, i) => {
                  const isPaid = paid.has(m.value);
                  const isChecked = selected.has(m.value);
                  const disabled = isProcessing || isPaid || isEdit;
                  return (
                    <div
                      key={m.value}
                      className={`flex items-center justify-between gap-gutter-xs px-gutter-md py-gutter-sm rounded border ${
                        isPaid
                          ? 'border-light-primary/30 bg-light-surface-container text-light-primary dark:bg-dark-surface-container dark:text-dark-primary'
                          : isChecked
                            ? 'border-light-primary bg-light-surface-container-lowest text-light-on-surface dark:bg-dark-surface-container-lowest dark:text-dark-on-surface'
                            : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary dark:bg-dark-surface-container-lowest dark:text-dark-on-surface dark:border-dark-outline-variant'
                      }`}
                    >
                      <label className={`flex flex-1 items-center justify-between gap-gutter-xs min-w-0 ${disabled ? 'cursor-default' : 'cursor-pointer'}`}>
                        <span className="font-label text-label-md truncate">
                          <span className="font-mono tabular-nums">{i + 1}</span> · {m.label}
                          {isPaid && (
                            <>
                              <span className="hidden sm:inline"> (שולם)</span>
                              <span className="sr-only sm:hidden"> (שולם)</span>
                            </>
                          )}
                        </span>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={disabled}
                          onChange={() => onToggleMonth(m.value)}
                          className="w-4 h-4 shrink-0 accent-light-primary rounded"
                        />
                      </label>
                      {isPaid && (
                        <button
                          type="button"
                          onClick={() => onDeletePaidMonth(m.value, m.label)}
                          title={`מחק תשלום עבור ${m.label}`}
                          aria-label={`מחק תשלום עבור ${m.label}`}
                          className={`w-6 h-6 shrink-0 inline-flex items-center justify-center rounded text-light-error hover:bg-light-error-container ${focusRing} dark:text-dark-error`}
                        >
                          <Icon name="delete" className="!text-[16px]" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </div>

        {/* Part 2 – amount, method, email, notes */}
        <div className={`flex flex-col gap-gutter-md pt-gutter-md border-t ${divider}`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="payment-amount" className={labelCls}>
                סכום לחודש
                <Required />
              </label>
              <div className="relative">
                <span className={`font-mono text-body-md absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${muted}`}>₪</span>
                <input
                  id="payment-amount"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  dir="ltr"
                  value={amount}
                  onChange={(e) => onAmount(e.target.value)}
                  onWheel={(e) => e.target.blur()}
                  placeholder="0.00"
                  required
                  className={`${inputBase} pl-8 pr-gutter-md font-mono tabular-nums text-left ${amountInfo.auto ? '!border-light-primary' : ''}`}
                />
              </div>
              {amountInfo.isLoading && <span className={`font-body text-label-md ${muted}`}>טוען נתוני תשלום חודשי...</span>}
              {amountInfo.error && <span className="font-body text-label-md text-light-error dark:text-dark-error">{amountInfo.error}</span>}
              {amountInfo.auto > 0 && (
                <span className="font-body text-label-md text-light-primary dark:text-dark-primary">
                  נטען אוטומטית מהתשלום החודשי: <span className="tabular-nums" dir="ltr">{ils(amountInfo.auto)}</span>
                </span>
              )}
              {amountInfo.showMissing && <span className="font-body text-label-md text-light-error dark:text-dark-error">לא נמצא תשלום חודשי עבור דייר זה - אנא הזן סכום ידנית</span>}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <span id="payment-method-label" className={labelCls}>
                אמצעי תשלום
                <Required />
              </span>
              <SearchableSelect
                value={paymentMethod}
                onValueChange={onPaymentMethod}
                aria-labelledby="payment-method-label"
                options={paymentMethods.map((m) => ({ value: m.id, label: m.name }))}
                required
              />
            </div>
          </div>

          {paymentMethod === 'check' && (
            <div className="flex flex-col gap-gutter-xs sm:w-1/2 sm:pl-gutter-sm">
              <label htmlFor="payment-check-number" className={labelCls}>
                מספר צ׳ק
                <Required />
              </label>
              <input
                id="payment-check-number"
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={checkNumber}
                onChange={(e) => onCheckNumber(e.target.value)}
                placeholder="הזן מספר צ׳ק"
                required
                className={`${inputBase} px-gutter-md font-mono tabular-nums text-left`}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="payment-email" className={labelCls}>
                כתובת אימייל לקבלת חשבונית
              </label>
              <div className="relative">
                <Icon name="mail" className={`!text-[18px] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none ${muted}`} />
                <input
                  id="payment-email"
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => onEmail(e.target.value)}
                  placeholder="example@email.com"
                  className={`${inputBase} pr-10 pl-gutter-md text-left`}
                />
              </div>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="payment-notes" className={labelCls}>
                פרטים נוספים
              </label>
              <input
                id="payment-notes"
                type="text"
                value={notes}
                onChange={(e) => onNotes(e.target.value)}
                placeholder="הערות או פרטים נוספים..."
                className={`${inputBase} px-gutter-md`}
              />
            </div>
          </div>

          {summary && (
            <div className={`p-gutter-md rounded-md border ${divider} bg-light-surface-container-low flex flex-col gap-gutter-xs dark:bg-dark-surface-container-low`} aria-live="polite">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className={`font-label text-label-md ${muted}`}>
                  <span className="tabular-nums">{summary.count}</span> × <span className="tabular-nums" dir="ltr">{ils(summary.monthly)}</span> · {summary.names}
                </span>
                <span className="font-headline text-title-lg text-light-primary tabular-nums whitespace-nowrap dark:text-dark-primary" dir="ltr">
                  {ils(summary.total)}
                </span>
              </div>
              {summary.records > 1 && <span className={`font-body text-label-md ${muted}`}>ייווצרו {summary.records} רשומות תשלום נפרדות</span>}
            </div>
          )}
        </div>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>

      <footer className={`px-gutter-lg sm:px-gutter-xl py-gutter-md border-t ${divider} bg-light-surface-container-low flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-gutter-sm dark:bg-dark-surface-container-low`}>
        <div className={`flex items-center gap-gutter-xs ${muted}`}>
          <Icon name="description" className="!text-[16px]" />
          <span className="font-body text-label-md sm:text-body-md">פרטי התשלום מאובטחים ומוצפנים. קבלה תישמר במערכת כקובץ אימייל</span>
        </div>
        <button type="button" className={`${primaryBtn} px-gutter-xl whitespace-nowrap`} onClick={onSubmit} disabled={submitDisabled}>
          {isProcessing && <Icon name="progress_activity" className="!text-[18px] animate-spin" />}
          {submitLabel}
        </button>
      </footer>
    </ModalFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Success modal                                                       */
/* ------------------------------------------------------------------ */

export function PaymentSuccessModal({ onBack, onNewPayment, onWhatsApp, total, period, details }) {
  const Row = ({ label, children, mono, ltr, wide }) => (
    <div className={`flex flex-col gap-gutter-xs ${wide ? `sm:col-span-2 pt-gutter-sm border-t ${divider}` : ''}`}>
      <dt className={`font-label text-label-md ${muted}`}>{label}</dt>
      <dd className={`${mono ? 'font-mono text-mono-md tabular-nums' : 'font-body text-body-md'} ${ltr ? 'text-right' : ''} ${strong}`} dir={ltr ? 'ltr' : undefined}>
        {children}
      </dd>
    </div>
  );

  return (
    <ModalFrame labelledBy="payment-success-title" onEscape={onBack} maxWidth="sm:max-w-2xl">
      <div className="flex-1 overflow-y-auto p-gutter-lg sm:p-section flex flex-col gap-gutter-xl">
        <div className="flex items-center justify-end">
          <button type="button" className={smallBtn} onClick={onBack}>
            <Icon name="arrow_forward" className="!text-[16px]" />
            <span>חזור</span>
          </button>
        </div>

        <div className="flex flex-col items-center text-center gap-gutter-md">
          <div className="w-14 h-14 rounded-full bg-light-surface-container text-light-primary border border-light-primary/20 flex items-center justify-center dark:bg-dark-surface-container dark:text-dark-primary">
            <Icon name="check" className="!text-[28px]" />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <h2 id="payment-success-title" className={`font-headline text-headline-md ${strong}`}>
              התשלומים בוצעו בהצלחה!
            </h2>
            <p className={`font-body text-body-md ${muted}`}>קבלות נשלחו לכתובת האימייל שלך ונשמרו במערכת</p>
          </div>
          <div className="px-gutter-lg py-gutter-sm rounded-full bg-light-surface-container border border-light-primary/20 inline-flex items-center gap-gutter-sm dark:bg-dark-surface-container">
            <span className={`font-label text-label-md ${muted}`}>סה״כ שולם:</span>
            <span className="font-headline text-title-lg text-light-primary tabular-nums dark:text-dark-primary" dir="ltr">
              {ils(total)}
            </span>
          </div>
        </div>

        <div className={`p-gutter-lg sm:p-gutter-xl rounded-md bg-light-surface-container-low border ${divider} flex flex-col gap-gutter-lg dark:bg-dark-surface-container-low`}>
          <div className={`flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-sm border-b ${divider}`}>
            <h3 className={`font-headline text-title-md ${strong}`}>פרטי תשלומים</h3>
            {period && <span className={`${pill} bg-light-surface-container text-light-primary dark:bg-dark-surface-container dark:text-dark-primary`}>{period}</span>}
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-gutter-xl gap-y-gutter-md">
            <Row label="שם דייר">{details.tenantName || '—'}</Row>
            <Row label="דירה" mono>
              {details.apartment}
              {details.building ? <span className="font-body"> , בניין {details.building}</span> : null}
            </Row>
            <Row label="סוג תשלום">{details.type}</Row>
            <Row label="אמצעי תשלום">
              {details.method}
              {details.checkNumber ? <span className={muted}> · צ׳ק <span className="font-mono tabular-nums">{details.checkNumber}</span></span> : null}
            </Row>
            <Row label="סכום לחודש" mono ltr>
              {ils(details.monthly)}
            </Row>
            <Row label="מספר חודשים / תשלומים שנוצרו">
              <span className="font-mono tabular-nums">{details.monthsCount}</span> {details.monthsCount === 1 ? 'חודש' : 'חודשים'} (
              <span className="font-mono tabular-nums">{details.paymentsCount}</span> {details.paymentsCount === 1 ? 'תשלום' : 'תשלומים'})
            </Row>
            {details.notes && (
              <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                <dt className={`font-label text-label-md ${muted}`}>פרטים נוספים</dt>
                <dd className={`font-body text-body-md ${strong}`}>{details.notes}</dd>
              </div>
            )}
            <Row label="אימייל לקבלת חשבוניות" mono ltr wide>
              {details.email || '—'}
            </Row>
          </dl>
        </div>

        <div className="flex flex-col-reverse sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-gutter-md pt-gutter-xs">
          <button type="button" className={`${secondaryBtn} px-gutter-xl`} onClick={onNewPayment}>
            <Icon name="add" className="!text-[18px]" />
            <span>תשלום חדש</span>
          </button>
          <button type="button" className={`${primaryBtn} px-gutter-xl`} onClick={onWhatsApp}>
            <Icon name="chat" className="!text-[18px]" />
            <span>שלח ב-WhatsApp</span>
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Payment details modal (row "view" action)                           */
/* ------------------------------------------------------------------ */

const METHOD_META = {
  'מזומן': { label: 'מזומן', icon: 'payments' },
  Cash: { label: 'מזומן', icon: 'payments' },
  "צ'ק": { label: "צ'ק", icon: 'receipt_long' },
  'העברה בנקאית': { label: 'העברה בנקאית', icon: 'account_balance' },
  'Credit Card': { label: 'כרטיס אשראי', icon: 'credit_card' },
};

function DetailsCard({ icon, title, children }) {
  return (
    <section className={`${card} overflow-hidden flex flex-col`}>
      <h3 className={`flex items-center gap-gutter-sm px-gutter-lg py-gutter-md border-b ${divider} bg-light-surface-container-low font-headline text-title-md ${strong} dark:bg-dark-surface-container-low`}>
        <Icon name={icon} className="text-light-primary dark:text-dark-primary" />
        {title}
      </h3>
      <dl className="flex flex-col px-gutter-lg">{children}</dl>
    </section>
  );
}

function DetailLine({ label, children, mono, ltr, stacked }) {
  return (
    <div className={`py-gutter-md border-b last:border-b-0 ${divider} ${stacked ? 'flex flex-col gap-gutter-sm' : 'flex items-baseline justify-between gap-gutter-md'}`}>
      <dt className={`shrink-0 font-label text-label-md ${muted}`}>{label}:</dt>
      <dd
        className={`min-w-0 break-words ${mono ? 'font-mono text-mono-md tabular-nums' : 'font-body text-body-md'} ${strong}`}
        dir={ltr ? 'ltr' : undefined}
      >
        {children}
      </dd>
    </div>
  );
}

export function PaymentDetailsModal({ group, onClose, onViewReceipts, onViewEmail, onWhatsApp }) {
  const paidMonths = new Set((group.months || []).map(Number));
  const monthsCount = group.months?.length || 0;
  const fullYear = paidMonths.size >= 12;

  return (
    <ModalFrame labelledBy="payment-details-title" onEscape={onClose} maxWidth="sm:max-w-4xl">
      {/* Header */}
      <div className={`flex items-center justify-between gap-gutter-md px-gutter-lg sm:px-gutter-xl py-gutter-md sm:py-gutter-lg border-b ${divider}`}>
        <div className="flex items-center gap-gutter-md min-w-0">
          <div className="w-11 h-11 shrink-0 rounded-md bg-light-surface-container text-light-primary flex items-center justify-center dark:bg-dark-surface-container dark:text-dark-primary">
            <Icon name="visibility" />
          </div>
          <div className="flex flex-col min-w-0">
            <h2 id="payment-details-title" className={`font-headline text-title-lg ${strong}`}>פרטי תשלומים</h2>
            <p className={`font-label text-label-md ${muted}`}>
              דירה {group.apartmentNumber} • {group.year}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="סגור"
          title="סגור"
          className={`w-9 h-9 shrink-0 inline-flex items-center justify-center rounded border ${divider} ${muted} hover:bg-light-surface-container-low hover:text-light-on-surface ${focusRing} dark:hover:bg-dark-surface-container-low`}
        >
          <Icon name="close" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg bg-light-surface dark:bg-dark-surface">
        {/* Summary */}
        <section aria-labelledby="payment-summary-title" className="p-gutter-lg sm:p-gutter-xl rounded-md bg-light-primary text-light-on-primary flex flex-col gap-gutter-lg dark:bg-dark-primary-container">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h3 id="payment-summary-title" className="font-headline text-title-md">סיכום התשלום</h3>
            <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-white/15 border border-white/20 font-label text-label-md whitespace-nowrap">
              {fullYear ? `מאוזן לשנת ${group.year}` : `שולמו ${paidMonths.size} מתוך 12 חודשים`}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-gutter-sm sm:gap-gutter-md">
            {[
              { icon: 'credit_card', label: 'סה״כ סכום', value: ils(group.totalAmount), ltr: true },
              { icon: 'calendar_month', label: 'חודשים', value: `${monthsCount} חודשים` },
            ].map((item) => (
              <div key={item.label} className="p-gutter-md sm:p-gutter-lg rounded-md bg-white/10 border border-white/15 flex flex-col sm:flex-row sm:items-center gap-gutter-sm sm:gap-gutter-md min-w-0">
                <div className="w-10 h-10 shrink-0 rounded bg-white/15 flex items-center justify-center">
                  <Icon name={item.icon} />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-md text-white/80">{item.label}</span>
                  <span className="font-headline text-title-lg sm:text-headline-md tabular-nums truncate" dir={item.ltr ? 'ltr' : undefined} style={item.ltr ? { textAlign: 'right' } : undefined}>
                    {item.value}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-start">
          <DetailsCard icon="person" title="פרטי דייר">
            <DetailLine label="שם דייר">{group.tenantName || 'לא צוין'}</DetailLine>
            <DetailLine label="אימייל" mono ltr>{group.tenantEmail || 'לא צוין'}</DetailLine>
            <DetailLine label="דירה" mono>
              {group.apartmentNumber}
              {group.buildingNumber && ` (בניין ${group.buildingNumber})`}
            </DetailLine>
          </DetailsCard>

          <DetailsCard icon="receipt_long" title="פרטי תשלום">
            <DetailLine label="שנה" mono>{group.year}</DetailLine>
            <DetailLine label="חודשים שולמו" stacked>
              <ul className="grid grid-cols-6 gap-gutter-xs" aria-label="חודשים">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                  const paid = paidMonths.has(m);
                  return (
                    <li
                      key={m}
                      title={`${MONTH_NAMES[m - 1]}${paid ? ' — שולם' : ' — לא שולם'}`}
                      aria-label={`${MONTH_NAMES[m - 1]}: ${paid ? 'שולם' : 'לא שולם'}`}
                      className={`h-9 inline-flex items-center justify-center rounded border font-mono text-mono-md tabular-nums ${
                        paid
                          ? 'bg-light-surface-container border-light-primary/30 text-light-primary dark:bg-dark-surface-container dark:text-dark-primary'
                          : `border-dashed ${divider} text-light-outline dark:text-dark-outline`
                      }`}
                    >
                      {m}
                    </li>
                  );
                })}
              </ul>
            </DetailLine>
            <DetailLine label="אמצעי תשלום" stacked>
              <span className="flex flex-wrap gap-gutter-xs">
                {(group.paymentMethods || []).filter(Boolean).map((method) => {
                  const meta = METHOD_META[method] || { label: method, icon: 'payments' };
                  return (
                    <span key={method} className={`${pill} bg-light-surface-container text-light-primary border border-light-primary/20 dark:bg-dark-surface-container dark:text-dark-primary`}>
                      <Icon name={meta.icon} className="!text-[16px]" />
                      {meta.label}
                    </span>
                  );
                })}
              </span>
            </DetailLine>
          </DetailsCard>
        </div>
      </div>

      {/* Footer */}
      <div className={`flex flex-col sm:flex-row sm:flex-wrap sm:justify-center gap-gutter-sm sm:gap-gutter-md px-gutter-lg sm:px-gutter-xl py-gutter-md sm:py-gutter-lg border-t ${divider} bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest`}>
        {onViewEmail && (
          <button type="button" onClick={onViewEmail} className={`${primaryBtn} w-full sm:w-auto min-h-[44px] whitespace-nowrap`}>
            <Icon name="mail" className="!text-[18px]" />
            צפה בקבצי אימייל
          </button>
        )}
        {onViewReceipts && (
          <button type="button" onClick={onViewReceipts} className={`${onViewEmail ? secondaryBtn : primaryBtn} w-full sm:w-auto min-h-[44px] whitespace-nowrap`}>
            <Icon name="receipt_long" className="!text-[18px]" />
            צפה בקבלות
          </button>
        )}
        <button type="button" onClick={onWhatsApp} className={`${secondaryBtn} w-full sm:w-auto min-h-[44px] whitespace-nowrap`}>
          <Icon name="share" className="!text-[18px]" />
          שתף ב־WhatsApp
        </button>
      </div>
    </ModalFrame>
  );
}
