import { ERASER, methodBreakdown, paintMonth } from './quickPaint';

const paint = (state, month, brush) => paintMonth(state, month, brush, 'cash');
const empty = { selected: [], methods: {} };

test('a click paints the month with the active method', () => {
  const state = paint(paint(empty, '03', 'check'), '01', 'cash');
  expect(state).toEqual({ selected: ['01', '03'], methods: { '01': 'cash', '03': 'check' } });
});

test('another method repaints the month, the same one clears it', () => {
  const painted = paint(empty, '03', 'check');
  const repainted = paint(painted, '03', 'bank_transfer');
  expect(repainted).toEqual({ selected: ['03'], methods: { '03': 'bank_transfer' } });
  expect(paint(repainted, '03', 'bank_transfer')).toEqual(empty);
});

test('the eraser clears a month and never selects one', () => {
  expect(paint(paint(empty, '03', 'check'), '03', ERASER)).toEqual(empty);
  expect(paint(empty, '05', ERASER)).toEqual(empty);
});

test('a preselected month without a method of its own counts as the default method', () => {
  expect(paint({ selected: ['12'], methods: {} }, '12', 'cash')).toEqual(empty);
  expect(paint({ selected: ['12'], methods: {} }, '12', 'check').methods).toEqual({ '12': 'check' });
});

test('breakdown: only methods in use, with their amounts', () => {
  const methods = [{ id: 'cash', name: 'מזומן' }, { id: 'check', name: "צ'ק" }, { id: 'credit', name: 'אשראי' }];
  expect(methodBreakdown(['check', 'cash', 'check'], 99.9, methods)).toEqual([
    { id: 'cash', name: 'מזומן', count: 1, total: 99.9 },
    { id: 'check', name: "צ'ק", count: 2, total: 199.8 },
  ]);
});
