import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ClerkProvider } from '@clerk/clerk-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import {
  CLERK_PUBLISHABLE_KEY,
  getRoleHomePath,
  isChunkLoadError,
  triggerSafeChunkReload,
} from './config/api';
import { LocationProvider } from './context/LocationContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { PublicRoute } from './components/PublicRoute';
import { SessionEndedModal } from './components/SessionEndedModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPage } from './pages/auth/LoginPage';
import { AdminLoginPage } from './pages/auth/AdminLoginPage';
import { OmsLoginPage } from './pages/auth/OmsLoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { BecomeMerchantPage } from './pages/auth/BecomeMerchantPage';
import { AcceptStaffInvitePage } from './pages/auth/AcceptStaffInvitePage';
import { AccountSecurityPage } from './pages/auth/AccountSecurityPage';
import { LegalPage } from './pages/legal/LegalPage';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(() =>
    factory().catch((err) => {
      if (isChunkLoadError(err) && triggerSafeChunkReload()) {
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    })
  );
}

const ShopperWorkspace = lazyWithRetry(() =>
  import('./pages/shopper/ShopperWorkspace').then((m) => ({ default: m.ShopperWorkspace }))
);
const MerchantWorkspace = lazyWithRetry(() =>
  import('./pages/merchant/MerchantWorkspace').then((m) => ({ default: m.MerchantWorkspace }))
);
const AdminWorkspace = lazyWithRetry(() =>
  import('./pages/admin/AdminWorkspace').then((m) => ({ default: m.AdminWorkspace }))
);
const OmsWorkspace = lazyWithRetry(() =>
  import('./pages/oms/OmsWorkspace').then((m) => ({ default: m.OmsWorkspace }))
);
const FieldRunnerPage = lazyWithRetry(() =>
  import('./pages/field/FieldRunnerPage').then((m) => ({ default: m.FieldRunnerPage }))
);

// Root smart redirect based on session status and server-assigned role
const RootRedirect: React.FC = () => {
  const { user, token, isLoading } = useAuth();

  if (isLoading) {
    return null;
  }

  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={getRoleHomePath(user.role)} replace />;
};

// Use safely-resolved key from config/api.ts (skips pk_test_ in production unless allowed)
const ACTIVE_CLERK_KEY = CLERK_PUBLISHABLE_KEY;

export function App() {
  React.useEffect(() => {
    const handlePreloadError = (event: Event) => {
      event.preventDefault();
      triggerSafeChunkReload();
    };
    window.addEventListener('vite:preloadError', handlePreloadError);
    return () => window.removeEventListener('vite:preloadError', handlePreloadError);
  }, []);

  const appContent = (
    <ErrorBoundary fallbackTitle="Application Workspace Encountered an Error">
      <AuthProvider>
        <LocationProvider>
          <BrowserRouter>
            {/* Session expiry re-auth dialog */}
            <SessionEndedModal />

            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-zinc-950 text-xs font-mono text-stone-500">
                  Loading CartPilot...
                </div>
              }
            >
              <Routes>
                {/* Public Legal Pages */}
                <Route path="/privacy" element={<LegalPage doc="privacy" />} />
                <Route path="/terms" element={<LegalPage doc="terms" />} />

                {/* Public Authentication Routes (Guarded: authenticated users cannot navigate back into them) */}
                <Route
                  path="/login"
                  element={
                    <PublicRoute>
                      <LoginPage />
                    </PublicRoute>
                  }
                />
                <Route
                  path="/admin/login"
                  element={
                    <PublicRoute>
                      <AdminLoginPage />
                    </PublicRoute>
                  }
                />
                <Route
                  path="/oms/login"
                  element={
                    <PublicRoute>
                      <OmsLoginPage />
                    </PublicRoute>
                  }
                />
                <Route
                  path="/register"
                  element={
                    <PublicRoute>
                      <RegisterPage />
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
                <Route path="/become-merchant" element={<BecomeMerchantPage />} />
                <Route path="/accept-invite" element={<AcceptStaffInvitePage />} />
                <Route path="/field/run/:token" element={<FieldRunnerPage />} />

                {/* Account Security (All authenticated roles) */}
                <Route
                  path="/account-security"
                  element={
                    <ProtectedRoute>
                      <AccountSecurityPage />
                    </ProtectedRoute>
                  }
                />

                {/* Role-Specific Workspaces */}
                <Route
                  path="/shopper"
                  element={
                    <ProtectedRoute allowedRoles={['CUSTOMER']}>
                      <ShopperWorkspace />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/shopper/assistant"
                  element={
                    <ProtectedRoute allowedRoles={['CUSTOMER']}>
                      <ShopperWorkspace />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/supplier"
                  element={
                    <ProtectedRoute allowedRoles={['MERCHANT']}>
                      <MerchantWorkspace />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/supplier/*"
                  element={
                    <ProtectedRoute allowedRoles={['MERCHANT']}>
                      <MerchantWorkspace />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/merchant"
                  element={
                    <ProtectedRoute allowedRoles={['MERCHANT']}>
                      <MerchantWorkspace />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/merchant/*"
                  element={
                    <ProtectedRoute allowedRoles={['MERCHANT']}>
                      <MerchantWorkspace />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/oms"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN', 'OMS_OPERATOR']}>
                      <OmsWorkspace />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/oms/*"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN', 'OMS_OPERATOR']}>
                      <OmsWorkspace />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/orders-hub"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN', 'OMS_OPERATOR']}>
                      <OmsWorkspace />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/orders-hub/*"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN', 'OMS_OPERATOR']}>
                      <OmsWorkspace />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <AdminWorkspace />
                    </ProtectedRoute>
                  }
                />

                {/* Root & Fallback Redirection */}
                <Route path="/" element={<RootRedirect />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </LocationProvider>
      </AuthProvider>
    </ErrorBoundary>
  );

  if (ACTIVE_CLERK_KEY) {
    return <ClerkProvider publishableKey={ACTIVE_CLERK_KEY}>{appContent}</ClerkProvider>;
  }

  return appContent;
}

export default App;
