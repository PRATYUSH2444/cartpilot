import React, { Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { isChunkLoadError, triggerSafeChunkReload } from './config/api';
import { LocationProvider } from './context/LocationContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { PublicRoute } from './components/PublicRoute';
import { SessionEndedModal } from './components/SessionEndedModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPage } from './pages/auth/LoginPage';
import { AdminLoginPage } from './pages/auth/AdminLoginPage';
import { OmsLoginPage } from './pages/auth/OmsLoginPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { BecomeMerchantPage } from './pages/auth/BecomeMerchantPage';
import { AcceptStaffInvitePage } from './pages/auth/AcceptStaffInvitePage';
import { AccountSecurityPage } from './pages/auth/AccountSecurityPage';
import { NotFoundPage } from './pages/legal/NotFoundPage';
import { SmartCartCircularLoader, SmartCartSplash } from './components/loading';
import { hasCompletedStartupSplash } from './components/loading/splashState';
import { SplashScreen } from './components/shopper/SplashScreen';

function lazyWithRetry<T extends React.ComponentType<object>>(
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
const DesignSystemPage = lazyWithRetry(() =>
  import('./pages/design/DesignSystemPage').then((m) => ({ default: m.DesignSystemPage }))
);

const ShopAliasRedirect: React.FC = () => {
  const location = useLocation();
  return <Navigate to={`/shopper${location.search}`} replace />;
};

const PortalSeoNoIndexGuard: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    document.documentElement.removeAttribute('data-landing-final');
    const isNoIndex =
      pathname.startsWith('/login') ||
      pathname.startsWith('/register') ||
      pathname.startsWith('/forgot-password') ||
      pathname.startsWith('/reset-password') ||
      pathname.startsWith('/admin') ||
      pathname.startsWith('/oms') ||
      pathname.startsWith('/orders-hub') ||
      pathname.startsWith('/supplier') ||
      pathname.startsWith('/merchant') ||
      pathname.startsWith('/shopper') ||
      pathname.startsWith('/account-security') ||
      pathname.startsWith('/accept-invite') ||
      pathname.startsWith('/field') ||
      pathname.startsWith('/design');

    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (isNoIndex) {
      if (!robotsMeta) {
        robotsMeta = document.createElement('meta');
        robotsMeta.name = 'robots';
        document.head.appendChild(robotsMeta);
      }
      robotsMeta.content = 'noindex, nofollow';
    }
    return () => {
      if (robotsMeta) {
        robotsMeta.remove();
      }
    };
  }, [pathname]);

  return null;
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 8000),
      staleTime: 30_000,
      refetchOnWindowFocus: true,
    },
  },
});

const PortalWorkspaceShell: React.FC = () => {
  const { authStatus } = useAuth();

  return (
    <>
      <SplashScreen
        isAuthReady={authStatus !== 'INITIALIZING'}
        onComplete={() => {
          try {
            window.dispatchEvent(new CustomEvent('smartcart:splash-complete'));
          } catch {
            // ignore
          }
        }}
      />
      <Suspense
        fallback={
          hasCompletedStartupSplash() ? (
            <div className="min-h-dvh flex items-center justify-center bg-[var(--bg)] text-[var(--ink)]">
              <SmartCartCircularLoader size="lg" label="Loading page..." />
            </div>
          ) : (
            <SmartCartSplash statusText="Setting up your smart shopping experience..." />
          )
        }
      >
        <Routes>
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
                  <Route path="/register" element={<Navigate to="/login" replace />} />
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
                  <Route path="/design" element={<DesignSystemPage />} />

                  <Route
                    path="/account-security"
                    element={
                      <ProtectedRoute>
                        <AccountSecurityPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route path="/shop" element={<ShopAliasRedirect />} />
                  <Route path="/shopper" element={<ShopperWorkspace />} />
                  <Route path="/product/:productId" element={<ShopperWorkspace />} />
                  <Route path="/shopper/assistant" element={<ShopperWorkspace />} />

                  <Route
                    path="/supplier/*"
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
                    path="/oms/*"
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
                  <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  );
};

export const AppPortalBundle: React.FC = () => {
  return (
    <ErrorBoundary fallbackTitle="Application Workspace Encountered an Error">
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <LocationProvider>
              <Toaster position="top-center" richColors closeButton />
              <PortalSeoNoIndexGuard />
              <SessionEndedModal />
              <PortalWorkspaceShell />
            </LocationProvider>
          </AuthProvider>
        </QueryClientProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
};

export default AppPortalBundle;
