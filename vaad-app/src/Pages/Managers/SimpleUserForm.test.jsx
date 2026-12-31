import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SimpleUserForm from './SimpleUserForm';
import { addUserManager } from '../../Fetch/fetchUser';
import { toast } from '../../components/ui/feedback';
import { apiError, VIEW_ONLY_MESSAGE } from '../../utils/apiError';

jest.mock('../../Fetch/fetchUser', () => ({ addUserManager: jest.fn() }));
jest.mock('../../components/ui/feedback', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const fillAndSubmit = async (choose, answers) => {
  localStorage.setItem('token', 't');
  localStorage.setItem('user', JSON.stringify({ buildingId: 7 }));
  addUserManager.mockReset();
  toast.success.mockClear();
  addUserManager.mockResolvedValue({ message: 'ok', ...answers?.result });
  if (answers) addUserManager.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'person_exists', body: { matchedBy: 'phone', message: 'מספר הטלפון כבר שייך ליוסי', existingName: 'יוסי' } }));
  const onSave = jest.fn();
  render(<SimpleUserForm onSave={onSave} onCancel={() => {}} />);
  await new Promise((r) => setTimeout(r, 150)); // the form clears the e-mail field once after opening
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type(/שם מלא/, 'דנה לוי');
  type(/דואר אלקטרוני/, 'dana@example.com');
  type(/טלפון/, '0501234567');
  if (choose) fireEvent.click(screen.getByRole('radio', { name: choose }));
  fireEvent.click(screen.getByRole('button', { name: /הוסף משתמש/ }));
  if (answers) {
    const answer = await screen.findByRole('button', { name: answers.click });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(answer);
  }
  await waitFor(() => expect(onSave).toHaveBeenCalled());
  return addUserManager.mock.calls.at(-1)[0];
};

test('two permissions; full access unless view-only is chosen', async () => {
  expect(await fillAndSubmit()).toMatchObject({ BuildingId: 7, IsManager: 'כן', ViewOnly: false });
  expect(screen.getAllByRole('radio')).toHaveLength(2);
});

test('view-only is sent to the server', async () => {
  expect(await fillAndSubmit(/צפייה בלבד/)).toMatchObject({ IsManager: 'כן', ViewOnly: true });
});

test('a refused change of a view-only user is explained', async () => {
  const refused = () => ({ status: 403, text: async () => JSON.stringify({ message: 'אין לך הרשאה לבניין זה' }) });
  expect((await apiError(refused())).message).toBe('אין לך הרשאה לבניין זה');
  document.documentElement.setAttribute('data-view-only', '');
  expect((await apiError(refused())).message).toBe(VIEW_ONLY_MESSAGE);
  document.documentElement.removeAttribute('data-view-only');
});

test('a phone of someone else: asks before giving access', async () => {
  const kept = { isExistingUser: true, email: 'yossi@example.com', keptDetails: ['שם (יוסי)'] };
  expect(await fillAndSubmit(null, { click: /זה אותו אדם, תן גישה ליוסי/, result: kept })).toMatchObject({ ExistingPerson: 'same' });
  expect(toast.success.mock.calls[0][1]).toMatch(/שם \(יוסי\).*yossi@example\.com והסיסמה הקיימת/);
});

test('a phone of someone else: another person who shares it', async () => {
  expect(await fillAndSubmit(null, { click: /דנה לוי הוא אדם אחר/ })).toMatchObject({ ExistingPerson: 'new' });
  expect(toast.success.mock.calls[0][1]).toMatch(/^כדי להיכנס, המשתמש יגדיר סיסמה/);
});
