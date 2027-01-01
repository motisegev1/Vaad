// Building card → "מנוי וחיוב": the subscription months of one year (this year / next year), as the vaad sees them on
// #/subscription-payment. States: שולם · ממתין לאישור העברה (the vaad reported a bank transfer) · לא שולם (+ trial,
// upcoming, before joining). A pending / unpaid / upcoming month is a button: confirming it marks it paid on the server,
// which also brings the subscription up to date and lifts the block. "אשר חודשים ממתינים (N)" confirms every pending
// month of the building (all years) at once.
import React, { useCallback, useEffect, useState } from 'react';
import { Button, Icon } from './ui/kit';
import { SegmentedPills } from './ui/TablePage';
import { confirmAction, toast } from './ui/feedback';
import { MonthLegend } from './BillingMonths';
import { approveSubscriptionMonths, getAdminSubscriptionMonths } from '../api';
import { monthStatusMeta } from '../lib/billingStatus';
import { HEBREW_MONTHS, formatDate, ils } from '../lib/format';

const APPROVABLE = new Set(['pending', 'unpaid', 'upcoming']);

// refreshKey: a new value reloads the months (a payment was recorded / the block was lifted outside this panel).
export default function SubscriptionMonthsPanel({ buildingId, initialYear, refreshKey = 0, onChanged }) {
  const [year, setYear] = useState(initialYear || new Date().getFullYear());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // month key being approved, or 'all'

  const load = useCallback(async (y) => {
    setLoading(true);
    try {
      const res = await getAdminSubscriptionMonths(buildingId, y);
      setData(res);
      setError('');
    } catch (err) {
      setError(err.message || 'טעינת חודשי המנוי נכשלה');
    } finally {
      setLoading(false);
    }
  }, [buildingId]);

  useEffect(() => { load(year); }, [load, year, refreshKey]);

  const years = data?.years?.length ? data.years : [year];
  const pendingTotal = data?.pendingTotal || 0;
  const pendingOf = (month) => data?.pending?.find((p) => p.month === month);

  const afterApprove = async (res, label) => {
    toast.success(label, res?.isLocked === false ? 'המנוי עודכן והגישה לבניין פתוחה' : res?.nextPaymentDue ? `שולם עד ${formatDate(res.nextPaymentDue)}` : undefined);
    await load(year);
    onChanged?.();
  };

  const approveMonth = async (m) => {
    const name = `${HEBREW_MONTHS[m.month - 1]} ${year}`;
    const p = pendingOf(m.month);
    const details = p
      ? `דווח ע"י ${p.reporterName || '-'} · ${p.paymentMethodName || 'העברה בנקאית'}${p.reference ? ` · אסמכתא ${p.reference}` : ''} · ${ils(p.amount)} · ${formatDate(p.createdAt)}.`
      : `החודש לא דווח כהעברה. יירשם תשלום של ${ils(data?.plan?.price)}.`;
    const ok = await confirmAction({
      tone: 'primary',
      icon: 'task_alt',
      title: `אישור ${name} כשולם`,
      message: `${details} המנוי יעודכן בהתאם, וחסימת הגישה תוסר אם הבניין מעודכן בתשלומים.`,
      confirmLabel: 'אשר כשולם',
      confirmIcon: 'check',
    });
    if (!ok) return;
    setBusy(`${year}-${m.month}`);
    try {
      const res = await approveSubscriptionMonths(buildingId, [`${year}-${m.month}`]);
      await afterApprove(res, `${name} אושר כשולם`);
    } catch (err) {
      toast.error('האישור נכשל', err.message);
    } finally {
      setBusy(null);
    }
  };

  const approveAllPending = async () => {
    const ok = await confirmAction({
      tone: 'primary',
      icon: 'done_all',
      title: `אישור ${pendingTotal} חודשים ממתינים`,
      message: 'כל החודשים שהוועד דיווח עליהם כהעברה בנקאית (בכל השנים) יסומנו כשולמו, המנוי יעודכן וחסימת הגישה תוסר.',
      confirmLabel: 'אשר הכל',
      confirmIcon: 'done_all',
    });
    if (!ok) return;
    setBusy('all');
    try {
      const res = await approveSubscriptionMonths(buildingId);
      await afterApprove(res, `${res?.approved ?? pendingTotal} חודשים אושרו כשולמו`);
    } catch (err) {
      toast.error('האישור נכשל', err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-light-outline-variant">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <h3 className="font-title text-title-md">חודשי מנוי</h3>
          <SegmentedPills ariaLabel="שנה" value={year} onChange={setYear} options={years.map((y) => ({ value: y, label: String(y) }))} />
        </div>
        {pendingTotal > 0 && (
          <Button icon="done_all" onClick={approveAllPending} loading={busy === 'all'} loadingText="מאשר..." disabled={!!busy} className="w-full sm:w-auto">
            אשר חודשים ממתינים ({pendingTotal})
          </Button>
        )}
      </div>
      <MonthLegend />

      {error && !data ? (
        <div className="flex items-center gap-gutter-sm p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-md">
          <Icon name="error" className="text-[18px]" />
          {error}
          <button type="button" className="underline" onClick={() => load(year)}>נסו שוב</button>
        </div>
      ) : (
        <div className={`grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-gutter-sm ${loading ? 'opacity-60 pointer-events-none' : ''}`} aria-busy={loading}>
          {(data?.year === year ? data.months : HEBREW_MONTHS.map((_, i) => ({ month: i + 1, status: 'none' }))).map((m) => {
            const meta = monthStatusMeta(m.status);
            const key = `${year}-${m.month}`;
            const label = `${HEBREW_MONTHS[m.month - 1]} ${year}: ${meta.label}`;
            const body = (
              <>
                <span className="font-label text-label-lg">{HEBREW_MONTHS[m.month - 1]}</span>
                <span className="inline-flex items-center gap-1 font-label text-label-sm">
                  <Icon name={busy === key ? 'progress_activity' : meta.icon} className={`text-[14px] ${busy === key ? 'animate-spin' : meta.iconClass}`} />
                  {meta.label}
                </span>
              </>
            );
            const base = `flex flex-col items-start gap-1 min-h-[64px] p-gutter-sm rounded-md border border-light-outline-variant text-right ${meta.cell}`;
            if (!APPROVABLE.has(m.status)) {
              return <div key={key} className={base} title={label} aria-label={label}>{body}</div>;
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => approveMonth(m)}
                disabled={!!busy}
                title={`${label} · לחצו לאישור כשולם`}
                aria-label={`${label}. אישור כשולם`}
                className={`${base} transition-shadow hover:shadow-md hover:border-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 disabled:cursor-wait ${
                  m.status === 'pending' ? 'border-amber-300' : ''
                }`}
              >
                {body}
              </button>
            );
          })}
        </div>
      )}

      {data?.year === year && data.pending?.length > 0 && (
        <ul className="flex flex-col gap-1 font-label text-label-md text-light-on-surface-variant">
          {data.pending.map((p) => (
            <li key={p.month} className="flex flex-wrap items-center gap-x-gutter-sm">
              <Icon name="hourglass_top" className="text-[16px] text-amber-700" />
              <span className="text-light-on-surface">{HEBREW_MONTHS[p.month - 1]} {year}</span>
              <span>דווח ע"י {p.reporterName || '-'}{p.reporterEmail ? ` (${p.reporterEmail})` : ''}</span>
              <span>· {p.paymentMethodName || 'העברה בנקאית'}</span>
              {p.reference && <span>· אסמכתא {p.reference}</span>}
              <span dir="ltr">· {ils(p.amount)}</span>
              <span>· {formatDate(p.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="font-label text-label-sm text-light-on-surface-variant">לחיצה על חודש ממתין או שלא שולם מאשרת אותו כשולם.</p>
    </div>
  );
}
