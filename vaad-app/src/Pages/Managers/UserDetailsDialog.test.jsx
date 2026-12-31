import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import UserDetailsDialog from './UserDetailsDialog';
import { updateUserManager } from '../../Fetch/fetchUser';
import { confirmAction, toast } from '../../components/ui/feedback';

jest.mock('../../Fetch/fetchUser', () => ({ updateUserManager: jest.fn() }));
jest.mock('../../components/ui/feedback', () => ({ toast: { success: jest.fn(), error: jest.fn() }, confirmAction: jest.fn() }));

window.HTMLElement.prototype.scrollIntoView = jest.fn(); // jsdom has none

const user = { UserID: 5, FullName: 'דנה לוי', Email: 'dana@example.com', Phone: '0501234567', IsManager: 'כן', ViewOnly: false };
const open = (userId = 1, more = {}) => {
  localStorage.setItem('token', 't');
  localStorage.setItem('user', JSON.stringify({ userId, buildingId: 7, selectedBuildingInfo: { address: 'הדוגמה', addressNumber: '38', city: 'תל אביב' } }));
  [updateUserManager, confirmAction, toast.success].forEach((m) => m.mockReset());
  updateUserManager.mockImplementation(async (d) => ({ fullName: d.FullName, email: d.Email, phone: d.Phone, viewOnly: d.ViewOnly }));
  const onSaved = jest.fn();
  render(<UserDetailsDialog user={{ ...user, ...more }} onClose={() => {}} onSaved={onSaved} onRemove={() => {}} />);
  return onSaved;
};
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

test('details: the full address and the permission, nothing about an apartment', () => {
  open();
  expect(screen.getByText('הדוגמה 38, תל אביב')).toBeTruthy();
  expect(screen.getByText('עריכה ומחיקה')).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/דירה|קומה|סכום חודשי|מזהה/);
});

test('change of permission is saved without touching the address', async () => {
  const onSaved = open();
  click('שינוי הרשאה');
  fireEvent.click(screen.getByRole('radio', { name: /צפייה בלבד/ }));
  click(/שמירת שינויים/);
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ UserID: 5, ViewOnly: true })));
  expect(updateUserManager.mock.calls[0][0]).toEqual({ UserID: 5, BuildingId: 7, FullName: 'דנה לוי', Email: 'dana@example.com', Phone: '0501234567', ViewOnly: true });
  expect(confirmAction).not.toHaveBeenCalled();
  expect(toast.success).toHaveBeenCalled();
});

test('required fields, and the address asks first', async () => {
  open();
  click('עריכה');
  fireEvent.change(screen.getByLabelText(/שם מלא/), { target: { value: ' ' } });
  click(/שמירת שינויים/);
  expect(screen.getByText(/יש למלא שם מלא/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/שם מלא/), { target: { value: 'דנה כהן' } });
  fireEvent.change(screen.getByLabelText(/מספר/), { target: { value: '40' } });
  confirmAction.mockResolvedValueOnce(false);
  click(/שמירת שינויים/);
  await waitFor(() => expect(confirmAction).toHaveBeenCalledTimes(1));
  expect(updateUserManager).not.toHaveBeenCalled();
  confirmAction.mockResolvedValueOnce(true);
  click(/שמירת שינויים/);
  await waitFor(() => expect(updateUserManager).toHaveBeenCalledWith(expect.objectContaining({ FullName: 'דנה כהן', Address: 'הדוגמה', AddressNumber: '40', City: 'תל אביב' })));
  await screen.findByText('הדוגמה 40, תל אביב');
});

test('a resident loses only the permission, not the apartment', () => {
  open(1, { ApartmentNumber: '13' });
  expect(screen.getByRole('button', { name: /הסרת ההרשאה/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /הסרה מהבניין/ })).toBeNull();
});

test('own permission cannot be changed or removed', () => {
  open(5);
  expect(screen.queryByRole('button', { name: /הסרה מהבניין/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'שינוי הרשאה' })).toBeNull();
  click('עריכה');
  expect(screen.getByText('אי אפשר לשנות את ההרשאה של עצמך')).toBeTruthy();
});
