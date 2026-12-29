import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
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
  ToolbarMenu,
} from '../../components/ui/TablePage';
import { ERASER } from '../../utils/quickPaint';
import { toNumber, isValidDate, MAX_AMOUNT } from '../../utils/formValidation';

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

/* Check clearing status of a vaad payment made by check ("pending" = לא נפרע, "cleared" = נפרע). */
export const CHECK_METHOD = "צ'ק";
export const paymentIdOf = (p) => p.paymentID ?? p.PaymentID ?? p.paymentId;
export const checkStatusOf = (p) => p.checkStatus ?? p.CheckStatus ?? null;
export const isCheckPayment = (p) => (p.paymentMethod ?? p.PaymentMethod) === CHECK_METHOD;
export const isPendingCheck = (p) => isCheckPayment(p) && checkStatusOf(p) === 'pending';
// The checks of a payment's batch (PaymentChecks; on check rows of the payments list)
export const checksOf = (p) => p.checks ?? p.Checks ?? [];
export const checkIdOf = (c) => c.paymentCheckId ?? c.PaymentCheckId;

// Compact labels for the per-month method tags
const METHOD_SHORT = { 'מזומן': 'מזומן', Cash: 'מזומן', "צ'ק": 'צ׳ק', 'העברה בנקאית': 'העברה', 'אשראי': 'אשראי', 'כרטיס אשראי': 'אשראי', 'Credit Card': 'אשראי' };
export const methodShort = (m) => METHOD_SHORT[m] || m || '';

export function CheckStatusBadge({ cleared, count }) {
  return (
    <span
      className={`inline-flex items-center gap-[2px] px-gutter-sm py-[1px] rounded-full font-label text-label-sm whitespace-nowrap ${
        cleared ? 'bg-light-primary-soft text-light-on-primary-soft' : 'bg-light-on-tertiary-container text-light-tertiary'
      }`}
    >
      <Icon name={cleared ? 'check_circle' : 'schedule'} className="!text-[14px]" />
      {cleared ? 'נפרע' : count > 1 ? `${count} צ׳קים לא נפרעו` : 'צ׳ק לא נפרע'}
    </span>
  );
}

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

