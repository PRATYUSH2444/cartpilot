import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, UserRole } from '../context/AuthContext';
import { getRoleHomePath } from '../config/api';
import { SmartCartCircularLoader } from './loading';

interface PublicRouteProps {
  children: React.ReactNode;
}

const PUBLIC_AUTH_PATHS = new Set([
  '/login',
  '/register',
  '/admin/login',
  '/oms/login',
  '/forgot-password',
  '/reset-password',
]);

function canRoleVisitPath(role: UserRole, path: string): boolean {
  if (path === '/choose-language') return true;
  if (role === 'ADMIN') return true;
  if (role === 'OMS_OPERATOR')
    return (
      path.startsWith('/oms') || path.startsWith('/orders-hub') || path === '/account-security'
    );
  if (role === 'MERCHANT')
    return (
      path.startsWith('/supplier') || path.startsWith('/merchant') || path === '/account-security'
    );
  return path.startsWith('/shopper') || path.startsWith('/shop') || path === '/account-security';
}

/**
 * PublicRoute (GuestOnlyRoute)
 * Prevents authenticated users from viewing or navigating backward into authentication screens
 * (Login, Register, Forgot Password, etc.).
 *
 * If a valid user session is active, the user is immediately redirected forward to their
 * appropriate workspace with `replace: true`, preventing browser history pollution.
 */
export const PublicRoute: React.FC<PublicRouteProps> = ({ children }) => {
  const { user, token, isAuthenticated, isLoading, authStatus } = useAuth();
  const location = useLocation();

  if (isLoading || authStatus === 'INITIALIZING') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] p-4">
        <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-[var(--surface)] border border-[var(--line)] shadow-sm text-xs font-semibold text-[var(--ink)]">
          <SmartCartCircularLoader size="sm" label="Verifying session..." />
        </div>
      </div>
    );
  }

  if (isAuthenticated && token && user) {
    const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)
      ?.from;
    const fromPath = fromState?.pathname;
    const fromFull = fromPath ? `${fromPath}${fromState?.search || ''}` : undefined;
    const roleHome = getRoleHomePath(user.role);

    if (user.role === 'CUSTOMER' && !user.preferredLanguage) {
      const intendedFrom =
        fromPath && !PUBLIC_AUTH_PATHS.has(fromPath) && canRoleVisitPath(user.role, fromPath)
          ? fromState
          : { pathname: roleHome };
      return <Navigate to="/choose-language" state={{ from: intendedFrom }} replace />;
    }

    const target =
      fromPath &&
      fromFull &&
      !PUBLIC_AUTH_PATHS.has(fromPath) &&
      canRoleVisitPath(user.role, fromPath)
        ? fromFull
        : roleHome;

    // Erase the public authentication route from browser history so back button cannot re-enter
    if (typeof window !== 'undefined') {
      window.history.replaceState({ cartpilotApp: true, tab: 'home' }, '', target);
    }

    return <Navigate to={target} replace />;
  }

  return <>{children}</>;
};
