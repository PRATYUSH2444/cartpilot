import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { API_BASE, getExistingGuestToken, clearGuestToken } from '../config/api';
import { extractOtpCooldownSeconds, toFriendlyError } from '../utils/friendlyError';
import { realtimeClient } from '../lib/realtimeClient';

export type UserRole = 'CUSTOMER' | 'MERCHANT' | 'ADMIN' | 'OMS_OPERATOR';

export type AuthStatus =
  'INITIALIZING' | 'AUTHENTICATED' | 'UNAUTHENTICATED' | 'REFRESHING' | 'SESSION_EXPIRED' | 'ERROR';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  phone?: string;
  hasPhone?: boolean;
  avatarUrl?: string;
  merchantId?: string;
  isStaff?: boolean;
  staffPermissions?: string[];
  mustChangePassword?: boolean;
  isEmailVerified?: boolean;
  isPhoneVerified?: boolean;
  hasRealEmail?: boolean;
  displayEmail?: string;
  hasSeenTour?: boolean;
  experienceRating?: number;
  readNotificationIds?: string[];
  dismissedNotificationIds?: string[];
  preferredLanguage?: string | null;
}

export interface AuthContextType {
  user: UserProfile | null;
  token: string | null;
  authStatus: AuthStatus;
  isLoading: boolean;
  isAuthenticated: boolean;
  isSessionExpired: boolean;
  dismissSessionExpired: () => void;
  login: (
    email: string,
    password: string
  ) => Promise<{
    success: boolean;
    role?: UserRole;
    error?: string;
    mustChangePassword?: boolean;
    preferredLanguage?: string | null;
  }>;
  sendPhoneOtp: (
    phone: string,
    purpose?: string
  ) => Promise<{
    success: boolean;
    error?: string;
    code?: string;
    retryAfterSeconds?: number;
    hasActiveOtp?: boolean;
    message?: string;
    simulatedCode?: string;
    otpLength?: number;
    expiresInSeconds?: number;
    cooldownSeconds?: number;
  }>;
  loginWithPhoneOtp: (
    phone: string,
    code: string,
    name?: string
  ) => Promise<{
    success: boolean;
    role?: UserRole;
    error?: string;
    preferredLanguage?: string | null;
  }>;
  sendEmailVerification: () => Promise<{
    success: boolean;
    message?: string;
    simulatedCode?: string;
    expiresInSeconds?: number;
    error?: string;
  }>;
  verifyEmail: (code: string) => Promise<{
    success: boolean;
    message?: string;
    error?: string;
  }>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  setUserProfile: (user: UserProfile) => void;
  setSession: (token: string, user: UserProfile, refreshToken?: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function getPortalRoleFromPath(): UserRole | null {
  if (typeof window === 'undefined') return null;
  const p = window.location.pathname;
  if (p.startsWith('/admin')) return 'ADMIN';
  if (p.startsWith('/oms') || p.startsWith('/orders-hub')) return 'OMS_OPERATOR';
  if (p.startsWith('/supplier') || p.startsWith('/merchant')) return 'MERCHANT';
  return null;
}

function getActiveTabRole(): UserRole {
  const pathRole = getPortalRoleFromPath();
  if (pathRole) return pathRole;
  try {
    const tabRole = sessionStorage.getItem('cartpilot_tab_role') as UserRole | null;
    if (tabRole) return tabRole;
  } catch {}
  return 'CUSTOMER';
}

function persistRoleSession(role: UserRole, refreshToken?: string): void {
  try {
    sessionStorage.setItem('cartpilot_tab_role', role);
    localStorage.setItem(`cartpilot_has_session_${role}`, 'true');
    if (refreshToken) {
      localStorage.setItem(`cartpilot_refresh_token_${role}`, refreshToken);
    }
    if (role === 'CUSTOMER') {
      localStorage.setItem('cartpilot_has_session', 'true');
      localStorage.setItem('cartpilot_user_role', role);
      localStorage.setItem('cartpilot_auth_provider', 'native');
      if (refreshToken) {
        localStorage.setItem('cartpilot_refresh_token', refreshToken);
      }
    }
  } catch {}
}

function clearRoleSessionStorage(role: UserRole): void {
  try {
    localStorage.removeItem(`cartpilot_has_session_${role}`);
    localStorage.removeItem(`cartpilot_refresh_token_${role}`);
    if (role === 'ADMIN') {
      sessionStorage.removeItem('cartpilot_admin_token');
      sessionStorage.removeItem('cartpilot_admin_user');
    }
    if (role === 'CUSTOMER') {
      [
        'cartpilot_has_session',
        'cartpilot_user_role',
        'cartpilot_auth_provider',
        'cartpilot_refresh_token',
        'cartpilot_wallet_balance',
        'cartpilot_active_session_id',
        'cartpilot_guest_session_id',
        'cartpilot_user_email',
      ].forEach((k) => localStorage.removeItem(k));
      clearGuestToken();
    }
    localStorage.removeItem('cartpilot_admin_dismissed_notifs');
    if (sessionStorage.getItem('cartpilot_tab_role') === role) {
      sessionStorage.removeItem('cartpilot_tab_role');
    }
  } catch {}
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Pure in-memory token state — XSS-safe (no access tokens in localStorage)
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('INITIALIZING');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSessionExpired, setIsSessionExpired] = useState<boolean>(false);

  // Synchronization refs
  const latestTokenRef = useRef<string | null>(token);
  const authEpochRef = useRef<number>(0);
  const activeRefreshPromiseRef = useRef<Promise<boolean> | null>(null);
  const lastRefreshFailureAtRef = useRef<number>(0);
  const authChannelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    latestTokenRef.current = token;
  }, [token]);

  // Derived convenience boolean
  const isAuthenticated = Boolean(
    user && token && (authStatus === 'AUTHENTICATED' || authStatus === 'REFRESHING')
  );

  // Single-flight atomic session refresh with mutex & cookie support
  const refreshSession = useCallback(async (): Promise<boolean> => {
    // If a refresh is already in-flight, reuse it (prevents concurrent race conditions)
    if (activeRefreshPromiseRef.current) {
      return activeRefreshPromiseRef.current;
    }

    const refreshPromise = (async (): Promise<boolean> => {
      const startEpoch = authEpochRef.current;
      // Cooldown guard: prevent concurrent 401 bursts from spamming /auth/refresh after a failure
      if (Date.now() - lastRefreshFailureAtRef.current < 3000) {
        return false;
      }

      const targetRole = getActiveTabRole();
      const tokenBeforeLock = latestTokenRef.current;

      const executeLockedRefresh = async (): Promise<boolean> => {
        // Another tab may have broadcast a fresh accessToken while we waited on the Web Lock
        if (!tokenBeforeLock && latestTokenRef.current && authEpochRef.current === startEpoch) {
          return true;
        }

        const storedRefreshToken =
          typeof window !== 'undefined'
            ? localStorage.getItem(`cartpilot_refresh_token_${targetRole}`) ||
              (targetRole === 'CUSTOMER' ? localStorage.getItem('cartpilot_refresh_token') : null)
            : null;

        // For non-customer portals opened independently (e.g. /oms/login, /admin/login),
        // never fall back to the shared customer refresh cookie when that portal has no refresh token.
        if (targetRole !== 'CUSTOMER' && !storedRefreshToken) {
          return false;
        }

        const performRefreshRequest = () =>
          fetch(`${API_BASE}/auth/refresh`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            credentials: 'include',
            body: JSON.stringify({
              ...(storedRefreshToken ? { refreshToken: storedRefreshToken } : {}),
            }),
          });

        try {
          let res = await performRefreshRequest();
          // Single fast retry for transient cold-start 502/503/504 responses
          if (!res.ok && res.status >= 500) {
            await new Promise((resolve) => setTimeout(resolve, 400));
            res = await performRefreshRequest();
          }

          if (res.ok) {
            if (authEpochRef.current !== startEpoch) {
              return Boolean(latestTokenRef.current);
            }
            lastRefreshFailureAtRef.current = 0;
            const data = await res.json();
            const profile: UserProfile = {
              id: data.data.user.id || data.data.user.userId,
              email: data.data.user.email,
              name: data.data.user.name,
              role: data.data.user.role,
              phone: data.data.user.phone,
              avatarUrl: data.data.user.avatarUrl || '',
              merchantId: data.data.user.merchantId,
              isStaff: data.data.user.isStaff,
              staffPermissions: data.data.user.staffPermissions,
              mustChangePassword: data.data.user.mustChangePassword,
              isEmailVerified: data.data.user.isEmailVerified,
              preferredLanguage: data.data.user.preferredLanguage ?? null,
            };

            latestTokenRef.current = data.data.accessToken;
            setToken(data.data.accessToken);
            setUser(profile);
            setAuthStatus('AUTHENTICATED');
            setIsSessionExpired(false);

            persistRoleSession(profile.role, data.data.refreshToken);
            try {
              if (profile.role === 'ADMIN') {
                sessionStorage.setItem('cartpilot_admin_token', data.data.accessToken);
                sessionStorage.setItem('cartpilot_admin_user', JSON.stringify(profile));
              }
              authChannelRef.current?.postMessage({
                type: 'AUTH_REFRESH',
                role: profile.role,
                accessToken: data.data.accessToken,
                refreshToken: data.data.refreshToken,
                user: profile,
              });
            } catch {}

            return true;
          } else {
            if (authEpochRef.current !== startEpoch) {
              return Boolean(latestTokenRef.current);
            }
            lastRefreshFailureAtRef.current = Date.now();
            const isAuthRejection = res.status === 401 || res.status === 403;
            if (isAuthRejection) {
              const hadSession =
                Boolean(latestTokenRef.current) ||
                localStorage.getItem(`cartpilot_has_session_${targetRole}`) === 'true' ||
                (targetRole === 'CUSTOMER' &&
                  localStorage.getItem('cartpilot_has_session') === 'true');
              latestTokenRef.current = null;
              setToken(null);
              setUser(null);
              setAuthStatus('UNAUTHENTICATED');
              clearRoleSessionStorage(targetRole);
              try {
                if (hadSession && targetRole === 'CUSTOMER') {
                  sessionStorage.setItem(
                    'cartpilot_login_notice',
                    'Sign in with your mobile number.'
                  );
                }
              } catch {}
            }
            return false;
          }
        } catch {
          // Network/CORS/transient failure: record failure cooldown WITHOUT wiping persisted refresh token
          lastRefreshFailureAtRef.current = Date.now();
          return false;
        }
      };

      try {
        if (typeof navigator !== 'undefined' && navigator.locks?.request) {
          return await navigator.locks.request(
            `cartpilot_auth_refresh_${targetRole}`,
            executeLockedRefresh
          );
        }
        return await executeLockedRefresh();
      } finally {
        activeRefreshPromiseRef.current = null;
      }
    })();

    activeRefreshPromiseRef.current = refreshPromise;
    return refreshPromise;
  }, []);

  // BroadcastChannel multi-tab synchronization
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
    try {
      const channel = new BroadcastChannel('cartpilot_auth_sync');
      authChannelRef.current = channel;

      channel.onmessage = (event) => {
        if (!event.data) return;
        const { type } = event.data;
        const activeRole = getActiveTabRole();
        const eventRole = (event.data.role || event.data.user?.role) as UserRole | undefined;
        if (type === 'AUTH_LOGOUT') {
          if (eventRole && eventRole !== activeRole) return;
          authEpochRef.current += 1;
          latestTokenRef.current = null;
          setToken(null);
          setUser(null);
          setAuthStatus('UNAUTHENTICATED');
          clearRoleSessionStorage(activeRole);
        } else if (type === 'AUTH_LOGIN') {
          if (event.data.accessToken && event.data.user) {
            if (event.data.user.role !== activeRole) {
              return;
            }
            authEpochRef.current += 1;
            lastRefreshFailureAtRef.current = 0;
            latestTokenRef.current = event.data.accessToken;
            setToken(event.data.accessToken);
            setUser(event.data.user);
            setAuthStatus('AUTHENTICATED');
            setIsSessionExpired(false);
            setIsLoading(false);
          } else {
            refreshSession();
          }
        } else if (type === 'AUTH_REFRESH') {
          if (event.data.accessToken && event.data.user) {
            if (event.data.user.role !== activeRole) {
              return;
            }
            latestTokenRef.current = event.data.accessToken;
            setToken(event.data.accessToken);
            setUser(event.data.user);
            setAuthStatus('AUTHENTICATED');
            setIsSessionExpired(false);
          } else {
            refreshSession();
          }
        }
      };

      return () => {
        channel.close();
      };
    } catch {
      // BroadcastChannel optional fallback
    }
  }, [refreshSession]);

  // Proactive automated token refresh timer: refreshes before access token expires
  useEffect(() => {
    if (!token) return;

    try {
      const parts = token.split('.');
      if (parts.length >= 2) {
        const payloadBase64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const decoded = JSON.parse(
          decodeURIComponent(
            atob(payloadBase64)
              .split('')
              .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
              .join('')
          )
        );
        if (decoded.exp) {
          const expMs = decoded.exp * 1000;
          const now = Date.now();
          const timeUntilExp = expMs - now;

          // If already expired or expiring within 60s, refresh immediately
          if (timeUntilExp <= 60000) {
            refreshSession();
            return;
          }

          // Cap timer at 24 hours (86,400,000 ms) to avoid 32-bit signed int overflow in setTimeout (max ~24.8 days)
          const MAX_TIMEOUT_MS = 24 * 60 * 60 * 1000;
          const delay = Math.min(Math.max(timeUntilExp - 60000, 30000), MAX_TIMEOUT_MS);
          const timer = setTimeout(() => {
            refreshSession();
          }, delay);

          return () => clearTimeout(timer);
        }
      }
    } catch {
      // Fallback: 15 minutes
      const timer = setTimeout(
        () => {
          refreshSession();
        },
        15 * 60 * 1000
      );

      return () => clearTimeout(timer);
    }
  }, [token, refreshSession]);

  // Silent session restoration on application startup / refresh
  useEffect(() => {
    let isMounted = true;
    const initAuth = async () => {
      const targetRole = getActiveTabRole();

      // 1. Check for private Master Admin session first when in ADMIN portal
      if (typeof window !== 'undefined' && targetRole === 'ADMIN') {
        const adminToken = sessionStorage.getItem('cartpilot_admin_token');
        const adminUserStr = sessionStorage.getItem('cartpilot_admin_user');
        if (adminToken && adminUserStr) {
          try {
            const adminUser = JSON.parse(adminUserStr);
            const parts = adminToken.split('.');
            let isStillValid = false;
            if (parts.length >= 2) {
              const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
              isStillValid = Boolean(payload.exp && payload.exp * 1000 > Date.now() + 15000);
            }
            if (adminUser.role === 'ADMIN' && isStillValid) {
              latestTokenRef.current = adminToken;
              setToken(adminToken);
              setUser(adminUser);
              setAuthStatus('AUTHENTICATED');
              setIsLoading(false);
              return;
            }
            if (!isStillValid) {
              sessionStorage.removeItem('cartpilot_admin_token');
              sessionStorage.removeItem('cartpilot_admin_user');
              if (!localStorage.getItem('cartpilot_refresh_token_ADMIN')) {
                setAuthStatus('UNAUTHENTICATED');
                setIsLoading(false);
                return;
              }
            }
          } catch {}
        }
      }

      const hasSession =
        typeof window !== 'undefined' &&
        (localStorage.getItem(`cartpilot_has_session_${targetRole}`) === 'true' ||
          (targetRole === 'CUSTOMER' && localStorage.getItem('cartpilot_has_session') === 'true'));

      try {
        setAuthStatus('INITIALIZING');
        setIsLoading(true);

        if (!hasSession) {
          if (isMounted) {
            setAuthStatus('UNAUTHENTICATED');
            setIsLoading(false);
          }
          return;
        }

        const restored = await refreshSession();
        if (!restored && isMounted) {
          setAuthStatus('UNAUTHENTICATED');
        }
      } catch {
        if (isMounted) setAuthStatus('UNAUTHENTICATED');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    initAuth();

    return () => {
      isMounted = false;
    };
  }, [refreshSession]);

  // Unified authenticated fetch with automatic token retrieval
  const authFetch = useCallback(
    async (url: string, options: RequestInit = {}): Promise<Response> => {
      const reqOptions: RequestInit = { ...options };
      const headers = new Headers(reqOptions.headers || {});
      const callEpoch = authEpochRef.current;

      // Use active backend JWT token
      let currentToken = latestTokenRef.current;

      if (!currentToken) {
        const targetRole = getActiveTabRole();
        const storedRefreshToken =
          typeof window !== 'undefined'
            ? localStorage.getItem(`cartpilot_refresh_token_${targetRole}`) ||
              (targetRole === 'CUSTOMER' ? localStorage.getItem('cartpilot_refresh_token') : null)
            : null;
        const hasPersisted =
          typeof window !== 'undefined' &&
          (localStorage.getItem(`cartpilot_has_session_${targetRole}`) === 'true' ||
            (targetRole === 'CUSTOMER' &&
              localStorage.getItem('cartpilot_has_session') === 'true'));

        if (!storedRefreshToken && !hasPersisted) {
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: 'UNAUTHORIZED', message: 'Please sign in to continue.' },
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const refreshed = await refreshSession();
        if (!refreshed || !latestTokenRef.current) {
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: 'UNAUTHORIZED', message: 'Session expired. Please sign in.' },
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          );
        }
        currentToken = latestTokenRef.current;
      }

      if (currentToken) {
        headers.set('Authorization', `Bearer ${currentToken}`);
      }
      reqOptions.headers = headers;
      reqOptions.credentials = reqOptions.credentials || 'include';

      let response = await fetch(url, reqOptions);

      // If token expired right at call time, refresh and retry once transparently
      if (response.status === 401) {
        if (authEpochRef.current !== callEpoch && latestTokenRef.current) {
          const retryHeaders = new Headers(options.headers || {});
          retryHeaders.set('Authorization', `Bearer ${latestTokenRef.current}`);
          reqOptions.headers = retryHeaders;
          return fetch(url, reqOptions);
        }
        const refreshed = await refreshSession();
        if (refreshed && latestTokenRef.current) {
          const retryHeaders = new Headers(options.headers || {});
          retryHeaders.set('Authorization', `Bearer ${latestTokenRef.current}`);
          reqOptions.headers = retryHeaders;
          response = await fetch(url, reqOptions);
        } else if (authEpochRef.current === callEpoch) {
          latestTokenRef.current = null;
          setToken(null);
          const targetRole = getActiveTabRole();
          const hasPersistedSession =
            typeof window !== 'undefined' &&
            (localStorage.getItem(`cartpilot_has_session_${targetRole}`) === 'true' ||
              (targetRole === 'CUSTOMER' &&
                localStorage.getItem('cartpilot_has_session') === 'true'));
          if (hasPersistedSession) {
            setIsSessionExpired(true);
          } else {
            setUser(null);
            setAuthStatus('UNAUTHENTICATED');
          }
        }
      }

      return response;
    },
    [refreshSession]
  );

  const login = async (email: string, password: string) => {
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        const accessToken = data.data.accessToken;
        const cleanEmail = data.data.user.email || '';
        const hasRealEmail = Boolean(cleanEmail.trim());
        const profile: UserProfile = {
          id: data.data.user.id || data.data.user.userId,
          email: cleanEmail,
          displayEmail: cleanEmail,
          hasRealEmail,
          name: data.data.user.name,
          role: data.data.user.role,
          phone: data.data.user.phone,
          hasPhone: Boolean(data.data.user.phone && data.data.user.phone.trim()),
          avatarUrl: data.data.user.avatarUrl || '',
          isPhoneVerified: Boolean(data.data.user.isPhoneVerified ?? true),
          merchantId: data.data.user.merchantId,
          isStaff: data.data.user.isStaff,
          staffPermissions: data.data.user.staffPermissions,
          mustChangePassword: data.data.user.mustChangePassword,
          isEmailVerified: Boolean(data.data.user.isEmailVerified && hasRealEmail),
          preferredLanguage: data.data.user.preferredLanguage ?? null,
        };

        authEpochRef.current += 1;
        lastRefreshFailureAtRef.current = 0;
        latestTokenRef.current = accessToken;
        setToken(accessToken);
        setUser(profile);
        setAuthStatus('AUTHENTICATED');
        setIsSessionExpired(false);

        persistRoleSession(profile.role, data.data.refreshToken);
        try {
          authChannelRef.current?.postMessage({
            type: 'AUTH_LOGIN',
            role: profile.role,
            accessToken,
            refreshToken: data.data.refreshToken,
            user: profile,
          });
        } catch {}

        return {
          success: true,
          role: profile.role,
          mustChangePassword: profile.mustChangePassword,
          preferredLanguage: profile.preferredLanguage,
        };
      } else {
        return {
          success: false,
          error: toFriendlyError(data, "That email or password didn't match."),
        };
      }
    } catch {
      return {
        success: false,
        error: toFriendlyError('Cannot reach backend server.'),
      };
    }
  };

  const sendPhoneOtp = async (phone: string, purpose: string = 'PHONE_LOGIN') => {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (latestTokenRef.current) {
        headers['Authorization'] = `Bearer ${latestTokenRef.current}`;
      }
      const res = await fetch(`${API_BASE}/auth/phone/send-otp`, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ phone, purpose }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        return {
          success: true,
          message: data.data?.message || 'Verification code sent.',
          simulatedCode: data.data?.simulatedCode,
          otpLength: typeof data.data?.otpLength === 'number' ? data.data.otpLength : 6,
          expiresInSeconds: data.data?.expiresInSeconds || 300,
          cooldownSeconds:
            typeof data.data?.cooldownSeconds === 'number' ? data.data.cooldownSeconds : 30,
        };
      } else {
        const headerRetry = Number(res.headers.get('Retry-After'));
        const retryAfterSeconds =
          extractOtpCooldownSeconds(data) ??
          (Number.isFinite(headerRetry) && headerRetry > 0 ? Math.ceil(headerRetry) : undefined);
        const errorCode = String(data?.error?.code || '');
        const rawMsg = String(data?.error?.message || data?.message || '');
        const hasActiveOtp = Boolean(
          data?.error?.details?.hasActiveOtp ||
          errorCode === 'OTP_COOLDOWN_ACTIVE' ||
          /wait \d+ second.*otp/i.test(rawMsg)
        );
        return {
          success: false,
          code: errorCode || undefined,
          retryAfterSeconds,
          hasActiveOtp,
          error: toFriendlyError(
            data,
            "Couldn't send a verification code right now. Please check your number and try again."
          ),
        };
      }
    } catch {
      return {
        success: false,
        error: toFriendlyError('Cannot reach backend server.'),
      };
    }
  };

  const loginWithPhoneOtp = async (phone: string, code: string, name?: string) => {
    try {
      const guestToken = getExistingGuestToken();
      const res = await fetch(`${API_BASE}/auth/phone/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(guestToken ? { 'x-guest-token': guestToken } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({
          phone,
          code,
          name,
          ...(guestToken ? { guestToken } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        clearGuestToken();
        const accessToken = data.data.accessToken;
        const cleanEmail = data.data.user.email || '';
        const hasRealEmail = Boolean(cleanEmail.trim());
        const profile: UserProfile = {
          id: data.data.user.id || data.data.user.userId,
          email: cleanEmail,
          displayEmail: cleanEmail,
          hasRealEmail,
          name: data.data.user.name,
          role: data.data.user.role,
          phone: data.data.user.phone,
          hasPhone: Boolean(data.data.user.phone && data.data.user.phone.trim()),
          avatarUrl: data.data.user.avatarUrl || '',
          isPhoneVerified: Boolean(data.data.user.isPhoneVerified ?? true),
          merchantId: data.data.user.merchantId,
          isStaff: data.data.user.isStaff,
          staffPermissions: data.data.user.staffPermissions,
          mustChangePassword: data.data.user.mustChangePassword,
          isEmailVerified: Boolean(data.data.user.isEmailVerified && hasRealEmail),
          preferredLanguage: data.data.user.preferredLanguage ?? null,
        };

        authEpochRef.current += 1;
        lastRefreshFailureAtRef.current = 0;
        latestTokenRef.current = accessToken;
        setToken(accessToken);
        setUser(profile);
        setAuthStatus('AUTHENTICATED');
        setIsSessionExpired(false);

        persistRoleSession(profile.role, data.data.refreshToken);
        try {
          authChannelRef.current?.postMessage({
            type: 'AUTH_LOGIN',
            role: profile.role,
            accessToken,
            refreshToken: data.data.refreshToken,
            user: profile,
          });
        } catch {}

        return {
          success: true,
          role: profile.role,
          preferredLanguage: profile.preferredLanguage,
        };
      } else {
        return {
          success: false,
          error: toFriendlyError(data, "That code didn't match or has expired. Please try again."),
        };
      }
    } catch {
      return {
        success: false,
        error: toFriendlyError('Cannot reach backend server.'),
      };
    }
  };

  const sendEmailVerification = async () => {
    try {
      const res = await authFetch(`${API_BASE}/auth/email/send-verification`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        return {
          success: true,
          message: data.data?.message || 'Verification code sent to your email.',
          simulatedCode: data.data?.simulatedCode,
          expiresInSeconds: data.data?.expiresInSeconds || 900,
        };
      } else {
        return {
          success: false,
          error: toFriendlyError(
            data,
            "Couldn't send the verification code right now. Please try again."
          ),
        };
      }
    } catch {
      return {
        success: false,
        error: toFriendlyError('Network error sending verification email'),
      };
    }
  };

  const verifyEmail = async (code: string) => {
    try {
      const res = await authFetch(`${API_BASE}/auth/email/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUser((prev) => (prev ? { ...prev, isEmailVerified: true } : prev));
        return {
          success: true,
          message: data.data?.message || 'Email verified successfully.',
        };
      } else {
        return {
          success: false,
          error: toFriendlyError(data, "That code didn't work or has expired. Please try again."),
        };
      }
    } catch {
      return {
        success: false,
        error: toFriendlyError('Network error verifying email'),
      };
    }
  };

  const logout = async () => {
    const activeRole = user?.role || getActiveTabRole();
    const storedRefreshToken =
      typeof window !== 'undefined'
        ? localStorage.getItem(`cartpilot_refresh_token_${activeRole}`) ||
          (activeRole === 'CUSTOMER' ? localStorage.getItem('cartpilot_refresh_token') : null)
        : null;
    try {
      if (latestTokenRef.current || storedRefreshToken) {
        await fetch(`${API_BASE}/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(latestTokenRef.current
              ? { Authorization: `Bearer ${latestTokenRef.current}` }
              : {}),
          },
          credentials: 'include',
          body: JSON.stringify({
            ...(storedRefreshToken ? { refreshToken: storedRefreshToken } : {}),
          }),
        });
      }
    } catch {
      // Ignored during client teardown
    } finally {
      authEpochRef.current += 1;
      latestTokenRef.current = null;
      setToken(null);
      setUser(null);
      setAuthStatus('UNAUTHENTICATED');
      setIsSessionExpired(false);
      clearRoleSessionStorage(activeRole);
      try {
        sessionStorage.removeItem('cartpilot_redirect');
        authChannelRef.current?.postMessage({ type: 'AUTH_LOGOUT', role: activeRole });
      } catch {}
    }
  };

  const logoutAll = async () => {
    const activeRole = user?.role || getActiveTabRole();
    try {
      if (latestTokenRef.current) {
        await fetch(`${API_BASE}/auth/logout-all`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${latestTokenRef.current}` },
          credentials: 'include',
        });
      }
    } catch {
      // Ignored
    } finally {
      authEpochRef.current += 1;
      latestTokenRef.current = null;
      setToken(null);
      setUser(null);
      setAuthStatus('UNAUTHENTICATED');
      setIsSessionExpired(false);
      clearRoleSessionStorage(activeRole);
      try {
        sessionStorage.removeItem('cartpilot_redirect');
        authChannelRef.current?.postMessage({ type: 'AUTH_LOGOUT', role: activeRole });
      } catch {}
    }
  };

  const dismissSessionExpired = () => {
    setIsSessionExpired(false);
  };

  const setSession = (accessToken: string, userProfile: UserProfile, refreshToken?: string) => {
    authEpochRef.current += 1;
    lastRefreshFailureAtRef.current = 0;
    latestTokenRef.current = accessToken;
    setToken(accessToken);
    setUser(userProfile);
    setAuthStatus('AUTHENTICATED');
    setIsSessionExpired(false);
    persistRoleSession(userProfile.role, refreshToken);
    try {
      if (userProfile.role === 'ADMIN') {
        sessionStorage.setItem('cartpilot_admin_token', accessToken);
        sessionStorage.setItem('cartpilot_admin_user', JSON.stringify(userProfile));
      }
      authChannelRef.current?.postMessage({
        type: 'AUTH_LOGIN',
        role: userProfile.role,
        accessToken,
        refreshToken,
        user: userProfile,
      });
    } catch {}
  };

  useEffect(() => {
    realtimeClient.setRefreshHandler(refreshSession);
    return () => {
      realtimeClient.setRefreshHandler(null);
    };
  }, [refreshSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        authStatus,
        isLoading,
        isAuthenticated,
        isSessionExpired,
        dismissSessionExpired,
        login,
        sendPhoneOtp,
        loginWithPhoneOtp,
        sendEmailVerification,
        verifyEmail,
        logout,
        logoutAll,
        refreshSession,
        authFetch,
        setUserProfile: setUser,
        setSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
