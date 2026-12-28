import { balanceOf, excelRows, inScope, isOverdue, matchesStatus, matchesText, receiptGroups, sortRows, statusOf, summaryOf, collectionTotals } from './oneTimeData';
import { debtorsMessage } from './debtorsList';

const payment = (fields) => ({ paymentID: 1, amount: 100, paymentMethod: 'מזומן', paymentYear: 2026, date: '2026-12-17T00:00:00', ...fields });
const row = (fields) => ({
  key: 'c1', chargeId: 1, collectionId: 5, purpose: 'זיפות גג', dueDate: '2026-12-20T00:00:00', apartmentId: 1, apartmentNumber: '1', tenantName: 'דנה', phone: '050',
  amount: 500, paid: 0, payments: [], ...fields,
});
const unpaid = row({});
const partial = row({ key: 'c2', chargeId: 2, apartmentId: 2, apartmentNumber: '2', paid: 100.1, payments: [payment({ amount: 100.1 })] });
const paid = row({ key: 'c3', chargeId: 3, apartmentId: 3, apartmentNumber: '10', paid: 500, payments: [payment({ paymentMethod: "צ'ק", checkStatus: 'pending', amount: 500 })] });
const legacy = row({ key: 'p9', chargeId: null, collectionId: null, purpose: '', dueDate: null, apartmentId: 1, amount: 300, paid: 300, payments: [payment({ amount: 300 })] });

test('the status and the balance come from what was paid', () => {
  expect([unpaid, partial, paid, legacy].map(statusOf)).toEqual(['unpaid', 'partial', 'paid', 'paid']);
  expect(balanceOf(partial)).toBe(399.9);
  expect(statusOf(row({ amount: 0.3, paid: 0.1 + 0.2 }))).toBe('paid');
  expect(balanceOf(row({ paid: 600 }))).toBe(0);
});

test('the summary counts apartments and leaves payments without a target out of the percentage', () => {
  expect(summaryOf([unpaid, partial, paid, legacy])).toEqual({
    target: 1500, collected: 600.1, percent: 40, apartments: 3, paidApartments: 1, owingApartments: 2, balance: 899.9, untargeted: 300, untargetedApartments: 1,
  });
  // The same apartment owes in another collection: it did not pay everything
  expect(summaryOf([paid, row({ chargeId: 8, collectionId: 6, apartmentId: 3 })])).toMatchObject({ apartments: 1, paidApartments: 0, owingApartments: 1 });
  expect(summaryOf([row({ amount: 1000, paid: 999 })]).percent).toBe(99);
  expect(summaryOf([])).toMatchObject({ percent: 0, apartments: 0, balance: 0 });
});

test('one collection, or the payments without one', () => {
  const lobby = row({ key: 'c7', chargeId: 7, collectionId: 6, amount: 0.1 });
  const all = [unpaid, partial, paid, lobby, legacy];
  const keys = (scope) => all.filter((r) => inScope(r, scope)).map((r) => r.key);
  expect(keys('all')).toHaveLength(5);
  expect(keys(5)).toEqual(['c1', 'c2', 'c3']);
  expect(keys('none')).toEqual(['p9']);
  expect([...collectionTotals(all)]).toEqual([[5, { target: 1500, apartments: 3 }], [6, { target: 0.1, apartments: 1 }]]);
});

test('filters', () => {
  const all = [unpaid, partial, paid, legacy];
  const keys = (rows) => rows.map((r) => r.key);
  expect(keys(all.filter((r) => matchesStatus(r, 'unpaid')))).toEqual(['c1', 'c2']);
  expect(keys(all.filter((r) => matchesStatus(r, 'pendingChecks')))).toEqual(['c3']);
  expect(keys(all.filter((r) => matchesText(r, 'זיפות')))).toEqual(['c1', 'c2', 'c3']);
  expect(keys(all.filter((r) => matchesText(r, 'דירה 10')))).toEqual(['c3']);
  expect(keys(sortRows([legacy, paid, partial, unpaid]))).toEqual(['c1', 'c2', 'c3', 'p9']);
});

test('late only after the due day, and only with a balance', () => {
  expect(isOverdue(unpaid, '2026-12-20')).toBe(false);
  expect(isOverdue(unpaid, '2026-12-21')).toBe(true);
  expect(isOverdue(paid, '2026-12-21')).toBe(false);
  expect(isOverdue(legacy, '2026-12-21')).toBe(false);
});

test('receipts are grouped by year, the latest first', () => {
  const groups = receiptGroups({ ...paid, payments: [payment({ paymentYear: 2026 }), payment({ paymentID: 2, paymentYear: 2027 })] });
  expect(groups.map((g) => [g.year, g.paymentDetails.length])).toEqual([[2027, 1], [2026, 1]]);
});

test('Excel and the WhatsApp list', () => {
  expect(excelRows([partial])[0]).toMatchObject({ 'סכום': 500, 'שולם': 100.1, 'יתרה': 399.9, 'סטטוס': 'חלקי', 'תאריך יעד': '20/12/2026' });
  const text = debtorsMessage([unpaid, partial], { title: 'זיפות גג', address: '', withPhones: true });
  expect(text).toContain('דירה 2');
  expect(text).toContain('₪899.9');
  expect(text).toContain('📞 050');
  expect(debtorsMessage([unpaid], { title: '', address: '', withPhones: false })).not.toContain('050');
});
