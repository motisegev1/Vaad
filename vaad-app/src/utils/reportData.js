/*
 * Numbers for the building's financial report, for one month or a whole year.
 * Income and expenses belong to the month of their own date. The server dates a payment within the month it is for.
 * Collection and debts read that month from the payment itself, and from its date when it has none.
 */

const ONE_TIME = 'חד פעמי';
const NO_CATEGORY = 'ללא קטגוריה';

// The API sends camelCase; some older answers use PascalCase
const field = (item, name) => item[name] ?? item[name[0].toUpperCase() + name.slice(1)];
const text = (item, name) => String(field(item, name) ?? '').trim();
const amountOf = (item) => Number(field(item, 'amount')) || 0;
const sum = (items) => items.reduce((total, item) => total + amountOf(item), 0);
const share = (part, all) => (all > 0 ? Math.round((part / all) * 100) : 0);
const byApartment = (a, b) => a.apartment.localeCompare(b.apartment, 'he', { numeric: true });

/** month: 1-12, or null for the whole year */
export const inPeriod = (items, year, month = null) => (items || []).filter((item) => {
  const date = new Date(field(item, 'date') ?? NaN);
  return date.getFullYear() === year && (month === null || date.getMonth() + 1 === month);
});

const groupBy = (items, keyOf) => {
  const groups = new Map();
  items.forEach((item) => {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) || []), item]);
  });
  return [...groups.values()];
};

const totalsOf = (payments, expenses) => {
  const income = sum(payments);
  const spent = sum(expenses);
  return { income, expenses: spent, balance: income - spent };
};

const latestDate = (items) => items.map((i) => field(i, 'date')).sort((a, b) => new Date(b) - new Date(a))[0];

/** One line per payment type and apartment */
const incomeLines = (payments) => groupBy(payments, (p) => `${text(p, 'paymentType')}|${text(p, 'apartmentNumber')}`)
  .map((group) => ({
    type: text(group[0], 'paymentType') || 'תשלום',
    apartment: text(group[0], 'apartmentNumber'),
    name: text(group[0], 'tenantName'),
    count: group.length,
    date: latestDate(group),
    total: sum(group),
  }))
  .sort((a, b) => byApartment(a, b) || b.total - a.total);

/** One line per category and description, largest first */
const expenseLines = (expenses) => groupBy(expenses, (e) => `${text(e, 'category')}|${text(e, 'description')}`)
  .map((group) => ({
    category: text(group[0], 'category') || NO_CATEGORY,
    description: text(group[0], 'description'),
    supplier: text(group[0], 'paidTo') || text(group[0], 'vendor'),
    count: group.length,
    date: latestDate(group),
    total: sum(group),
  }))
  .sort((a, b) => b.total - a.total);

const categoriesOf = (expenses) => groupBy(expenses, (e) => text(e, 'category') || NO_CATEGORY)
  .map((group) => ({ name: text(group[0], 'category') || NO_CATEGORY, total: sum(group), percent: share(sum(group), sum(expenses)) }))
  .sort((a, b) => b.total - a.total);

/** Months of the period that are already due: from the month the building joined up to the current month */
const dueMonths = (createDate, year, month, today) => {
  const index = (date) => date.getFullYear() * 12 + date.getMonth();
  const created = new Date(createDate || NaN);
  const start = !Number.isNaN(created.getTime()) && created <= today ? index(created) : today.getFullYear() * 12;
  return (month === null ? Array.from({ length: 12 }, (_, i) => i + 1) : [month])
    .filter((m) => year * 12 + m - 1 >= start && year * 12 + m - 1 <= index(today));
};

/*
 * Who paid the monthly fee in the period. As on the dashboard: only apartments with residents are counted, a recorded
 * payment settles its month, and one-time payments don't count.
 */
const collectionOf = ({ payments, users, fees, createDate }, year, month, today) => {
  const months = dueMonths(createDate, year, month, today);
  const paid = new Set();
  (payments || []).filter((p) => !text(p, 'paymentType').includes(ONE_TIME)).forEach((p) => {
    const date = new Date(field(p, 'date') ?? NaN);
    const forMonth = Number(field(p, 'paymentMonth')) || date.getMonth() + 1;
    const forYear = Number(field(p, 'paymentYear')) || date.getFullYear();
    paid.add(`${text(p, 'apartmentNumber')}|${forYear}-${forMonth}`);
  });

  const apartments = groupBy((users || []).filter((u) => text(u, 'apartmentNumber')), (u) => text(u, 'apartmentNumber'));
  const rows = apartments.map((residents) => {
    const apartment = text(residents[0], 'apartmentNumber');
    const openMonths = months.filter((m) => !paid.has(`${apartment}|${year}-${m}`));
    const fee = Number(fees?.[apartment]) || residents.map((r) => Number(field(r, 'vaadMonthly')) || 0).find((v) => v > 0) || 0;
    return { apartment, names: residents.map((r) => text(r, 'fullName')).filter(Boolean), openMonths, fee, debt: openMonths.length * fee };
  });
  const debts = rows.filter((r) => r.openMonths.length > 0).sort(byApartment);
  const due = apartments.length * months.length;
  const open = debts.reduce((total, r) => total + r.openMonths.length, 0);

  return {
    apartments: apartments.length,
    settled: apartments.length - debts.length,
    percent: due > 0 ? Math.round(((due - open) / due) * 1000) / 10 : null, // null: nothing is due in this period
    debts,
    totalDebt: debts.reduce((total, r) => total + r.debt, 0),
  };
};

const statusCount = (tasks, status) => tasks.filter((t) => text(t, 'status') === status).length;

/** month: 1-12, or null for the whole year */
export const buildReport = (data, year, month = null, today = new Date()) => {
  const { payments, expenses, tasks } = data;
  const periodPayments = inPeriod(payments, year, month);
  const periodExpenses = inPeriod(expenses, year, month);
  const periodTasks = inPeriod(tasks, year, month);
  const totals = totalsOf(periodPayments, periodExpenses);
  const ofType = (type) => sum(periodExpenses.filter((e) => text(e, 'expenseType') === type));
  const [prevYear, prevMonth] = month === null ? [year - 1, null] : month === 1 ? [year - 1, 12] : [year, month - 1];
  const completed = statusCount(periodTasks, 'הושלם');
  const inProgress = statusCount(periodTasks, 'בטיפול');

  return {
    year,
    month,
    ...totals,
    usedPercent: totals.income > 0 ? Math.round((totals.expenses / totals.income) * 100) : null,
    previous: totalsOf(inPeriod(payments, prevYear, prevMonth), inPeriod(expenses, prevYear, prevMonth)),
    months: Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      ...totalsOf(inPeriod(payments, year, i + 1), inPeriod(expenses, year, i + 1)),
    })),
    incomeLines: incomeLines(periodPayments),
    expenseLines: expenseLines(periodExpenses),
    categories: categoriesOf(periodExpenses),
    fixed: ofType('קבועה'),
    variable: ofType('משתנה'),
    collection: collectionOf(data, year, month, today),
    tasks: { total: periodTasks.length, completed, inProgress, pending: periodTasks.length - completed - inProgress },
  };
};
