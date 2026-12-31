import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ForgotPassword from './ForgotPassword';
import { forgotPassword, resetPassword, verifyResetCode } from '../../Fetch/fetchUser';

const mockLocation = { state: null };
// jest of react-scripts cannot resolve this package
jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn(), useLocation: () => mockLocation }), { virtual: true });
jest.mock('../../Fetch/fetchUser', () => ({ forgotPassword: jest.fn(), verifyResetCode: jest.fn(), resetPassword: jest.fn() }));

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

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
