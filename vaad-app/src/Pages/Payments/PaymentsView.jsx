import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { useAnchoredPopover } from '../../components/ui/useAnchoredPopover';
import Spinner from '../../components/ui/Spinner';
import SkeletonLoader from '../../components/ui/SkeletonLoader';
import { Button } from '../../components/ui/kit';
import {
  TablePage,
  TableToolbar,
  SegmentedPills,
  TableCard,
  table,
  clickableRow,
  TableEmptyRow,
  usePagination,
  PaginationFooter,
  useLazyList,
  LazyListFooter,
  useIsMdUp,
} from '../../components/ui/TablePage';

/*
 * Visual layer of the vaad payments page (2026 redesign, Stitch screens vaad_3 / vaad_4).
 * Pure presentation: Payment.jsx owns all state, API calls and handlers and passes them in.
 *  - PaymentsListView    – table-first page: one-row toolbar (title + count, search, filter pills, actions),
 *                          table (desktop) / cards (mobile) where a row click opens the details dialog,
 *                          pagination footer always pinned to the bottom of the table card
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
        <span className={`${pill} bg-light-primary-soft text-light-on-primary-soft dark:bg-dark-surface-container dark:text-dark-primary`}>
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

const groupKey = (g) => `${g.apartmentNumber}-${g.year}`;
const groupLabel = (g) => `פרטי תשלומים – ${g.tenantName || g.tenantEmail || ''}, דירה ${g.apartmentNumber}, ${g.year}`;

// Mutually exclusive list modes (Payment.jsx maps them onto its three filter flags).
const MODE_OPTIONS = [
  { value: 'all', label: 'הכל' },
  { value: 'unpaid', label: 'לא שילמו החודש' },
  { value: 'oneTime', label: 'חד פעמי' },
  { value: 'unpaidOneTime', label: 'לא שילמו חד פעמי' },
];

/* ------------------------------------------------------------------ */
/* List view (table-first)                                             */
/* ------------------------------------------------------------------ */

