// Tenant (דייר) session. Kept apart from the vaad session (enhancedTokenManager) on purpose:
// a tenant token is only valid for tenant endpoints, so it must never be picked up by vaad screens.
const TOKEN_KEY = 'tenantToken';
const USER_KEY = 'tenantUser';
const PHONE_KEY = 'tenantPhone'; // "remember me": fills the phone at the next login on this device
const RETURN_KEY = 'tenantReturn'; // a portal link that was opened before signing in

const stores = () => [window.localStorage, window.sessionStorage];

const decodeExp = (token) => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
};

export const tenantSession = {
  save(token, user, rememberMe = false) {
    this.clear();
    const store = rememberMe ? window.localStorage : window.sessionStorage;
    store.setItem(TOKEN_KEY, token);
    store.setItem(USER_KEY, JSON.stringify(user || {}));
  },

  getToken() {
    for (const s of stores()) {
      const t = s.getItem(TOKEN_KEY);
      if (t) return t;
    }
    return null;
  },

  getUser() {
    for (const s of stores()) {
      const raw = s.getItem(USER_KEY);
      if (raw) {
        try { return JSON.parse(raw); } catch { return null; }
      }
    }
    return null;
  },

  rememberPhone(phone, rememberMe) {
    if (rememberMe && phone) window.localStorage.setItem(PHONE_KEY, phone);
    else window.localStorage.removeItem(PHONE_KEY);
  },
  getRememberedPhone() {
    return window.localStorage.getItem(PHONE_KEY) || '';
  },

  setReturnPath(path) {
    window.sessionStorage.setItem(RETURN_KEY, path);
  },
  hasReturnPath() {
    return !!window.sessionStorage.getItem(RETURN_KEY);
  },
  takeReturnPath() {
    const path = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    return path;
  },

  isActive() {
    const token = this.getToken();
    if (!token) return false;
    const exp = decodeExp(token);
    if (exp && exp <= Date.now()) {
      this.clear();
      return false;
    }
    return true;
  },

  clear() {
    for (const s of stores()) {
      s.removeItem(TOKEN_KEY);
      s.removeItem(USER_KEY);
    }
  },
};
