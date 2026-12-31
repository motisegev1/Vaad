import { authStorage } from './authStorage';
// The public external dashboard (#/external-dashboard?bid=...) has no login. Its link carries a signed token for
// one building; every request the dashboard makes sends it as the X-Dashboard-Token header, and the server accepts
// it only for that building. A logged-in staff user's JWT is sent as well, so the same fetch functions keep
// working in the staff screens.

let dashboardToken = null;

export const setDashboardToken = (token) => {
  dashboardToken = token || null;
};

export const clearDashboardToken = () => {
  dashboardToken = null;
};

export const hasDashboardToken = () => Boolean(dashboardToken);

export const dashboardReadHeaders = (extra = {}) => {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...extra,
  };
  if (dashboardToken) headers['X-Dashboard-Token'] = dashboardToken;
  const jwt = authStorage.getItem('token');
  if (jwt) headers.Authorization = `Bearer ${jwt}`;
  return headers;
};
