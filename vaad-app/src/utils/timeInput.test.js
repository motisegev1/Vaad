import { applyTimeEdit, isTime, pastedTime, timeProblem } from './timeInput';

const type = (keys, start = '') => [...keys].reduce((v, k) => applyTimeEdit(v, v + k, v.length + 1, false).value, start);

test('digits become HH:MM, the colon is added after the second one', () => {
  expect(type('19')).toBe('19:');
  expect(type('1930')).toBe('19:30');
  expect(type('19:30')).toBe('19:30');
});

test('every impossible digit and any other character is blocked', () => {
  '3456789'.split('').forEach((d) => expect(type(d)).toBe(''));
  '456789'.split('').forEach((d) => expect(type(`2${d}`)).toBe('2'));
  '6789'.split('').forEach((d) => expect(type(`19${d}`)).toBe('19:'));
  expect(type('1a9 x3-0')).toBe('19:30');
  expect(type('19305')).toBe('19:30');
});

test('whatever is typed, four digits are always a real time', () => {
  for (let i = 0; i < 10000; i += 1) {
    const value = type(String(i).padStart(4, '0'));
    if (value.length === 5) expect(isTime(value)).toBe(true);
  }
});

test('the whole field can be deleted with backspace', () => {
  const steps = [];
  let value = '19:30';
  while (value) { value = applyTimeEdit(value, value.slice(0, -1), value.length - 1, true).value; steps.push(value); }
  expect(steps).toEqual(['19:3', '19', '1', '']);
});

test('editing in the middle keeps the caret, a blocked digit changes nothing', () => {
  expect(applyTimeEdit('19:30', '18:30', 2, false)).toEqual({ value: '18:30', caret: 3 });
  expect(applyTimeEdit('19:30', '29:30', 1, false).value).toBe('19:30');
  expect(applyTimeEdit('19:30', '9:30', 0, true)).toEqual({ value: '', caret: 0 });
});

test('paste', () => {
  expect(['1930', '19:30', ' 19:30:00', '9:30', 'abc'].map(pastedTime)).toEqual(['1930', '1930', '1930', '0930', '']);
});

test('timeProblem', () => {
  expect(timeProblem('19:30')).toBe('');
  expect(timeProblem('19:3')).toMatch('לא הושלמה');
  expect(timeProblem('')).toBe('יש להזין שעה.');
});

test('isTime', () => {
  expect(['00:00', '23:59'].every(isTime)).toBe(true);
  expect(['', '1', '19:', '19:3', '24:00', '19:60', '7:30', '19:30 '].some(isTime)).toBe(false);
});
