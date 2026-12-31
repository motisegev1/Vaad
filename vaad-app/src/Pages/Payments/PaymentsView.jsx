import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import DatePicker from '../../components/ui/DatePicker';
import Spinner from '../../components/ui/Spinner';
import SkeletonLoader from '../../components/ui/SkeletonLoader';
import { Button, SheetHandle } from '../../components/ui/kit';
import {
  TablePage,
  TableToolbar,
  SegmentedPills,
  TableCard,
  ScrollTable, table,
  clickableRow,
  TableEmptyRow,
  PaginationFooter,
  useLazyList,
  LazyListFooter,
  useIsMdUp,
  ToolbarMenu,
} from '../../components/ui/TablePage';
import { CardAction, MobileAddButton, MobileFilters, MobileHeader, bareOnMobile } from '../../components/ui/MobileTable';
import { yearCard } from './yearCard';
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
/** With agorot, for the totals of the payment form: ₪ 1,250.00 */
export const ilsExact = (n) => `₪ ${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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
// The submit button right after saving
const savedBtn = 'inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-on-positive-soft bg-light-on-positive-soft text-light-on-positive font-label text-label-lg transition-colors duration-surface-enter';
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

// Colors per method in the payment form, by its short label. chip = light tag, badge = full tag, card = marked month
const METHOD_LOOK = {
  'צ׳ק': {
    icon: 'receipt_long',
    chip: 'border-[#B45309] bg-[#FFFBEB] text-[#78350F]',
    badge: 'bg-[#B45309] text-white',
    card: 'border-[#B45309] bg-[#FFFBEB] dark:border-[#F59E0B] dark:bg-dark-surface-container',
  },
  'מזומן': {
    icon: 'payments',
    chip: 'border-[#059669] bg-[#ECFDF5] text-[#065F46]',
    badge: 'bg-[#059669] text-[#1C1C1C]',
    card: 'border-[#059669] bg-[#ECFDF5] dark:border-[#34D399] dark:bg-dark-surface-container',
  },
  'העברה': {
    icon: 'account_balance',
    chip: 'border-[#0369A1] bg-[#F0F9FF] text-[#075985]',
    badge: 'bg-[#0369A1] text-white',
    card: 'border-[#0369A1] bg-[#F0F9FF] dark:border-[#38BDF8] dark:bg-dark-surface-container',
  },
  'אשראי': {
    icon: 'credit_card',
    chip: 'border-[#9D174D] bg-[#FDF2F8] text-[#9D174D]',
    badge: 'bg-[#9D174D] text-white',
    card: 'border-[#9D174D] bg-[#FDF2F8] dark:border-[#F472B6] dark:bg-dark-surface-container',
  },
};
const methodLook = (name) => METHOD_LOOK[methodShort(name)] || METHOD_LOOK['מזומן'];
const monthsText = (count) => (count === 1 ? 'חודש אחד' : `${count} חודשים`);
const monthTag = 'shrink-0 px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm whitespace-nowrap';

/** Change the method of paid months, or cancel their payments, several at once. */
function PaidMonthsPanel({ months, paidMonthMethods, methodOptions, onChangeMethod, onCancel, onClose, busy }) {
  const [picked, setPicked] = useState([]);
  const [check, setCheck] = useState(null); // { checkNumber, dueDate } while the check's details are typed
  const [checkError, setCheckError] = useState('');
  // Months cancelled meanwhile are no longer in the list
  const chosen = months.filter((m) => picked.includes(m.value)).map((m) => m.value);
  const none = chosen.length === 0;
  const done = (saved) => { if (saved) { setPicked([]); setCheck(null); } };
  const pickMethod = async (id) => {
    setCheckError('');
    if (id === 'check') { setCheck((c) => c || { checkNumber: '', dueDate: todayIso() }); return; }
    setCheck(null);
    done(await onChangeMethod(chosen, id));
  };
  const saveCheck = async () => {
    const error = checksError([{ ...check, amount: 1 }]);
    setCheckError(error || '');
    if (!error) done(await onChangeMethod(chosen, 'check', check));
  };

  return (
    <section aria-labelledby="payment-paid-title" aria-busy={busy || undefined} className="p-gutter-md sm:p-gutter-lg rounded border border-light-primary bg-light-surface-container-low flex flex-col gap-gutter-md dark:border-dark-primary dark:bg-dark-surface-container-low">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h4 id="payment-paid-title" className={`font-label text-label-lg ${strong}`}>ניהול חודשים ששולמו</h4>
          <p className={`font-label text-label-sm ${muted}`}>סמן חודשים ששולמו כדי לשנות אמצעי תשלום או לבטל תשלום במקום אחד</p>
        </div>
        <button type="button" onClick={onClose} disabled={busy} className={`px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-md disabled:opacity-50 ${focusRing} dark:bg-dark-primary dark:text-dark-on-primary`}>
          סיום עריכה
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-gutter-sm">
        {months.map((m) => {
          const on = picked.includes(m.value);
          const method = paidMonthMethods[m.value];
          return (
            <button
              key={m.value}
              type="button"
              aria-pressed={on}
              disabled={busy}
              onClick={() => setPicked((prev) => (on ? prev.filter((v) => v !== m.value) : [...prev, m.value]))}
              className={`inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-xs min-h-[36px] rounded border transition-colors duration-state-change disabled:opacity-50 ${focusRing} ${
                on
                  ? 'border-light-primary bg-light-primary-soft text-light-on-primary-soft dark:border-dark-primary dark:bg-dark-surface-container dark:text-dark-on-surface'
                  : `${divider} ${strong} bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest`
              }`}
            >
              <CheckMark on={on} />
              <span className="font-label text-label-md">{Number(m.value)} · {m.label}</span>
              {method && <span className={`px-gutter-sm rounded-full border font-label text-label-sm ${methodLook(method).chip}`}>{methodShort(method)}</span>}
            </button>
          );
        })}
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t ${divider}`}>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <span className={`font-label text-label-sm ${muted}`}>שנה אמצעי למסומנים:</span>
          {methodOptions.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={none || busy}
              onClick={() => pickMethod(m.id)}
              className={`px-gutter-md py-gutter-xs min-h-[32px] rounded-full border font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed ${focusRing} ${methodLook(m.name).chip}`}
            >
              {methodShort(m.name)}
            </button>
          ))}
          {busy && <Spinner size="sm" label="שומר..." />}
        </div>
        <button
          type="button"
          disabled={none || busy}
          onClick={async () => done(await onCancel(chosen))}
          className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs min-h-[32px] rounded border border-light-error text-light-error bg-light-surface-container-lowest enabled:hover:bg-light-error-container font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed ${focusRing} dark:border-dark-error dark:text-dark-error dark:bg-dark-surface-container-lowest`}
        >
          <Icon name="delete" className="!text-[16px]" />
          בטל תשלום למסומנים
        </button>
      </div>

      {check && !none && (
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-end gap-gutter-sm">
            <label className="flex flex-col gap-gutter-xs w-full sm:w-44">
              <span className={labelCls}>מספר צ׳ק<Required /></span>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                maxLength={30}
                value={check.checkNumber}
                onChange={(e) => { setCheck({ ...check, checkNumber: e.target.value }); setCheckError(''); }}
                // Enter saves the check, not the whole payment form
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveCheck(); } }}
                disabled={busy}
                aria-invalid={!!checkError || undefined}
                aria-describedby={checkError ? 'paid-check-error' : undefined}
                className={`${inputBase} px-gutter-sm h-10 font-mono tabular-nums text-left`}
              />
            </label>
            <div className="flex flex-col gap-gutter-xs w-full sm:w-44">
              <span className={labelCls}>תאריך פירעון<Required /></span>
              <DatePicker value={check.dueDate} onValueChange={(iso) => setCheck({ ...check, dueDate: iso })} disabled={busy} aria-label="תאריך פירעון הצ׳ק" />
            </div>
            <button type="button" onClick={saveCheck} disabled={busy} className={`${primaryBtn} h-10`}>עדכן לצ׳ק</button>
            <button type="button" onClick={() => { setCheck(null); setCheckError(''); }} disabled={busy} className={`${secondaryBtn} h-10`}>ביטול</button>
          </div>
          {checkError && <span id="paid-check-error" role="alert" className="font-body text-label-md text-light-error dark:text-dark-error">{checkError}</span>}
        </div>
      )}
    </section>
  );
}

const CheckMark = ({ on }) => (
  <span aria-hidden="true" className={`w-5 h-5 shrink-0 rounded-sm inline-flex items-center justify-center ${on ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary' : `border ${divider} bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest`}`}>
    {on && <Icon name="check" className="!text-[14px]" />}
  </span>
);