export function PaymentsListView({
  totalCount,
  summary,
  search,
  onSearch,
  years,
  yearFilter,
  onYearFilter,
  mode,
  onMode,
  apartments,
  apartmentFilter,
  onApartmentFilter,
  hasActiveFilters,
  onClearFilters,
  isLoading,
  error,
  onRetry,
  groups,
  allGroups,
  pagination,
  onOpenGroup,
  pageActions,
  unpaidOneTime,
}) {
  const showUnpaidOneTime = mode === 'unpaidOneTime';
  const unpaidPager = usePagination(unpaidOneTime.users, { resetKeys: [mode] });
  // Mobile (below md): cards load 50 at a time on scroll instead of paging. md–lg still shows paged cards.
  const isMdUp = useIsMdUp();
  const groupsLazy = useLazyList(allGroups || groups, { resetKeys: [search, yearFilter, apartmentFilter, mode] });
  const unpaidLazy = useLazyList(unpaidOneTime.users, { resetKeys: [mode] });
  const cardGroups = isMdUp ? groups : groupsLazy.visibleItems;
  const yearOptions = [{ value: 'all', label: 'כל השנים' }, ...years.map((y) => ({ value: String(y), label: String(y) }))];
  const apartmentOptions = [{ value: '', label: 'כל הדירות' }, ...apartments.map((a) => ({ value: a, label: `דירה ${a}` }))];
  const emptyText = hasActiveFilters ? 'לא נמצאו תוצאות' : 'לא נמצאו תשלומים';
  const columns = ['שנה', 'דייר', 'דירה', 'חודשים ששולמו', 'סה״כ סכום', 'אמצעי תשלום', 'קבלות'];

  const actions = (
    <>
      {showUnpaidOneTime && !unpaidOneTime.isLoading && unpaidOneTime.users.length > 0 && (
        <>
          <Button variant="outline" icon="print" onClick={unpaidOneTime.onPrint}>
            הדפסה
          </Button>
          <MenuButton
            label="שליחה ב-WhatsApp"
            icon="chat"
            showLabel
            buttonClassName={`${secondaryBtn} min-h-[40px] !px-gutter-md`}
            items={[
              { key: 'no-phones', icon: 'chat', label: 'ללא מספרי טלפון', onClick: () => unpaidOneTime.onWhatsApp(false) },
              { key: 'phones', icon: 'contact_phone', label: 'כולל מספרי טלפון', onClick: () => unpaidOneTime.onWhatsApp(true) },
            ]}
          />
        </>
      )}
      <Button
        variant="outline"
        icon="download"
        className="hidden sm:inline-flex"
        onClick={pageActions.onExportAll}
        loading={pageActions.isExporting}
        loadingText="מייצא..."
        disabled={pagination.total === 0}
      >
        ייצא לאקסל
      </Button>
      <Button icon="add" onClick={pageActions.onNewPayment}>
        הוסף תשלום
      </Button>
      <MenuButton
        label="פעולות נוספות"
        icon="more_vert"
        buttonClassName={`${secondaryBtn} min-h-[40px] !px-gutter-sm`}
        items={[
          { key: 'yearly', icon: 'calendar_month', label: 'הצגה שנתית', onClick: pageActions.onOpenYearly },
          { key: 'upload', icon: 'upload_file', label: 'העלה מ-Excel', onClick: pageActions.onOpenExcelUpload },
          { key: 'sep', separator: true },
          { key: 'export-page', icon: 'download', label: 'ייצא עמוד נוכחי', onClick: pageActions.onExportPage, disabled: pageActions.isExporting || groups.length === 0 },
          { key: 'export-all', icon: 'table_view', label: 'ייצא את כל הנתונים', onClick: pageActions.onExportAll, disabled: pageActions.isExporting || pagination.total === 0 },
        ]}
      />
    </>
  );

  const footer = showUnpaidOneTime ? (
    <PaginationFooter {...unpaidPager} unit="דיירים" summary="לא שילמו תשלום חד פעמי" desktopOnly />
  ) : (
    <PaginationFooter {...pagination} unit="קבוצות תשלום" summary={isLoading || error ? undefined : summary} desktopOnly />
  );

  return (
    <TablePage>
      <TableToolbar
        title="ניהול תשלומי וועד"
        count={isLoading ? undefined : totalCount}
        search={showUnpaidOneTime ? undefined : { value: search, onChange: onSearch, placeholder: 'חיפוש לפי שם דייר או דירה...' }}
        filters={<SegmentedPills ariaLabel="סינון תשלומים" options={MODE_OPTIONS} value={mode} onChange={onMode} />}
        actions={actions}
      >
        {!showUnpaidOneTime && years.length > 0 && (
          <SegmentedPills ariaLabel="סינון לפי שנה" options={yearOptions} value={yearFilter} onChange={onYearFilter} />
        )}
        {!showUnpaidOneTime && apartments.length > 0 && (
          <SearchableSelect
            value={apartmentFilter}
            onValueChange={onApartmentFilter}
            options={apartmentOptions}
            aria-label="סינון לפי דירה"
            searchPlaceholder="חיפוש דירה..."
            className="w-36"
            triggerClassName="!rounded-full"
          />
        )}
        {hasActiveFilters && (
          <button type="button" className={`font-label text-label-md text-light-primary hover:underline whitespace-nowrap px-gutter-xs ${focusRing}`} onClick={onClearFilters}>
            נקה הכל
          </button>
        )}
      </TableToolbar>

      <TableCard footer={footer}>
        {isLoading ? (
          <SkeletonLoader bare label="טוען נתוני תשלומים..." variant="table" columns={7} rows={8} />
        ) : error ? (
          <div className="flex flex-col items-center gap-gutter-md py-section" role="alert">
            <span className="font-body text-body-md text-light-error dark:text-dark-error">{error}</span>
            <button type="button" className={secondaryBtn} onClick={onRetry}>
              נסה שוב
            </button>
          </div>
        ) : showUnpaidOneTime ? (
          <UnpaidOneTimeTable isLoading={unpaidOneTime.isLoading} users={unpaidPager.pageItems} lazy={unpaidLazy} />
        ) : (
          <>
            {/* Desktop table */}
            <table className={`${table.table} hidden lg:table`}>
              <thead className={table.thead}>
                <tr>
                  {columns.map((h) => (
                    <th key={h} scope="col" className={table.th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {groups.length === 0 ? (
                  <TableEmptyRow colSpan={columns.length}>{emptyText}</TableEmptyRow>
                ) : (
                  groups.map((g) => (
                    <tr key={groupKey(g)} {...clickableRow(() => onOpenGroup(g), groupLabel(g))} className={table.tr}>
                      <td className={`${table.td} font-mono text-mono-md tabular-nums ${strong}`}>{g.year}</td>
                      <td className={`${table.td} font-label text-label-lg ${strong}`}>{g.tenantName || g.tenantEmail}</td>
                      <td className={`${table.td} font-mono text-mono-md tabular-nums whitespace-nowrap ${muted}`}>
                        {g.apartmentNumber}
                        {g.buildingNumber && <span className="font-body text-label-md"> (בניין {g.buildingNumber})</span>}
                      </td>
                      <td className={table.td}>
                        <MonthsBar months={g.months} year={g.year} />
                      </td>
                      <td className={`${table.td} font-headline text-title-md tabular-nums text-right whitespace-nowrap ${strong}`} dir="ltr">
                        {ils(g.totalAmount)}
                      </td>
                      <td className={table.td}>
                        <div className="flex flex-wrap gap-gutter-xs">
                          {g.paymentMethods.filter(Boolean).map((m) => (
                            <span key={m} className={neutralPill}>
                              {m}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className={table.td}>
                        <ReceiptBadges group={g} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {/* Mobile cards (same row click → details) */}
            <div className="lg:hidden flex flex-col gap-gutter-sm p-gutter-md">
              {cardGroups.length === 0 ? (
                <p className={`py-section text-center font-body text-body-md ${muted}`}>{emptyText}</p>
              ) : (
                cardGroups.map((g) => (
                  <article
                    key={groupKey(g)}
                    {...clickableRow(() => onOpenGroup(g), groupLabel(g))}
                    className={`${card} p-gutter-md flex flex-col gap-gutter-sm cursor-pointer hover:bg-light-surface-container-low transition-colors ${focusRing}`}
                  >
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col text-right min-w-0">
                        <span className={`font-title text-title-md truncate ${strong}`}>{g.tenantName || g.tenantEmail}</span>
                        <span className={`font-body text-body-md tabular-nums ${muted}`}>
                          דירה {g.apartmentNumber}
                          {g.buildingNumber ? ` (בניין ${g.buildingNumber})` : ''} · שנת {g.year}
                        </span>
                      </div>
                      <span className={`shrink-0 font-headline text-title-md tabular-nums ${strong}`} dir="ltr">
                        {ils(g.totalAmount)}
                      </span>
                    </div>
                    <MonthsBar months={g.months} year={g.year} />
                    <div className={`flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t ${divider}`}>
                      <span className={`${neutralPill} truncate`}>{g.paymentMethods.filter(Boolean).join(' · ') || '—'}</span>
                      <ReceiptBadges group={g} />
                    </div>
                  </article>
                ))
              )}
              {!isMdUp && <LazyListFooter {...groupsLazy} className="md:hidden" />}
            </div>
          </>
        )}
      </TableCard>
    </TablePage>
  );
}

function UnpaidOneTimeTable({ isLoading, users, lazy }) {
  const nameOf = (u) => u.FullName || u.fullName || `${u.FirstName || u.firstName || ''} ${u.LastName || u.lastName || ''}`.trim() || '-';
  if (isLoading) return <SkeletonLoader bare label="מכין רשימת דיירים..." rows={5} />;
  return (
    <>
    {/* Mobile (below md): cards, 50 at a time on scroll */}
    <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-md">
      {lazy.visibleItems.length === 0 ? (
        <p className={`py-section text-center font-body text-body-md ${muted}`}>כל הדיירים שילמו תשלום חד פעמי</p>
      ) : (
        <>
          {lazy.visibleItems.map((u, i) => (
            <article key={u.id || u.userId || i} className={`${card} p-gutter-md flex flex-col gap-[2px]`}>
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className={`font-label text-label-lg truncate ${strong}`}>{nameOf(u)}</span>
                <span className={`shrink-0 font-mono text-mono-md tabular-nums ${muted}`}>דירה {u.ApartmentNumber || u.apartmentNumber}</span>
              </div>
              <span className={`font-mono text-mono-md tabular-nums text-right ${muted}`} dir="ltr">{u.Phone || u.phone || '-'}</span>
              <span className={`font-mono text-mono-md text-right truncate ${muted}`} dir="ltr">{u.Email || u.email || '-'}</span>
            </article>
          ))}
          <LazyListFooter {...lazy} />
        </>
      )}
    </div>
    <table className={`${table.table} hidden md:table`}>
      <thead className={table.thead}>
        <tr>
          {['שם דייר', 'דירה', 'טלפון', 'אימייל'].map((h) => (
            <th key={h} scope="col" className={table.th}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className={table.tbody}>
        {users.length === 0 ? (
          <TableEmptyRow colSpan={4}>כל הדיירים שילמו תשלום חד פעמי</TableEmptyRow>
        ) : (
          users.map((u, i) => (
            <tr key={u.id || u.userId || i} className="hover:bg-light-surface-container-low transition-colors">
              <td className={`${table.td} font-label text-label-lg ${strong}`}>{nameOf(u)}</td>
              <td className={`${table.td} font-mono text-mono-md tabular-nums whitespace-nowrap ${muted}`}>דירה {u.ApartmentNumber || u.apartmentNumber}</td>
              <td className={`${table.td} font-mono text-mono-md tabular-nums text-right ${muted}`} dir="ltr">
                {u.Phone || u.phone || '-'}
              </td>
              <td className={`${table.td} font-mono text-mono-md text-right ${muted}`} dir="ltr">
                {u.Email || u.email || '-'}
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
    </>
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
  // Same level as the shared kit Dialog (z-[1000]) so the delete confirmation (useConfirm), mounted later, stacks above it.
  return createPortal(
    <div className="tw fixed inset-0 z-[1000] flex items-stretch sm:items-center justify-center sm:p-gutter-xl" dir="rtl" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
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
  deletingMonth,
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
            <span id="payment-tenant-label" className={`inline-flex items-center gap-gutter-xs font-label text-label-lg ${strong}`}>
              <span>
                {isEdit ? 'דייר' : 'בחר דייר'}
                <Required />
              </span>
              {tenants.isLoading && <Spinner size="sm" label="טוען דיירים..." />}
            </span>
            <SearchableSelect
              value={tenants.selectedKey}
              onValueChange={tenants.onSelect}
              options={tenants.options}
              aria-labelledby="payment-tenant-label"
              placeholder={tenants.isLoading ? 'טוען דיירים...' : 'בחר דייר...'}
              searchable
              searchPlaceholder="חיפוש לפי שם, דירה או קומה..."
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
                          ? 'border-light-primary/30 bg-light-primary-soft text-light-on-primary-soft dark:bg-dark-surface-container dark:text-dark-primary'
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
                          disabled={!!deletingMonth}
                          aria-busy={deletingMonth === m.value || undefined}
                          title={deletingMonth === m.value ? 'מוחק...' : `מחק תשלום עבור ${m.label}`}
                          aria-label={deletingMonth === m.value ? `מוחק את התשלום עבור ${m.label}...` : `מחק תשלום עבור ${m.label}`}
                          className={`w-6 h-6 shrink-0 inline-flex items-center justify-center rounded text-light-error hover:bg-light-error-container disabled:opacity-50 disabled:cursor-not-allowed aria-busy:disabled:opacity-100 aria-busy:disabled:cursor-wait ${focusRing} dark:text-dark-error`}
                        >
                          {deletingMonth === m.value ? <Spinner size="sm" tone="error" decorative /> : <Icon name="delete" className="!text-[16px]" />}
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
              {amountInfo.isLoading && (
                <span className={`inline-flex items-center gap-gutter-xs font-body text-label-md ${muted}`} role="status">
                  <Spinner size="sm" decorative />
                  טוען נתוני תשלום חודשי...
                </span>
              )}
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
        <button
          type="button"
          className={`${primaryBtn} px-gutter-xl whitespace-nowrap ${isProcessing ? 'disabled:cursor-wait disabled:opacity-90' : ''}`}
          onClick={onSubmit}
          disabled={submitDisabled}
          aria-busy={isProcessing || undefined}
        >
          {isProcessing && <Spinner size="sm" tone="onPrimary" decorative />}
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
          <div className="w-14 h-14 rounded-full bg-light-primary-soft text-light-on-primary-soft border border-light-primary/20 flex items-center justify-center dark:bg-dark-surface-container dark:text-dark-primary">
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
            {period && <span className={`${pill} bg-light-primary-soft text-light-on-primary-soft dark:bg-dark-surface-container dark:text-dark-primary`}>{period}</span>}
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

export function PaymentDetailsModal({ group, onClose, onEdit, onViewReceipts, onViewEmail, onWhatsApp }) {
  const paidMonths = new Set((group.months || []).map(Number));
  const monthsCount = group.months?.length || 0;
  const fullYear = paidMonths.size >= 12;

  return (
    <ModalFrame labelledBy="payment-details-title" onEscape={onClose} maxWidth="sm:max-w-4xl">
      {/* Header */}
      <div className={`flex items-center justify-between gap-gutter-md px-gutter-lg sm:px-gutter-xl py-gutter-md sm:py-gutter-lg border-b ${divider}`}>
        <div className="flex items-center gap-gutter-md min-w-0">
          <div className="w-11 h-11 shrink-0 rounded-md bg-light-primary-soft text-light-on-primary-soft flex items-center justify-center dark:bg-dark-surface-container dark:text-dark-primary">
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
                    <span key={method} className={`${pill} bg-light-primary-soft text-light-on-primary-soft border border-light-primary/20 dark:bg-dark-surface-container dark:text-dark-primary`}>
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
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            title="עריכת פרטי התשלום ומחיקת חודשים ששולמו"
            className={`${secondaryBtn} w-full sm:w-auto min-h-[44px] whitespace-nowrap`}
          >
            <Icon name="edit" className="!text-[18px]" />
            עריכה / מחיקת תשלומים
          </button>
        )}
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
