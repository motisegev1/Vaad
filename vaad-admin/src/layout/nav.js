// Admin sections: one route each (they were ?tab= values in the old screen).
export const NAV = [
  { path: '/', label: 'דשבורד כללי', icon: 'dashboard' },
  { path: '/buildings', label: 'ניהול בניינים', icon: 'apartment' },
  { path: '/suppliers', label: 'ניהול ספקים', icon: 'handyman' },
  { path: '/users', label: 'ניהול משתמשים', icon: 'group' },
  { path: '/payment-history', label: 'היסטוריית תשלומים', icon: 'history' },
  { path: '/billing', label: 'לוח בקרה חיוב', icon: 'credit_card' },
  { path: '/payment-form', label: 'טופס תשלום', icon: 'receipt_long' },
  { path: '/subscriptions', label: 'היסטוריית מנויים', icon: 'description' },
];

// Old vaad-app links (/#/app/admin-dashboard?tab=...) -> new paths
export const LEGACY_TAB_PATHS = {
  dashboard: '/',
  buildings: '/buildings',
  suppliers: '/suppliers',
  users: '/users',
  'payment-history': '/payment-history',
  'billing-dashboard': '/billing',
  'payment-form': '/payment-form',
  'subscription-history': '/subscriptions',
};
