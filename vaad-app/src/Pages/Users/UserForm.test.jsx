import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import UserForm from './UserForm';
import { committeeOf } from './committee';
import { updateUserBuildingRole } from '../../Fetch/fetchUser';
import { confirmAction } from '../../components/ui/feedback';

jest.mock('../../Fetch/fetchUser', () => ({ createUserWithBuilding: jest.fn(), updateUserBuildingRole: jest.fn(), getCurrentProfile: jest.fn(), getUserBuildings: jest.fn() }));
jest.mock('../../Fetch/fetchapartment', () => ({ getListApartmensByBuildingId: jest.fn(async () => []) }));
jest.mock('../../Fetch/fetchBuildingSettings', () => ({ getDefaultVaadMonthly: jest.fn(async () => 0) }));
jest.mock('../../components/ui/feedback', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() }, confirmAction: jest.fn() }));

const VIEWER = /חבר ועד \(צפייה בלבד\)/;
const MANAGER = /חבר ועד \(מנהל\)/;
const box = (name) => screen.getByRole('checkbox', { name });
const resident = { UserID: 5, FullName: 'דנה לוי', Email: 'dana@example.com', Phone: '0501234567', ApartmentID: 3, ApartmentNumber: '3', BuildingId: 7, IsTenant: 'כן', IsManager: 'לא', IsVaad: 'לא' };

const open = (roles) => {
  localStorage.setItem('user', JSON.stringify({ buildingId: 7 }));
  updateUserBuildingRole.mockReset().mockResolvedValue({ success: true });
  confirmAction.mockReset().mockResolvedValue(true);
  render(<UserForm user={{ ...resident, ...roles }} onSave={() => {}} onCancel={() => {}} />);
};
const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: /עדכן דייר/ }));
  await waitFor(() => expect(updateUserBuildingRole).toHaveBeenCalled());
  return updateUserBuildingRole.mock.calls[0][0];
};

test('a resident becomes a view-only vaad member', async () => {
  open();
  expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  fireEvent.click(box(VIEWER));
  await waitFor(() => expect(box(VIEWER).checked).toBe(true));
  expect(confirmAction).toHaveBeenCalledTimes(1);
  expect(await save()).toMatchObject({ IsVaad: 'כן', IsManager: 'לא', IsTenant: 'כן', ViewOnly: true });
});

test('the two levels replace each other; more access is confirmed first', async () => {
  open({ IsVaad: 'כן', ViewOnly: true });
  confirmAction.mockResolvedValueOnce(false);
  fireEvent.click(box(MANAGER));
  await waitFor(() => expect(confirmAction).toHaveBeenCalledTimes(1));
  expect(box(VIEWER).checked).toBe(true);
  fireEvent.click(box(MANAGER));
  await waitFor(() => expect(box(MANAGER).checked).toBe(true));
  expect(box(VIEWER).checked).toBe(false);
  expect(await save()).toMatchObject({ IsVaad: 'כן', IsManager: 'כן', ViewOnly: false });
});

test('clearing the level leaves a plain resident', async () => {
  open({ IsManager: 'כן', IsVaad: 'כן' });
  fireEvent.click(box(MANAGER));
  await waitFor(() => expect(box(MANAGER).checked).toBe(false));
  expect(await save()).toMatchObject({ IsVaad: 'לא', IsManager: 'לא', IsTenant: 'כן', ViewOnly: false });
});

test('older records keep the access they have', () => {
  expect(committeeOf({ IsVaad: 'כן', IsManager: 'לא' }).level).toBe('manager');
  expect(committeeOf({ IsVaad: 'לא', IsManager: 'כן', ViewOnly: true }).level).toBe('viewer');
  expect(committeeOf({ IsVaad: false, IsManager: false })).toBeUndefined();
});
