// Every API call the admin app makes. Same endpoints and payloads as the old admin screen in vaad-app.
// Endpoints marked [admin] are protected on the server by the "AdminOnly" policy.
import { API_URL, getToken, request, saveSession } from './http';
import { cleanSupplierData } from '../lib/validation';

/* ---------- auth ---------- */

// First step: the password. Answers { challenge, message, resendSeconds }: the login goes on with the e-mailed code.
export const loginUser = ({ email, password }) =>
  request('/api/auth/login', { method: 'POST', body: { email, password, adminApp: true }, auth: false });

// Second step, on every login. The e-mail's link opens #/login?code=.. here (LoginPage).
export async function loginWithCode({ challenge, code, remember }) {
  const data = await request('/api/auth/login-with-code', { method: 'POST', body: { challenge, code }, auth: false });
  saveSession(data.token, data.user, remember);
  return data;
}

export const resendLoginCode = (challenge) =>
  request('/api/auth/resend-login-code', { method: 'POST', body: { challenge, adminApp: true }, auth: false });

/* ---------- dashboard + building payments (system billing)  [admin] ---------- */

export const createBuildingPayment = (payment) => request('/api/BuildingPayment', { method: 'POST', body: payment });
export const updateBuildingPayment = (id, payment) => request(`/api/BuildingPayment/${id}`, { method: 'PUT', body: payment });
export const deleteBuildingPayment = (id) => request(`/api/BuildingPayment/${id}`, { method: 'DELETE' });

/* ---------- buildings ---------- */

export const fetchBuildings = (page = 1, pageSize = 10, search = '') =>
  request('/api/Building/admin/buildings', { query: { page, pageSize, search } });

export function updateBuilding(id, building) {
  if (!building.Address || !building.City) throw new Error('כתובת ועיר הם שדות חובה');
  // Same rules as BuildingDetailsForm. The house number is text ("12א").
  const houseNumber = String(building.AddressNumber ?? '').trim();
  if (!houseNumber) throw new Error('מספר בית הוא שדה חובה');
  if (houseNumber.length > 10) throw new Error('מספר בית: עד 10 תווים');
  if (!Number.isInteger(building.NumFloors) || building.NumFloors < 0 || building.NumFloors > 200) throw new Error('מספר קומות חייב להיות מספר שלם בין 0 ל-200');
  if (!Number.isInteger(building.NumApartments) || building.NumApartments < 1 || building.NumApartments > 1000) throw new Error('מספר דירות חייב להיות מספר שלם בין 1 ל-1000');
  return request(`/api/Building/admin/buildings/${id}`, { method: 'PUT', body: building });
}

/* ---------- billing (subscriptions)  [admin] ---------- */

/*
 * The single data source of the billing screens. Per building: details (incl. bank fields), subscription and the
 * state computed on the server (BillingStatusCalculator): billing.{ currentStatus, isLocked, paidThrough,
 * paidThisMonth, lastPaymentDate, months[12], monthAmounts[12] }. With buildingId: one building, plus its
 * subscription payments (`payments`) and manual month payments (`manualPayments`).
 */
export const getBillingOverview = ({ year, buildingId } = {}) =>
  request('/api/BuildingPayment/admin/billing-overview', { query: { year, building: buildingId } });

// Admin-recorded subscription payment: subscription becomes Active with NextPaymentDue = paidThrough (lifts a block).
// paymentMethod: BankTransfer | Cash | Check (no credit card); paidThrough: 'yyyy-mm-dd'.
export const recordAdminSubscriptionPayment = ({ buildingId, amount, paymentMethod, paidThrough }) =>
  request('/api/Subscription/admin/payment', { method: 'POST', body: { buildingId, amount, paymentMethod, paidThrough } });

// Month grid of the subscription for one year: { year, years, plan, months: [{month, status, selectable}], pending: [{month,
// amount, createdAt, reporterName, reporterEmail, reference}], pendingTotal, isLocked, currentStatus }.
// status: paid | pending (transfer reported by the vaad) | unpaid | upcoming | trial | none.
export const getAdminSubscriptionMonths = (buildingId, year) =>
  request(`/api/Subscription/admin/building/${buildingId}/months`, { query: { year } });

// Confirms months as paid (writes the month payments, brings the subscription up to date and lifts a block).
// months: ['2026-12', ...]; omit for every pending month. Returns { approved, isLocked, subscriptionStatus, nextPaymentDue }.
export const approveSubscriptionMonths = (buildingId, months) =>
  request(`/api/Subscription/admin/building/${buildingId}/approve-months`, { method: 'POST', body: months?.length ? { months } : {} });

// Manual unblock: Active; NextPaymentDue = today + 30 days when it is missing or past.
export const unblockBuilding = (buildingId) => request(`/api/Subscription/${buildingId}/unblock`, { method: 'POST' });

/* ---------- suppliers  [admin: list/create/update/delete] ---------- */

export const getSuppliers = (page = 1, pageSize = 10, search = '') => request('/api/Supplier', { query: { page, pageSize, search } });
export const createSupplier = (supplier) => request('/api/Supplier', { method: 'POST', body: cleanSupplierData(supplier) });
export const updateSupplier = (id, supplier) => request(`/api/Supplier/${id}`, { method: 'PUT', body: cleanSupplierData(supplier) });
export const deleteSupplier = (id) => request(`/api/Supplier/${id}`, { method: 'DELETE' });

/* ---------- users ---------- */

// [admin] Every user in the system: { users: [{ userID, fullName, email, phone, isEmailVerified, primaryBuilding, buildings, totalBuildings, totalApartments }] }
export const getAllUsersAdmin = () => request('/api/Users/GetAllUsers');

/* ---------- change history (AuditLogs) ---------- */

// { total, page, pageSize, items }; query: page, pageSize, action, entityType, search, buildingId
export const getAdminAuditLog = (query) => request('/api/AuditLog/admin', { query });

/* ---------- site visits (SiteAnalytics, anonymous) ---------- */
export const getSiteAnalyticsSummary = (days) => request('/api/SiteAnalytics/summary', { query: { days } });
export const getSiteVisitors = (query) => request('/api/SiteAnalytics/visitors', { query });
export const getSiteVisitor = (visitorId) => request(`/api/SiteAnalytics/visitors/${encodeURIComponent(visitorId)}`);
// Restores a deleted record together with everything deleted in the same operation
export const restoreAuditEntry = (auditLogId) => request(`/api/AuditLog/${auditLogId}/restore`, { method: 'POST' });
export const getBuildingUsers = (buildingId) => request(`/api/users/GetUsers/${buildingId}`);

/* ---------- help requests ("פניות")  [admin] ---------- */

// Every request, newest first: [{ id, fullName, email, phone, subject, text, createdAt, updatedAt, status (1 open | 2 in
// progress | 3 resolved | 4 closed), category, categoryName, urgency, urgencyName, buildingId, buildingName, source
// (app | public), hasAttachment, attachmentName }]
export const getAdminIssues = () => request('/api/Issue/admin/list');

export const updateIssueStatus = (id, status) =>
  request(`/api/Issue/issues/${id}/status`, { method: 'PUT', body: { status } });

// The attachment as a blob URL (the endpoint needs the token, so no plain link)
export async function openIssueAttachment(id) {
  const res = await fetch(`${API_URL}/api/Issue/issues/${id}/attachment`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error(res.status === 404 ? 'הקובץ לא נמצא' : `שגיאת שרת (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
