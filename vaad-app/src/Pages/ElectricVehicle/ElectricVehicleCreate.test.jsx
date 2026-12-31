import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ElectricVehicleCreate from './ElectricVehicleCreate';
import { calculateCharge, latestReading, parkingNumbers } from './evCharge';
import { createConsumption, getConsumptionsByBuildingId } from '../../Fetch/fetchElectricVehicleConsumption';
import { getListUsers } from '../../Fetch/fetchUser';

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }), { virtual: true });
jest.mock('../../Fetch/fetchUser', () => ({ getListUsers: jest.fn() }));
jest.mock('../../Fetch/fetchElectricVehicleConsumption', () => ({ createConsumption: jest.fn(), getConsumptionsByBuildingId: jest.fn() }));

window.HTMLElement.prototype.scrollIntoView = jest.fn(); // jsdom has none

const users = [
  { userID: 1, fullName: 'דנה לוי', apartmentNumber: '4', phone: '0501234567', parkingNumber: '12', chargingStation: true },
  { userID: 2, fullName: 'אבי כהן', apartmentNumber: '5', phone: '', parkingNumber: '7,8', chargingStation: true },
  { userID: 3, fullName: 'גיל דיין', apartmentNumber: '6', phone: '0501111111', parkingNumber: null, chargingStation: true },
  { userID: 4, fullName: 'בלי עמדה', apartmentNumber: '7', chargingStation: false },
];
const records = [
  { id: 9, userID: 2, counter: 300, powerConsumption: 0.6, date: '2026-12-01T00:00:00' },
  { id: 8, userID: 1, counter: 1000, powerConsumption: 0.5, date: '2026-11-01T00:00:00' },
];

const field = (label) => screen.getByLabelText(label);
const type = (label, value) => fireEvent.change(field(label), { target: { value } });
const choose = (name) => {
  fireEvent.click(screen.getByRole('combobox', { name: 'בחר דייר' }));
  fireEvent.click(screen.getByRole('option', { name }));
};
const saves = () => screen.getAllByRole('button', { name: /שמור רשומה/ });
const LOCKED = ['תאריך קריאה', /מונה חודש קודם/, /מונה נוכחי/, /מחיר לקוט/, /סכום ששולם/, 'תאריך חיוב'];

const start = async () => {
  localStorage.setItem('token', 't');
  localStorage.setItem('user', JSON.stringify({ userId: 1, buildingId: 7 }));
  mockNavigate.mockReset();
  getListUsers.mockReset().mockResolvedValue(users);
  getConsumptionsByBuildingId.mockReset().mockResolvedValue(records);
  createConsumption.mockReset().mockResolvedValue({});
  render(<ElectricVehicleCreate />);
  await waitFor(() => expect(field(/מחיר לקוט/).value).toBe('0.6'));
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'בחר דייר' }).disabled).toBe(false));
};

test('everything is locked until a tenant is chosen, and again when the choice is cleared', async () => {
  await start();
  LOCKED.forEach((l) => expect(field(l).disabled).toBe(true));
  saves().forEach((b) => expect(b.disabled).toBe(true));

  choose(/דנה לוי/);
  await waitFor(() => expect(field(/מונה חודש קודם/).value).toBe('1000'));
  LOCKED.forEach((l) => expect(field(l).disabled).toBe(false));
  saves().forEach((b) => expect(b.disabled).toBe(false));
  const details = screen.getByRole('group', { name: 'פרטי הדייר' }).textContent;
  ['4', '12', '0501234567'].forEach((t) => expect(details).toContain(t));

  type(/מונה נוכחי/, '1100');
  expect(screen.getByTestId('ev-total').textContent).toBe('₪60.00');
  choose('בחר דייר...');
  LOCKED.forEach((l) => expect(field(l).disabled).toBe(true));
  expect(field(/מונה נוכחי/).value).toBe('');
  expect(screen.getByTestId('ev-total').textContent).toBe('₪0.00');
  expect(screen.queryByRole('group', { name: 'פרטי הדייר' })).toBeNull();
});

