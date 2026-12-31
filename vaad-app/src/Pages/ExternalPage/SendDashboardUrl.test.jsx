import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SendDashboardUrlDialog, { getBuildingDataExternal } from './SendDashboardUrl';
import { confirmAction } from '../../components/ui/feedback';
import { setDashboardToken, clearDashboardToken } from '../../utils/dashboardToken';

jest.mock('../../components/ui/feedback', () => ({ confirmAction: jest.fn() }));

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

beforeEach(() => {
  Element.prototype.scrollIntoView = jest.fn(); // not in jsdom
  global.fetch = jest.fn();
  confirmAction.mockReset();
});
afterEach(clearDashboardToken);

test('the link token is sent in a header and never in the URL', async () => {
  setDashboardToken('d2.secret');
  global.fetch.mockResolvedValue(reply(200, { success: true }));
  await getBuildingDataExternal();
  const [url, options] = global.fetch.mock.calls[0];
  expect(url).not.toContain('secret');
  expect(options.headers['X-Dashboard-Token']).toBe('d2.secret');
});

test('a refused link gives the server message and status', async () => {
  global.fetch.mockResolvedValue(reply(400, { success: false, message: 'הקישור אינו תקין או שפג תוקפו' }));
  await expect(getBuildingDataExternal()).rejects.toMatchObject({ status: 400, message: 'הקישור אינו תקין או שפג תוקפו' });
});

test('links are revoked only after confirmation, and no debug info is shown', async () => {
  render(<SendDashboardUrlDialog buildingId={7} buildingAddress="הרצל 1" onClose={() => {}} />);
  expect(screen.queryByText(/Debug/)).toBeNull();
  const button = screen.getByRole('button', { name: 'ביטול כל הקישורים שנשלחו' });

  confirmAction.mockResolvedValueOnce(false);
  fireEvent.click(button);
  await waitFor(() => expect(confirmAction).toHaveBeenCalledTimes(1));
  expect(global.fetch).not.toHaveBeenCalled();

  confirmAction.mockResolvedValueOnce(true);
  global.fetch.mockResolvedValue(reply(200, { success: true }));
  fireEvent.click(button);
  await screen.findByText(/כל הקישורים הקודמים בוטלו/);
  expect(global.fetch.mock.calls[0][0]).toMatch(/revoke-links\/7$/);
});

const openDialog = () => render(<SendDashboardUrlDialog buildingId={7} buildingAddress="הרצל 1, חיפה" onClose={() => {}} />);
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'שלח קישור לוח בקרה' }));
const type = (value) => fireEvent.change(screen.getByLabelText(/כתובת אימייל/), { target: { value } });

test('after sending, the dialog shows the address the link was sent to', async () => {
  global.fetch.mockResolvedValue(reply(200, { success: true }));
  openDialog();
  type(' lobby@example.com ');
  submit();
  expect(await screen.findByText('lobby@example.com')).toBeInTheDocument();
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toMatchObject({ buildingId: 7, email: 'lobby@example.com', expirationHours: 720 });
});

test('a missing or wrong e-mail is not sent', () => {
  openDialog();
  submit();
  expect(screen.getByRole('alert')).toHaveTextContent('שדה חובה');
  type('abc');
  submit();
  expect(screen.getByRole('alert')).toHaveTextContent('אינה תקינה');
  expect(global.fetch).not.toHaveBeenCalled();
});

test('the chosen period is sent, and every option has a time limit', async () => {
  global.fetch.mockResolvedValue(reply(200, { success: true }));
  openDialog();
  type('a@b.co');
  fireEvent.click(screen.getByRole('combobox'));
  expect(await screen.findAllByRole('option')).toHaveLength(5);
  expect(screen.queryByRole('option', { name: /ללא הגבלה|ללא הגבלת/ })).toBeNull();
  fireEvent.click(screen.getByRole('option', { name: 'שנה' }));
  submit();
  await screen.findByText('a@b.co');
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toMatchObject({ expirationHours: 8760 });
});
