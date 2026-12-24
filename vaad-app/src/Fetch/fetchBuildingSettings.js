import { authenticatedFetchWithRefresh } from '../utils/enhancedTokenManager';
import { apiError } from '../utils/apiError';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

const readJson = async (response, fallback) => {
  if (!response.ok) throw await apiError(response, fallback);
  let data = null;
  try { data = await response.json(); } catch { /* empty body */ }
  return data;
};

// { defaultVaadMonthly, billingDay, paymentRemindersEnabled, reminderDaysAfter, lastReminderRunDate, nextReminderDate, canEdit }
export const getBillingSettings = async (buildingId) =>
  readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/BuildingSettings/${buildingId}/billing`),
    'שגיאה בטעינת הגדרות הגבייה'
  );

export const updateBillingSettings = async (buildingId, settings) =>
  readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/BuildingSettings/${buildingId}/billing`, {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
    'שגיאה בשמירת הגדרות הגבייה'
  );

// Sends payment reminders now: { apartmentsWithDebt, emailsSent, emailsFailed, apartmentsWithoutEmail }
export const sendPaymentRemindersNow = async (buildingId) =>
  readJson(
    await authenticatedFetchWithRefresh(`${API_URL}/api/BuildingSettings/${buildingId}/billing/send-reminders`, { method: 'POST' }),
    'שגיאה בשליחת התזכורות'
  );

// Default monthly fee of the building, or null (used to pre-fill new tenants). Never throws.
export const getDefaultVaadMonthly = async (buildingId) => {
  if (!buildingId) return null;
  try {
    const s = await getBillingSettings(buildingId);
    return s && s.defaultVaadMonthly > 0 ? s.defaultVaadMonthly : null;
  } catch {
    return null;
  }
};
