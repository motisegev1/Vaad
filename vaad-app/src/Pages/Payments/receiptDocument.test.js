import { receiptLines, receiptOf } from './receiptDocument';

const payment = { paymentID: 7, date: '2026-12-01T00:00:00', amount: 250, paymentMethod: 'מזומן', paymentYear: 2026, paymentMonth: 12, createdAt: '2026-12-10T10:00:00' };
const updated = (p) => receiptLines(receiptOf(p)).find((line) => line.label === 'עודכנה בתאריך')?.value;

test('a changed payment says so on its receipt, others do not', () => {
  expect(updated({ ...payment, receiptUpdatedAt: '2026-12-28T10:00:00' })).toBe('28.12.2026');
  expect(updated({ ...payment, receiptUpdatedAt: null })).toBeUndefined();
  expect(updated(payment)).toBeUndefined();
});
