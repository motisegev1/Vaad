// Every API call the admin app makes. Same endpoints and payloads as the old admin screen in vaad-app.
// Endpoints marked [admin] are protected on the server by the "AdminOnly" policy.
import { request, saveSession } from './http';
import { cleanSupplierData } from '../lib/validation';

/* ---------- auth ---------- */

export async function loginUser({ email, password }) {
  const data = await request('/api/auth/login', { method: 'POST', body: { email, password }, auth: false });
  saveSession(data.token, data.user);
  return data;
}

/* ---------- dashboard + building payments (system billing)  [admin] ---------- */

export const getAdminDashboard = () => request('/api/BuildingPayment/admin/dashboard');
export const getBuildingPayments = () => request('/api/BuildingPayment');
export const createBuildingPayment = (payment) => request('/api/BuildingPayment', { method: 'POST', body: payment });
export const updateBuildingPayment = (id, payment) => request(`/api/BuildingPayment/${id}`, { method: 'PUT', body: payment });
export const deleteBuildingPayment = (id) => request(`/api/BuildingPayment/${id}`, { method: 'DELETE' });

/* ---------- buildings ---------- */

export const fetchBuildings = (page = 1, pageSize = 10, search = '') =>
  request('/api/Building/admin/buildings', { query: { page, pageSize, search } });

export function updateBuilding(id, building) {
  if (!building.Address || !building.City) throw new Error('כתובת ועיר הם שדות חובה');
  if (Number.isNaN(Number(building.AddressNumber)) || building.AddressNumber <= 0) throw new Error('מספר בית חייב להיות מספר חיובי');
  if (Number.isNaN(Number(building.NumFloors)) || building.NumFloors <= 0) throw new Error('מספר קומות חייב להיות מספר חיובי');
  if (Number.isNaN(Number(building.NumApartments)) || building.NumApartments <= 0) throw new Error('מספר דירות חייב להיות מספר חיובי');
  return request(`/api/Building/admin/buildings/${id}`, { method: 'PUT', body: building });
}

/* ---------- subscriptions ---------- */

// { success, data: { subscriptionId, buildingId, status, trialStartDate, trialEndDate, lastPaymentDate, nextPaymentDue, monthlyPrice, daysRemaining, isTrialActive, isLocked } }
export const getBuildingSubscription = (buildingId) => request(`/api/Subscription/building/${buildingId}`);
export const checkBuildingAccess = (buildingId) => request(`/api/Subscription/check-access/${buildingId}`);
export const getSubscriptionPayments = (buildingId) => request(`/api/Subscription/payments/${buildingId}`);
export const getBuildingWithSubscription = (buildingId) => request(`/api/Building/with-subscription/${buildingId}`);

export function processPayment({ subscriptionId, amount, paymentMethod, nextPaymentDue }) {
  if (!subscriptionId) throw new Error('Subscription ID is required');
  if (!amount || amount <= 0) throw new Error('Valid amount is required');
  if (!paymentMethod) throw new Error('Payment method is required');
  if (!nextPaymentDue) throw new Error('Next payment due date is required');
  return request('/api/Subscription/payment', { method: 'POST', body: { subscriptionId, amount, paymentMethod, nextPaymentDue } });
}

export const sendBankTransferNotification = (t) =>
  request('/api/Payment/notify-bank-transfer', {
    method: 'POST',
    body: {
      tenantName: t.tenantName,
      tenantEmail: t.tenantEmail,
      apartmentNumber: t.apartmentNumber,
      buildingNumber: t.apartmentNumber,
      city: t.city || '',
      address: t.address || '',
      addressNumber: t.addressNumber || '',
      amount: t.amount,
      subscriptionDetails: t.subscriptionDetails || '',
    },
  });

/* ---------- suppliers  [admin: list/create/update/delete] ---------- */

export const getSuppliers = (page = 1, pageSize = 10, search = '') => request('/api/Supplier', { query: { page, pageSize, search } });
export const createSupplier = (supplier) => request('/api/Supplier', { method: 'POST', body: cleanSupplierData(supplier) });
export const updateSupplier = (id, supplier) => request(`/api/Supplier/${id}`, { method: 'PUT', body: cleanSupplierData(supplier) });
export const deleteSupplier = (id) => request(`/api/Supplier/${id}`, { method: 'DELETE' });

/* ---------- users ---------- */

// [admin] Every user in the system: { users: [{ userID, fullName, email, phone, isEmailVerified, primaryBuilding, buildings, totalBuildings, totalApartments }] }
export const getAllUsersAdmin = () => request('/api/Users/GetAllUsers');
export const getBuildingUsers = (buildingId) => request(`/api/users/GetUsers/${buildingId}`);
