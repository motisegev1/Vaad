// Building insurance policy (ביטוח מבנה וצד ג׳) + the building's active alerts (bell / dashboard banner).
//   GET/PUT/DELETE api/BuildingInsurance/building/{buildingId}
//   GET            api/Alerts/building/{buildingId}
import { authenticatedFetchWithRefresh } from '../utils/enhancedTokenManager';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

const readJson = async (response, fallback) => {
  let data = null;
  try { data = await response.json(); } catch { /* empty body */ }
  if (!response.ok) {
    const error = new Error((data && data.message) || fallback);
    error.status = response.status;
    throw error;
  }
  return data;
};

/** Fired after the policy changes, so the bell and the dashboard banner refresh right away. */
export const ALERTS_CHANGED_EVENT = 'buildingAlertsChanged';
export const notifyAlertsChanged = () => window.dispatchEvent(new Event(ALERTS_CHANGED_EVENT));

/** The building's policy with status / statusLabel / daysLeft, or null when none was saved yet. */
export const getBuildingInsurance = async (buildingId) => {
  const res = await readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/BuildingInsurance/building/${buildingId}`),
    'שגיאה בטעינת פוליסת הביטוח'
  );
  return res?.data || null;
};

/** Create or update the policy. Returns the saved policy (with its new status). */
export const saveBuildingInsurance = async (buildingId, policy) => {
  const res = await readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/BuildingInsurance/building/${buildingId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(policy),
    }),
    'שגיאה בשמירת פוליסת הביטוח'
  );
  notifyAlertsChanged();
  return res?.data || null;
};

/** Soft delete (restorable from the change history). */
export const deleteBuildingInsurance = async (buildingId) => {
  await readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/BuildingInsurance/building/${buildingId}`, { method: 'DELETE' }),
    'שגיאה במחיקת פוליסת הביטוח'
  );
  notifyAlertsChanged();
};

/** Active alerts of the building. [] when the user may not see them (tenants) or the request fails. */
export const getBuildingAlerts = async (buildingId) => {
  try {
    const res = await authenticatedFetchWithRefresh(`${API_URL}/api/Alerts/building/${buildingId}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.data) ? data.data : [];
  } catch {
    return [];
  }
};
