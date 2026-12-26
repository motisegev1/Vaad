import { tenantSession } from '../utils/tenantSession';
import { apiError } from '../utils/apiError';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

// Tenant login: mobile phone + national ID. The ID is verified against a hash on the server.
export const loginTenant = ({ phone, nationalId }) =>
  postTenantAuth('tenant-login', { phone, nationalId }, 'מספר הטלפון או תעודת הזהות שגויים.');

/** Second login step: the code from the e-mail, with the challenge loginTenant answered. */
export const loginTenantWithCode = (challenge, code) =>
  postTenantAuth('tenant-login-with-code', { challenge, code }, 'הקוד שגוי.');

export const resendTenantLoginCode = (challenge) =>
  postTenantAuth('tenant-resend-login-code', { challenge }, 'שגיאה בשליחת קוד הכניסה. אנא נסו שוב.');

/** No e-mail on the account (loginTenant answered requiresEmail): sends a code to this one, saved once the code is entered. */
export const addTenantEmail = (challenge, email) =>
  postTenantAuth('tenant-add-email', { challenge, email }, 'שגיאה בשליחת קוד האימות. אנא נסו שוב.');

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
    const error = new Error(data.message ||
      (response.status === 429 ? 'יותר מדי ניסיונות התחברות. נסו שוב בעוד מספר דקות.' : fallback));
    error.restart = !!data.restart; // back to the first login step
    throw error;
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

// Meetings: every call answers with the full, updated state of the screen
const meetings = async (path, apartmentId, method, body) =>
  readJson(
    await tenantFetch(`/api/tenant/meetings${path}${query({ apartmentId })}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) }),
    method === 'GET' ? 'שגיאה בטעינת האסיפות' : 'הפעולה נכשלה'
  );

export const tenantMeetingsApi = {
  get: (apartmentId) => meetings('', apartmentId, 'GET'),
  rsvp: (apartmentId, id, rsvp) => meetings(`/${id}/rsvp`, apartmentId, 'PUT', { rsvp }),
  // voteFor: the tenant's own apartment, or one whose proxy they hold
  vote: (apartmentId, id, agendaItemId, voteFor, choice) =>
    meetings(`/${id}/votes`, apartmentId, 'PUT', { agendaItemId, apartmentId: voteFor, choice }),
  signProxy: (apartmentId, id, holderUserId, consent) => meetings(`/${id}/proxy`, apartmentId, 'POST', { holderUserId, consent }),
  revokeProxy: (apartmentId, id) => meetings(`/${id}/proxy`, apartmentId, 'DELETE'),
};
