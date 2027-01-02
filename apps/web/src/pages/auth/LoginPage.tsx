import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  INDIAN_MOBILE_10_REGEX,
  sanitizeIndianPhoneInput,
  formatIndianPhoneDisplay,
} from '@cartpilot/shared/phone';
import { useAuth, UserRole } from '../../context/AuthContext';
import { toFriendlyError } from '../../utils/friendlyError';
import { useLocation as useDeliveryLocation } from '../../context/LocationContext';
import { getRoleHomePath } from '../../config/api';
import { ArrowLeft, AlertCircle, Compass, Eye, EyeOff, MapPin, Moon, Sun } from 'lucide-react';
import { BottomSheet, Button, Input, LanguageSwitcher, OtpInput } from '../../components/ui';
import { SmartCartLogo } from '../../components/BrandMark';
import {
  ThemePreference,
  applyThemePreference,
  getStoredThemePreference,
  saveThemePreference,
  subscribeSystemThemeChange,
} from '../../lib/theme';

type CredentialWithOtp = Credential & { code?: string };

const DEFAULT_OTP_RESEND_SECONDS = 30;

export const LoginPage: React.FC = () => {
  const { t } = useTranslation(['auth', 'common']);
  const {
    login,
    sendPhoneOtp,
    loginWithPhoneOtp,
    user,
    isAuthenticated,
    isLoading: authLoading,
  } = useAuth();

  const {
    currentLocation,
    selectedAddress,
    serviceability,
    isDetectingLocation,
    locationError,
    detectCurrentLocation,
    setManualLocation,
  } = useDeliveryLocation();

  const navigate = useNavigate();
  const location = useLocation();

  const initialMode =
    new URLSearchParams(location.search).get('mode') === 'merchant' ? 'MERCHANT' : 'SHOPPER';
  const [portalMode, setPortalMode] = useState<'SHOPPER' | 'MERCHANT'>(initialMode);

  const [themePref, setThemePref] = useState<ThemePreference>(() => getStoredThemePreference());
  const [isDark, setIsDark] = useState<boolean>(() =>
    applyThemePreference(getStoredThemePreference())
  );

  useEffect(() => {
    setIsDark(applyThemePreference(themePref));
    saveThemePreference(themePref);
    if (themePref === 'system') {
      return subscribeSystemThemeChange(() => setIsDark(applyThemePreference('system')));
    }
    return undefined;
  }, [themePref]);

  const toggleTheme = () =>
    setThemePref((prev) => (prev === 'dark' || (prev === 'system' && isDark) ? 'light' : 'dark'));

  // Phone OTP state (Fix 2 single numeric value)
  const [phoneStep, setPhoneStep] = useState<'NUMBER' | 'OTP'>('NUMBER');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpValue, setOtpValue] = useState('');
  const [simulatedCode, setSimulatedCode] = useState<string | null>(null);
  const [phoneCooldown, setPhoneCooldown] = useState(DEFAULT_OTP_RESEND_SECONDS);
  const verifyingOtpRef = useRef(false);

  // Merchant email/password state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Location BottomSheet state
  const [isLocationSheetOpen, setIsLocationSheetOpen] = useState(false);
  const [quickPin, setQuickPin] = useState('');
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Common feedback state
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(() => {
    try {
      const msg = sessionStorage.getItem('cartpilot_login_notice');
      if (msg) {
        sessionStorage.removeItem('cartpilot_login_notice');
        return msg;
      }
    } catch {
      // Ignore storage access errors
    }
    return null;
  });
  const [isLoading, setIsLoading] = useState(false);

  const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)
    ?.from;
  const from = fromState?.pathname ? `${fromState.pathname}${fromState.search || ''}` : undefined;

  const redirectAfterAuth = useCallback(
    (userRole: UserRole, preferredLanguage?: string | null) => {
      const intended =
        from && !from.startsWith('/login') && !from.startsWith('/register') ? fromState : undefined;
      if (userRole === 'CUSTOMER' && !preferredLanguage) {
        navigate('/choose-language', { replace: true, state: { from: intended } });
        return;
      }
      if (from && !from.startsWith('/login') && !from.startsWith('/register')) {
        navigate(from, { replace: true });
        return;
      }
      navigate(getRoleHomePath(userRole), { replace: true });
    },
    [from, fromState, navigate]
  );

  useEffect(() => {
    if (phoneStep !== 'OTP' || phoneCooldown <= 0) return;
    const interval = setInterval(() => {
      setPhoneCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [phoneStep, phoneCooldown]);

  const verifyPhoneOtp = useCallback(
    async (codeToVerify: string) => {
      if (verifyingOtpRef.current) return;
      const clean = codeToVerify.replace(/\D/g, '').slice(0, 6);
      if (clean.length !== 6) return;

      verifyingOtpRef.current = true;
      setIsLoading(true);
      setErrorMessage(null);
      setSessionNotice(null);

      try {
        const result = await loginWithPhoneOtp(`+91${phoneNumber}`, clean);
        if (result.success && result.role) {
          redirectAfterAuth(result.role, result.preferredLanguage);
        } else {
          setErrorMessage(
            toFriendlyError(
              result.error,
              "That code didn't match or has expired. Please try again."
            )
          );
          setOtpValue('');
        }
      } finally {
        setIsLoading(false);
        verifyingOtpRef.current = false;
      }
    },
    [phoneNumber, loginWithPhoneOtp, redirectAfterAuth]
  );

  // WebOTP SMS auto-read on supported mobile browsers
  useEffect(() => {
    if (
      phoneStep !== 'OTP' ||
      typeof window === 'undefined' ||
      !('OTPCredential' in window) ||
      !navigator.credentials?.get
    ) {
      return;
    }

    const abortController = new AbortController();
    (navigator.credentials.get as (opts: Record<string, unknown>) => Promise<Credential | null>)({
      otp: { transport: ['sms'] },
      signal: abortController.signal,
    })
      .then((cred) => {
        const smsCode = (cred as CredentialWithOtp | null)?.code?.replace(/\D/g, '').slice(0, 6);
        if (smsCode && smsCode.length === 6) {
          setOtpValue(smsCode);
          verifyPhoneOtp(smsCode);
        }
      })
      .catch(() => {
        // Ignore abort/unsupported errors
      });

    return () => abortController.abort();
  }, [phoneStep, verifyPhoneOtp]);

  // Silent geolocation refresh only when permission is already granted
  useEffect(() => {
    const hasCleanLabel =
      Boolean(currentLocation?.label) &&
      currentLocation?.label !== 'Current Location' &&
      !currentLocation?.label?.startsWith('GPS:');
    if (hasCleanLabel || typeof navigator === 'undefined' || !navigator.permissions) return;

    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((perm) => {
        if (perm.state === 'granted') {
          detectCurrentLocation();
        }
      })
      .catch(() => {});
  }, []);

  if (!authLoading && isAuthenticated && user) {
    const target = getRoleHomePath(user.role);
    if (typeof window !== 'undefined') {
      window.history.replaceState({ cartpilotApp: true, tab: 'home' }, '', target);
    }
    return <Navigate to={target} replace />;
  }

  const isPhoneValid = INDIAN_MOBILE_10_REGEX.test(phoneNumber);

  // Dynamic compact delivery area text (zero hub name or distance)
  const deliveryLineLabel = (() => {
    const area =
      currentLocation?.label &&
      currentLocation.label !== 'Current Location' &&
      !currentLocation.label.startsWith('GPS:')
        ? currentLocation.label
        : selectedAddress?.areaLocality || selectedAddress?.city || '';
    const pin = currentLocation?.pincode || selectedAddress?.pincode || '';

    if (area && pin) return `${area}, ${pin}`;
    if (area) return area;
    if (pin) return pin;
    return 'Select delivery area';
  })();

  const handleDetectInSheet = async () => {
    setSheetError(null);
    const resolved = await detectCurrentLocation();
    if (resolved) {
      setIsLocationSheetOpen(false);
    } else {
      setSheetError(
        locationError || 'Could not detect your location. Please allow permission or enter a PIN.'
      );
    }
  };

  const handlePinApplyInSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    setSheetError(null);
    const cleanPin = quickPin.replace(/\D/g, '').slice(0, 6);
    if (cleanPin.length !== 6) {
      setSheetError('Please enter a 6-digit PIN code.');
      return;
    }
    const resolved = await setManualLocation(cleanPin);
    if (resolved) {
      setQuickPin('');
      setIsLocationSheetOpen(false);
    } else {
      setSheetError(locationError || 'Unable to verify this PIN code right now.');
    }
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneNumber(sanitizeIndianPhoneInput(e.target.value));
    if (errorMessage) setErrorMessage(null);
  };

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhoneValid || isLoading) return;

    setIsLoading(true);
    setErrorMessage(null);
    setSessionNotice(null);

    const result = await sendPhoneOtp(`+91${phoneNumber}`, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      setSimulatedCode(result.simulatedCode || null);
      setOtpValue('');
      setPhoneStep('OTP');
      setPhoneCooldown(result.cooldownSeconds ?? DEFAULT_OTP_RESEND_SECONDS);
    } else if (result.hasActiveOtp) {
      setOtpValue('');
      setPhoneCooldown(result.retryAfterSeconds ?? 15);
      setSessionNotice('A code was just sent to your number. Enter it below.');
      setPhoneStep('OTP');
    } else if (
      result.code?.includes('RATE_LIMIT') ||
      result.code === 'TOO_MANY_REQUESTS' ||
      Boolean(result.retryAfterSeconds)
    ) {
      setSessionNotice(
        toFriendlyError(
          { code: result.code, message: result.error },
          'You have requested a few codes recently. Check your SMS inbox or try again shortly.'
        )
      );
    } else {
      setErrorMessage(
        toFriendlyError(
          { code: result.code, message: result.error },
          "We couldn't send the code right now. Please try again."
        )
      );
    }
  };

  const handleResendPhoneOtp = async () => {
    if (phoneCooldown > 0 || isLoading) return;
    setIsLoading(true);
    setErrorMessage(null);
    setSessionNotice(null);

    const result = await sendPhoneOtp(`+91${phoneNumber}`, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      setSimulatedCode(result.simulatedCode || null);
      setOtpValue('');
      setPhoneCooldown(result.cooldownSeconds ?? DEFAULT_OTP_RESEND_SECONDS);
      setSessionNotice('Sent a fresh code to your phone.');
    } else if (result.hasActiveOtp && result.retryAfterSeconds) {
      setPhoneCooldown(result.retryAfterSeconds);
      setSessionNotice('Your previous code is still active — enter it below.');
    } else {
      setErrorMessage(
        toFriendlyError(
          { code: result.code, message: result.error },
          "Couldn't send a new code right now. Please try again."
        )
      );
    }
  };

  const handleMerchantLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || isLoading) return;

    setErrorMessage(null);
    setIsLoading(true);
    const result = await login(email.trim(), password);
    setIsLoading(false);

    if (result.success && result.role) {
      redirectAfterAuth(result.role, result.preferredLanguage);
    } else {
      setErrorMessage(
        toFriendlyError(result.error, "That email or password didn't match. Please try again.")
      );
    }
  };

  const formattedSentPhone = formatIndianPhoneDisplay(`+91${phoneNumber}`);

  return (
    <div className="min-h-dvh w-full overflow-x-clip flex flex-col lg:flex-row bg-[var(--bg)] text-[var(--ink)]">
      {/* Desktop Showcase Column (>= 1024px) */}
      <aside className="hidden lg:flex lg:w-[44%] shrink-0 flex-col justify-between p-10 xl:p-12 border-r border-white/10 bg-[var(--header)] text-[var(--header-ink)]">
        <div className="flex items-center justify-between gap-3">
          <SmartCartLogo size="md" />

          <div className="flex items-center gap-2">
            <LanguageSwitcher variant="headerDark" compact />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t('common:theme.toggleAria')}
              className="min-w-[44px] min-h-[44px] rounded-[var(--r-md)] border border-white/15 bg-white/10 text-white/85 hover:text-white hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="my-auto max-w-md space-y-6">
          <div className="space-y-2.5">
            <p className="text-3xl xl:text-4xl font-bold tracking-tight leading-[1.15] text-white">
              {t('auth:asideHeadline')}
            </p>
            <p className="text-[15px] text-white/75 leading-relaxed">{t('auth:asideSubtitle')}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-[var(--r-card)] bg-white/10 border border-white/15">
              <p className="text-sm font-semibold text-[#8AAEFF]">{t('auth:asideSlotsTitle')}</p>
              <p className="text-xs text-white/75 mt-0.5">{t('auth:asideSlotsBody')}</p>
            </div>
            <div className="p-3.5 rounded-[var(--r-card)] bg-white/10 border border-white/15">
              <p className="text-sm font-semibold text-[var(--primary)]">
                {t('auth:asidePantryTitle')}
              </p>
              <p className="text-xs text-white/75 mt-0.5">{t('auth:asidePantryBody')}</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-white/70">{t('auth:asideFooter')}</p>
      </aside>

      {/* Main Auth Column — top-aligned on mobile OTP step so keyboard never clips header */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Minimal Mobile/Tablet Header (hidden on OTP step to keep header clean & prevent clutter) */}
        <header
          className={`lg:hidden px-3 sm:px-6 h-14 flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] shrink-0 ${
            phoneStep === 'OTP' ? 'hidden' : ''
          }`}
        >
          <SmartCartLogo size="xs" className="sm:hidden" />
          <SmartCartLogo size="sm" className="hidden sm:inline-flex" />

          <div className="flex items-center gap-1 shrink-0">
            <LanguageSwitcher variant="surface" compact />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t('common:theme.toggleAria')}
              className="min-w-[44px] min-h-[44px] rounded-[var(--r-md)] text-[var(--mut)] hover:text-[var(--ink)] flex items-center justify-center cursor-pointer transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main
          className={`flex-1 flex flex-col items-center px-3.5 sm:px-6 ${
            portalMode === 'SHOPPER' && phoneStep === 'OTP'
              ? 'justify-start pt-4 sm:pt-8 lg:pt-14'
              : 'justify-start pt-6 sm:pt-10 lg:justify-center lg:py-8'
          }`}
        >
          <div className="w-full max-w-[400px] min-w-0 space-y-5">
            {sessionNotice && !errorMessage && (
              <div
                role="status"
                className="p-3 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] text-xs font-medium text-[var(--ink)] break-words"
              >
                {sessionNotice}
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="p-3 rounded-[var(--r-md)] bg-[var(--warn-soft)] border border-[var(--line)] text-xs font-medium text-[var(--ink)] flex items-start gap-2 leading-relaxed break-words"
              >
                <AlertCircle className="w-4 h-4 text-[var(--warn)] shrink-0 mt-0.5" />
                <span className="min-w-0">{errorMessage}</span>
              </div>
            )}

            {portalMode === 'SHOPPER' ? (
              phoneStep === 'NUMBER' ? (
                <form onSubmit={handleSendPhoneOtp} className="space-y-4">
                  <h1 className="text-2xl font-bold tracking-tight">{t('auth:loginTitle')}</h1>

                  {/* Compact 1-line dynamic delivery area control */}
                  <div
                    data-testid="login-location-card"
                    className="flex items-center justify-between gap-2 text-xs text-[var(--mut)] py-1"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-[var(--info)] shrink-0" />
                      <span className="truncate">
                        {t('auth:deliveringTo')}{' '}
                        <strong className="font-medium text-[var(--ink)]">
                          {deliveryLineLabel}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        data-testid="login-change-location-btn"
                        onClick={() => {
                          setSheetError(null);
                          setIsLocationSheetOpen(true);
                        }}
                        className="font-semibold text-[var(--info)] hover:underline cursor-pointer min-h-[44px] inline-flex items-center shrink-0"
                      >
                        {t('common:change')}
                      </button>
                    </div>
                  </div>

                  {serviceability?.status === 'not_serviceable' && (
                    <p className="text-xs text-[var(--warn)] -mt-2">
                      {t('auth:outsideDeliveryArea')}
                    </p>
                  )}

                  <Input
                    id="shopper-mobile-input"
                    label={t('auth:mobileLabel')}
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    value={phoneNumber}
                    onChange={handlePhoneChange}
                    placeholder={t('auth:mobilePlaceholder')}
                    prefix={<span className="tabular-nums">+91</span>}
                    autoFocus
                  />

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={isLoading}
                    disabled={!isPhoneValid}
                    data-testid="login-continue-btn"
                  >
                    {isLoading ? t('auth:sendingOtp') : t('common:continue')}
                  </Button>

                  <div className="pt-1 text-center">
                    <Link
                      to="/shopper"
                      className="text-xs font-semibold text-[var(--info)] hover:underline inline-flex items-center gap-1 min-h-[36px]"
                    >
                      <span>{t('auth:browseFirst')}</span>
                      <span aria-hidden="true">&rarr;</span>
                    </Link>
                  </div>
                </form>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-center gap-2 -ml-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneStep('NUMBER');
                        setOtpValue('');
                        setErrorMessage(null);
                      }}
                      aria-label={t('common:back')}
                      className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer transition-colors"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="space-y-1">
                    <h1 className="text-2xl font-bold tracking-tight">{t('auth:enterOtpTitle')}</h1>
                    <p className="text-sm text-[var(--mut)]">
                      {t('auth:otpSentTo', { phone: formattedSentPhone })}{' '}
                      <span aria-hidden="true">·</span>{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setPhoneStep('NUMBER');
                          setOtpValue('');
                          setErrorMessage(null);
                        }}
                        className="font-semibold text-[var(--brand)] hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                    </p>
                  </div>

                  <OtpInput
                    value={otpValue}
                    onChange={(next) => {
                      setOtpValue(next);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    onComplete={verifyPhoneOtp}
                    disabled={isLoading}
                    error={Boolean(errorMessage)}
                  />

                  {simulatedCode && (
                    <button
                      type="button"
                      onClick={() => {
                        setOtpValue(simulatedCode);
                        verifyPhoneOtp(simulatedCode);
                      }}
                      className="text-xs font-medium text-[var(--brand)] hover:underline cursor-pointer min-h-[44px] inline-flex items-center"
                    >
                      Use test code {simulatedCode}
                    </button>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-[var(--mut)] tabular-nums">
                      {phoneCooldown > 0
                        ? `Resend OTP in ${phoneCooldown}s`
                        : 'Did not receive OTP?'}
                    </span>
                    <button
                      type="button"
                      disabled={phoneCooldown > 0 || isLoading}
                      onClick={handleResendPhoneOtp}
                      className="min-h-[44px] px-2 text-xs font-semibold text-[var(--brand)] disabled:text-[var(--mut)] disabled:opacity-60 hover:underline cursor-pointer disabled:cursor-not-allowed"
                    >
                      Resend OTP
                    </button>
                  </div>
                </div>
              )
            ) : (
              /* Merchant Email + Password Form */
              <form onSubmit={handleMerchantLogin} className="space-y-4">
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPortalMode('SHOPPER');
                      setErrorMessage(null);
                    }}
                    className="min-h-[44px] -ml-2 px-2 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Back to Shopper login
                  </button>
                  <h1 className="text-2xl font-bold tracking-tight">Merchant login</h1>
                </div>

                <Input
                  id="merchant-email"
                  label="Email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="merchant@example.com"
                  autoComplete="email"
                />

                <Input
                  id="merchant-password"
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  suffix={
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  }
                />

                <div className="flex items-center justify-between text-xs">
                  <Link
                    to="/forgot-password"
                    className="font-medium text-[var(--mut)] hover:text-[var(--ink)] py-2"
                  >
                    Forgot password?
                  </Link>
                  <Link
                    to="/become-merchant"
                    className="font-semibold text-[var(--brand)] hover:underline py-2"
                  >
                    Apply as a merchant
                  </Link>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={isLoading}
                  disabled={!email.trim() || !password}
                >
                  {isLoading ? 'Signing in…' : 'Sign in'}
                </Button>
              </form>
            )}
          </div>
        </main>

        {/* Minimal Footer — hidden on OTP step so mobile keyboard never pushes/clips footer */}
        {!(portalMode === 'SHOPPER' && phoneStep === 'OTP') && (
          <footer
            className="px-4 py-4 text-center text-xs text-[var(--mut)] space-y-2 shrink-0"
            style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }}
          >
            <p>
              By continuing, you agree to our{' '}
              <Link to="/terms" className="underline hover:text-[var(--ink)]">
                Terms
              </Link>{' '}
              &amp;{' '}
              <Link to="/privacy" className="underline hover:text-[var(--ink)]">
                Privacy
              </Link>
              {portalMode === 'SHOPPER' && (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setPortalMode('MERCHANT');
                      setErrorMessage(null);
                    }}
                    className="font-medium text-[var(--ink)] hover:underline cursor-pointer"
                  >
                    Merchant login
                  </button>
                </>
              )}
            </p>
          </footer>
        )}
      </div>

      {/* Location Bottom Sheet */}
      <BottomSheet
        open={isLocationSheetOpen}
        onClose={() => setIsLocationSheetOpen(false)}
        title="Delivery location"
        subtitle="Detect your current location or enter a 6-digit PIN code"
      >
        <div className="space-y-4">
          {sheetError && (
            <div
              role="alert"
              className="p-3 rounded-[var(--r-md)] bg-[var(--danger-soft)] text-xs font-medium text-[var(--danger)]"
            >
              {sheetError}
            </div>
          )}

          <Button
            variant="secondary"
            size="lg"
            fullWidth
            loading={isDetectingLocation}
            onClick={handleDetectInSheet}
            leftIcon={<Compass className="w-4 h-4 text-[var(--brand)]" />}
          >
            Detect my location
          </Button>

          <form onSubmit={handlePinApplyInSheet} className="space-y-3 pt-1">
            <Input
              id="login-pin-input"
              label="Enter PIN"
              type="tel"
              inputMode="numeric"
              maxLength={6}
              value={quickPin}
              onChange={(e) => {
                setQuickPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                if (sheetError) setSheetError(null);
              }}
              placeholder="e.g. 800020"
            />
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={quickPin.length !== 6}
            >
              Apply PIN
            </Button>
          </form>
        </div>
      </BottomSheet>
    </div>
  );
};
