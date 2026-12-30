import { checksOf, isPendingCheck, methodShort } from './PaymentsView';

/*
 * The phone card of an apartment's year: 12 segments, a short badge, one line of text and the one action that fits.
 */
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** [1, 2, 3, 7] -> "1–3, 7" */
export const monthRanges = (list) => {
  const ranges = [];
  list.forEach((m) => {
    const last = ranges[ranges.length - 1];
    if (last && last[1] === m - 1) last[1] = m;
    else ranges.push([m, m]);
  });
  return ranges.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)).join(', ');
};

// The nearest date of a check that was not cleared yet, as dd/mm
const nextDueDate = (payments) => {
  const dates = payments.flatMap(checksOf)
    .filter((c) => (c.status ?? c.Status) !== 'cleared')
    .map((c) => String(c.dueDate ?? c.DueDate ?? '').slice(0, 10)).filter(Boolean).sort();
  return dates.length ? dates[0].split('-').slice(1).reverse().join('/') : '';
};

/**
 * payments: all the payments of the year, also when the list is filtered.
 * checksFirst: in the list of open checks the card is about the check, also when months are missing.
 * kind: 'missing' | 'checks' | 'ok'; months: 'paid' | 'check' | 'missing' | 'future' for each month.
 */
export const yearCard = ({ year, payments, checksFirst = false, today = new Date() }) => {
  const inMonth = (m) => payments.filter((p) => new Date(p.date || p.Date).getMonth() + 1 === m);
  const isDue = (m) => Number(year) < today.getFullYear() || (Number(year) === today.getFullYear() && m <= today.getMonth() + 1);
  const months = MONTHS.map((m) => {
    const paid = inMonth(m);
    if (paid.length > 0) return paid.some(isPendingCheck) ? 'check' : 'paid';
    return isDue(m) ? 'missing' : 'future';
  });
  const monthsOf = (state) => MONTHS.filter((m) => months[m - 1] === state);
  const missing = monthsOf('missing');
  const pending = payments.filter(isPendingCheck);
  const paidCount = monthsOf('paid').length + monthsOf('check').length;
  const kind = pending.length > 0 && (checksFirst || missing.length === 0) ? 'checks' : missing.length > 0 ? 'missing' : 'ok';
  return {
    kind,
    months,
    paidCount,
    total: payments.reduce((sum, p) => sum + (Number(p.amount ?? p.Amount) || 0), 0),
    badge: kind === 'checks' ? (pending.length === 1 ? 'צ׳ק אחד' : `${pending.length} צ׳קים`) : `${paidCount}/12`,
    ranges: monthRanges(kind === 'checks' ? monthsOf('check') : missing),
    missingCount: missing.length,
    dueDate: nextDueDate(pending),
    methods: [...new Set(payments.map((p) => methodShort(p.paymentMethod || p.PaymentMethod)).filter(Boolean))].join(' · '),
  };
};
