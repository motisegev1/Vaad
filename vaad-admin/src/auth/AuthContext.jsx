import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { clearSession, decodeToken, getStoredUser, getToken, isAdminToken, isTokenExpired } from '../api/http';
import { loginUser } from '../api';

// Session state for the admin app. The session is shared with vaad-app (same origin, same `token` key).
// status: 'anonymous' (no valid token) | 'forbidden' (logged in, not an admin) | 'admin'
const AuthContext = createContext(null);

function readSession() {
  const token = getToken();
  if (!token || isTokenExpired(token)) return { status: 'anonymous', user: null };
  const claims = decodeToken(token) || {};
  const stored = getStoredUser() || {};
  const user = {
    email: stored.email || claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'] || claims.email || '',
    fullName: stored.fullName || claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] || claims.name || '',
  };
  return { status: isAdminToken(token) ? 'admin' : 'forbidden', user };
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession);

  const refresh = useCallback(() => setSession(readSession()), []);

  useEffect(() => {
    const onExpired = () => setSession({ status: 'anonymous', user: null });
    // Login / logout in the client app (another tab, same origin) is reflected here too.
    const onStorage = (e) => { if (e.key === null || e.key === 'token') refresh(); };
    window.addEventListener('auth:expired', onExpired);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('auth:expired', onExpired);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

  const login = useCallback(async (email, password) => {
    await loginUser({ email, password });
    const next = readSession();
    setSession(next);
    return next;
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setSession({ status: 'anonymous', user: null });
  }, []);

  const value = useMemo(() => ({ ...session, login, logout }), [session, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
