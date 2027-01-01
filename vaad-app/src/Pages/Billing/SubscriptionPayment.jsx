// Pages/Billing/SubscriptionPayment.jsx - #/subscription-payment (and /app/subscription-payment)
// Bildi subscription paid by bank transfer, Bit or PayBox, then reported here ("I paid") and confirmed by the admin.
// Top: status banner (trial: days left of the trial + end date + progress bar · active: valid until · late: days late).
// Desktop: 2 columns - right: building & plan summary, month picker (per year), payment-method tabs
// (bank: compact 2x2 account grid + transfer reason · Bit: phone + open Bit · PayBox: link / number + pay now);
// left: the confirmation form, worded for the selected method, with the live total. Mobile: one column.
// Month picker: paid / pending months are locked, open months toggle; the selection is kept across years as "YYYY-M"
// keys, total = plan price x selected months. The server re-checks every month and marks them "ממתין לאישור", and
// stores the method (paymentMethod: bank_transfer | bit | paybox).
// Price: the server's plan for the building's apartment count (SubscriptionPricing); config/subscriptionPlans.js mirrors it.
// locked mode (the lock screen, Pages/Billing/SubscriptionLocked.jsx): no way back into the app, a lock banner instead
// of the page title, period presets (1 / 3 / 6 / 12 months = the first N open months) instead of the month grid,
// "send and release access" wording, and a support box for whoever already paid.
import { authStorage } from '../../utils/authStorage';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, Icon, btnOutline, inputBase } from '../../components/ui/kit';
import SkeletonLoader from '../../components/ui/SkeletonLoader';
import { toast } from '../../components/ui/feedback';
import { SegmentedPills } from '../../components/ui/TablePage';
import { getBuildingSubscription, getSubscriptionMonths, reportBankTransfer } from '../../Fetch/fetchSubscription';
import { getPlanByApartmentCount } from '../../config/subscriptionPlans';

// Where Bildi receives subscription payments. An empty Bit / PayBox value hides that method's details
// ("יעודכן בקרוב") and blocks reporting a payment with it.
const BANK = {
  bankName: 'בנק הפועלים',
  bankNumber: '12',
  branchNumber: '638',
  accountNumber: '367397',
  beneficiary: 'הילה ומוטי שגב',
};
const BIT = {
  phone: '0507624675', // the phone number registered in Bit (digits only, so the copied value pastes cleanly into Bit)
  // Opens Bit (the official site sends to the app / store); replace with a Bit payment link if you have one
  appUrl: 'https://www.bitpay.co.il/',
};
const PAYBOX = {
  link: '', // TODO: PayBox payment link, e.g. 'https://links.payboxapp.com/...'
  phone: '0507624675', // the phone number registered in PayBox
};

const METHODS = {
  bank_transfer: {
    tab: 'העברה בנקאית',
    name: 'העברה בנקאית',
    icon: 'account_balance',
    available: true,
    refLabel: 'מספר אסמכתא',
    refHint: 'מופיע באישור ההעברה בבנק',
    confirm: (total, count) => `ביצעתי העברה בנקאית בסכום ${total}${count ? ` עבור ${count} חודשים` : ''}`,
    submit: 'שלח אישור העברה',
    formTitle: 'אישור ביצוע העברה',
  },
  bit: {
    tab: 'Bit',
    name: 'Bit',
    icon: 'smartphone',
    available: !!BIT.phone,
    refLabel: 'מספר אסמכתא ב-Bit',
    refHint: 'מופיע במסך האישור ובהיסטוריית התשלומים ב-Bit',
    confirm: (total, count) => `שילמתי ב-Bit סכום של ${total}${count ? ` עבור ${count} חודשים` : ''}`,
    submit: 'שלח אישור תשלום ב-Bit',
    formTitle: 'אישור תשלום ב-Bit',
  },
  paybox: {
    tab: 'PayBox',
    name: 'PayBox',
    icon: 'account_balance_wallet',
    available: !!(PAYBOX.link || PAYBOX.phone),
    refLabel: 'מספר אסמכתא ב-PayBox',
    refHint: 'מופיע בפירוט התשלום באפליקציית PayBox',
    confirm: (total, count) => `שילמתי ב-PayBox סכום של ${total}${count ? ` עבור ${count} חודשים` : ''}`,
    submit: 'שלח אישור תשלום ב-PayBox',
    formTitle: 'אישור תשלום ב-PayBox',
  },
};
const METHOD_KEYS = ['bank_transfer', 'bit', 'paybox'];

const REASONS = {
  trial_expired: { title: 'תקופת הניסיון הסתיימה', text: 'כדי להמשיך להשתמש במערכת יש להסדיר את המנוי.' },
  building_access: { title: 'נדרש תשלום עבור בניין זה', text: 'כדי להיכנס לבניין יש להסדיר את המנוי שלו.' },
  building_expired: { title: 'נדרש תשלום עבור בניין זה', text: 'כדי להיכנס לבניין יש להסדיר את המנוי שלו.' },
  payment_overdue: { title: 'התשלום למנוי באיחור', text: 'תקופת המנוי ששולמה הסתיימה. בחרו את החודשים הפתוחים, שלמו ושלחו אישור כדי להסדיר את המנוי.' },
  expiring_soon: { title: 'המנוי מסתיים בקרוב', text: 'הסדירו את התשלום כדי להמשיך ליהנות מהשירות בלי הפסקה.' },
};

const DAY_MS = 1000 * 60 * 60 * 24;
const TRIAL_WARNING_DAYS = 5;
// Trial length (Subscription.TrialDays on the server); only a fallback when the trial start date is missing
const TRIAL_DAYS = 14;

const readJson = (key) => {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
};

const joinAddress = (b) =>
  b ? [[b.address, b.addressNumber].filter(Boolean).join(' '), b.city].filter(Boolean).join(', ') : '';

const validDate = (iso) => {
  if (!iso || String(iso).startsWith('0001-01-01')) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) || d.getFullYear() <= 1970 ? null : d;
};
const formatDate = (iso) => validDate(iso)?.toLocaleDateString('he-IL') || '';
const daysText = (n) => (n === 1 ? 'יום אחד' : `${n} ימים`);

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const keyOf = (year, month) => `${year}-${month}`;
const parseKey = (k) => { const [y, m] = k.split('-').map(Number); return { year: y, month: m }; };
const sortKeys = (keys) => [...keys].sort((a, b) => { const x = parseKey(a); const y = parseKey(b); return x.year - y.year || x.month - y.month; });

