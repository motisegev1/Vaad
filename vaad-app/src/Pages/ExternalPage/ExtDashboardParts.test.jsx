import { render, screen as page, act } from '@testing-library/react';
import { DebtorsPages, MessagesRotator, TasksPages, splitDecisions, taskTitle } from './ExtDashboardParts';

const debtors = (n) => Array.from({ length: n }, (_, i) => ({ id: `a-${i + 1}`, apartmentNumber: i + 1, monthsUnpaidCount: 2 }));
const shown = () => page.queryAllByText(/^דירה /).map((e) => Number(e.textContent.replace('דירה ', '')));
const wait = (ms) => act(() => { jest.advanceTimersByTime(ms); });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('debtors: 6 per page, the page changes every 8 seconds and starts over', () => {
  render(<DebtorsPages debtors={debtors(14)} rows={3} />);
  expect(shown()).toEqual([1, 2, 3, 4, 5, 6]);
  expect(page.getByText('עמוד 1 מתוך 3')).toBeInTheDocument();
  wait(7900);
  expect(shown()).toEqual([1, 2, 3, 4, 5, 6]);
  wait(100);
  expect(shown()).toEqual([7, 8, 9, 10, 11, 12]);
  wait(8000);
  expect(shown()).toEqual([13, 14]);
  wait(8000);
  expect(shown()).toEqual([1, 2, 3, 4, 5, 6]);
});

test('debtors: a single page has no page number and does not change', () => {
  render(<DebtorsPages debtors={debtors(6)} rows={3} />);
  wait(20000);
  expect(shown()).toHaveLength(6);
  expect(page.queryByText(/עמוד/)).toBeNull();
});

test('debtors: when a refresh leaves fewer pages, a full page is still shown', () => {
  const { rerender } = render(<DebtorsPages debtors={debtors(14)} rows={3} />);
  wait(16000);
  rerender(<DebtorsPages debtors={debtors(4)} rows={3} />);
  expect(shown()).toEqual([1, 2, 3, 4]);
});

test('messages change after 10 seconds', () => {
  const messages = [{ id: 1, title: 'ראשונה', body: 'א' }, { id: 2, title: 'שנייה', body: 'ב' }];
  render(<MessagesRotator messages={messages} screen={{ tv: false, u: 1 }} formatDate={() => ''} renderHeader={(t) => t} />);
  expect(page.getByText('ראשונה')).toBeInTheDocument();
  wait(10000);
  expect(page.getByText('שנייה')).toBeInTheDocument();
  wait(10000);
  expect(page.getByText('ראשונה')).toBeInTheDocument();
});

test('a task title is short, whole words and never ends with dots', () => {
  expect(taskTitle('תיקון תאורה בחניון')).toBe('תיקון תאורה בחניון');
  expect(taskTitle('גיזום גינה\n\n[עדכון חיצוני - 01/12/2026]: בוצע חלקית')).toBe('גיזום גינה');
  expect(taskTitle('החלפת משאבת מים, כולל בדיקת לחץ בכל הקומות ותיאום מול הטכנאי של החברה')).toBe('החלפת משאבת מים');
  const long = 'בדיקה של כל מערכות הבניין לקראת החורף כולל גג מרזבים צנרת חשמל ומעליות בכל הכניסות';
  const title = taskTitle(long);
  expect(title.length).toBeLessThanOrEqual(60);
  expect(long.startsWith(`${title} `)).toBe(true);
  expect(taskTitle('')).toBe('משימה');
});

test('tasks: two at a time with their status, changing every 8 seconds', () => {
  const tasks = [['א', 'פתוח'], ['ב', 'בטיפול'], ['ג', 'פתוח']].map(([description, status], tasksID) => ({ tasksID, description, status }));
  render(<TasksPages tasks={tasks} />);
  expect(page.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['אפתוח', 'בבטיפול']);
  wait(8000);
  expect(page.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['גפתוח']);
});

test('every line of the decision text is a decision', () => {
  expect(splitDecisions('1. החלפת חברת ניקיון\n\n- צביעת חדר המדרגות\r\n2026 תקציב חדש')).toEqual(['החלפת חברת ניקיון', 'צביעת חדר המדרגות', '2026 תקציב חדש']);
  expect(splitDecisions(null)).toEqual([]);
});
