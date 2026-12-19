import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { ForbiddenPage, LoginPage } from './auth/LoginPage';
import AdminShell from './layout/AdminShell';
import DashboardPage from './pages/Dashboard/DashboardPage';
import BuildingsPage from './pages/Buildings/BuildingsPage';
import SuppliersPage from './pages/Suppliers/SuppliersPage';
import UsersPage from './pages/Users/UsersPage';
import PaymentHistoryPage from './pages/PaymentHistory/PaymentHistoryPage';
import BillingDashboardPage from './pages/Billing/BillingDashboardPage';
import PaymentFormPage from './pages/Billing/PaymentFormPage';
import SubscriptionHistoryPage from './pages/Billing/SubscriptionHistoryPage';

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
        <Route path="suppliers" element={<SuppliersPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="payment-history" element={<PaymentHistoryPage />} />
        <Route path="billing" element={<BillingDashboardPage />} />
        <Route path="payment-form" element={<PaymentFormPage />} />
        <Route path="subscriptions" element={<SubscriptionHistoryPage />} />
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
    </AuthProvider>
  );
}