// "נובמבר, דצמבר 2026 · ינואר 2027"
const describePeriod = (keys) => {
  const byYear = new Map();
  sortKeys(keys).forEach((k) => {
    const { year, month } = parseKey(k);
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push(MONTHS[month - 1]);
  });
  return [...byYear].map(([year, names]) => `${names.join(', ')} ${year}`).join(' · ');
};

/*
 * Status banner from the subscription (api/Subscription/building/{id}):
 *   trial  - days left out of the trial length (trial start -> end), end date, progress bar
 *   active - valid until NextPaymentDue (paying ahead is welcome)
 *   late   - trial over / payment due passed / Overdue / Suspended / locked: days late
 */
function subscriptionBanner(sub) {
  if (!sub) return null;
  const now = new Date();
  const trialStart = validDate(sub.trialStartDate);
  const trialEnd = validDate(sub.trialEndDate);
  const due = validDate(sub.nextPaymentDue);

  if (sub.status === 'Trial' && trialEnd && trialEnd >= now) {
    const daysLeft = Math.max(0, Math.ceil((trialEnd - now) / DAY_MS));
    const total = trialStart ? Math.max(daysLeft, Math.round((trialEnd - trialStart) / DAY_MS)) : Math.max(daysLeft, TRIAL_DAYS);
    return { kind: 'trial', daysLeft, total, endDate: trialEnd, warn: daysLeft < TRIAL_WARNING_DAYS };
  }
  if (sub.status === 'Active' && due && due >= now && !sub.isLocked) {
    return { kind: 'active', endDate: due };
  }
  const ended = sub.status === 'Trial' ? trialEnd : due || trialEnd;
  const daysLate = ended ? Math.max(1, Math.floor((now - ended) / DAY_MS)) : null;
  return { kind: 'late', daysLate, endDate: ended, trialOver: sub.status === 'Trial' };
}

