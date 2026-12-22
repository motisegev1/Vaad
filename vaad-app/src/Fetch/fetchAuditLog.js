import { authenticatedFetchWithRefresh } from '../utils/enhancedTokenManager';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

const readJson = async (response, fallback) => {
  let data = null;
  try { data = await response.json(); } catch { /* empty body */ }
  if (!response.ok) {
    if (response.status === 403) throw new Error((data && data.message) || 'אין לך הרשאה לפעולה זו.');
    throw new Error((data && data.message) || fallback);
  }
  return data;
};

const toQuery = (params) => {
  const q = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') q.set(key, value);
  });
  const s = q.toString();
  return s ? `?${s}` : '';
};

// Change history of one building: { total, page, pageSize, items: [...] }
export const getBuildingAuditLog = async (buildingId, params) =>
  readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/AuditLog/building/${buildingId}${toQuery(params)}`),
    'שגיאה בטעינת היסטוריית השינויים'
  );

// Restores a deleted record (and everything deleted with it in the same operation)
export const restoreAuditEntry = async (auditLogId) =>
  readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/AuditLog/${auditLogId}/restore`, { method: 'POST' }),
    'שגיאה בשחזור הרשומה'
  );