test('open balance, refund, and what is sent to the server', async () => {
  await start();
  choose(/דנה לוי/);
  await waitFor(() => expect(field(/מונה חודש קודם/).value).toBe('1000'));
  type(/מונה נוכחי/, '1100');
  type(/סכום ששולם/, '20');
  expect(screen.getByTestId('ev-balance').textContent).toBe('₪40.00');
  expect(screen.queryByText('החזר לדייר')).toBeNull();
  type(/סכום ששולם/, '75');
  expect(screen.getByTestId('ev-balance').textContent).toBe('₪15.00');
  expect(screen.getAllByText('החזר לדייר').length).toBeGreaterThan(0);

  fireEvent.click(saves()[0]);
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/app/electric-vehicle'));
  expect(createConsumption.mock.calls[0][0]).toEqual({
    Date: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), Counter: 1100, PowerConsumption: 0.6, ParkingNumber: 12, PhoneNumber: '0501234567',
    TotalPowerConsumptionPerMonth: 100, TotalMoneyNeedPay: 60, DateCharged: null, TotalMoneyPaid: 75, BuildingID: 7,
    ApartmentNumber: '4', UserID: 1, UserName: 'דנה לוי',
  });
});

test('a late answer for the previous tenant does not fill the new one', async () => {
  await start();
  let answerFirst;
  getConsumptionsByBuildingId.mockImplementationOnce(() => new Promise((r) => { answerFirst = r; }));
  choose(/דנה לוי/);
  saves().forEach((b) => expect(b.disabled).toBe(true));
  choose(/אבי כהן/);
  await waitFor(() => expect(field(/מונה חודש קודם/).value).toBe('300'));
  await act(async () => answerFirst(records));
  expect(field(/מונה חודש קודם/).value).toBe('300');
});

test('several parking numbers: one is picked; none: it is typed in', async () => {
  await start();
  choose(/אבי כהן/);
  await waitFor(() => expect(field(/מונה חודש קודם/).value).toBe('300'));
  fireEvent.click(screen.getByRole('combobox', { name: 'מספר חניה' }));
  fireEvent.click(screen.getByRole('option', { name: '8' }));
  type(/מונה נוכחי/, '310');
  fireEvent.click(saves()[0]);
  await waitFor(() => expect(createConsumption).toHaveBeenCalledWith(expect.objectContaining({ ParkingNumber: 8 })));
  await waitFor(() => expect(saves()[0].disabled).toBe(false));

  choose(/גיל דיין/);
  await waitFor(() => expect(field(/מונה חודש קודם/).value).toBe('0'));
  type(/מונה נוכחי/, '10');
  fireEvent.click(saves()[0]);
  expect(createConsumption).toHaveBeenCalledTimes(1);
  type('מספר חניה', '21');
  fireEvent.click(saves()[0]);
  await waitFor(() => expect(createConsumption).toHaveBeenLastCalledWith(expect.objectContaining({ ParkingNumber: 21, UserID: 3 })));
});

test('a failed load of the previous reading is not charged as 0', async () => {
  await start();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  getConsumptionsByBuildingId.mockRejectedValueOnce(new Error('x'));
  choose(/דנה לוי/);
  await screen.findByText(/יש להזין אותה ידנית/);
  type(/מונה נוכחי/, '1100');
  fireEvent.click(saves()[0]);
  expect((await screen.findByRole('alert')).textContent).toContain('מונה חודש קודם');
  expect(createConsumption).not.toHaveBeenCalled();
  console.error.mockRestore();
});

test('a reading lower than the previous one is refused', async () => {
  await start();
  choose(/דנה לוי/);
  await waitFor(() => expect(field(/מונה חודש קודם/).value).toBe('1000'));
  type(/מונה נוכחי/, '900');
  fireEvent.click(saves()[0]);
  expect((await screen.findByRole('alert')).textContent).toContain('נמוך');
  expect(createConsumption).not.toHaveBeenCalled();
});

test('calculation helpers', () => {
  expect(calculateCharge({ counter: '1123.4', previousCounter: '1100', powerConsumption: '0.58', totalMoneyPaid: '' })).toEqual({ consumption: 23.4, total: 13.57, balance: 13.57, lowerReading: false });
  expect(calculateCharge({ counter: '', previousCounter: '1100', powerConsumption: '0.58' })).toEqual({ consumption: 0, total: 0, balance: 0, lowerReading: false });
  expect(latestReading([{ id: 1, userID: 1, date: '2026-12-01' }, { id: 2, userID: 1, date: '2026-12-01' }], '1').id).toBe(2);
  expect(latestReading([], '1')).toBeNull();
  expect(parkingNumbers('12, 13,x,12')).toEqual(['12', '13']);
  expect(parkingNumbers(null)).toEqual([]);
});
