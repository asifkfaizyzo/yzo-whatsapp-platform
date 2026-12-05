// admin-web/src/App.jsx (do not remove this comment)
import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAdminAuthStore } from './store/useAdminAuthStore';
import { useMenuStore } from './store/useMenuStore';
import { ToastProvider } from './context/ToastContext';

// Layout
import { AppLayout } from './components/layout/AppLayout';

// Auth Pages
import LoginPage from './pages/auth/LoginPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';

// Domain Pages
import DashboardPage from './pages/dashboard/DashboardPage';
import TenantsPage from './pages/Tenants/TenantsPage';
import SubscriptionPlansPage from './pages/SubscriptionPlans/SubscriptionPlansPage';
import RevenuePage from './pages/Revenue/RevenuePage';
import TicketsPage from './pages/Tickets/TicketsPage';
import EnquiriesPage from './pages/Enquiries/EnquiriesPage';
import EnquiryDetailPage from './pages/Enquiries/EnquiryDetailPage';
import EnterpriseLeadsPage from './pages/Enquiries/EnterpriseLeadsPage';
import EnterpriseLeadDetailPage from './pages/Enquiries/EnterpriseLeadDetailPage';
import ReportsPage from './pages/Reports/ReportsPage';
import AuditLogsPage from './pages/AuditLogs/AuditLogsPage';
import SettingsPage from './pages/Settings/SettingsPage';
import NotificationsPage from './pages/Notifications/NotificationsPage';

// Protected Route Guard (Super Admin Only)
const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, isLoading } = useAdminAuthStore();

  if (isLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F4F7FB]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#125FE2] border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-medium text-slate-500">Authenticating SudoReply Admin...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
};

// Guest/Public Route Guard (Redirects to Dashboard if already logged in)
const PublicRoute = ({ children }) => {
  const { isAuthenticated, isLoading } = useAdminAuthStore();

  if (isLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F4F7FB]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#125FE2] border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-medium text-slate-500">Loading SudoReply Admin...</span>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

// Automatic Breadcrumb & Active Menu Synchronization
const BreadcrumbSync = () => {
  const location = useLocation();
  const { setBreadcrumbs, setActiveMenu } = useMenuStore();

  useEffect(() => {
    const pathname = location.pathname;

    // 1. Dashboard
    if (pathname === '/dashboard') {
      setActiveMenu('dashboard');
      setBreadcrumbs([{ label: 'Dashboard', path: '/dashboard' }]);
    }
    // 2. Tenants
    else if (pathname === '/tenants') {
      setActiveMenu('tenants');
      setBreadcrumbs([{ label: 'Tenants', path: '/tenants' }]);
    }
    // 3. Subscription Plans
    else if (pathname === '/subscription-plans') {
      setActiveMenu('subscription-plans');
      setBreadcrumbs([{ label: 'Subscription Plans', path: '/subscription-plans' }]);
    }
    // 4. Revenue Analytics
    else if (pathname === '/revenue') {
      setActiveMenu('revenue');
      setBreadcrumbs([{ label: 'Revenue & Billing', path: '/revenue' }]);
    }
    // 5. Support Tickets
    else if (pathname === '/tickets') {
      setActiveMenu('tickets');
      setBreadcrumbs([{ label: 'Support Tickets', path: '/tickets' }]);
    }
    // 6. Contact Enquiries & Enterprise Leads
    else if (pathname === '/enquiries') {
      setActiveMenu('enquiries');
      setBreadcrumbs([{ label: 'Contact Enquiries', path: '/enquiries' }]);
    } else if (pathname.startsWith('/enquiries/')) {
      setActiveMenu('enquiries');
      setBreadcrumbs([
        { label: 'Contact Enquiries', path: '/enquiries' },
        { label: 'Enquiry Details', path: pathname },
      ]);
    } else if (pathname === '/enterprise-leads') {
      setActiveMenu('enquiries');
      setBreadcrumbs([
        { label: 'Contact Enquiries', path: '/enquiries' },
        { label: 'Enterprise Leads', path: '/enterprise-leads' },
      ]);
    } else if (pathname.startsWith('/enterprise-leads/')) {
      setActiveMenu('enquiries');
      setBreadcrumbs([
        { label: 'Enterprise Leads', path: '/enterprise-leads' },
        { label: 'Lead Details', path: pathname },
      ]);
    }
    // 7. Reports
    else if (pathname === '/reports') {
      setActiveMenu('reports');
      setBreadcrumbs([{ label: 'Platform Reports', path: '/reports' }]);
    }
    // 8. Audit Logs
    else if (pathname === '/audit-logs') {
      setActiveMenu('audit-logs');
      setBreadcrumbs([{ label: 'Security & Audit Logs', path: '/audit-logs' }]);
    }
    // 9. Settings
    else if (pathname === '/settings') {
      setActiveMenu('settings');
      setBreadcrumbs([{ label: 'System Settings', path: '/settings' }]);
    }
    // 10. Notifications
    else if (pathname === '/notifications') {
      setActiveMenu('notifications');
      setBreadcrumbs([{ label: 'System Notifications', path: '/notifications' }]);
    }
  }, [location.pathname, setBreadcrumbs, setActiveMenu]);

  return null;
};

export default function App() {
  const checkAuth = useAdminAuthStore((state) => state.checkAuth);

  // Validate or restore authentication session on initial mount
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return (
    <ToastProvider>
      <BreadcrumbSync />
      <Routes>
        {/* ================================================================= */}
        {/* Public Authentication Routes                                      */}
        {/* ================================================================= */}
        <Route
          path="/login"
          element={
            <PublicRoute>
              <LoginPage />
            </PublicRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <PublicRoute>
              <ForgotPasswordPage />
            </PublicRoute>
          }
        />
        <Route
          path="/reset-password"
          element={
            <PublicRoute>
              <ResetPasswordPage />
            </PublicRoute>
          }
        />

        {/* Root Redirect to Dashboard */}
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        {/* ================================================================= */}
        {/* Protected Super Admin Workspace                                   */}
        {/* ================================================================= */}
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          {/* Main Dashboard */}
          <Route path="/dashboard" element={<DashboardPage />} />

          {/* Tenants Management */}
          <Route path="/tenants" element={<TenantsPage />} />

          {/* Subscription & Pricing Plans */}
          <Route path="/subscription-plans" element={<SubscriptionPlansPage />} />

          {/* Revenue Analytics & Invoicing */}
          <Route path="/revenue" element={<RevenuePage />} />

          {/* Support Tickets */}
          <Route path="/tickets" element={<TicketsPage />} />

          {/* Contact Enquiries & Enterprise Leads */}
          <Route path="/enquiries" element={<EnquiriesPage />} />
          <Route path="/enquiries/:id" element={<EnquiryDetailPage />} />
          <Route path="/enterprise-leads" element={<EnterpriseLeadsPage />} />
          <Route path="/enterprise-leads/:id" element={<EnterpriseLeadDetailPage />} />

          {/* Platform Reports */}
          <Route path="/reports" element={<ReportsPage />} />

          {/* Audit Logs */}
          <Route path="/audit-logs" element={<AuditLogsPage />} />

          {/* System Settings */}
          <Route path="/settings" element={<SettingsPage />} />

          {/* System Notifications */}
          <Route path="/notifications" element={<NotificationsPage />} />
        </Route>

        {/* ================================================================= */}
        {/* Fallback 404 Route                                                */}
        {/* ================================================================= */}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </ToastProvider>
  );
}