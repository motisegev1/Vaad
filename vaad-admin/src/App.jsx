import React from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { ForbiddenPage, LoginPage } from './auth/LoginPage';
import AdminShell from './layout/AdminShell';
import { LEGACY_BILLING_ROUTES, LEGACY_TAB_PATHS } from './layout/nav';
import { FeedbackHost } from './components/ui/feedback';
import { RequiredFieldsGuard } from './components/ui/fieldErrors';
import DashboardPage from './pages/Dashboard/DashboardPage';
import BuildingsPage from './pages/Buildings/BuildingsPage';
import BuildingCardPage from './pages/Buildings/BuildingCardPage';
import SuppliersPage from './pages/Suppliers/SuppliersPage';
import UsersPage from './pages/Users/UsersPage';
import AuditLogPage from './pages/AuditLog/AuditLogPage';
import VisitorsPage from './pages/Visitors/VisitorsPage';
import IssuesPage from './pages/Issues/IssuesPage';

// Old billing screens (/payment-history, /billing, /payment-form, /subscriptions [?building=ID]):
// with a building -> its card on the matching tab, otherwise the dashboard.
function LegacyBillingRedirect() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const route = LEGACY_BILLING_ROUTES[pathname] || { tab: 'details', fallback: '/' };
  const building = params.get('building');
  const to = building && /^\d+$/.test(building) ? `/buildings/${building}?tab=${route.tab}` : route.fallback;
  return <Navigate to={to} replace />;
}

// Old vaad-app links can arrive as /admin/?tab=users (query before the hash): turn them into the matching
// hash route once, before the router reads the URL.
(function applyLegacyTabLink() {
  const tab = new URLSearchParams(window.location.search).get('tab');
  if (!tab) return;
  const hash = window.location.hash;
  const target = !hash || hash === '#' || hash === '#/' ? LEGACY_TAB_PATHS[tab] || '/' : hash.slice(1);
  window.history.replaceState(null, '', `${window.location.pathname}#${target}`);
})();

// Served at bildiapp.com/admin (IIS child application, "homepage": "/admin").
// HashRouter: /admin/#/buildings, so IIS needs no URL rewrite rules.
function Gate() {
  const { status } = useAuth();
  if (status === 'anonymous') return <LoginPage />;
  if (status === 'forbidden') return <ForbiddenPage />;
  return (
    <Routes>
      <Route element={<AdminShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="buildings" element={<BuildingsPage />} />
        <Route path="buildings/:id" element={<BuildingCardPage />} />
        <Route path="vendors" element={<SuppliersPage />} />
        <Route path="suppliers" element={<Navigate to="/vendors" replace />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="issues" element={<IssuesPage />} />
        <Route path="audit-log" element={<AuditLogPage />} />
        <Route path="visitors" element={<VisitorsPage />} />
        {Object.keys(LEGACY_BILLING_ROUTES).map((path) => (
          <Route key={path} path={path.slice(1)} element={<LegacyBillingRedirect />} />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Gate />
      </HashRouter>
      <FeedbackHost />
      <RequiredFieldsGuard />
    </AuthProvider>
  );
}
