import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ForgotPassword from './ForgotPassword';
import { forgotPassword, resetPassword, verifyResetCode } from '../../Fetch/fetchUser';

const mockLocation = { state: null, search: '' };
const mockNavigate = jest.fn();
// jest of react-scripts cannot resolve this package
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate, useLocation: () => mockLocation }), { virtual: true });
jest.mock('../../Fetch/fetchUser', () => ({ forgotPassword: jest.fn(), verifyResetCode: jest.fn(), resetPassword: jest.fn() }));

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => { mockLocation.search = ''; });

test('one code: e-mail, code, new password', async () => {
  [forgotPassword, verifyResetCode, resetPassword].forEach((m) => m.mockReset().mockResolvedValue({}));
  render(<ForgotPassword />);
  type('דואר אלקטרוני', 'dana@example.com');
  click(/שלח קוד לאיפוס סיסמה/);
  await screen.findByLabelText('קוד אימות');
  type('קוד אימות', '123456');
  click(/אמת קוד/);
  await screen.findByLabelText('סיסמה חדשה');
  type('סיסמה חדשה', 'secret1');
  type('אימות סיסמה', 'secret1');
  click(/שנה סיסמה/);
  await waitFor(() => expect(resetPassword).toHaveBeenCalledWith('dana@example.com', '123456', 'secret1'));
  expect(forgotPassword).toHaveBeenCalledTimes(1);
});

test('the button in the e-mail goes straight to the new password', async () => {
  [forgotPassword, verifyResetCode, resetPassword].forEach((m) => m.mockReset().mockResolvedValue({}));
  mockLocation.search = '?email=dana%2Bx%40example.com&code=123456';
  render(<ForgotPassword />);
  await screen.findByLabelText('סיסמה חדשה');
  expect(verifyResetCode).toHaveBeenCalledWith('dana+x@example.com', '123456');
  expect(mockNavigate).toHaveBeenCalledWith('/forgot-password', { replace: true }); // the code leaves the address
  type('סיסמה חדשה', 'secret1');
  type('אימות סיסמה', 'secret1');
  click(/שנה סיסמה/);
  await waitFor(() => expect(resetPassword).toHaveBeenCalledWith('dana+x@example.com', '123456', 'secret1'));
  expect(forgotPassword).not.toHaveBeenCalled();
});

test('an expired code from the e-mail: explained, and a new one can be sent', async () => {
  [forgotPassword, resetPassword].forEach((m) => m.mockReset().mockResolvedValue({}));
  verifyResetCode.mockReset().mockRejectedValue(new Error('קוד האיפוס פג תוקף'));
  mockLocation.search = '?email=dana@example.com&code=123456';
  render(<ForgotPassword />);
  expect(await screen.findByText('קוד האיפוס פג תוקף')).toBeInTheDocument();
  click(/שלח קוד חדש/);
  await waitFor(() => expect(forgotPassword).toHaveBeenCalledWith('dana@example.com'));
});
