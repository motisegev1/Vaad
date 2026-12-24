import { tenantSession } from '../utils/tenantSession';
import { apiError } from '../utils/apiError';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

// Tenant login: mobile phone + national ID. The ID is verified against a hash on the server.
export const loginTenant = ({ phone, nationalId }) =>
  postTenantAuth('tenant-login', { phone, nationalId }, 'מספר הטלפון או תעודת הזהות שגויים.');

/** Sends a one-time login code (and a link that fills it in) to the tenant's e-mail. */
export const requestTenantLoginCode = (email) =>
  postTenantAuth('tenant-request-login-code', { email: email.trim() }, 'שגיאה בשליחת קוד הכניסה. אנא נסו שוב.');

/** Same answer as loginTenant. */
export const loginTenantWithCode = (email, code) =>
  postTenantAuth('tenant-login-with-code', { email: email.trim(), code: code.trim() }, 'הקוד שגוי.');

const postTenantAuth = async (path, body, fallback) => {
  let response;
  try {
    response = await fetch(`${API_URL}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('NETWORK_ERROR');
  }

  let data = {};
  try { data = await response.json(); } catch { /* empty body */ }

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error(data.message || 'יותר מדי ניסיונות התחברות. נסו שוב בעוד מספר דקות.');
    }
    throw new Error(data.message || fallback);
  }
  return data;
};

// Authenticated request for tenant-portal endpoints. Ends the session on 401.
export const tenantFetch = async (path, options = {}) => {
  const token = tenantSession.getToken();
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  } catch {
    throw new Error('NETWORK_ERROR');
  }
  if (response.status === 401) {
    tenantSession.clear();
    window.dispatchEvent(new Event('tenantSessionExpired'));
    throw new Error('UNAUTHORIZED');
  }
  return response;
};

const readJson = async (response, fallbackMessage) => {
  if (!response.ok) throw await apiError(response, fallbackMessage);
  try { return await response.json(); } catch { return null; /* empty body */ }
};

const query = (params) => {
  const q = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return q.length ? '?' + q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&') : '';
};

export const getTenantSummary = async ({ apartmentId, year } = {}) =>
  readJson(await tenantFetch(`/api/tenant/summary${query({ apartmentId, year })}`), 'שגיאה בטעינת נתוני התשלומים');

export const getTenantServiceCalls = async ({ apartmentId } = {}) =>
  readJson(await tenantFetch(`/api/tenant/service-calls${query({ apartmentId })}`), 'שגיאה בטעינת קריאות השירות');

export const createTenantServiceCall = async (call, { apartmentId } = {}) =>
  readJson(
    await tenantFetch(`/api/tenant/service-calls${query({ apartmentId })}`, { method: 'POST', body: JSON.stringify(call) }),
    'שגיאה בפתיחת הקריאה'
  );
