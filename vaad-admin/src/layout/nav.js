// Main admin navigation.
export const NAV = [
  { path: '/', label: 'דשבורד וגבייה', icon: 'dashboard' },
  { path: '/buildings', label: 'ניהול בניינים', icon: 'apartment' },
  { path: '/vendors', label: 'ניהול ספקים', icon: 'handyman' },
  { path: '/users', label: 'ניהול משתמשים', icon: 'group' },
  { path: '/issues', label: 'פניות', icon: 'support_agent' },
];

// Secondary link (sidebar footer / mobile drawer), not part of the main menu.
export const SECONDARY_NAV = [
  { path: '/audit-log', label: 'היסטוריית שינויים', icon: 'manage_history' },
  { path: '/visitors', label: 'ביקורים באתר', icon: 'travel_explore' },
];

// Title of the mobile top bar for the current path.
export function navTitle(pathname) {
  if (/^\/buildings\/[^/]+/.test(pathname)) return 'כרטיס בניין';
  const all = [...NAV, ...SECONDARY_NAV];
  const item = all.find((n) => (n.path === '/' ? pathname === '/' : pathname.startsWith(n.path)));
  return item?.label || 'ניהול מערכת';
}

// Old admin screens that now live in the building card (?tab=) or the dashboard.
// With ?building=ID they open that building's card on the matching tab; without one, the dashboard.
export const LEGACY_BILLING_ROUTES = {
  '/payment-history': { tab: 'history', fallback: '/?view=matrix' },
  '/billing': { tab: 'billing', fallback: '/' },
  '/payment-form': { tab: 'billing', fallback: '/' },
  '/subscriptions': { tab: 'history', fallback: '/' },
};

// Old vaad-app links (/#/app/admin-dashboard?tab=...) -> new paths
export const LEGACY_TAB_PATHS = {
  dashboard: '/',
  buildings: '/buildings',
  suppliers: '/vendors',
  vendors: '/vendors',
  users: '/users',
  'payment-history': '/?view=matrix',
  'billing-dashboard': '/',
  'payment-form': '/',
  'subscription-history': '/',
  'audit-log': '/audit-log',
  visitors: '/visitors',
  issues: '/issues',
};
