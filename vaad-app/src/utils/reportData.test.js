import { buildReport } from './reportData';

const today = new Date(2026, 2, 15); // March 2026
const data = {
  payments: [
    { date: '2026-01-05T00:00:00', amount: 300, apartmentNumber: '1', paymentType: 'ועד בית', paymentMonth: 12, paymentYear: 2025 },
    { date: '2026-01-31T23:59:00', amount: '200.5', apartmentNumber: ' 1 ', paymentType: 'ועד בית', paymentMonth: 2, paymentYear: 2026 },
    { date: '2026-02-01T00:00:00', amount: 100, apartmentNumber: '2', paymentType: 'חד פעמי', paymentMonth: 2, paymentYear: 2026 },
    { Date: '2025-12-31T00:00:00', Amount: 50, ApartmentNumber: '2' },
    { date: null, amount: 999 },
    { amount: 999 },
  ],
  expenses: [
    { date: '2026-01-10T00:00:00', amount: 400, category: 'ניקיון', description: 'מדרגות', expenseType: 'קבועה' },
    { date: '2026-01-02T00:00:00', amount: 200, category: null, vendor: 'ספק', expenseType: 'משתנה' },
    { date: '2026-02-10T00:00:00', amount: 400, category: 'ניקיון', description: 'מדרגות', expenseType: 'קבועה' },
    { date: '2025-12-01T00:00:00', amount: 70 },
  ],
  tasks: [{ date: '2026-01-03T00:00:00', status: 'הושלם' }, { date: '2026-01-04T00:00:00', status: 'בטיפול' }],
  users: [
    { apartmentNumber: '10', fullName: 'י', vaadMonthly: 50 },
    { apartmentNumber: '1', fullName: 'א' }, { apartmentNumber: '1', fullName: 'ב' },
    { apartmentNumber: '2', fullName: 'ג' },
    { fullName: 'מנהל בלי דירה' },
  ],
  fees: { 1: 300, 2: 250, 10: 0 },
  createDate: '2026-01-20T10:00:00',
};

test('month: totals by date, and the previous month across the year boundary', () => {
  const r = buildReport(data, 2026, 1, today);
  expect([r.income, r.expenses, r.balance, r.usedPercent]).toEqual([500.5, 600, -99.5, 120]);
  expect(r.previous).toEqual({ income: 50, expenses: 70, balance: -20 });
  expect(r.incomeLines).toMatchObject([{ apartment: '1', count: 2, total: 500.5 }]);
  expect(r.categories).toEqual([{ name: 'ניקיון', total: 400, percent: 67 }, { name: 'ללא קטגוריה', total: 200, percent: 33 }]);
  expect([r.fixed, r.variable]).toEqual([400, 200]);
  expect(r.tasks).toEqual({ total: 2, completed: 1, inProgress: 1, pending: 0 });
});

test('year: months and lines add up to the total', () => {
  const r = buildReport(data, 2026, null, today);
  expect([r.income, r.expenses]).toEqual([600.5, 1000]);
  const total = (rows, key) => rows.reduce((s, x) => s + x[key], 0);
  expect(total(r.months, 'income')).toBeCloseTo(r.income);
  expect(total(r.incomeLines, 'total')).toBeCloseTo(r.income);
  expect(total(r.expenseLines, 'total')).toBe(r.expenses);
  expect(r.expenseLines[0]).toMatchObject({ description: 'מדרגות', count: 2, total: 800 });
  expect(r.previous).toEqual({ income: 50, expenses: 70, balance: -20 });
});

test('collection: by the month paid for, without one-time payments', () => {
  const { collection } = buildReport(data, 2026, 2, today);
  expect(collection).toMatchObject({ apartments: 3, settled: 1, percent: 33.3, totalDebt: 300 });
  expect(collection.debts.map((d) => [d.apartment, d.debt])).toEqual([['2', 250], ['10', 50]]); // numeric order; resident's own fee
});

test('collection: a year counts only the months from joining until now', () => {
  const { collection } = buildReport(data, 2026, null, today);
  expect(collection.debts.map((d) => d.openMonths)).toEqual([[1, 3], [1, 2, 3], [1, 2, 3]]);
  expect(collection).toMatchObject({ settled: 0, percent: 11.1, totalDebt: 600 + 750 + 150 });
  expect(buildReport(data, 2026, 4, today).collection).toMatchObject({ percent: null, debts: [] }); // future
  expect(buildReport(data, 2025, null, today).collection.percent).toBeNull(); // before joining
});

test('nothing recorded', () => {
  expect(buildReport({}, 2026, 5, today)).toMatchObject({
    income: 0, expenses: 0, usedPercent: null, incomeLines: [], categories: [], tasks: { total: 0 }, collection: { apartments: 0, percent: null },
  });
});
