import { authenticatedFetchWithRefresh } from '../utils/enhancedTokenManager';
import { apiError } from '../utils/apiError';
import { dashboardReadHeaders } from '../utils/dashboardToken';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

const request = async (path, method = 'GET', body) => {
  const response = await authenticatedFetchWithRefresh(`${API_URL}/api/Meetings/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    if (response.status === 403) throw new Error('אין לך הרשאה לישיבות של הבניין הזה.');
    throw await apiError(response, method === 'GET' ? 'שגיאה בטעינת הישיבות' : 'הפעולה נכשלה');
  }
  return response.json();
};

// Every action answers { meeting?, mail? }: the updated meeting and how many e-mails were sent
export const meetingsApi = {
  overview: (buildingId) => request(`building/${buildingId}`),
  get: (id) => request(id),
  create: (buildingId, form) => request(`building/${buildingId}`, 'POST', form),
  update: (id, form) => request(id, 'PUT', form),
  invite: (id) => request(`${id}/invite`, 'POST'),
  remind: (id) => request(`${id}/remind`, 'POST'),
  start: (id) => request(`${id}/start`, 'POST'),
  end: (id) => request(`${id}/end`, 'POST'),
  cancel: (id) => request(`${id}/cancel`, 'POST'),
  setAttendance: (id, apartmentId, attendance) => request(`${id}/attendance`, 'PUT', { apartmentId, attendance }),
  setVoting: (id, itemId, open) => request(`${id}/agenda/${itemId}/voting`, 'PUT', { open }),
  vote: (id, agendaItemId, apartmentId, choice) => request(`${id}/votes`, 'PUT', { agendaItemId, apartmentId, choice }),
  saveSummary: (id, form) => request(`${id}/summary`, 'PUT', form),
  sendSummary: (id, form) => request(`${id}/summary/send`, 'POST', form),
  createTask: (id, task) => request(`${id}/tasks`, 'POST', task),
};

/** Last and next meeting for the public external dashboard: { last, next }, each null when there is none. */
export const getDashboardMeetings = async (buildingId) => {
  const response = await fetch(`${API_URL}/api/Meetings/building/${buildingId}/dashboard`, { headers: dashboardReadHeaders() });
  if (!response.ok) throw await apiError(response, 'שגיאה בטעינת הישיבות');
  return response.json();
};
