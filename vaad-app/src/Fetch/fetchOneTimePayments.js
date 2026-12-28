import { authenticatedFetchWithRefresh } from '../utils/enhancedTokenManager';
import { apiError } from '../utils/apiError';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

const request = async (path, method = 'GET', body) => {
  const response = await authenticatedFetchWithRefresh(`${API_URL}/api/OneTimeCollections${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw await apiError(response, method === 'GET' ? 'שגיאה בטעינת התשלומים החד־פעמיים' : 'הפעולה נכשלה. אנא נסה שוב.');
  return response.json();
};

// A payment of a charge is recorded with addPaymentVaad (fetchPayment.jsx) + OneTimeChargeId
export const oneTimeApi = {
  /** { collections, rows, apartments } */
  list: async (buildingId) => (await request(`/building/${buildingId}`)).data,
  create: (collection) => request('', 'POST', collection),
  update: (id, collection) => request(`/${id}`, 'PUT', collection),
  remove: (id) => request(`/${id}`, 'DELETE'),
};