export function CheckStatusBadge({ cleared, count }) {
  return (
    <span
      className={`inline-flex items-center gap-[2px] px-gutter-sm py-[1px] rounded-full font-label text-label-sm whitespace-nowrap ${
        cleared ? 'bg-light-positive-soft text-light-on-positive-soft' : 'bg-light-tertiary-container text-light-on-tertiary-container'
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
            ? 'bg-light-positive text-light-on-positive dark:bg-dark-positive dark:text-dark-on-primary'
            : isDue
              ? 'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container'
              : 'bg-light-surface-container text-light-on-surface-variant dark:bg-dark-surface-container dark:text-dark-on-surface-variant';
          return (
            <span
              key={m}
              title={`${name}${isPaid ? ' – שולם' : isDue ? ' – לא שולם' : ''}`}
              className={`h-5 rounded-sm flex items-center justify-center font-mono text-[12px] leading-none tabular-nums ${tone}`}
            >
              {m}
            </span>
          );
        })}
      </div>
    </div>
  );
}

const SEGMENTS = { paid: 'bg-light-positive', check: 'bg-[#D97706]', missing: 'bg-light-error', future: 'bg-light-surface-container-highest' };
const YEAR_CARD = {
  missing: { border: 'border-light-error/40', badge: 'bg-light-error-container text-light-on-error-container', text: 'text-light-error', icon: 'add_card', action: 'הוסף תשלום' },
  checks: { border: 'border-[#D97706]/40', badge: 'bg-light-tertiary-container text-light-on-tertiary-container', text: 'text-light-on-tertiary-container', icon: 'edit', action: 'עדכן' },
  ok: { border: 'border-light-outline-variant', badge: 'bg-light-positive-soft text-light-on-positive-soft', text: 'text-light-on-surface-variant', icon: 'visibility', action: 'פירוט' },
};

/** Phones and tablets: an apartment's year, with a 12-month progress strip (January on the right) */
function YearCard({ group: g, checksFirst, showYear, onOpen, onAdd }) {
  const c = yearCard({ year: g.year, payments: g.yearPayments || g.paymentDetails, checksFirst });
  const look = YEAR_CARD[c.kind];
  const range = <bdi dir="ltr">{c.ranges}</bdi>;
  const pendingCount = c.months.filter((m) => m === 'check').length;
  const summary = [`${c.paidCount} מתוך 12 חודשים שולמו`, pendingCount > 0 && `מהם ${pendingCount} בצ׳ק שלא נפרע`, c.missingCount > 0 && `חסרים ${c.missingCount}`].filter(Boolean).join(', ');
  return (
    <article {...clickableRow(() => onOpen(g), groupLabel(g))} className={`min-w-0 px-gutter-md py-gutter-sm rounded-md border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex flex-col gap-gutter-sm cursor-pointer ${look.border} ${focusRing}`}>
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="min-w-0 flex items-baseline gap-gutter-xs">
          <span className={`truncate font-title text-title-md ${strong}`}>{g.tenantName || g.tenantEmail || 'ללא דייר'}</span>
          <span className={`shrink-0 font-label text-label-sm tabular-nums ${muted}`}>• דירה {g.apartmentNumber}{g.buildingNumber ? ` (בניין ${g.buildingNumber})` : ''}{showYear && ` • ${g.year}`}</span>
        </span>
        <span className="shrink-0 flex items-center gap-gutter-xs">
          <span className={`font-label text-label-lg tabular-nums ${strong}`} dir="ltr">{ils(c.total)}</span>
          <span className={`px-gutter-sm py-[2px] rounded-full font-label text-label-sm tabular-nums whitespace-nowrap ${look.badge}`}><bdi>{c.badge}</bdi></span>
        </span>
      </div>
      <div role="img" aria-label={summary} className="grid grid-cols-12 gap-[3px]">
        {c.months.map((state, i) => <span key={MONTH_NAMES[i]} className={`h-[6px] rounded-full ${SEGMENTS[state]}`} />)}
      </div>
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className={`min-w-0 truncate font-label text-label-sm tabular-nums ${look.text}`}>
          {c.kind === 'missing' && <>{c.missingCount === 1 ? 'חסר חודש' : 'חסרים חודשים'} {range}</>}
          {c.kind === 'checks' && <>צ׳ק דחוי ({range}){c.dueDate && <> • פירעון <bdi dir="ltr">{c.dueDate}</bdi></>}</>}
          {c.kind === 'ok' && [c.paidCount === 12 ? 'שולם מלא' : c.paidCount > 0 ? 'שולם עד כה' : 'אין חודשים לתשלום', c.methods].filter(Boolean).join(' • ')}
        </span>
        <CardAction data-edit={c.kind === 'missing' ? '' : undefined} icon={look.icon} onClick={() => (c.kind === 'missing' ? onAdd : onOpen)(g)} label={`${look.action} – ${g.tenantName || ''}, דירה ${g.apartmentNumber}, ${g.year}`}>{look.action}</CardAction>
      </div>
    </article>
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
const groupLabel = (g) => `${g.paymentDetails.length > 0 ? 'פרטי תשלומים' : 'הוספת תשלום'} – ${g.tenantName || g.tenantEmail || ''}, דירה ${g.apartmentNumber}, ${g.year}`;

// Mutually exclusive list modes (Payment.jsx maps them onto its two filter flags).
const MODE_OPTIONS = [
  { value: 'all', label: 'הכל' },
  { value: 'unpaid', label: 'לא שילמו החודש' },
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
  columnSearch,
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
  onAddToGroup,
  phone, // { years, onYear, count, unpaidCount } below md, else null
  pageActions,
  pendingChecksCount = 0,
}) {
  const modeOptions = MODE_OPTIONS.map((o) =>
    o.value === 'pendingChecks' ? { ...o, label: `${o.label} (${pendingChecksCount.toLocaleString('he-IL')})` } : o
  );
  // Mobile (below md): cards load 50 at a time on scroll instead of paging. md–lg still shows paged cards.
  const isMdUp = useIsMdUp();
  const groupsLazy = useLazyList(allGroups || groups, { resetKeys: [search, yearFilter, apartmentFilter, mode, columnSearch.key] });
  const cardGroups = isMdUp ? groups : groupsLazy.visibleItems;
  const yearOptions = [{ value: 'all', label: 'כל השנים' }, ...years.map((y) => ({ value: String(y), label: String(y) }))];
  const apartmentOptions = [{ value: '', label: 'כל הדירות' }, ...apartments.map((a) => ({ value: a, label: `דירה ${a}` }))];
  const emptyText = hasActiveFilters ? 'לא נמצאו תוצאות' : 'לא נמצאו תשלומים';
  const columns = ['שנה', 'דייר', 'דירה', 'חודשים ששולמו', 'סה״כ סכום', 'אמצעי תשלום', 'אישור במייל'];

  const menu = (compact) => (
    <ToolbarMenu
      compact={compact}
      busy={pageActions.isExporting}
      groups={[
        [
          { key: 'export-all', icon: 'download', label: `ייצוא הכל לאקסל (${pagination.total})`, onSelect: pageActions.onExportAll, disabled: pageActions.isExporting || pagination.total === 0 },
          { key: 'export-page', icon: 'table_view', label: `ייצוא העמוד הנוכחי (${groups.length})`, onSelect: pageActions.onExportPage, disabled: pageActions.isExporting || groups.length === 0 },
          { key: 'import', edit: true, icon: 'upload_file', label: 'ייבוא מקובץ Excel/CSV', onSelect: pageActions.onOpenExcelUpload },
        ],
        [
          { key: 'yearly', icon: 'calendar_month', label: 'הצגה שנתית', onSelect: pageActions.onOpenYearly },
        ],
      ]}
    />
  );
  const actions = (
    <>
      {menu(false)}
      <Button data-edit icon="add" onClick={pageActions.onNewPayment}>
        הוסף תשלום
      </Button>
    </>
  );

  const footer = (
    <PaginationFooter {...pagination} unit="קבוצות תשלום" summary={isLoading || error ? undefined : summary} desktopOnly />
  );

  return (
    <TablePage>
      {phone ? (
        <>
          <MobileHeader
            title="ניהול תשלומי וועד"
            count={isLoading ? undefined : phone.count}
            sub={(
              <div role="group" aria-label="סינון לפי שנה" className="max-w-full flex items-center gap-gutter-xs overflow-x-auto [scrollbar-width:none]">
                {[...phone.years.map((y) => ({ value: String(y), label: y })), { value: 'all', label: 'כל השנים' }].map((o) => (
                  <button key={o.value} type="button" aria-pressed={yearFilter === o.value} onClick={() => phone.onYear(o.value)}
                    className={`shrink-0 h-7 px-gutter-sm rounded-full border-0 font-label text-label-sm tabular-nums ${focusRing} ${yearFilter === o.value ? 'bg-light-primary-soft text-light-on-primary-soft' : 'bg-transparent text-light-on-surface-variant'}`}>
                    {o.label}
                  </button>
                ))}
              </div>
            )}
            actions={<>{menu(true)}<MobileAddButton data-edit onClick={pageActions.onNewPayment} aria-label="הוסף תשלום">תשלום</MobileAddButton></>}
          />
          <MobileFilters search={{ value: search, onChange: onSearch, placeholder: 'חיפוש לפי שם דייר או דירה...' }} columnSearch={columnSearch} ariaLabel="סינון תשלומים" value={mode} onChange={onMode}
            tabs={[
              { value: 'all', label: 'הכל', count: isLoading ? undefined : phone.count },
              { value: 'unpaid', label: 'לא שילמו', ariaLabel: 'לא שילמו החודש', count: isLoading ? undefined : phone.unpaidCount },
              { value: 'pendingChecks', label: 'צ׳קים', ariaLabel: 'צ׳קים שלא נפרעו', count: isLoading ? undefined : pendingChecksCount },
            ]} />
        </>
      ) : (
        <TableToolbar
          title="ניהול תשלומי וועד"
          count={isLoading ? undefined : totalCount}
          search={{ value: search, onChange: onSearch, placeholder: 'חיפוש לפי שם דייר או דירה...' }}
          columnSearch={columnSearch}
          filters={<SegmentedPills ariaLabel="סינון תשלומים" options={modeOptions} value={mode} onChange={onMode} />}
          actions={actions}
        >
          {years.length > 0 && (
            <SegmentedPills ariaLabel="סינון לפי שנה" options={yearOptions} value={yearFilter} onChange={onYearFilter} />
          )}
          {apartments.length > 0 && (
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
      )}

      <TableCard className={bareOnMobile} footer={footer}>
        {isLoading ? (
          <SkeletonLoader bare label="טוען נתוני תשלומים..." variant="table" columns={7} rows={8} />
        ) : error ? (
          <div className="flex flex-col items-center gap-gutter-md py-section" role="alert">
            <span className="font-body text-body-md text-light-error dark:text-dark-error">{error}</span>
            <button type="button" className={secondaryBtn} onClick={onRetry}>
              נסה שוב
            </button>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <ScrollTable className="hidden lg:flex">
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
            </ScrollTable>

            {/* Mobile cards (same row click → details) */}
            <div className="lg:hidden flex flex-col gap-gutter-sm p-gutter-md max-md:p-0">
              {cardGroups.length === 0 ? (
                <p className={`py-section text-center font-body text-body-md ${muted}`}>{emptyText}</p>
              ) : (
                cardGroups.map((g) => (
                  <YearCard key={groupKey(g)} group={g} checksFirst={mode === 'pendingChecks'} showYear={yearFilter === 'all'} onOpen={onOpenGroup} onAdd={onAddToGroup} />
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

  // z-index sits under the toasts and confirmations that can open on top of it.
  // Same level as the shared kit Dialog (z-[1000]) so the delete confirmation (useConfirm), mounted later, stacks above it.
  return createPortal(
    <div className="tw fixed inset-0 z-[1000] flex items-end sm:items-center justify-center sm:p-gutter-xl" dir="rtl" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
      <div className="fixed inset-0 bg-light-on-surface/40" aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative w-full ${maxWidth} h-[95dvh] rounded-t-lg sm:h-auto sm:max-h-[92vh] bg-light-surface-container-lowest sm:border border-light-outline-variant sm:rounded-md shadow-xl overflow-hidden flex flex-col focus:outline-none dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant`}
      >
        <SheetHandle onClose={onEscape} disabled={!onEscape} />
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
  subtitle,
  tenants,
  paymentYear,
  onPaymentYear,
  yearOptions,
  months,
  alreadyPaidMonths,
  selectedMonths,
  onPaintMonth,
  onSelectAllMonths,
  canSelectAll,
  onClearMonths,
  canClearMonths,
  onChangePaidMethod,
  onCancelPaid,
  paidMethodOptions = [],
  paidBusy = false,
  isProcessing,
  amount,
  onAmount,
  amountInfo,
  methodTotals = [],
  monthlyAmount = 0,
  paymentMethod,
  paymentMethods,
  onPaymentMethod,
  monthMethodId,
  paidMonthMethods = {},
  paidMonthChecks = {},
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
  justSaved = false,
  onSubmit,
}) {
  const paid = new Set(alreadyPaidMonths);
  const selected = new Set(selectedMonths);
  // Which months are open depends on the resident: none can be chosen before that
  const needsTenant = !isEdit && !tenants.selectedKey;
  const methodName = (id) => paymentMethods.find((m) => m.id === id)?.name || '';
  const chosenCount = methodTotals.reduce((sum, m) => sum + m.count, 0);
  const paidMonths = months.filter((m) => paid.has(m.value));
  const [managePaid, setManagePaid] = useState(false);
  const managing = managePaid && paidMonths.length > 0;
  const section = `p-gutter-md sm:p-gutter-xl rounded-md border ${divider} bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest`;

  return (
    <ModalFrame labelledBy="payment-modal-title" onEscape={canEscape ? onClose : null} maxWidth="sm:max-w-4xl">
      <header className={`px-gutter-lg sm:px-gutter-xl py-gutter-md border-b ${divider} flex items-center justify-between gap-gutter-md`}>
        <div className="flex items-center gap-gutter-md min-w-0">
          <div className="hidden sm:flex w-9 h-9 shrink-0 rounded-md bg-light-surface-container items-center justify-center text-light-primary dark:bg-dark-surface-container dark:text-dark-primary">
            <Icon name={isEdit ? 'edit' : 'apartment'} />
          </div>
          <div className="flex flex-col min-w-0">
            <h2 id="payment-modal-title" className={`font-headline text-title-lg ${strong}`}>
              {isEdit ? 'עריכת תשלום' : 'תשלום וועד בית'}
            </h2>
            <p className={`font-label text-label-md ${muted}`}>
              {isEdit ? 'ערוך את פרטי התשלום' : subtitle || 'מלא את הפרטים כדי לבצע תשלום ולקבל קבלה'}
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
        id="payment-form"
        data-native-checks
        className="relative flex-1 p-gutter-md sm:p-gutter-xl overflow-y-auto flex flex-col gap-gutter-lg bg-light-surface-container-low dark:bg-dark-surface-container-low"
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitDisabled) onSubmit();
        }}
        noValidate
      >
        {/* Part 1 – resident & period */}
        <div className={`${section} grid grid-cols-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-gutter-lg`}>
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
              required={!isEdit}
              requiredMessage="שדה חובה — יש לבחור דייר"
            />
            {tenants.error && <span className="font-body text-body-md text-light-error dark:text-dark-error">{tenants.error}</span>}
          </div>

            <div className="flex flex-col gap-gutter-xs">
              <span id="payment-year-label" className={`font-label text-label-lg ${strong}`}>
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

        <fieldset
          className={`${section} m-0 flex flex-col gap-gutter-lg min-w-0`}
          disabled={isProcessing || needsTenant || paidBusy}
          aria-labelledby="payment-months-label"
          aria-describedby={needsTenant ? 'payment-months-hint' : undefined}
          data-required-group={needsTenant ? undefined : ''}
          data-required-message="שדה חובה — יש לבחור לפחות חודש אחד"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <h3 id="payment-months-label" className={`font-headline text-title-md ${strong}`}>
                {isEdit ? 'חודשים לתשלום' : 'בחר חודשים לתשלום'}
                <Required />
              </h3>
              {needsTenant ? (
                <p id="payment-months-hint" className={`inline-flex items-center gap-gutter-xs font-label text-label-md ${muted}`}>
                  <Icon name="info" className="!text-[16px]" />
                  יש לבחור דייר לפני בחירת החודשים
                </p>
              ) : !isEdit && (
                <p className={`font-label text-label-md ${muted}`}>בחר אמצעי תשלום פעיל למטה ולחץ על החודשים כדי לשייך אותם בלחיצה אחת</p>
              )}
            </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                {paidMonths.length > 0 && (
                  <button data-edit type="button" aria-expanded={managing} onClick={() => setManagePaid((v) => !v)} className={`${smallBtn} min-h-[36px]`}>
                    <Icon name="edit_calendar" className="!text-[18px]" />
                    עריכת חודשים ששולמו ({paidMonths.length})
                  </button>
                )}
                {!isEdit && <button
                  type="button"
                  onClick={onSelectAllMonths}
                  disabled={!canSelectAll}
                  className={`px-gutter-lg min-h-[36px] rounded border border-light-primary text-light-primary font-label text-label-md enabled:hover:bg-light-primary-soft whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${focusRing} dark:border-dark-primary dark:text-dark-primary dark:enabled:hover:bg-dark-surface-container`}
                >
                  בחר כל החודשים הפנויים
                </button>}
              </div>
          </div>

          {managing && (
            <PaidMonthsPanel
              months={paidMonths}
              paidMonthMethods={paidMonthMethods}
              methodOptions={paidMethodOptions}
              onChangeMethod={onChangePaidMethod}
              onCancel={onCancelPaid}
              onClose={() => setManagePaid(false)}
              busy={paidBusy}
            />
          )}

          {!isEdit && !managing && (
            <div className={`flex flex-wrap items-center justify-between gap-gutter-md p-gutter-md rounded border ${divider} bg-light-surface-container-low dark:bg-dark-surface-container-low ${needsTenant ? 'opacity-50' : ''}`}>
              <div role="group" aria-labelledby="payment-active-method" className="flex flex-wrap items-center gap-gutter-sm">
                <span id="payment-active-method" className={`w-full sm:w-auto font-label text-label-md ${muted}`}>אמצעי תשלום פעיל:</span>
                {paymentMethods.map((m) => {
                  const active = m.id === paymentMethod;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onPaymentMethod(m.id)}
                      className={`inline-flex items-center gap-gutter-xs sm:gap-gutter-sm px-gutter-md sm:px-gutter-lg min-h-[38px] rounded-full border-2 font-label text-label-md whitespace-nowrap transition-colors duration-state-change disabled:cursor-not-allowed ${focusRing} ${
                        active ? methodLook(m.name).chip : `${divider} ${strong} bg-light-surface-container-lowest enabled:hover:bg-light-surface-container dark:bg-dark-surface-container-lowest dark:enabled:hover:bg-dark-surface-container`
                      }`}
                    >
                      <Icon name={methodLook(m.name).icon} className="!text-[18px]" />
                      {methodShort(m.name)}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={onClearMonths}
                disabled={!canClearMonths}
                className={`inline-flex items-center gap-gutter-xs px-gutter-md min-h-[36px] rounded font-label text-label-md ${muted} enabled:hover:text-light-error disabled:opacity-50 disabled:cursor-not-allowed ${focusRing} dark:enabled:hover:text-dark-error`}
              >
                <Icon name="ink_eraser" className="!text-[18px]" />
                נקה בחירה
              </button>
            </div>
          )}

          <div className={`grid grid-cols-2 md:grid-cols-3 gap-gutter-sm sm:gap-gutter-md ${needsTenant ? 'opacity-50' : ''}`}>
            {months.map((m, i) => {
              const name = <span className="font-label text-label-lg truncate"><span className="tabular-nums">{i + 1}</span> · {m.label}</span>;
              // Phones: the tag goes under the name, so both fit in half the width
              const box = 'flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-xs sm:gap-gutter-sm min-w-0 min-h-[48px] px-gutter-sm sm:px-gutter-md py-gutter-sm rounded';
              if (paid.has(m.value)) {
                const paidMethod = methodShort(paidMonthMethods[m.value]);
                const checkStatus = paidMonthChecks[m.value];
                // Saved as paid, but the check's money has not arrived yet
                const pending = checkStatus === 'pending';
                const label = pending ? 'צ׳ק · לא נפרע' : checkStatus === 'cleared' ? 'שולם · צ׳ק נפרע' : `שולם${paidMethod ? ` · ${paidMethod}` : ''}`;
                return (
                  <div
                    key={m.value}
                    className={`${box} border dark:bg-dark-surface-container ${
                      pending
                        ? 'border-[#B45309] bg-[#FFFBEB] text-[#78350F] dark:border-[#F59E0B] dark:text-[#FBBF24]'
                        : 'border-[#059669] bg-[#ECFDF5] text-[#065F46] dark:border-dark-positive dark:text-dark-positive'
                    }`}
                  >
                    <span className="flex items-center gap-gutter-xs sm:gap-gutter-sm min-w-0 max-w-full">
                      <Icon name={pending ? 'schedule' : 'check_circle'} />
                      {name}
                    </span>
                    <span title={pending ? 'התשלום נרשם, והצ׳ק עדיין לא נפרע' : undefined} className={`${monthTag} border border-current bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest`}>
                      {label}
                    </span>
                  </div>
                );
              }
              const isChecked = selected.has(m.value);
              const method = isChecked && !isEdit ? methodName(monthMethodId(m.value)) : '';
              return (
                <button
                  key={m.value}
                  type="button"
                  role="checkbox"
                  aria-checked={isChecked}
                  aria-label={method ? `${m.label}, ${method}` : m.label}
                  disabled={isProcessing || isEdit || needsTenant || paidBusy}
                  onClick={() => onPaintMonth(m.value)}
                  className={`${box} border-2 text-start transition-colors duration-state-change disabled:cursor-not-allowed ${strong} ${focusRing} ${
                    method ? methodLook(method).card : `${divider} bg-light-surface-container-lowest enabled:hover:border-light-primary dark:bg-dark-surface-container-lowest dark:enabled:hover:border-dark-primary`
                  }`}
                >
                  <span className="flex items-center gap-gutter-xs sm:gap-gutter-sm min-w-0 max-w-full">
                    <CheckMark on={isChecked} />
                    {name}
                  </span>
                  {method
                    ? <span className={`${monthTag} ${methodLook(method).badge}`}>{methodShort(method)}</span>
                    : <span className={`font-label text-label-sm ${muted}`}>פנוי</span>}
                </button>
              );
            })}
          </div>

          {!isEdit && !needsTenant && (
            <div aria-live="polite" className={`flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-md border-t ${divider}`}>
              <div id="payment-breakdown" className="flex flex-wrap items-center gap-gutter-sm">
                {chosenCount === 0 && <span className={`font-label text-label-md ${muted}`}>לא נבחרו חודשים לתשלום</span>}
                {methodTotals.map((m) => (
                  <span key={m.id} className={`px-gutter-md py-gutter-xs rounded-full border font-label text-label-md tabular-nums ${methodLook(m.name).chip}`}>
                    {methodShort(m.name)}: {monthsText(m.count)}
                    {monthlyAmount > 0 && <> (<span dir="ltr">{ilsExact(m.count * monthlyAmount)}</span>)</>}
                  </span>
                ))}
              </div>
              <span className={`font-label text-label-md ${muted}`}>
                סה״כ חודשים: <span id="payment-months-count" className={`text-label-lg tabular-nums ${strong}`}>{chosenCount}</span>
              </span>
            </div>
          )}
        </fieldset>

        {/* Part 2 – amount, method, email, notes */}
        <div className={`${section} flex flex-col gap-gutter-lg`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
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
                  data-required-message="שדה חובה — יש להזין סכום"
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
                  options={paymentMethods.map((m) => ({ value: m.id, label: m.name }))}
                  required
                />
              </div>
            ) : (
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="payment-total" className={labelCls}>סכום לתשלום</label>
                <output id="payment-total" className={`flex items-center min-h-[42px] px-gutter-md rounded border ${divider} bg-light-surface-container-low font-mono text-body-md tabular-nums ${strong} dark:bg-dark-surface-container-low`}>
                  <span dir="ltr">{ilsExact(chosenCount * monthlyAmount)}</span>
                </output>
                <span className={`font-label text-label-md ${muted}`}>מחושב אוטומטית לפי החודשים שנבחרו</span>
              </div>
            )}
          </div>

          {showChecks && onChecks && (
            <ChecksEditor checks={checks} onChange={onChecks} expectedTotal={checksExpectedTotal} disabled={isProcessing} />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="payment-email" className={labelCls}>
                מייל לקבלת חשבונית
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
              {!isEdit && <span className={`font-label text-label-md ${muted}`}>קבלה תישלח אוטומטית בסיום</span>}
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

        </div>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>

      <footer className={`px-gutter-lg sm:px-gutter-xl py-gutter-md border-t ${divider} bg-light-surface-container-low flex flex-col-reverse sm:flex-row-reverse sm:items-center sm:justify-between gap-gutter-sm dark:bg-dark-surface-container-low`}>
        <div className={`flex items-center gap-gutter-xs ${muted}`}>
          <Icon name="description" className="!text-[16px]" />
          <span className="font-body text-label-md sm:text-body-md">פרטי התשלום מאובטחים ומוצפנים. קבלה תישמר במערכת כקובץ אימייל</span>
        </div>
        <button data-edit
          type="submit"
          form="payment-form"
          className={`${justSaved ? savedBtn : primaryBtn} px-gutter-xl whitespace-nowrap ${isProcessing ? 'disabled:cursor-wait disabled:opacity-90' : ''}`}
          disabled={submitDisabled}
          aria-busy={isProcessing || undefined}
        >
          {isProcessing && <Spinner size="sm" tone="onPrimary" decorative />}
          {justSaved ? <><Icon name="check" /><span role="status">נשמר בהצלחה</span></> : submitLabel}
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

export function ChecksEditor({ checks, onChange, expectedTotal, expectedLabel = 'סכום החודשים בצ׳ק', disabled }) {
  const total = checksTotal(checks);
  const update = (key, patch) => onChange(checks.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const remove = (key) => onChange(checks.filter((c) => c.key !== key));
  const add = () => {
    const last = checks[checks.length - 1];
    const remaining = Math.round((expectedTotal - total) * 100) / 100;
    onChange([...checks, newCheckRow({ dueDate: last ? addMonthIso(last.dueDate) : todayIso(), amount: remaining > 0 ? String(remaining) : '' })]);
  };
  const mismatch = expectedTotal > 0 && checks.length > 0 && Math.abs(total - expectedTotal) > 0.005;
  const field = `${inputBase} px-gutter-sm h-10`;
  // Phones: in the corner of the check's card. From sm: at the end of its row.
  const removeButton = (c, n, place) => (
    <button
      type="button"
      onClick={() => remove(c.key)}
      disabled={disabled || checks.length <= 1}
      aria-label={`מחק צ׳ק ${n}`}
      title={checks.length <= 1 ? 'נדרש לפחות צ׳ק אחד' : 'מחק צ׳ק'}
      className={`${place} w-10 h-10 items-center justify-center rounded text-light-error hover:bg-light-error-container disabled:opacity-40 disabled:cursor-not-allowed ${focusRing} dark:text-dark-error`}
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
            <li key={c.key} className={`p-gutter-sm sm:p-0 rounded border sm:border-0 ${divider} grid grid-cols-2 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)_auto] gap-gutter-sm items-start`}>
              <div className="col-span-2 sm:hidden flex items-center justify-between gap-gutter-sm">
                <span className={`font-label text-label-lg ${strong}`}>צ׳ק <span dir="ltr">#{n}</span></span>
                {removeButton(c, n, 'inline-flex -my-gutter-xs')}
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
                  required
                  data-required-message="שדה חובה — יש להזין מספר צ׳ק"
                  className={`${field} font-mono tabular-nums text-left`}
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
                  required
                  data-required-message="שדה חובה — יש להזין סכום"
                  className={`${field} font-mono tabular-nums text-left`}
                />
              </label>
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className={`font-label text-label-sm ${muted} ${i > 0 ? 'sm:sr-only' : ''}`}>תאריך פירעון<Required /></span>
                <DatePicker
                  value={c.dueDate}
                  onValueChange={(iso) => update(c.key, { dueDate: iso })}
                  aria-label={`תאריך פירעון צ׳ק ${n}`}
                  inputClassName="min-h-[40px] max-sm:!text-[13px] max-sm:!pr-gutter-sm max-sm:!pl-8 max-sm:!tracking-tight"
                  required
                  requiredMessage="שדה חובה — יש לבחור תאריך פירעון"
                />
              </div>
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
              {removeButton(c, n, 'hidden sm:inline-flex self-end')}
            </li>
          );
        })}
      </ul>

      {mismatch && (
        <p className="flex items-start gap-gutter-xs font-body text-label-md text-amber-800 dark:text-amber-300" role="status">
          <Icon name="info" className="!text-[16px] mt-px" />
          <span>
            סכום הצ׳קים (<span dir="ltr" className="tabular-nums">{ils(total)}</span>) שונה מ{expectedLabel} (<span dir="ltr" className="tabular-nums">{ils(expectedTotal)}</span>)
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
          <div className="px-gutter-lg py-gutter-sm rounded-full bg-light-surface-container border border-light-positive/20 inline-flex items-center gap-gutter-sm dark:bg-dark-surface-container">
            <span className={`font-label text-label-md ${muted}`}>סה״כ שולם:</span>
            <span className="font-headline text-title-lg text-light-positive tabular-nums dark:text-dark-positive" dir="ltr">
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
          <button data-edit type="button" className={`${secondaryBtn} px-gutter-xl`} onClick={onNewPayment}>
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
                          ? 'bg-light-surface-container border-light-positive/30 text-light-positive dark:bg-dark-surface-container dark:text-dark-positive'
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
                      <button data-edit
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
          <button data-edit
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
