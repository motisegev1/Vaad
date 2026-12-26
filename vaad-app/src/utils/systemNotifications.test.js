import { createNotificationsFromData, toBellAlerts } from './systemNotifications';

jest.mock('../Fetch/fetchTasks', () => ({}));
jest.mock('../Fetch/fetchPayment', () => ({}));
jest.mock('../Fetch/fetchUser', () => ({}));
jest.mock('../Fetch/fetchBuilding', () => ({}));

const now = new Date(2026, 11, 26, 9, 0);
const task = (tasksID, date) => ({ tasksID, date, description: 'x', status: 'פתוח' });
const debt = (apartmentNumber, months, totalDebt) => ({ apartmentNumber, users: [{ name: 'a' }], unpaidMonths: Array(months).fill('דצמ'), monthsUnpaidCount: months, totalDebt });
const bell = (tasks, debts, manual = []) => toBellAlerts(createNotificationsFromData(tasks, debts), manual, 1, now);

test('one row for the tasks, one for the debts, one for each manual notification', () => {
  const rows = bell([task(1, '2026-12-20T00:00:00'), task(2, '2026-12-26T00:00:00')], [debt('1', 2, 400), debt('2', 1, 200)],
    [{ id: 'manual-1', title: 'א', date: '26/12/2026' }, { id: 'manual-2', title: 'ב', date: '05/01/2027' }]);
  expect(rows.map((r) => r.title)).toEqual(['2 משימות פתוחות', '2 דירות עם חוב', 'א', 'ב']);
  expect(rows[0].message).toBe('משימה אחת עברה את תאריך היעד.');
  expect(rows[1].message).toContain('600');
  expect(rows[2].key).toMatch(/-due$/);
  expect(rows[3].key).not.toMatch(/-due$/);
  expect(rows[3].date).toBe('2027-01-05');
});

test('nothing to show, no rows', () => expect(bell([], [])).toEqual([]));

test('a read row becomes unread only when something changed', () => {
  const key = (tasks) => bell(tasks, [])[0].key;
  const first = [task(1, '2027-01-01')];
  expect(key(first)).toBe(key([task(1, '2027-01-01')]));
  expect(key(first)).not.toBe(key([...first, task(2, '2027-01-01')]));
  expect(key(first)).not.toBe(key([task(1, '2026-12-01')]));
});
