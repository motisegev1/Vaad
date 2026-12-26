// One HTTP client for the whole admin app.
// - Same API and same session as vaad-app: the JWT lives in storage under `token` (shared origin bildiapp.com).
// - 401 -> one refresh attempt (api/auth/refresh-token), then the request is retried once.
//   If that fails the session is cleared and an `auth:expired` event sends the user to the login screen.
// - Errors throw ApiError with the server's message (JSON `message`, or the text body) and the HTTP status.

export const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

const TOKEN_KEY = 'token';
const USER_KEY = 'user';

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

/* ---------- session (shared with vaad-app) ---------- */

export const getToken = () => sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);

export function decodeToken(token = getToken()) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(part).split('').map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`).join('')
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function isTokenExpired(token = getToken()) {
  const payload = decodeToken(token);
  return !payload || !payload.exp || payload.exp * 1000 <= Date.now();
}

// UI hint only: the API enforces the "AdminOnly" policy on every admin endpoint.
export const isAdminToken = (token = getToken()) => decodeToken(token)?.isAdmin === 'true';

// A new login. remember: false keeps the session in this tab only (gone when it closes).
export function saveSession(token, user, remember) {
  sessionStorage.setItem(TOKEN_KEY, token);
  if (remember) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  if (user) {
    const [keep, drop] = remember ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    keep.setItem(USER_KEY, JSON.stringify(user));
    drop.removeItem(USER_KEY);
  }
}

// A refreshed token goes wherever the old one is, and nowhere else.
function replaceToken(token) {
  const old = getToken();
  [sessionStorage, localStorage].forEach((s) => { if (s.getItem(TOKEN_KEY) === old) s.setItem(TOKEN_KEY, token); });
}

export function clearSession() {
  [localStorage, sessionStorage].forEach((s) => {
    s.removeItem(TOKEN_KEY);
    s.removeItem(USER_KEY);
    s.removeItem('refreshToken');
  });
}

export function getStoredUser() {
  try {
    return JSON.parse(sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

/* ---------- requests ---------- */

let refreshing = null;

async function refreshToken() {
  if (!refreshing) {
    refreshing = (async () => {
      const token = getToken();
      if (!token) throw new ApiError('No session', 401);
      const res = await fetch(`${API_URL}/api/auth/refresh-token`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      if (!res.ok) throw new ApiError('Session expired', 401);
      const data = await res.json();
      replaceToken(data.token);
      return data.token;
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}

// Keeps the session alive on the server ("הישאר מחובר" in the idle-logout warning)
export const refreshSession = () => refreshToken();

async function parseBody(res) {
  if (res.status === 204) return null;
  const type = res.headers.get('content-type') || '';
  const text = await res.text();
  if (type.includes('json')) { // also application/problem+json
    try { return text ? JSON.parse(text) : null; } catch { return null; }
  }
  return text || null;
}

const HEBREW = /[\u0590-\u05FF]/;

function errorMessage(data, status) {
  if (data && typeof data === 'object') {
    if (data.message) return data.message;
    // ASP.NET validation errors: { errors: { Field: [..] } }, or the fields at the top level
    const hebrew = Object.values(data.errors || data).flat().find((m) => typeof m === 'string' && HEBREW.test(m));
    if (hebrew) return hebrew;
    if (status === 400) return 'אחד השדות אינו תקין. יש לבדוק את הפרטים ולנסות שוב.';
  }
  if (typeof data === 'string' && data.trim() && !data.trim().startsWith('<')) return data;
  if (status === 403) return 'אין לך הרשאת מנהל מערכת לפעולה זו.';
  return `שגיאת שרת (${status})`;
}

/**
 * request('/api/Supplier', { method: 'POST', body: {...} })
 * @param {string} path  API path starting with /api/
 * @param {{method?: string, body?: any, auth?: boolean, query?: Record<string, any>}} options
 */
export async function request(path, { method = 'GET', body, auth = true, query } = {}, retried = false) {
  let url = `${API_URL}${path}`;
  if (query) {
    const qs = new URLSearchParams(
      Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])
    ).toString();
    if (qs) url += `?${qs}`;
  }

  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('השרת אינו זמין. בדוק את החיבור ונסה שוב.', 0);
  }

  if (res.status === 401 && auth && !retried) {
    try {
      await refreshToken();
    } catch {
      clearSession();
      window.dispatchEvent(new Event('auth:expired'));
      throw new ApiError('תוקף ההתחברות פג. יש להתחבר מחדש.', 401);
    }
    return request(path, { method, body, auth, query }, true);
  }

  const data = await parseBody(res);
  if (!res.ok) throw new ApiError(errorMessage(data, res.status), res.status, data);
  return data;
}
