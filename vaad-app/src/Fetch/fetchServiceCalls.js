import { authenticatedFetchWithRefresh } from '../utils/enhancedTokenManager';
import { apiError } from '../utils/apiError';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

const readJson = async (response, fallback) => {
  if (!response.ok) {
    if (response.status === 403) throw new Error('אין לך הרשאה לקריאות השירות של הבניין הזה.');
    throw await apiError(response, fallback);
  }
  try { return await response.json(); } catch { return null; /* empty body */ }
};

export const getBuildingServiceCalls = async (buildingId, status) => {
  const q = status ? `?status=${encodeURIComponent(status)}` : '';
  return readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/ServiceCalls/building/${buildingId}${q}`),
    'שגיאה בטעינת קריאות השירות'
  );
};

export const replyToServiceCall = async (id, text, status) =>
  readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/ServiceCalls/${id}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, status: status || null }),
    }),
    'שגיאה בשליחת התגובה'
  );

export const setServiceCallStatus = async (id, status) =>
  readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/ServiceCalls/${id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),
    'שגיאה בעדכון הסטטוס'
  );

// Open + in-progress calls for the sidebar badge. Returns 0 when the user can't see them.
export const getOpenServiceCallCount = async (buildingId) => {
  try {
    const res = await authenticatedFetchWithRefresh(`${API_URL}/api/ServiceCalls/building/${buildingId}/open-count`);
    if (!res.ok) return 0;
    const data = await res.json();
    return Number(data?.count) || 0;
  } catch {
    return 0;
  }
};
