import { unpaidThisMonth } from './unpaidThisMonth';

const today = new Date(2026, 11, 28);
const group = (apartmentNumber, year, months) => ({ apartmentNumber, year, months, tenantName: `דייר ${apartmentNumber}`, paymentDetails: months.map(() => ({})) });
const resident = (apartmentNumber, fullName, email) => ({ apartmentNumber, fullName, email });
const apartments = (rows) => rows.map((r) => r.apartmentNumber);

test('apartments that paid nothing this year are listed next to those that missed this month', () => {
  const groups = [group('13', 2026, [1]), group('2', 2026, [11, 12]), group('10', 2025, [12])];
  const residents = [resident('13', 'א'), resident('2', 'ב'), resident('10', 'ג', 'C@x.co'), resident('1', 'ד'), resident('1', 'ה')];
  const rows = unpaidThisMonth(groups, residents, today);
  expect(apartments(rows)).toEqual(['1', '10', '13']);
  expect(rows[0]).toMatchObject({ year: 2026, tenantName: 'ד, ה', months: [], totalAmount: 0, paymentDetails: [] });
  expect(rows[1]).toMatchObject({ year: 2026, tenantEmail: 'C@x.co', tenantEmails: ['c@x.co'] });
});

test('numeric apartment numbers match text ones, and residents without an apartment are skipped', () => {
  expect(unpaidThisMonth([group(5, 2026, [12])], [resident('5', 'א'), resident('', 'ב'), resident(null, 'ג')], today)).toEqual([]);
});

test('an apartment whose resident is gone still shows by its payments', () => {
  expect(apartments(unpaidThisMonth([group('7', 2026, [3])], [], today))).toEqual(['7']);
});
