import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SendDashboardUrlComponent, { getBuildingDataExternal } from './SendDashboardUrl';
import { confirmAction } from '../../components/ui/feedback';
import { setDashboardToken, clearDashboardToken } from '../../utils/dashboardToken';

jest.mock('../../components/ui/feedback', () => ({ confirmAction: jest.fn() }));

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

beforeEach(() => {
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
  render(<SendDashboardUrlComponent buildingId={7} buildingAddress="הרצל 1" />);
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
