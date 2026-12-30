import { filterByColumns, chipOptions } from './TableColumnSearch';
import { cleanLabel, requiredText } from './fieldErrors';

const rows = [
  { name: 'דנה לוי', phone: '050-1234567', apt: '1', status: 'שולם' },
  { name: 'משה כהן', phone: '052-7654321', apt: '12', status: 'ממתין' },
  { name: 'נועה לוי', phone: '054-1112222', apt: '2', status: 'ממתין' },
];
const columns = [
  { key: 'name', label: 'שם', value: (r) => r.name },
  { key: 'phone', label: 'טלפון', value: (r) => r.phone },
  { key: 'apt', label: 'דירה', value: (r) => r.apt, exact: true },
  { key: 'status', label: 'סטטוס', value: (r) => r.status, type: 'chips' },
];

test('chip options are the distinct values of the column', () => {
  expect(chipOptions(columns[3], rows).map((o) => o.value)).toEqual(['ממתין', 'שולם']);
  expect(chipOptions(columns[0], rows)).toBeNull();
});

const names = (free, fields) => filterByColumns(rows, columns, free, fields).map((r) => r.name);

test('free text looks in all columns together', () => {
  expect(names('לוי ממתין', {})).toEqual(['נועה לוי']);
  expect(names('', {})).toHaveLength(3);
});

test('column fields are combined with AND, chips of one column with OR', () => {
  expect(names('', { name: 'לוי', status: ['ממתין'] })).toEqual(['נועה לוי']);
  expect(names('', { status: ['ממתין', 'שולם'] })).toHaveLength(3);
  expect(names('משה', { name: 'לוי' })).toEqual([]);
});

test('an apartment number is matched exactly', () => {
  expect(names('', { apt: '1' })).toEqual(['דנה לוי']);
});

test('required messages are built from the label', () => {
  expect(cleanLabel('סכום (₪) *')).toBe('סכום');
  expect(requiredText('date', '')).toBe('שדה חובה — יש לבחור תאריך');
  expect(requiredText('value', 'סכום (₪) *')).toBe('שדה חובה — יש להזין סכום');
  expect(requiredText('select', 'בחר דייר')).toBe('שדה חובה — יש לבחור דייר');
});