/** Shown only when the mail service accepted a confirmation e-mail for the group's payments. */
function EmailSentBadge({ group }) {
  const total = group.paymentDetails.length;
  if (!group.emailsSent) return null;
  return (
    <span
      className={`${pill} whitespace-nowrap bg-light-primary-soft text-light-on-primary-soft dark:bg-dark-surface-container dark:text-dark-primary`}
      title={`אישור התשלום נשלח לדייר במייל עבור ${group.emailsSent} מתוך ${total} תשלומים`}
    >
      <Icon name="mark_email_read" className="!text-[14px]" />
      נשלח במייל
      {group.emailsSent < total && <bdi className="tabular-nums">({group.emailsSent} מתוך {total})</bdi>}
    </span>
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
  { value: 'pendingChecks', label: 'צ׳קים שלא נפרעו' },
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
  pendingChecksCount = 0,
}) {
  const showUnpaidOneTime = mode === 'unpaidOneTime';
  const modeOptions = MODE_OPTIONS.map((o) =>
    o.value === 'pendingChecks' ? { ...o, label: `${o.label} (${pendingChecksCount.toLocaleString('he-IL')})` } : o
  );
  const unpaidPager = usePagination(unpaidOneTime.users, { resetKeys: [mode] });
  // Mobile (below md): cards load 50 at a time on scroll instead of paging. md–lg still shows paged cards.
  const isMdUp = useIsMdUp();
  const groupsLazy = useLazyList(allGroups || groups, { resetKeys: [search, yearFilter, apartmentFilter, mode] });
  const unpaidLazy = useLazyList(unpaidOneTime.users, { resetKeys: [mode] });
  const cardGroups = isMdUp ? groups : groupsLazy.visibleItems;
  const yearOptions = [{ value: 'all', label: 'כל השנים' }, ...years.map((y) => ({ value: String(y), label: String(y) }))];
  const apartmentOptions = [{ value: '', label: 'כל הדירות' }, ...apartments.map((a) => ({ value: a, label: `דירה ${a}` }))];
  const emptyText = hasActiveFilters ? 'לא נמצאו תוצאות' : 'לא נמצאו תשלומים';
  const columns = ['שנה', 'דייר', 'דירה', 'חודשים ששולמו', 'סה״כ סכום', 'אמצעי תשלום', 'אישור במייל'];

  const unpaidActionsAvailable = showUnpaidOneTime && !unpaidOneTime.isLoading && unpaidOneTime.users.length > 0;
  const actions = (
    <>
      <Button icon="add" onClick={pageActions.onNewPayment}>
        הוסף תשלום
      </Button>
      <ToolbarMenu
        busy={pageActions.isExporting}
        groups={[
          ...(unpaidActionsAvailable
            ? [[
                { key: 'unpaid-print', icon: 'print', label: 'הדפסת רשימת החייבים', onSelect: unpaidOneTime.onPrint },
                { key: 'unpaid-wa', icon: 'chat', label: 'שליחה ב-WhatsApp (ללא טלפונים)', onSelect: () => unpaidOneTime.onWhatsApp(false) },
                { key: 'unpaid-wa-phones', icon: 'contact_phone', label: 'שליחה ב-WhatsApp (כולל טלפונים)', onSelect: () => unpaidOneTime.onWhatsApp(true) },
              ]]
            : []),
          [
            { key: 'export-all', icon: 'download', label: `ייצוא הכל לאקסל (${pagination.total})`, onSelect: pageActions.onExportAll, disabled: pageActions.isExporting || pagination.total === 0 },
            { key: 'export-page', icon: 'table_view', label: `ייצוא העמוד הנוכחי (${groups.length})`, onSelect: pageActions.onExportPage, disabled: pageActions.isExporting || groups.length === 0 },
            { key: 'import', icon: 'upload_file', label: 'ייבוא מקובץ Excel/CSV', onSelect: pageActions.onOpenExcelUpload },
          ],
          [
            { key: 'yearly', icon: 'calendar_month', label: 'הצגה שנתית', onSelect: pageActions.onOpenYearly },
          ],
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
        filters={<SegmentedPills ariaLabel="סינון תשלומים" options={modeOptions} value={mode} onChange={onMode} />}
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
                        <div className="flex flex-wrap items-center gap-gutter-xs">
                          {g.paymentMethods.filter(Boolean).map((m) => (
                            <span key={m} className={neutralPill}>
                              {m}
                            </span>
                          ))}
                          {g.pendingChecks > 0 && <CheckStatusBadge cleared={false} count={g.pendingChecks} />}
                        </div>
                      </td>
                      <td className={table.td}>
                        {g.emailsSent ? <EmailSentBadge group={g} /> : <span className={muted}>—</span>}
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
                      <span className="flex items-center gap-gutter-xs min-w-0">
                        <span className={`${neutralPill} truncate`}>{g.paymentMethods.filter(Boolean).join(' · ') || '—'}</span>
                        {g.pendingChecks > 0 && <CheckStatusBadge cleared={false} count={g.pendingChecks} />}
                      </span>
                      <EmailSentBadge group={g} />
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
      if (e.defaultPrevented || document.querySelector('[data-ui-popover]')) return;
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

// Colour, icon and short name of each brush (payment method ids of Payment.jsx, and the eraser)
// Credit card is not offered for new payments; an existing credit payment still shows (and can keep) its method
const PAINT = {
  cash: { name: 'מזומן', icon: 'payments', on: 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  check: { name: 'צ׳ק', icon: 'receipt_long', on: 'border-amber-600 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200' },
  bank_transfer: { name: 'העברה בנקאית', icon: 'account_balance', on: 'border-sky-600 bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-200' },
  credit: { name: 'אשראי', icon: 'credit_card', on: 'border-violet-600 bg-violet-50 text-violet-900 dark:bg-violet-950 dark:text-violet-200' },
  [ERASER]: { name: 'נקה בחירה', icon: 'ink_eraser', on: 'border-light-on-surface-variant bg-light-surface-container-high text-light-on-surface dark:bg-dark-surface-container-high dark:text-dark-on-surface' },
};
const idlePaint =
  'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary dark:bg-dark-surface-container-lowest dark:text-dark-on-surface dark:border-dark-outline-variant';

function YearStepper({ year, years, onChange, disabled }) {
  const sorted = [...years].map(Number).sort((a, b) => a - b);
  const current = Number(year);
  const previous = sorted.filter((y) => y < current).pop();
  const next = sorted.find((y) => y > current);
  const step = (target, icon, label) => (
    <button
      type="button"
      onClick={() => onChange(String(target))}
      disabled={disabled || !target}
      aria-label={label}
      className={`w-10 h-10 inline-flex items-center justify-center rounded text-light-on-surface hover:bg-light-surface-container disabled:opacity-40 ${focusRing} dark:text-dark-on-surface dark:hover:bg-dark-surface-container`}
    >
      <Icon name={icon} />
    </button>
  );
  return (
    <div role="group" aria-label="שנת תשלום" className={`inline-flex items-center rounded border ${divider} bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest`}>
      {step(previous, 'chevron_right', 'השנה הקודמת')}
      <span aria-live="polite" className={`min-w-[52px] text-center font-mono text-title-md tabular-nums ${strong}`}>{year}</span>
      {step(next, 'chevron_left', 'השנה הבאה')}
    </div>
  );
}

/** The recorded payments of the year in one place: choose some, then edit one or delete them together. */
function PaidMonthsPanel({ payments, year, onDelete, onEdit, isDeleting, disabled }) {
  const [chosenIds, setChosenIds] = useState([]);
  const chosen = payments.filter((p) => chosenIds.includes(p.id));
  const toggle = (id) => setChosenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const locked = disabled || isDeleting;
  return (
    <div id="paid-months-panel" className={`rounded-md border ${divider} bg-light-surface-container-lowest flex flex-col dark:bg-dark-surface-container-lowest`}>
      <p className={`px-gutter-md py-gutter-sm border-b ${divider} font-body text-body-md ${muted}`}>
        סמנו חודשים ששולמו ב-<span className="tabular-nums">{year}</span> כדי לערוך או למחוק את התשלום
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-2">
        {payments.map((p) => (
          <li key={p.id}>
            <label className="min-h-[44px] px-gutter-md py-gutter-xs flex items-center gap-gutter-sm cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low">
              <input type="checkbox" checked={chosenIds.includes(p.id)} disabled={locked} onChange={() => toggle(p.id)} className="w-4 h-4 shrink-0 accent-light-primary" />
              <span className={`font-label text-label-lg ${strong}`}>{p.monthLabel}</span>
              <span className={`min-w-0 truncate font-body text-body-md ${muted}`}>{p.method}</span>
              <span className={`mr-auto font-mono text-mono-md tabular-nums ${strong}`} dir="ltr">{ils(p.amount)}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className={`px-gutter-md py-gutter-sm border-t ${divider} flex flex-wrap items-center gap-gutter-sm`}>
        <button type="button" onClick={() => onEdit(chosen[0])} disabled={locked || chosen.length !== 1} title={chosen.length > 1 ? 'אפשר לערוך תשלום אחד בכל פעם' : undefined} className={`${smallBtn} min-h-[36px]`}>
          <Icon name="edit" className="!text-[16px]" />
          ערוך תשלום
        </button>
        <button
          type="button"
          onClick={() => onDelete(chosen)}
          disabled={locked || chosen.length === 0}
          aria-busy={isDeleting || undefined}
          className={`${smallBtn} min-h-[36px]`}
        >
          {isDeleting ? <Spinner size="sm" tone="error" decorative /> : <Icon name="delete" className="!text-[16px]" />}
          {isDeleting ? 'מוחק...' : chosen.length > 1 ? `מחק ${chosen.length} תשלומים` : 'מחק תשלום'}
        </button>
      </div>
    </div>
  );
}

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
  onPaintMonth,
  repeatable,
  onSelectAllMonths,
  allSelected,
  hasFreeMonths,
  paidPayments = [],
  onDeletePaid,
  onEditPaid,
  isDeletingPaid,
  editMonth,
  isProcessing,
  amount,
  onAmount,
  amountInfo,
  breakdown = [],
  total = 0,
  paymentMethod,
  paymentMethods,
  onPaymentMethod,
  brush,
  onBrush,
  methodOfMonth,
  showChecks,
  checks = [],
  onChecks,
  checksExpectedTotal = 0,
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
  const [isPaidPanelOpen, setIsPaidPanelOpen] = useState(false);
  const paidMethodOf = (month) => paidPayments.find((p) => p.month === month)?.method;
  const monthsCount = breakdown.reduce((sum, b) => sum + b.count, 0);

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
          if (!submitDisabled && !isDeletingPaid) onSubmit();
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
          </div>
        </div>

        {/* Part 2 – the year's months, painted with the active method */}
        <section aria-labelledby="payment-months-title" className={`p-gutter-md sm:p-gutter-lg rounded-md bg-light-surface-container-low border ${divider} flex flex-col gap-gutter-md dark:bg-dark-surface-container-low`}>
          <div className="flex items-center justify-between gap-gutter-sm">
            <h3 id="payment-months-title" className={`font-headline text-title-md ${strong}`}>
              חודשים לתשלום
              <Required />
            </h3>
            <YearStepper year={paymentYear} years={yearOptions} onChange={onPaymentYear} disabled={isProcessing || isDeletingPaid} />
          </div>

          {isEdit ? (
            <div className="flex flex-col gap-gutter-xs">
              <span id="payment-method-label" className={labelCls}>
                אמצעי תשלום
                <Required />
              </span>
              <SearchableSelect
                value={paymentMethod}
                onValueChange={onPaymentMethod}
                aria-labelledby="payment-method-label"
                options={paymentMethods.filter((m) => m.id !== 'credit' || paymentMethod === 'credit').map((m) => ({ value: m.id, label: m.name }))}
                required
              />
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-xs">
              <span id="payment-brush-label" className={labelCls}>צביעה מהירה: בחרו אמצעי תשלום ולחצו על החודשים</span>
              <div role="group" aria-labelledby="payment-brush-label" className="flex flex-wrap gap-gutter-xs">
                {[...paymentMethods.filter((m) => m.id !== 'credit'), { id: ERASER, name: 'נקה בחירה' }].map((m) => {
                  const active = brush === m.id;
                  const paint = PAINT[m.id];
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={active}
                      disabled={isProcessing}
                      onClick={() => onBrush(m.id)}
                      className={`inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-md rounded-full border font-label text-label-lg whitespace-nowrap transition-colors duration-state-change disabled:opacity-50 ${focusRing} ${active ? `${paint.on} ring-1 ring-current` : idlePaint}`}
                    >
                      <Icon name={paint.icon} className="!text-[18px]" />
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <fieldset className="min-w-0 grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm" disabled={isProcessing || isDeletingPaid || isEdit} aria-labelledby="payment-months-title">
            {months.map((m, i) => {
              const isPaid = paid.has(m.value);
              const isLocked = isPaid && !repeatable;
              const isPainted = !isEdit && !isLocked && selected.has(m.value);
              const paint = isPainted ? PAINT[methodOfMonth(m.value)] : null;
              const paidMethod = isPaid ? paidMethodOf(m.value) : null;
              const paidText = `שולם${paidMethod ? ` · ${methodShort(paidMethod)}` : ''}`;
              return (
                <button
                  key={m.value}
                  type="button"
                  disabled={isLocked}
                  aria-pressed={isPainted}
                  onClick={() => onPaintMonth(m.value)}
                  className={`min-w-0 min-h-[60px] px-gutter-md py-gutter-sm rounded-md border flex items-center justify-between gap-gutter-xs text-right transition-colors duration-state-change ${focusRing} ${
                    isPainted
                      ? `${paint.on} ring-1 ring-current`
                      : isPaid
                        ? 'border-light-outline-variant bg-light-surface-container-high text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant dark:border-dark-outline-variant'
                        : idlePaint
                  } ${isEdit && editMonth === m.value ? 'ring-2 ring-light-primary dark:ring-dark-primary' : ''}`}
                >
                  <span className="min-w-0 flex flex-col">
                    <span className="font-label text-label-lg truncate">
                      <span className="font-mono tabular-nums">{i + 1}</span> · {m.label}
                    </span>
                    <span className="font-body text-label-md truncate">
                      {isPainted ? paint.name : isPaid ? paidText : 'פנוי'}
                      {isPainted && isPaid && ' (תשלום נוסף)'}
                    </span>
                  </span>
                  {(isPainted || isPaid) && <Icon name={isPainted ? paint.icon : 'check_circle'} className="shrink-0" />}
                </button>
              );
            })}
          </fieldset>

          {!isEdit && (
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <button type="button" onClick={onSelectAllMonths} disabled={isProcessing || !hasFreeMonths} className={`${smallBtn} min-h-[36px]`}>
                <Icon name={allSelected ? 'deselect' : 'select_all'} className="!text-[16px]" />
                {allSelected ? 'נקה את כל החודשים' : 'צבע את כל החודשים הפנויים'}
              </button>
              {paidPayments.length > 0 && (
                <button
                  type="button"
                  aria-expanded={isPaidPanelOpen}
                  aria-controls="paid-months-panel"
                  onClick={() => setIsPaidPanelOpen((open) => !open)}
                  className={`${smallBtn} min-h-[36px]`}
                >
                  <Icon name="edit_calendar" className="!text-[16px]" />
                  <span>עריכת חודשים ששולמו (<span className="tabular-nums">{paidPayments.length}</span>)</span>
                  <Icon name={isPaidPanelOpen ? 'expand_less' : 'expand_more'} className="!text-[16px]" />
                </button>
              )}
            </div>
          )}

          {!isEdit && isPaidPanelOpen && paidPayments.length > 0 && (
            <PaidMonthsPanel payments={paidPayments} year={paymentYear} onDelete={onDeletePaid} onEdit={onEditPaid} isDeleting={isDeletingPaid} disabled={isProcessing} />
          )}
        </section>

        {/* Part 3 – checks (only when a month is paid by check), email, notes */}
        <div className="flex flex-col gap-gutter-md">
          {showChecks && onChecks && (
            <ChecksEditor checks={checks} onChange={onChecks} expectedTotal={checksExpectedTotal} disabled={isProcessing} />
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

          <p className={`flex items-center gap-gutter-xs font-body text-label-md ${muted}`}>
            <Icon name="description" className="!text-[16px]" />
            פרטי התשלום מאובטחים ומוצפנים. קבלה תישמר במערכת כקובץ אימייל
          </p>
        </div>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>

      {/* Always in view under the scrolling form: what will be charged, and the action */}
      <footer className={`px-gutter-lg sm:px-gutter-xl pt-gutter-md pb-[max(12px,env(safe-area-inset-bottom))] border-t ${divider} bg-light-surface-container-lowest flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm dark:bg-dark-surface-container-lowest`}>
        <div className="min-w-0 flex flex-col gap-gutter-xs" role="status">
          <div className="flex items-baseline justify-between sm:justify-start gap-gutter-sm">
            <span className={`font-label text-label-lg ${muted}`}>
              {isEdit ? 'סכום התשלום' : monthsCount === 0 ? 'עוד לא נבחרו חודשים' : `סה״כ ל${monthsCount === 1 ? 'חודש אחד' : `-${monthsCount} חודשים`}`}
            </span>
            {(isEdit || monthsCount > 0) && (
              <span className="font-headline text-title-lg text-light-primary tabular-nums dark:text-dark-primary" dir="ltr">{ils(total)}</span>
            )}
          </div>
          {!isEdit && breakdown.length > 0 && (
            <ul className="flex flex-wrap gap-gutter-xs" aria-label="פירוט לפי אמצעי תשלום">
              {breakdown.map((b) => (
                <li key={b.id} className={`${pill} !py-0.5 border ${PAINT[b.id].on}`}>
                  <Icon name={PAINT[b.id].icon} className="!text-[14px]" />
                  <span>{b.name}: <span className="tabular-nums">{b.count}</span> · <span className="tabular-nums" dir="ltr">{ils(b.total)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          className={`${primaryBtn} min-h-[44px] px-gutter-xl whitespace-nowrap shrink-0 ${isProcessing ? 'disabled:cursor-wait disabled:opacity-90' : ''}`}
          onClick={onSubmit}
          disabled={submitDisabled || isDeletingPaid}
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
/* Checks of a payment (several per payment)                           */
/* ------------------------------------------------------------------ */

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const addMonthIso = (iso) => {
  const [y, m, d] = (iso || todayIso()).split('-').map(Number);
  const next = new Date(y, m, Math.min(d, 28));
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
};
let checkKeySeq = 0;
/** A new editable check row: { key, paymentCheckId?, checkNumber, amount, dueDate (yyyy-mm-dd), status } */
export const newCheckRow = (fields = {}) => ({
  key: `chk-${Date.now()}-${(checkKeySeq += 1)}`,
  checkNumber: '',
  amount: '',
  dueDate: todayIso(),
  status: 'pending',
  ...fields,
});
export const checksTotal = (rows) => rows.reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0);
/** Null when every row can be saved, else a Hebrew message (same rules as the server). */
export const checksError = (rows) => {
  if (!rows.length) return 'יש להזין לפחות צ׳ק אחד';
  if (rows.length > 60) return 'ניתן להזין עד 60 צ׳קים בתשלום אחד';
  const label = (i) => (rows.length > 1 ? ` (צ׳ק ${i + 1})` : '');
  for (let i = 0; i < rows.length; i += 1) {
    const c = rows[i];
    const number = String(c.checkNumber || '').trim();
    const sum = toNumber(c.amount);
    if (!number) return `יש להזין מספר צ׳ק${label(i)}`;
    if (number.length > 30) return `מספר הצ׳ק ארוך מדי${label(i)}`;
    if (!(sum > 0 && sum <= MAX_AMOUNT)) return `יש להזין סכום צ׳ק תקין${label(i)}`;
    if (!isValidDate(c.dueDate) || new Date(c.dueDate).getFullYear() < 2000) return `יש להזין תאריך פירעון תקין${label(i)}`;
  }
  return null;
};

function ChecksEditor({ checks, onChange, expectedTotal, disabled }) {
  const total = checksTotal(checks);
  // auto: the amount still follows the painted months (Payment.jsx); typing an amount or adding a check ends that
  const update = (key, patch) => onChange(checks.map((c) => (c.key === key ? { ...c, ...patch, auto: c.auto && !('amount' in patch) } : c)));
  const remove = (key) => onChange(checks.filter((c) => c.key !== key));
  const add = () => {
    const last = checks[checks.length - 1];
    const remaining = Math.round((expectedTotal - total) * 100) / 100;
    onChange([...checks.map((c) => ({ ...c, auto: false })), newCheckRow({ dueDate: last ? addMonthIso(last.dueDate) : todayIso(), amount: remaining > 0 ? String(remaining) : '' })]);
  };
  const mismatch = expectedTotal > 0 && checks.length > 0 && Math.abs(total - expectedTotal) > 0.005;
  const field = `${inputBase} min-w-0 px-gutter-sm h-10`;
  const deleteButton = (key, n, className) => (
    <button
      type="button"
      onClick={() => remove(key)}
      disabled={disabled || checks.length <= 1}
      aria-label={`מחק צ׳ק ${n}`}
      title={checks.length <= 1 ? 'נדרש לפחות צ׳ק אחד' : 'מחק צ׳ק'}
      className={`w-10 h-10 ${className.includes('hidden') ? '' : 'inline-flex'} items-center justify-center rounded text-light-error hover:bg-light-error-container disabled:opacity-40 disabled:cursor-not-allowed ${focusRing} dark:text-dark-error ${className}`}
    >
      <Icon name="delete" className="!text-[18px]" />
    </button>
  );

  return (
    <section aria-labelledby="payment-checks-title" className={`p-gutter-md sm:p-gutter-lg rounded-md border ${divider} bg-light-surface-container-low flex flex-col gap-gutter-md dark:bg-dark-surface-container-low`}>
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm min-w-0">
          <h3 id="payment-checks-title" className={`font-headline text-title-md ${strong}`}>פרטי צ׳קים</h3>
          <span className={`${neutralPill} tabular-nums`} aria-live="polite">
            {checks.length === 1 ? 'צ׳ק אחד' : `${checks.length} צ׳קים`} · סה״כ <span dir="ltr">{ils(total)}</span>
          </span>
        </div>
        <button type="button" onClick={add} disabled={disabled || checks.length >= 60} className={smallBtn}>
          <Icon name="add" className="!text-[16px]" />
          הוסף צ׳ק
        </button>
      </div>

      <ul className="flex flex-col gap-gutter-sm">
        {checks.map((c, i) => {
          const n = i + 1;
          return (
            <li key={c.key} className={`p-gutter-md sm:p-0 rounded-md border sm:border-0 ${divider} bg-light-surface-container-lowest sm:bg-transparent grid grid-cols-2 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)_auto] gap-gutter-sm items-end dark:bg-dark-surface-container-lowest dark:sm:bg-transparent`}>
              {/* Phone: the card's title row, delete at its far (left) end */}
              <div className="col-span-2 sm:hidden flex items-center justify-between">
                <span className={`font-label text-label-lg ${strong}`}>צ׳ק <span dir="ltr" className="tabular-nums">#{n}</span></span>
                {deleteButton(c.key, n, '-my-gutter-xs -ml-gutter-sm')}
              </div>
              <label className="flex flex-col gap-gutter-xs min-w-0">
                <span className={`font-label text-label-sm ${muted} ${i > 0 ? 'sm:sr-only' : ''}`}>מספר צ׳ק<Required /></span>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={30}
                  value={c.checkNumber}
                  onChange={(e) => update(c.key, { checkNumber: e.target.value })}
                  placeholder="מס׳ צ׳ק"
                  aria-label={`מספר צ׳ק ${n}`}
                  className={`${field} font-mono placeholder:font-body tabular-nums text-left`}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs min-w-0">
                <span className={`font-label text-label-sm ${muted} ${i > 0 ? 'sm:sr-only' : ''}`}>סכום (₪)<Required /></span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  dir="ltr"
                  value={c.amount}
                  onChange={(e) => update(c.key, { amount: e.target.value })}
                  onWheel={(e) => e.target.blur()}
                  placeholder="0.00"
                  aria-label={`סכום צ׳ק ${n}`}
                  className={`${field} font-mono tabular-nums text-left`}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs min-w-0">
                <span className={`font-label text-label-sm ${muted} ${i > 0 ? 'sm:sr-only' : ''}`}>תאריך פירעון<Required /></span>
                <input
                  type="date"
                  value={c.dueDate}
                  onChange={(e) => update(c.key, { dueDate: e.target.value })}
                  aria-label={`תאריך פירעון צ׳ק ${n}`}
                  className={`${field} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs min-w-0">
                <span className={`font-label text-label-sm ${muted} ${i > 0 ? 'sm:sr-only' : ''}`}>סטטוס צ׳ק</span>
                <select
                  value={c.status}
                  onChange={(e) => update(c.key, { status: e.target.value })}
                  aria-label={`סטטוס צ׳ק ${n}`}
                  className={`${field} cursor-pointer`}
                >
                  <option value="pending">לא נפרע</option>
                  <option value="cleared">נפרע</option>
                </select>
              </label>
              {deleteButton(c.key, n, 'hidden sm:inline-flex')}
            </li>
          );
        })}
      </ul>

      {mismatch && (
        <p className="flex items-start gap-gutter-xs font-body text-label-md text-amber-800 dark:text-amber-300" role="status">
          <Icon name="info" className="!text-[16px] mt-px" />
          <span>
            סכום הצ׳קים (<span dir="ltr" className="tabular-nums">{ils(total)}</span>) שונה מסכום החודשים בצ׳ק (<span dir="ltr" className="tabular-nums">{ils(expectedTotal)}</span>)
          </span>
        </p>
      )}
    </section>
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
  'אשראי': { label: 'אשראי', icon: 'credit_card' },
  'כרטיס אשראי': { label: 'כרטיס אשראי', icon: 'credit_card' },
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

export function PaymentDetailsModal({ group, onClose, onEdit, onViewReceipts, onWhatsApp, onCheckStatus, updatingCheckId }) {
  const checkPayments = (group.paymentDetails || [])
    .filter(isCheckPayment)
    .sort((a, b) => new Date(a.date ?? a.Date) - new Date(b.date ?? b.Date));
  // One entry per check (a batch's checks are on each of its check rows); rows without checks show as one (legacy)
  const checkEntries = [];
  const seenChecks = new Set();
  checkPayments.forEach((p) => {
    const rowChecks = checksOf(p);
    const months = (group.paymentDetails || [])
      .filter((o) => isCheckPayment(o) && (o.referenceNumber ?? o.ReferenceNumber) === (p.referenceNumber ?? p.ReferenceNumber))
      .map((o) => MONTH_NAMES[new Date(o.date ?? o.Date).getMonth()]);
    if (rowChecks.length === 0) {
      checkEntries.push({ key: `row-${paymentIdOf(p)}`, payment: p, number: p.checkNumber ?? p.CheckNumber, amount: p.amount ?? p.Amount,
        due: p.date ?? p.Date, cleared: checkStatusOf(p) === 'cleared', busyId: paymentIdOf(p), months: [MONTH_NAMES[new Date(p.date ?? p.Date).getMonth()]] });
      return;
    }
    rowChecks.forEach((c) => {
      const id = checkIdOf(c);
      if (seenChecks.has(id)) return;
      seenChecks.add(id);
      checkEntries.push({ key: `chk-${id}`, check: c, number: c.checkNumber ?? c.CheckNumber, amount: c.amount ?? c.Amount,
        due: c.dueDate ?? c.DueDate, cleared: (c.status ?? c.Status) === 'cleared', busyId: `check-${id}`, months });
    });
  });
  checkEntries.sort((a, b) => new Date(a.due) - new Date(b.due));
  const monthMethod = {};
  (group.paymentDetails || []).forEach((p) => {
    const d = new Date(p.date ?? p.Date);
    if (!Number.isNaN(d.getTime())) monthMethod[d.getMonth() + 1] = p.paymentMethod ?? p.PaymentMethod;
  });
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
                      title={`${MONTH_NAMES[m - 1]}${paid ? ` — שולם${monthMethod[m] ? ` ב${monthMethod[m]}` : ''}` : ' — לא שולם'}`}
                      aria-label={`${MONTH_NAMES[m - 1]}: ${paid ? `שולם${monthMethod[m] ? ` ב${monthMethod[m]}` : ''}` : 'לא שולם'}`}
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

        {checkEntries.length > 0 && (
          <DetailsCard icon="request_quote" title={`צ׳קים (${checkEntries.length})`}>
            {checkEntries.map((entry) => {
              const busy = updatingCheckId === entry.busyId;
              const due = new Date(entry.due);
              return (
                <div key={entry.key} className={`py-gutter-md border-b last:border-b-0 ${divider} flex flex-wrap items-center justify-between gap-gutter-sm`}>
                  <div className="flex flex-col min-w-0">
                    <span className={`font-label text-label-lg ${strong}`}>
                      {entry.number ? <>צ׳ק מס׳ <span className="font-mono tabular-nums">{entry.number}</span></> : 'ללא מספר צ׳ק'}
                      <span className={`font-body text-body-md ${muted}`}> · </span>
                      <span className="tabular-nums" dir="ltr">{ils(entry.amount)}</span>
                    </span>
                    <span className={`font-body text-label-md ${muted}`}>
                      פירעון: <span className="tabular-nums">{Number.isNaN(due.getTime()) ? '—' : due.toLocaleDateString('he-IL')}</span>
                      {entry.months.length > 0 && <> · עבור {entry.months.join(', ')}</>}
                    </span>
                  </div>
                  <div className="flex items-center gap-gutter-sm">
                    <CheckStatusBadge cleared={entry.cleared} />
                    {onCheckStatus && (
                      <button
                        type="button"
                        className={smallBtn}
                        disabled={busy}
                        onClick={() => onCheckStatus(entry.check ? { check: entry.check } : entry.payment, entry.cleared ? 'pending' : 'cleared')}
                      >
                        {busy ? <Spinner size="sm" decorative /> : <Icon name={entry.cleared ? 'undo' : 'check'} className="!text-[16px]" />}
                        {entry.cleared ? 'סמן כלא נפרע' : 'סמן כנפרע'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </DetailsCard>
        )}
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
        {onViewReceipts && (
          <button type="button" onClick={onViewReceipts} className={`${primaryBtn} w-full sm:w-auto min-h-[44px] whitespace-nowrap`}>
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
