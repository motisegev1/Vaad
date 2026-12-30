import { monthRanges, yearCard } from './yearCard';

const today = new Date(2026, 9, 15); // October
const pay = (month, extra = {}) => ({ date: `2026-${String(month).padStart(2, '0')}-01T00:00:00`, amount: 600, paymentMethod: 'מזומן', ...extra });
const check = (month, status, checks = []) => pay(month, { paymentMethod: "צ'ק", checkStatus: status, checks });
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

test('month ranges', () => {
  expect(monthRanges([10, 11, 12])).toBe('10–12');
  expect(monthRanges([1, 3, 4, 9])).toBe('1, 3–4, 9');
  expect(monthRanges([])).toBe('');
});

test('only months that are already due are missing', () => {
  const card = yearCard({ year: 2026, payments: range(1, 8).map((m) => pay(m)), today });
  expect(card).toMatchObject({ kind: 'missing', badge: '8/12', ranges: '9–10', missingCount: 2, total: 4800 });
  expect(card.months.slice(8)).toEqual(['missing', 'missing', 'future', 'future']);
  expect(yearCard({ year: 2025, payments: [], today })).toMatchObject({ kind: 'missing', badge: '0/12', ranges: '1–12' });
});

test('open checks: the months, how many, and the nearest date', () => {
  const checks = [{ status: 'cleared', dueDate: '2026-09-01T00:00:00' }, { status: 'pending', dueDate: '2026-12-01T00:00:00' }, { status: 'pending', dueDate: '2026-11-01T00:00:00' }];
  const payments = [...range(1, 10).map((m) => pay(m)), check(11, 'pending', checks), check(12, 'pending', checks)];
  expect(yearCard({ year: 2026, payments, today })).toMatchObject({ kind: 'checks', badge: '2 צ׳קים', ranges: '11–12', dueDate: '01/11', paidCount: 12, methods: 'מזומן · צ׳ק' });
});

test('missing months come before open checks, except in the list of checks', () => {
  const payments = [check(1, 'pending')];
  expect(yearCard({ year: 2026, payments, today }).kind).toBe('missing');
  expect(yearCard({ year: 2026, payments, today, checksFirst: true })).toMatchObject({ kind: 'checks', badge: 'צ׳ק אחד', ranges: '1' });
});

test('a cleared check is a paid month', () => {
  expect(yearCard({ year: 2026, payments: range(1, 12).map((m) => check(m, 'cleared')), today })).toMatchObject({ kind: 'ok', badge: '12/12' });
});