function StatusBanner({ banner }) {
  if (!banner) return null;
  if (banner.kind === 'trial') {
    const pct = banner.total > 0 ? Math.min(100, Math.max(0, (banner.daysLeft / banner.total) * 100)) : 0;
    const tone = banner.warn
      ? { box: 'border-amber-300 bg-amber-50 text-amber-800', bar: 'bg-amber-800', track: 'bg-amber-100', icon: 'hourglass_bottom' }
      : { box: 'border-light-primary/30 bg-light-primary-soft text-light-on-primary-soft', bar: 'bg-light-primary', track: 'bg-white/70', icon: 'hourglass_top' };
    return (
      <div role="status" className={`flex flex-col gap-gutter-sm p-gutter-md rounded-md border ${tone.box}`}>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <span className="inline-flex items-center gap-gutter-xs font-label text-label-lg">
            <Icon name={tone.icon} className="text-[20px]" />
            תקופת ניסיון · {banner.daysLeft <= 0 ? 'מסתיימת היום' : `נותרו ${banner.daysLeft} מתוך ${banner.total} ימים`}
          </span>
          <span className="font-label text-label-md">מסתיימת ב-{formatDate(banner.endDate)}</span>
        </div>
        <div
          className={`h-2 w-full rounded-full overflow-hidden ${tone.track}`}
          role="progressbar" aria-valuemin={0} aria-valuemax={banner.total} aria-valuenow={banner.daysLeft}
          aria-label={`נותרו ${banner.daysLeft} מתוך ${banner.total} ימי ניסיון`}
        >
          <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${pct}%` }} />
        </div>
        <span className="font-body text-body-md">
          אפשר לשלם כבר עכשיו כדי שהמערכת תמשיך לעבוד בלי הפסקה כשתקופת הניסיון תסתיים.
        </span>
      </div>
    );
  }
  if (banner.kind === 'active') {
    return (
      <div role="status" className="flex items-start gap-gutter-sm p-gutter-md rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800">
        <Icon name="verified" className="text-[22px] shrink-0" />
        <div className="flex flex-col min-w-0">
          <span className="font-label text-label-lg">מנוי פעיל · בתוקף עד {formatDate(banner.endDate)}</span>
          <span className="font-body text-body-md">אפשר לחדש מראש: בחרו את החודשים הבאים ושלמו בנוחות.</span>
        </div>
      </div>
    );
  }
  return (
    <div role="alert" className="flex items-start gap-gutter-sm p-gutter-md rounded-md border border-light-error/30 bg-light-error-container text-light-on-error-container">
      <Icon name="error" className="text-[22px] shrink-0" />
      <div className="flex flex-col min-w-0">
        <span className="font-label text-label-lg">
          {banner.trialOver ? 'תקופת הניסיון הסתיימה' : 'המנוי באיחור'}
          {banner.daysLate ? ` · איחור של ${daysText(banner.daysLate)}` : ''}
        </span>
        <span className="font-body text-body-md">
          {banner.endDate ? `התשלום היה אמור להתבצע ב-${formatDate(banner.endDate)}. ` : ''}
          בחרו את החודשים הפתוחים, שלמו ושלחו אישור כדי להסדיר את המנוי.
        </span>
      </div>
    </div>
  );
}

// Cell look per server status (paid | pending | unpaid | upcoming | trial | none)
const CELL = {
  paid: { tag: 'שולם', icon: 'check_circle', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  pending: { tag: 'ממתין לאישור', icon: 'schedule', cls: 'border-amber-300 bg-amber-50 text-amber-800' },
  trial: { tag: 'תקופת ניסיון', icon: 'hourglass_top', cls: 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant' },
  none: { tag: 'לפני ההצטרפות', icon: 'remove', cls: 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant opacity-60' },
  unpaid: { tag: 'לא שולם', icon: 'error', cls: 'border-light-error/30 bg-white text-light-error hover:bg-light-error-container' },
  upcoming: { tag: 'פתוח לתשלום', icon: 'radio_button_unchecked', cls: 'border-light-outline-variant bg-white text-light-on-surface hover:bg-light-surface-container-low' },
};

function MonthCell({ month, status, selectable, selected, onToggle, disabled }) {
  const meta = CELL[status] || CELL.none;
  if (!selectable) {
    return (
      <div aria-disabled="true" className={`flex flex-col gap-1 min-h-[68px] p-gutter-sm rounded-md border cursor-not-allowed ${meta.cls}`}>
        <span className="font-label text-label-lg">{MONTHS[month - 1]}</span>
        <span className="inline-flex items-center gap-1 font-label text-label-sm"><Icon name={meta.icon} className="text-[14px]" />{meta.tag}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      disabled={disabled}
      className={`flex flex-col items-start gap-1 min-h-[68px] p-gutter-sm rounded-md border text-right transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 disabled:opacity-60 ${
        selected ? 'border-light-primary bg-light-primary text-white' : meta.cls
      }`}
    >
      <span className="font-label text-label-lg">{MONTHS[month - 1]}</span>
      <span className="inline-flex items-center gap-1 font-label text-label-sm">
        <Icon name={selected ? 'check_circle' : meta.icon} className="text-[14px]" />
        {selected ? 'נבחר לתשלום' : meta.tag}
      </span>
    </button>
  );
}

const ils = (n) => `₪${Number(n || 0).toLocaleString('he-IL')}`;

// Lock screen periods: the first N open months (overdue first, then the coming ones)
const PERIODS = [
  { months: 1, label: 'חודש אחד' },
  { months: 3, label: '3 חודשים' },
  { months: 6, label: 'חצי שנה' },
  { months: 12, label: 'שנה מלאה' },
];

function PeriodPicker({ openKeys, value, onChange, price, disabled }) {
  return (
    <div role="radiogroup" aria-label="תקופת מנוי" className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
      {PERIODS.map((p) => {
        const available = openKeys.length >= p.months;
        const selected = value === p.months;
        const keys = openKeys.slice(0, p.months);
        return (
          <button
            key={p.months}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(p.months)}
            disabled={disabled || !available}
            className={`flex flex-col items-start gap-1 min-h-[92px] p-gutter-md rounded-md border text-right transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 disabled:opacity-50 disabled:cursor-not-allowed ${
              selected
                ? 'border-light-primary bg-light-primary text-white'
                : 'border-light-outline-variant bg-white text-light-on-surface hover:bg-light-surface-container-low'
            }`}
          >
            <span className="inline-flex items-center gap-1 font-label text-label-lg">
              <Icon name={selected ? 'radio_button_checked' : 'radio_button_unchecked'} className="text-[18px]" />
              {p.label}
            </span>
            <span className="font-headline text-[22px] leading-none tabular-nums">{price ? ils(price * p.months) : '—'}</span>
            <span className={`font-label text-label-sm break-words ${selected ? 'text-white/85' : 'text-light-on-surface-variant'}`}>
              {available ? describePeriod(keys) : 'אין מספיק חודשים פתוחים'}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// Lock screen banner
function LockBanner() {
  return (
    <div role="alert" className="flex flex-col gap-gutter-md p-gutter-lg rounded-lg border border-light-error/30 bg-light-error-container text-light-on-error-container">
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <span className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center bg-light-error text-white">
          <Icon name="lock" className="text-[26px]" />
        </span>
        <span className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-light-error text-white font-label text-label-md">
          <Icon name="block" className="text-[16px]" />
          מנוי לא פעיל
        </span>
        <span className="inline-flex items-center gap-1 h-7 px-3 rounded-full border border-light-error/30 bg-white text-light-on-error-container font-label text-label-md">
          <Icon name="visibility_off" className="text-[16px]" />
          צפייה ועריכה נעולים
        </span>
      </div>
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-light-on-error-container">תוקף המנוי פג — יש לחדש את התשלום</h1>
        <p className="font-body text-body-md">
          הגישה למערכת חסומה עד לחידוש התשלום. כל הנתונים של הבניין שמורים ומאובטחים ולא נמחק דבר. הגישה תיפתח מיד עם אישור התשלום:
          בחרו תקופה ואמצעי תשלום, שלמו ושלחו אישור בטופס.
        </p>
      </div>
    </div>
  );
}

// Support WhatsApp (same number as Bit / PayBox)
const SUPPORT_WHATSAPP = '972507624675';

function SupportBox({ buildingLabel }) {
  const text = encodeURIComponent(`שלום, שילמתי על מנוי וועד AI${buildingLabel ? ` (${buildingLabel})` : ''} והגישה למערכת עדיין חסומה.`);
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md p-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-low">
      <div className="flex items-start gap-gutter-sm min-w-0">
        <Icon name="support_agent" className="text-[22px] text-light-primary shrink-0" />
        <div className="flex flex-col">
          <span className="font-label text-label-lg">כבר שילמתם והגישה עדיין חסומה?</span>
          <span className="font-body text-body-md text-light-on-surface-variant">פנו אלינו ונבדוק את התשלום מול החשבון בהקדם.</span>
        </div>
      </div>
      <a
        href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${text}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`${btnOutline} shrink-0`}
      >
        <Icon name="chat" />
        פנייה לתמיכה
      </a>
    </div>
  );
}
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

function Card({ title, icon, children, className = '' }) {
  return (
    <section className={`min-w-0 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low dark:border-dark-outline-variant ${className}`}>
      <header className="flex items-center gap-gutter-sm px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant">
        <span className="w-9 h-9 shrink-0 rounded-md flex items-center justify-center bg-light-primary-soft text-light-on-primary-soft">
          <Icon name={icon} className="text-[20px]" />
        </span>
        <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">{title}</h2>
      </header>
      <div className="p-gutter-lg">{children}</div>
    </section>
  );
}

function useCopy(label, value) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      toast.success('הועתק', `${label}: ${value}`);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('ההעתקה נכשלה', 'אפשר לסמן את הטקסט ולהעתיק ידנית');
    }
  };
  return [copied, copy];
}

function CopyButton({ label, copied, onCopy, small = false }) {
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={`העתק ${label}`}
      className={`shrink-0 inline-flex items-center gap-1 rounded-full border font-label text-label-md transition-colors ${small ? 'h-8 px-2.5' : 'h-9 px-3'} ${
        copied ? 'border-light-primary text-light-primary bg-light-primary-soft' : 'border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
      }`}
    >
      <Icon name={copied ? 'check' : 'content_copy'} className="text-[16px]" />
      {copied ? 'הועתק' : 'העתק'}
    </button>
  );
}

// Full-width row: label + value + copy
function CopyRow({ label, value, mono = false }) {
  const [copied, copy] = useCopy(label, value);
  return (
    <div className="flex items-center justify-between gap-gutter-md py-gutter-sm border-b last:border-b-0 border-light-outline-variant dark:border-dark-outline-variant">
      <div className="flex flex-col min-w-0">
        <span className="font-label text-label-md text-light-on-surface-variant">{label}</span>
        <span className={`font-label text-label-lg text-light-on-surface dark:text-dark-on-surface break-words select-all ${mono ? 'tabular-nums' : ''}`} dir="auto">{value}</span>
      </div>
      <CopyButton label={label} copied={copied} onCopy={copy} />
    </div>
  );
}

// Compact tile for the 2x2 bank grid
function CopyTile({ label, value, sub, mono = false }) {
  const [copied, copy] = useCopy(label, value);
  return (
    <div className="flex items-center justify-between gap-gutter-sm min-w-0 p-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:border-dark-outline-variant">
      <div className="flex flex-col min-w-0">
        <span className="font-label text-label-md text-light-on-surface-variant">{label}</span>
        <span className={`font-label text-label-lg text-light-on-surface dark:text-dark-on-surface truncate select-all ${mono ? 'tabular-nums' : ''}`} dir="auto" title={String(value)}>
          {value}{sub && <span className="font-normal text-light-on-surface-variant"> {sub}</span>}
        </span>
      </div>
      <CopyButton label={label} copied={copied} onCopy={copy} small />
    </div>
  );
}

function Field({ id, label, optional, error, hint, children }) {
  return (
    <div className="flex flex-col gap-gutter-xs min-w-0">
      <label htmlFor={id} className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
        {label}
        {optional ? <span className="font-normal text-light-on-surface-variant"> (אופציונלי)</span> : <span className="text-light-error" aria-hidden="true"> *</span>}
      </label>
      {children}
      {(error || hint) && (
        <span id={`${id}-desc`} className={`font-label text-label-md ${error ? 'text-light-error' : 'text-light-on-surface-variant'}`}>{error || hint}</span>
      )}
    </div>
  );
}

// Payment method tabs (3)
function MethodTabs({ value, onChange, disabled }) {
  return (
    <div role="tablist" aria-label="אמצעי תשלום" className="grid grid-cols-3 gap-1 p-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container">
      {METHOD_KEYS.map((key) => {
        const m = METHODS[key];
        const active = value === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            id={`pm-tab-${key}`}
            aria-selected={active}
            aria-controls={`pm-panel-${key}`}
            disabled={disabled}
            onClick={() => onChange(key)}
            className={`inline-flex items-center justify-center gap-1 h-9 px-2 rounded-full font-label text-label-lg whitespace-nowrap transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
              active ? 'bg-light-primary text-white' : 'text-light-on-surface-variant hover:bg-light-surface-container'
            }`}
          >
            <Icon name={m.icon} className="text-[18px] hidden sm:inline-block" />
            {m.tab}
          </button>
        );
      })}
    </div>
  );
}

function ComingSoon({ name }) {
  return (
    <div className="flex items-start gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low font-label text-label-md text-light-on-surface-variant">
      <Icon name="info" className="text-[18px] shrink-0" />
      <span>פרטי התשלום ב-{name} יעודכנו בקרוב. בינתיים אפשר לשלם בהעברה בנקאית.</span>
    </div>
  );
}

function MethodPanel({ method, total, count, transferReason }) {
  if (method === 'bit') {
    if (!METHODS.bit.available) return <ComingSoon name="Bit" />;
    return (
      <div className="flex flex-col gap-gutter-md">
        <div className="flex flex-col">
          <CopyRow label="מספר טלפון להעברה ב-Bit" value={BIT.phone} mono />
          {count > 0 && <CopyRow label="סכום" value={total} mono />}
          <CopyRow label="הערה לתשלום" value={transferReason} />
        </div>
        <a href={BIT.appUrl} target="_blank" rel="noopener noreferrer" className={`${btnOutline} h-10 justify-center`}>
          <Icon name="open_in_new" className="text-[18px]" />
          פתיחת Bit
        </a>
        <p className="font-label text-label-md text-light-on-surface-variant">אחרי התשלום מלאו את טופס האישור עם מספר האסמכתא מ-Bit.</p>
      </div>
    );
  }
  if (method === 'paybox') {
    if (!METHODS.paybox.available) return <ComingSoon name="PayBox" />;
    return (
      <div className="flex flex-col gap-gutter-md">
        <div className="flex flex-col">
          {PAYBOX.link && <CopyRow label="קישור לתשלום ב-PayBox" value={PAYBOX.link} />}
          {PAYBOX.phone && <CopyRow label="מספר טלפון ב-PayBox" value={PAYBOX.phone} mono />}
          {count > 0 && <CopyRow label="סכום" value={total} mono />}
          <CopyRow label="הערה לתשלום" value={transferReason} />
        </div>
        {PAYBOX.link && (
          <a href={PAYBOX.link} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-gutter-xs h-10 px-4 rounded-full bg-light-primary text-white font-label text-label-lg hover:opacity-90">
            <Icon name="payments" className="text-[18px]" />
            שלם עכשיו ב-PayBox
          </a>
        )}
        <p className="font-label text-label-md text-light-on-surface-variant">אחרי התשלום מלאו את טופס האישור עם מספר האסמכתא מ-PayBox.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-gutter-sm">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
        <CopyTile label="בנק" value={BANK.bankName} sub={`(${BANK.bankNumber})`} />
        <CopyTile label="סניף" value={BANK.branchNumber} mono />
        <CopyTile label="מספר חשבון" value={BANK.accountNumber} mono />
        <CopyTile label="מוטב" value={BANK.beneficiary} />
      </div>
      <CopyRow label="סיבת ההעברה" value={transferReason} />
    </div>
  );
}

export default function SubscriptionPayment({ locked = false, buildingId: lockedBuildingId = null, onCheckAccess, checkingAccess = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const state = (!locked && location.state) || {};

  const user = useMemo(() => readJson('user'), []);
  const tempUser = useMemo(() => readJson('tempUser'), []);
  const isLoggedIn = !!(authStorage.getItem('token') && user);
  // Building: the locked building, else from navigation state, else the building the user is working in
  const buildingId = Number(lockedBuildingId || state.buildingId || user?.buildingId || tempUser?.selectedBuilding?.buildingId) || null;

  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [method, setMethod] = useState('bank_transfer');
  const [form, setForm] = useState(() => ({
    fullName: state.userProfile?.fullName || user?.fullName || user?.name || '',
    email: state.userProfile?.email || user?.email || '',
    reference: '',
    confirmed: false,
  }));
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  // Month picker
  const [years, setYears] = useState([]);
  const [year, setYear] = useState(null);
  const [monthsByYear, setMonthsByYear] = useState({});
  const [monthsError, setMonthsError] = useState('');
  const [selected, setSelected] = useState(() => new Set());

  const loadMonths = useCallback(async (y, { preselect = false } = {}) => {
    try {
      const data = await getSubscriptionMonths(buildingId, y);
      setMonthsByYear((prev) => ({ ...prev, [data.year]: data }));
      setYears((prev) => (prev.length ? prev : data.years || [data.year]));
      // Lock screen: the period presets span both payable years, so fetch the other ones too
      if (locked) {
        (data.years || []).filter((y) => y !== data.year).forEach((y) => {
          getSubscriptionMonths(buildingId, y)
            .then((other) => setMonthsByYear((prev) => ({ ...prev, [other.year]: other })))
            .catch(() => {});
        });
      }
      setYear((prev) => prev ?? data.year);
      setMonthsError('');
      // First visit: pre-select the months that are already overdue
      if (preselect && !locked) {
        setSelected(new Set(data.months.filter((m) => m.status === 'unpaid' && m.selectable).map((m) => keyOf(data.year, m.month))));
      }
      return data;
    } catch (err) {
      setMonthsError(err.message);
      return null;
    }
  }, [buildingId, locked]);

  useEffect(() => {
    if (!buildingId) {
      setLoadError('לא נמצא בניין לתשלום. חזרו למערכת ונסו שוב.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      loadMonths(undefined, { preselect: true });
      try {
        const res = await getBuildingSubscription(buildingId);
        const data = res?.data || (res?.trialEndDate ? res : null);
        if (!data) throw new Error();
        if (!cancelled) setSubscription(data);
      } catch {
        // The page still works without the subscription row: the plan falls back to the local apartment count
        if (!cancelled) setSubscription(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [buildingId, loadMonths]);

  // Year tab: fetch the year the first time it is opened
  useEffect(() => {
    if (year && buildingId && !monthsByYear[year]) loadMonths(year);
  }, [year, buildingId, monthsByYear, loadMonths]);

  // Building address and apartment count from what the client already knows about this building
  const buildingInfo = useMemo(() => {
    const selectedInfo = user?.buildingId === buildingId ? user?.selectedBuildingInfo : null;
    const needPay = readJson('buildingNeedPay');
    const source = selectedInfo || needPay || null;
    return {
      address: joinAddress(source) || source?.displayAddress || state.buildingName || tempUser?.selectedBuilding?.buildingName || '',
      numApartments: subscription?.numApartments || Number(source?.numApartments) || null,
    };
  }, [user, buildingId, subscription, state.buildingName, tempUser]);

  // Single price source: the server's plan; the local tiers (same table) only when the server sent none
  const serverPlan = Object.values(monthsByYear)[0]?.plan;
  const plan = useMemo(() => {
    if (serverPlan?.price) return { name: serverPlan.name, price: serverPlan.price };
    if (subscription?.plan?.price) return { name: subscription.plan.name, price: subscription.plan.price };
    if (buildingInfo.numApartments) {
      const p = getPlanByApartmentCount(buildingInfo.numApartments);
      return { name: p.name, price: p.price };
    }
    return null;
  }, [serverPlan, subscription, buildingInfo.numApartments]);

  const banner = useMemo(() => subscriptionBanner(subscription), [subscription]);

  // Lock screen: open months across the payable years, in order; a preset selects the first N of them
  const [periodMonths, setPeriodMonths] = useState(1);
  const openKeysAll = useMemo(() => sortKeys(
    Object.values(monthsByYear).flatMap((d) => d.months.filter((mo) => mo.selectable).map((mo) => keyOf(d.year, mo.month)))
  ), [monthsByYear]);
  const pendingCount = useMemo(
    () => Object.values(monthsByYear).reduce((n, d) => n + d.months.filter((mo) => mo.status === 'pending').length, 0),
    [monthsByYear]
  );
  useEffect(() => {
    if (!locked) return;
    setSelected(new Set(openKeysAll.slice(0, periodMonths)));
  }, [locked, openKeysAll, periodMonths]);
  const choosePeriod = (n) => {
    setPeriodMonths(n);
    setForm((f) => (f.confirmed ? { ...f, confirmed: false } : f));
  };
  const selectedKeys = useMemo(() => sortKeys(selected), [selected]);
  const count = selectedKeys.length;
  const total = plan ? plan.price * count : 0;
  const period = describePeriod(selectedKeys);
  const yearData = year ? monthsByYear[year] : null;
  const openInYear = yearData ? yearData.months.filter((m) => m.selectable).map((m) => keyOf(year, m.month)) : [];
  const allOpenSelected = openInYear.length > 0 && openInYear.every((k) => selected.has(k));
  const m = METHODS[method];

  const unconfirm = () => setForm((f) => (f.confirmed ? { ...f, confirmed: false } : f)); // the confirmed amount / method changed
  const toggleMonth = (k) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k); else next.add(k);
      return next;
    });
    unconfirm();
  };
  const toggleAllOpen = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      openInYear.forEach((k) => (allOpenSelected ? next.delete(k) : next.add(k)));
      return next;
    });
    unconfirm();
  };
  const changeMethod = (key) => {
    setMethod(key);
    setErrors({});
    unconfirm();
  };

  const transferReason = [`מנוי וועד AI - ${buildingInfo.address || `בניין ${buildingId || ''}`}`, period].filter(Boolean).join(' - ').trim();
  // The status banner says it all; the navigation reason only when there is no subscription data to show
  const reason = banner ? null : REASONS[state.reason];

  const leave = () => {
    localStorage.removeItem('tempUser');
    if (isLoggedIn) navigate(state.returnTo || '/app/dashboard', { replace: true });
    else navigate('/', { replace: true });
  };

  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!m.available) found.method = `התשלום ב-${m.name} עדיין לא זמין. אפשר לשלם בהעברה בנקאית.`;
    if (form.fullName.trim().length < 2) found.fullName = 'יש להזין שם מלא';
    else if (form.fullName.trim().length > 100) found.fullName = 'עד 100 תווים';
    if (!emailOk(form.email)) found.email = 'יש להזין כתובת אימייל תקינה';
    else if (form.email.trim().length > 200) found.email = 'עד 200 תווים';
    if (form.reference.trim().length > 50) found.reference = 'עד 50 תווים';
    if (!count) found.months = locked ? 'יש לבחור תקופת מנוי' : 'יש לבחור לפחות חודש אחד';
    if (!form.confirmed) found.confirmed = 'יש לאשר שהתשלום בוצע';
    setErrors(found);
    if (Object.keys(found).length) {
      if (found.method) toast.error('אמצעי התשלום אינו זמין', found.method);
      return;
    }

    setSubmitting(true);
    try {
      const r = await reportBankTransfer({
        buildingId,
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        reference: form.reference.trim(),
        months: selectedKeys,
        paymentMethod: method,
      });
      localStorage.removeItem('buildingNeedPay');
      localStorage.removeItem('buildingSubscriptions');
      setResult({ ...r, period: r.period || period, count, methodName: m.name });
      setSelected(new Set());
      setForm((f) => ({ ...f, confirmed: false, reference: '' }));
      // Reported months are now "ממתין לאישור"
      setMonthsByYear({});
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast.success(
        'דיווח התשלום נקלט',
        r.userEmailSent ? `מייל אישור נשלח אל ${form.email.trim()}` : 'המנוי יופעל תוך 24 שעות מאימות התשלום'
      );
    } catch (err) {
      toast.error('שליחת הדיווח נכשלה', err.message);
      if (/רעננו|כבר שולמו/.test(err.message || '')) setMonthsByYear({});
    } finally {
      setSubmitting(false);
    }
  };

  const shell = (children) => (
    <div className="tw w-full max-w-6xl mx-auto overflow-x-hidden px-gutter-md sm:px-gutter-lg py-gutter-lg flex flex-col gap-gutter-lg font-body text-light-on-surface dark:text-dark-on-surface" dir="rtl">
      {children}
    </div>
  );

  if (loading) return shell(<SkeletonLoader label="טוען פרטי מנוי..." summary rows={4} />);

  if (loadError) {
    return shell(
      <div className="flex flex-col items-center gap-gutter-md py-gutter-xl text-center">
        <Icon name="error" className="text-[40px] text-light-error" />
        <p className="font-label text-label-lg">{loadError}</p>
        <button type="button" className={btnOutline} onClick={leave}><Icon name="arrow_forward" />{isLoggedIn ? 'חזרה לדשבורד' : 'חזרה'}</button>
      </div>
    );
  }

  const amountText = plan ? ils(plan.price) : '';
  const totalText = ils(total);

  const buildingLabel = buildingInfo.address || (buildingId ? `בניין ${buildingId}` : '');

  return shell(
    <>
      <header className="flex flex-col gap-gutter-md">
        {locked ? (
          <>
            <LockBanner />
            {pendingCount > 0 && !result && (
              <div role="status" className="flex items-start gap-gutter-sm p-gutter-md rounded-md border border-amber-300 bg-amber-50 text-amber-800">
                <Icon name="schedule" className="text-[20px] shrink-0" />
                <span className="font-body text-body-md">
                  כבר התקבל דיווח תשלום על {pendingCount === 1 ? 'חודש אחד' : `${pendingCount} חודשים`} והוא ממתין לאימות. הגישה תיפתח מיד עם האישור (עד 24 שעות).
                </span>
              </div>
            )}
          </>
        ) : (<>
        <button type="button" onClick={leave} className="self-start inline-flex items-center gap-gutter-xs font-label text-label-lg text-light-primary hover:underline">
          <Icon name="arrow_forward" className="text-[20px]" />
          {isLoggedIn ? 'חזרה לדשבורד' : 'חזרה'}
        </button>
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="flex flex-wrap items-center gap-gutter-sm font-headline text-headline-md">
            <Icon name="workspace_premium" className="text-[26px] text-light-primary" />
            תשלום מנוי וועד AI
            <span className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md">
              <Icon name="payments" className="text-[16px]" />
              העברה בנקאית · Bit · PayBox
            </span>
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            שלמו בהעברה בנקאית, ב-Bit או ב-PayBox ושלחו כאן אישור. המנוי יעודכן תוך 24 שעות מאימות התשלום.
          </p>
        </div>
        <StatusBanner banner={banner} />
        </>)}
        {reason && !locked && (
          <div role="status" className="flex items-start gap-gutter-sm p-gutter-md rounded-md border border-amber-300 bg-amber-50 text-amber-800">
            <Icon name="info" className="text-[20px] shrink-0" />
            <div className="flex flex-col">
              <span className="font-label text-label-lg">{reason.title}</span>
              <span className="font-body text-body-md">{reason.text}</span>
            </div>
          </div>
        )}
        {result && (
          <div role="status" className="flex items-start gap-gutter-sm p-gutter-md rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800">
            <Icon name="task_alt" className="text-[22px] shrink-0" />
            <div className="flex flex-col min-w-0">
              <span className="font-label text-label-lg">{locked ? 'דיווח התשלום התקבל' : `אישור התשלום ב-${result.methodName} נשלח בהצלחה`}</span>
              <span className="font-body text-body-md">
                {result.count} חודשים ({result.period}) בסך {ils(result.amount)} סומנו כ"ממתין לאישור". {locked ? 'הגישה למערכת תיפתח לאחר אימות התשלום (עד 24 שעות).' : 'המנוי יעודכן תוך 24 שעות מאימות התשלום.'}
                {result.userEmailSent ? ` מייל אישור נשלח אל ${form.email.trim()}.` : ''}
              </span>
            </div>
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] gap-gutter-lg items-start">
        {/* Right (RTL first): summary, months, payment method */}
        <div className="flex flex-col gap-gutter-lg min-w-0">
          <Card title="הבניין והמסלול" icon="apartment">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md">
              <dl className="flex flex-col gap-gutter-sm min-w-0">
                <div className="flex flex-col">
                  <dt className="font-label text-label-md text-light-on-surface-variant">בניין</dt>
                  <dd className="font-label text-label-lg break-words">{buildingInfo.address || `בניין ${buildingId}`}</dd>
                </div>
                <div className="flex flex-wrap gap-x-gutter-lg gap-y-gutter-xs">
                  {buildingInfo.numApartments && (
                    <div className="flex flex-col">
                      <dt className="font-label text-label-md text-light-on-surface-variant">דירות</dt>
                      <dd className="font-label text-label-lg tabular-nums">{buildingInfo.numApartments}</dd>
                    </div>
                  )}
                  {plan && (
                    <div className="flex flex-col">
                      <dt className="font-label text-label-md text-light-on-surface-variant">מסלול</dt>
                      <dd className="font-label text-label-lg">{plan.name}</dd>
                    </div>
                  )}
                </div>
              </dl>
              {plan ? (
                <div className="shrink-0 flex flex-col items-start sm:items-end">
                  <span className="font-label text-label-md text-light-on-surface-variant">לתשלום לחודש</span>
                  <span className="font-headline text-[32px] leading-none text-light-primary tabular-nums">{amountText}</span>
                </div>
              ) : (
                <span className="font-label text-label-md text-light-on-surface-variant">הסכום יחושב לפי מספר הדירות בבניין</span>
              )}
            </div>
          </Card>

          {locked ? (
          <Card title="בחירת תקופת מנוי" icon="calendar_month">
            <div className="flex flex-col gap-gutter-md">
              {monthsError && !openKeysAll.length ? (
                <div className="flex flex-col items-start gap-gutter-sm p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-md">
                  <span className="inline-flex items-center gap-1"><Icon name="error" className="text-[18px]" />{monthsError}</span>
                  <button type="button" className="underline" onClick={() => loadMonths()}>נסו שוב</button>
                </div>
              ) : !Object.keys(monthsByYear).length ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm" aria-busy="true">
                  {PERIODS.map((p) => <div key={p.months} className="min-h-[92px] rounded-md bg-light-surface-container-low animate-pulse" />)}
                </div>
              ) : !openKeysAll.length ? (
                <p className="p-gutter-md rounded-md bg-light-surface-container-low font-body text-body-md">
                  אין חודשים פתוחים לתשלום: כל החודשים שולמו או ממתינים לאימות. הגישה תיפתח מיד עם האישור.
                </p>
              ) : (
                <PeriodPicker openKeys={openKeysAll} value={periodMonths} onChange={choosePeriod} price={plan?.price} disabled={submitting} />
              )}
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low">
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    {count ? `${count} חודשים · ${plan ? `${amountText} לחודש` : ''}` : 'לא נבחרה תקופה'}
                  </span>
                  {period && <span className="font-label text-label-lg break-words">{period}</span>}
                </div>
                <div className="flex flex-col items-end">
                  <span className="font-label text-label-md text-light-on-surface-variant">סה"כ לתשלום</span>
                  <span className="font-headline text-[24px] leading-none text-light-primary tabular-nums">{totalText}</span>
                </div>
              </div>
              {errors.months && <span className="font-label text-label-md text-light-error">{errors.months}</span>}
            </div>
          </Card>
          ) : (
          <Card title="בחירת חודשים לתשלום" icon="calendar_month">
            <div className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                {years.length > 0 && (
                  <SegmentedPills
                    ariaLabel="שנה"
                    value={year}
                    onChange={setYear}
                    options={years.map((y) => {
                      const n = selectedKeys.filter((k) => parseKey(k).year === y).length;
                      return { value: y, label: String(y), ...(n ? { count: n } : {}) };
                    })}
                  />
                )}
                <button
                  type="button"
                  onClick={toggleAllOpen}
                  disabled={!openInYear.length || submitting}
                  className={`${btnOutline} h-9 disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  <Icon name={allOpenSelected ? 'deselect' : 'select_all'} className="text-[18px]" />
                  {allOpenSelected ? 'בטל בחירה בשנה זו' : 'בחר את כל הפתוחים בשנה זו'}
                </button>
              </div>

              {monthsError && !yearData ? (
                <div className="flex flex-col items-start gap-gutter-sm p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-md">
                  <span className="inline-flex items-center gap-1"><Icon name="error" className="text-[18px]" />{monthsError}</span>
                  <button type="button" className="underline" onClick={() => loadMonths(year || undefined, { preselect: !years.length })}>נסו שוב</button>
                </div>
              ) : !yearData ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-6 gap-gutter-sm" aria-busy="true">
                  {Array.from({ length: 12 }, (_, i) => <div key={i} className="min-h-[68px] rounded-md bg-light-surface-container-low animate-pulse" />)}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-6 gap-gutter-sm">
                  {yearData.months.map((mo) => {
                    const k = keyOf(year, mo.month);
                    return (
                      <MonthCell
                        key={k}
                        month={mo.month}
                        status={mo.status}
                        selectable={mo.selectable}
                        selected={selected.has(k)}
                        disabled={submitting}
                        onToggle={() => toggleMonth(k)}
                      />
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low">
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    {count ? `${count} חודשים נבחרו` : 'לא נבחרו חודשים'}
                  </span>
                  {period && <span className="font-label text-label-lg break-words">{period}</span>}
                </div>
                <div className="flex flex-col items-end">
                  <span className="font-label text-label-md text-light-on-surface-variant">{plan ? `${amountText} × ${count}` : 'סה"כ'}</span>
                  <span className="font-headline text-[24px] leading-none text-light-primary tabular-nums">{totalText}</span>
                </div>
              </div>
              {errors.months && <span className="font-label text-label-md text-light-error">{errors.months}</span>}
            </div>
          </Card>
          )}

          <Card title="אמצעי תשלום" icon="payments">
            <div className="flex flex-col gap-gutter-md">
              <MethodTabs value={method} onChange={changeMethod} disabled={submitting} />
              <div role="tabpanel" id={`pm-panel-${method}`} aria-labelledby={`pm-tab-${method}`}>
                <MethodPanel method={method} total={total} count={count} transferReason={transferReason} />
              </div>
            </div>
          </Card>
        </div>

        {/* Left: confirmation form, worded for the selected method */}
        <Card title={m.formTitle} icon="task_alt" className="lg:sticky lg:top-gutter-lg">
          {result ? (
            <div className="flex flex-col items-center gap-gutter-md py-gutter-md text-center">
              <span className="w-14 h-14 rounded-full flex items-center justify-center bg-light-primary-soft text-light-primary">
                <Icon name="check" className="text-[32px]" />
              </span>
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-lg">{locked ? 'הדיווח התקבל, תודה!' : 'הדיווח נקלט, תודה!'}</span>
                <span className="font-body text-body-md text-light-on-surface-variant">
                  {result.methodName} · {result.period} · {ils(result.amount)}. {locked ? 'הגישה למערכת תיפתח לאחר אימות התשלום (עד 24 שעות).' : 'המנוי יעודכן תוך 24 שעות מרגע אימות התשלום.'}
                </span>
              </div>
              <div className={`w-full flex items-start gap-gutter-xs p-gutter-md rounded-md text-right font-label text-label-md ${result.userEmailSent ? 'bg-light-primary-soft text-light-on-primary-soft' : 'bg-light-surface-container-low text-light-on-surface'}`}>
                <Icon name={result.userEmailSent ? 'mark_email_read' : 'info'} className="text-[18px] shrink-0" />
                <span>
                  {result.userEmailSent
                    ? `מייל אישור נשלח אל ${form.email.trim()}.`
                    : result.userEmailSkipped
                      ? 'מייל אישור לא נשלח: הכתובת אינה משויכת לוועד או למנהל של הבניין. הדיווח הועבר לצוות וועד AI.'
                      : 'לא הצלחנו לשלוח מייל אישור, אבל הדיווח הועבר לצוות וועד AI.'}
                </span>
              </div>
              {locked ? (
                <Button icon="refresh" onClick={onCheckAccess} loading={checkingAccess} loadingText="בודק..." className="w-full">
                  בדיקה אם הגישה נפתחה
                </Button>
              ) : (
                <Button icon={isLoggedIn ? 'dashboard' : 'arrow_forward'} onClick={leave} className="w-full">
                  {isLoggedIn ? 'חזרה לדשבורד' : 'חזרה'}
                </Button>
              )}
              <button type="button" onClick={() => setResult(null)} className="font-label text-label-md text-light-primary hover:underline">
                דיווח על חודשים נוספים
              </button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="flex flex-col gap-gutter-md">
              <div className="flex items-center gap-gutter-xs font-label text-label-md text-light-on-surface-variant">
                <Icon name={m.icon} className="text-[18px] text-light-primary" />
                אמצעי תשלום: <span className="text-light-on-surface dark:text-dark-on-surface">{m.name}</span>
              </div>
              <Field id="tp-name" label="שם מלא" error={errors.fullName}>
                <input
                  id="tp-name" type="text" autoComplete="name" value={form.fullName} onChange={set('fullName')} disabled={submitting} required
                  aria-invalid={!!errors.fullName} aria-describedby={errors.fullName ? 'tp-name-desc' : undefined}
                  className={`${inputBase} ${errors.fullName ? 'border-light-error' : ''}`}
                />
              </Field>
              <Field id="tp-email" label="אימייל לקבלת אישור" error={errors.email}>
                <input
                  id="tp-email" type="email" inputMode="email" autoComplete="email" dir="ltr" value={form.email} onChange={set('email')} disabled={submitting} required data-required-message="שדה חובה — יש להזין כתובת אימייל"
                  aria-invalid={!!errors.email} aria-describedby={errors.email ? 'tp-email-desc' : undefined}
                  className={`${inputBase} text-right ${errors.email ? 'border-light-error' : ''}`}
                />
              </Field>
              <Field id="tp-ref" label={m.refLabel} optional error={errors.reference} hint={m.refHint}>
                <input
                  id="tp-ref" type="text" inputMode="numeric" dir="ltr" maxLength={50} value={form.reference} onChange={set('reference')} disabled={submitting}
                  aria-describedby="tp-ref-desc"
                  className={`${inputBase} text-right tabular-nums ${errors.reference ? 'border-light-error' : ''}`}
                />
              </Field>

              <div className="flex flex-col gap-gutter-xs p-gutter-md rounded-md border border-light-outline-variant">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-md text-light-on-surface-variant">לתשלום</span>
                  <span className="font-headline text-[22px] leading-none text-light-primary tabular-nums">{totalText}</span>
                </div>
                <span className="font-label text-label-md text-light-on-surface-variant break-words">
                  {count ? `${count} חודשים · ${period}` : locked ? 'בחרו תקופת מנוי' : 'בחרו חודשים בגריד החודשים'}
                </span>
              </div>

              <p className="flex items-start gap-gutter-xs p-gutter-md rounded-md bg-light-surface-container-low font-label text-label-md text-light-on-surface-variant">
                <Icon name="mail" className="text-[18px] shrink-0 text-light-primary" />
                <span>אחרי השליחה יישלח אליך מייל אישור עם פירוט החודשים והסכום, וצוות וועד AI יקבל התראה. החודשים יסומנו "ממתין לאישור" והמנוי יעודכן תוך 24 שעות מאימות התשלום.</span>
              </p>

              {!m.available && <ComingSoon name={m.name} />}

              <div className="flex flex-col gap-gutter-xs">
                <label className="flex items-start gap-gutter-sm cursor-pointer">
                  <input
                    type="checkbox" checked={form.confirmed} onChange={set('confirmed')} disabled={submitting || !count || !m.available} required data-required-message="שדה חובה — יש לאשר שהתשלום בוצע"
                    className="mt-0.5 w-5 h-5 shrink-0 accent-[#4F46E5] cursor-pointer"
                  />
                  <span className="font-label text-label-lg">{m.confirm(totalText, count)}</span>
                </label>
                {errors.confirmed && <span className="font-label text-label-md text-light-error">{errors.confirmed}</span>}
              </div>

              <Button type="submit" icon={locked ? 'lock_open' : 'send'} loading={submitting} loadingText="שולח..." disabled={!m.available} className="w-full">
                {locked ? 'שלח אישור תשלום ושחרר גישה' : m.submit}
              </Button>
            </form>
          )}
        </Card>
      </div>

      {locked && <SupportBox buildingLabel={buildingLabel} />}
    </>
  );
}
