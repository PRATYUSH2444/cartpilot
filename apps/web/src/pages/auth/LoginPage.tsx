import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate, useLocation, Navigate } from 'react-router-dom';
import {
  INDIAN_MOBILE_10_REGEX,
  sanitizeIndianPhoneInput,
  formatIndianPhoneDisplay,
} from '@cartpilot/shared/phone';
import { useAuth, UserRole } from '../../context/AuthContext';
import { useLocation as useDeliveryLocation } from '../../context/LocationContext';
import { getRoleHomePath } from '../../config/api';
import {
  Lock,
  Mail,
  CreditCard,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Leaf,
  Copy,
  CheckCircle2,
  Compass,
  Store,
  ShieldCheck,
  Sparkles,
  Clock,
  Sun,
  Moon,
  Smartphone,
} from 'lucide-react';

type CredentialWithOtp = Credential & { code?: string };

const DEFAULT_OTP_RESEND_SECONDS = 30;

export const LoginPage: React.FC = () => {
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
    gpsAccuracyM,
    locationError,
    detectCurrentLocation,
    setManualLocation,
  } = useDeliveryLocation();

  const navigate = useNavigate();
  const location = useLocation();

  const initialMode =
    new URLSearchParams(location.search).get('mode') === 'merchant' ? 'MERCHANT' : 'SHOPPER';
  const [portalMode, setPortalMode] = useState<'SHOPPER' | 'MERCHANT'>(initialMode);

  // Light / Dark Theme State
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cartpilot_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      if (isDark) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('cartpilot_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('cartpilot_theme', 'light');
      }
    } catch {
      // Ignore storage access errors in private contexts
    }
  }, [isDark]);

  const toggleTheme = () => setIsDark((prev) => !prev);

  // Phone OTP state
  const [phoneStep, setPhoneStep] = useState<'NUMBER' | 'OTP'>('NUMBER');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(6).fill(''));
  const [simulatedCode, setSimulatedCode] = useState<string | null>(null);
  const [copiedPill, setCopiedPill] = useState(false);
  const [phoneCooldown, setPhoneCooldown] = useState(DEFAULT_OTP_RESEND_SECONDS);
  const [shakeError, setShakeError] = useState(false);
  const digitRefs = useRef<(HTMLInputElement | null)[]>([]);
  const verifyingOtpRef = useRef(false);

  // Merchant email/password state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Quick PIN entry state
  const [showPinEditor, setShowPinEditor] = useState(false);
  const [quickPin, setQuickPin] = useState('');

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

  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;

  const triggerShakeError = useCallback((msg: string) => {
    setErrorMessage(msg);
    setSessionNotice(null);
    setShakeError(false);
    requestAnimationFrame(() => setShakeError(true));
  }, []);

  const redirectAfterAuth = useCallback(
    (userRole: UserRole) => {
      if (from && from !== '/login' && from !== '/register') {
        navigate(from, { replace: true });
        return;
      }
      navigate(getRoleHomePath(userRole), { replace: true });
    },
    [from, navigate]
  );

  // Countdown timer for phone OTP resend
  useEffect(() => {
    if (phoneStep !== 'OTP' || phoneCooldown <= 0) return;
    const interval = setInterval(() => {
      setPhoneCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [phoneStep, phoneCooldown]);

  // Verify 6-digit OTP
  const verifyPhoneOtp = useCallback(
    async (codeToVerify: string) => {
      if (verifyingOtpRef.current) return;
      const clean = codeToVerify.replace(/\D/g, '').slice(0, 6);
      if (clean.length !== 6) return;

      verifyingOtpRef.current = true;
      setIsLoading(true);
      setErrorMessage(null);
      setShakeError(false);

      const fullPhone = `+91${phoneNumber}`;
      try {
        const result = await loginWithPhoneOtp(fullPhone, clean);
        if (result.success && result.role) {
          redirectAfterAuth(result.role);
        } else {
          triggerShakeError(result.error || 'Invalid OTP code. Please try again.');
          setOtpDigits((prev) => Array(prev.length).fill(''));
          setTimeout(() => digitRefs.current[0]?.focus(), 50);
        }
      } finally {
        setIsLoading(false);
        verifyingOtpRef.current = false;
      }
    },
    [phoneNumber, loginWithPhoneOtp, redirectAfterAuth, triggerShakeError]
  );

  // WebOTP SMS auto-read API on supported mobile browsers (Android Chrome)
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
          setOtpDigits(smsCode.split(''));
          verifyPhoneOtp(smsCode);
        }
      })
      .catch(() => {
        // Ignore user cancel / timeout / unsupported signal errors
      });

    return () => abortController.abort();
  }, [phoneStep, verifyPhoneOtp]);

  // Auto-triangulate location silently only if permission already granted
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

  // Immediate synchronous guard: never render login page if already authenticated
  if (!authLoading && isAuthenticated && user) {
    const target = getRoleHomePath(user.role);
    if (typeof window !== 'undefined') {
      window.history.replaceState({ cartpilotApp: true, tab: 'home' }, '', target);
    }
    return <Navigate to={target} replace />;
  }

  const isPhoneValid = INDIAN_MOBILE_10_REGEX.test(phoneNumber);

  // Location handlers
  const handleDetectLocation = async () => {
    const resolved = await detectCurrentLocation();
    setShowPinEditor(!resolved);
  };

  const handleQuickPinApply = async () => {
    const cleanPin = quickPin.replace(/\D/g, '').slice(0, 6);
    if (cleanPin.length !== 6) return;
    const resolved = await setManualLocation(cleanPin);
    if (resolved) {
      setShowPinEditor(false);
      setQuickPin('');
    }
  };

  const primaryLocationLabel = (() => {
    if (
      currentLocation?.label &&
      currentLocation.label !== 'Current Location' &&
      !currentLocation.label.startsWith('GPS:')
    ) {
      return currentLocation.pincode
        ? `${currentLocation.label} · ${currentLocation.pincode}`
        : currentLocation.label;
    }
    if (selectedAddress?.areaLocality) {
      const base = [selectedAddress.areaLocality, selectedAddress.city]
        .filter((v, i, arr) => v && arr.indexOf(v) === i)
        .join(', ');
      return selectedAddress.pincode ? `${base} · ${selectedAddress.pincode}` : base;
    }
    return 'Set your delivery area';
  })();

  // Phone input handler (supports typing, paste, OS autofill with +91/0)
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneNumber(sanitizeIndianPhoneInput(e.target.value));
    if (errorMessage) setErrorMessage(null);
    if (shakeError) setShakeError(false);
  };

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhoneValid) {
      triggerShakeError('Please enter a valid 10-digit Indian mobile number starting with 6–9.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setSessionNotice(null);
    setShakeError(false);

    const result = await sendPhoneOtp(`+91${phoneNumber}`, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      setSimulatedCode(result.simulatedCode || null);
      const targetLen = result.otpLength || 6;
      setPhoneStep('OTP');
      setPhoneCooldown(result.cooldownSeconds ?? DEFAULT_OTP_RESEND_SECONDS);
      setOtpDigits(Array(targetLen).fill(''));
      setTimeout(() => {
        digitRefs.current[0]?.focus();
      }, 100);
    } else {
      triggerShakeError(result.error || 'Unable to send OTP. Please try again.');
    }
  };

  const handleResendPhoneOtp = async () => {
    if (phoneCooldown > 0 || isLoading) return;
    setIsLoading(true);
    setErrorMessage(null);
    setSessionNotice(null);
    setShakeError(false);

    const result = await sendPhoneOtp(`+91${phoneNumber}`, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      setSimulatedCode(result.simulatedCode || null);
      const targetLen = result.otpLength || otpDigits.length || 6;
      setPhoneCooldown(result.cooldownSeconds ?? DEFAULT_OTP_RESEND_SECONDS);
      setOtpDigits(Array(targetLen).fill(''));
      setTimeout(() => {
        digitRefs.current[0]?.focus();
      }, 100);
    } else {
      triggerShakeError(result.error || 'Unable to resend OTP. Please try again.');
    }
  };

  const handleDigitChange = (index: number, value: string) => {
    const digitsOnly = value.replace(/\D/g, '');
    const targetLen = otpDigits.length;

    if (errorMessage) setErrorMessage(null);
    if (shakeError) setShakeError(false);

    // Support OS/browser SMS autofill (one-time-code) or multi-char fill into box 0
    if (digitsOnly.length > 1) {
      const sliced = digitsOnly.slice(0, targetLen).split('');
      const next = Array.from({ length: targetLen }, (_, idx) => sliced[idx] || '');
      setOtpDigits(next);
      const focusIdx = Math.min(sliced.length, targetLen - 1);
      digitRefs.current[focusIdx]?.focus();
      const fullCode = next.join('');
      if (fullCode.length === targetLen) {
        verifyPhoneOtp(fullCode);
      }
      return;
    }

    const sanitized = digitsOnly.slice(-1);
    const next = [...otpDigits];
    next[index] = sanitized;
    setOtpDigits(next);

    if (sanitized && index < targetLen - 1) {
      digitRefs.current[index + 1]?.focus();
    }

    const fullCode = next.join('');
    if (fullCode.length === targetLen) {
      verifyPhoneOtp(fullCode);
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      digitRefs.current[index - 1]?.focus();
    }
  };

  const handlePasteOtp = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const targetLen = otpDigits.length;
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, targetLen);
    if (!pasted) return;

    const chars = pasted.split('');
    const nextDigits = Array.from({ length: targetLen }, (_, idx) => chars[idx] || '');
    setOtpDigits(nextDigits);

    if (chars.length === targetLen) {
      verifyPhoneOtp(pasted);
    } else {
      digitRefs.current[Math.min(chars.length, targetLen - 1)]?.focus();
    }
  };

  const autoFillSimulatedCode = (code: string) => {
    const targetLen = otpDigits.length;
    const cleanCode = code.replace(/\D/g, '').slice(0, targetLen);
    const chars = cleanCode.split('');
    setOtpDigits(Array.from({ length: targetLen }, (_, idx) => chars[idx] || ''));
    setCopiedPill(true);
    setTimeout(() => setCopiedPill(false), 1800);
    if (cleanCode.length === targetLen) {
      verifyPhoneOtp(cleanCode);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setShakeError(false);
    setIsLoading(true);

    const result = await login(email.trim(), password);
    setIsLoading(false);

    if (result.success && result.role) {
      redirectAfterAuth(result.role);
    } else {
      triggerShakeError(result.error || 'Login failed. Please check your credentials.');
    }
  };

  return (
    <div className="w-full h-[100dvh] max-h-[100dvh] overflow-hidden overflow-x-clip flex flex-col lg:flex-row bg-[#FAFAFB] dark:bg-[#09090B] text-stone-900 dark:text-[#F4F4F5] transition-colors duration-200">
      {/* ── Left Column: Brand Showcase (Desktop >= 1024px) ───────────────────── */}
      <aside className="hidden lg:flex lg:w-[46%] xl:w-[44%] shrink-0 h-full flex-col justify-between p-8 xl:p-12 border-r border-stone-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0D0D10] relative overflow-hidden">
        <div className="flex items-center justify-between relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <Leaf className="w-5 h-5 fill-white" />
            </div>
            <div>
              <span className="font-heading font-extrabold text-xl tracking-tight text-stone-900 dark:text-white leading-none block">
                CartPilot
              </span>
              <span className="text-[10px] font-mono tracking-widest text-emerald-700 dark:text-emerald-400 font-bold uppercase mt-0.5 block">
                SMART GROCERY GATEWAY
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#18181E] border border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-300 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer shadow-2xs"
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="my-auto py-6 space-y-6 relative z-10">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100/70 dark:bg-emerald-500/10 border border-emerald-300/50 dark:border-emerald-500/20 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Pure-Veg Express Commerce</span>
            </div>
            <h1 className="text-3xl xl:text-4xl font-heading font-black tracking-tight leading-[1.15] text-stone-900 dark:text-white">
              Fresh Farm Groceries, <br />
              <span className="text-emerald-700 dark:text-emerald-400">One Mobile Tap Away</span>.
            </h1>
            <p className="text-sm text-stone-600 dark:text-zinc-400 leading-relaxed max-w-md">
              Sign in or create your shopper wallet in seconds with a verified +91 mobile number —
              zero passwords required.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 max-w-lg">
            <div className="p-3.5 rounded-2xl bg-stone-50/80 dark:bg-[#111115] border border-stone-200/80 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="font-heading font-bold text-xs text-stone-900 dark:text-white">
                  100% Pure Veg
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                Strictly plant-first &amp; organic certified dark-store pantry.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50/80 dark:bg-[#111115] border border-stone-200/80 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="font-heading font-bold text-xs text-stone-900 dark:text-white">
                  Scheduled Slots
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                Morning 6–10 AM or Evening 5–9 PM guaranteed drops.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50/80 dark:bg-[#111115] border border-stone-200/80 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="font-heading font-bold text-xs text-stone-900 dark:text-white">
                  Instant Wallet
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                1-tap checkout protected by customizable daily budget limits.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50/80 dark:bg-[#111115] border border-stone-200/80 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="font-heading font-bold text-xs text-stone-900 dark:text-white">
                  AI Meal Planner
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                Recipe-to-cart ingredient matching in real time.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-stone-200/60 dark:border-zinc-800/80 flex items-center justify-between text-xs text-stone-500 dark:text-zinc-400 relative z-10">
          <div className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>10,000+ orders delivered</span>
          </div>
          <span>Patna &amp; NCR Hubs</span>
        </div>
      </aside>

      {/* ── Right Column: Viewport-Locked Single-Screen Auth Panel ────────────── */}
      <main className="flex-1 min-h-0 h-full w-full flex flex-col overflow-hidden relative">
        {/* Compact Mobile/Tablet Header (< 1024px) */}
        <header
          className="w-full shrink-0 flex lg:hidden items-center justify-between px-4 py-2.5 border-b border-stone-200/70 dark:border-zinc-800/80 bg-[#FAFAFB]/95 dark:bg-[#09090B]/95 backdrop-blur-md"
          style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top, 0px))' }}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-2xs shrink-0">
              <Leaf className="w-4 h-4 fill-white" />
            </div>
            <div>
              <span className="font-heading font-extrabold text-base text-stone-900 dark:text-white tracking-tight leading-none block">
                CartPilot
              </span>
              <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400 font-semibold leading-none mt-0.5 block">
                Pure-Veg Express
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#111115] border border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-300 flex items-center justify-center shadow-2xs cursor-pointer"
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        {/* Scroll-Contained Center Auth Body */}
        <div className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-clip px-4 sm:px-8 lg:px-10 flex flex-col">
          <div className="w-full max-w-md mx-auto my-auto py-2 sm:py-5 space-y-3 sm:space-y-4">
            {/* Stale-Session Re-Auth Notice */}
            {sessionNotice && !errorMessage && (
              <div
                role="status"
                className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-300 text-xs font-medium flex items-center gap-2"
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>{sessionNotice}</span>
              </div>
            )}

            {/* Accessible Error Banner */}
            {errorMessage && (
              <div
                role="alert"
                className={`p-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2 ${
                  shakeError ? 'animate-shake' : ''
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{errorMessage}</span>
              </div>
            )}

            {/* ── Mode A: Shopper Mobile OTP (Primary Identity Flow) ───────────── */}
            {portalMode === 'SHOPPER' ? (
              phoneStep === 'NUMBER' ? (
                <div className="space-y-3 sm:space-y-4">
                  {/* Focused Blinkit-style Greeting */}
                  <div className="space-y-0.5 sm:space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Shopper Login / Sign Up</span>
                    </div>
                    <h2 className="font-heading font-extrabold text-lg sm:text-2xl tracking-tight text-stone-900 dark:text-white leading-tight">
                      Sign in with your mobile
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-zinc-400 leading-snug">
                      New to CartPilot? Your shopper account &amp; wallet activate automatically on
                      OTP verification.
                    </p>
                  </div>

                  {/* Delivery Location & Dark Store Check Card */}
                  <div
                    data-testid="login-location-card"
                    className="rounded-2xl bg-white dark:bg-[#111115] border border-stone-200/90 dark:border-zinc-800 p-3 shadow-2xs space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <span className="relative flex h-2 w-2 shrink-0 mt-1.5">
                          <span
                            className={`relative inline-flex rounded-full h-2 w-2 ${
                              serviceability?.isServiceable === false
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            }`}
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400 leading-none mb-1">
                            Delivering to
                          </div>
                          <div
                            className="text-[13px] font-heading font-bold text-stone-900 dark:text-white leading-snug truncate"
                            title={currentLocation?.fullCleanAddress || primaryLocationLabel}
                          >
                            {isDetectingLocation
                              ? 'Triangulating live GPS...'
                              : primaryLocationLabel}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleDetectLocation}
                          disabled={isDetectingLocation}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-[#18181E] border border-stone-200 dark:border-zinc-700 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:bg-stone-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          {isDetectingLocation ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Compass className="w-3 h-3" />
                          )}
                          <span>{isDetectingLocation ? 'Locating' : 'Detect'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPinEditor((v) => !v)}
                          aria-label="Enter PIN code"
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-[#18181E] border border-stone-200 dark:border-zinc-700 text-[11px] font-bold text-stone-700 dark:text-zinc-300 hover:bg-stone-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          PIN
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] text-stone-500 dark:text-zinc-400 flex items-center justify-between gap-2 pl-4">
                      {locationError ? (
                        <span className="text-amber-700 dark:text-amber-400 font-medium truncate">
                          {locationError}
                        </span>
                      ) : serviceability ? (
                        <span
                          className={`font-medium truncate ${
                            serviceability.isServiceable
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {serviceability.isServiceable
                            ? `${serviceability.storeName || serviceability.nearestStore?.name || 'Dark Store Hub'}${
                                typeof serviceability.distanceKm === 'number'
                                  ? ` · ${serviceability.distanceKm.toFixed(1)} km away`
                                  : ' · Serviceable'
                              }`
                            : serviceability.nearestStore
                              ? `Nearest hub: ${serviceability.nearestStore.name} (${serviceability.nearestStore.distanceKm.toFixed(1)} km)`
                              : 'Upcoming expansion area'}
                        </span>
                      ) : (
                        <span className="truncate">Tap Detect or PIN to check delivery hub</span>
                      )}

                      {typeof gpsAccuracyM === 'number' && gpsAccuracyM > 0 && !locationError && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-[#18181E] text-stone-500 dark:text-zinc-400 shrink-0">
                          ±{gpsAccuracyM}m
                        </span>
                      )}
                    </div>

                    {showPinEditor && (
                      <div className="pt-2 border-t border-stone-200/70 dark:border-zinc-800 flex items-center gap-2">
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={6}
                          value={quickPin}
                          onChange={(e) =>
                            setQuickPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleQuickPinApply();
                            }
                          }}
                          placeholder="Enter 6-digit PIN (e.g. 800020)"
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAFAFB] dark:bg-[#09090B] text-[16px] sm:text-xs font-mono font-semibold text-stone-900 dark:text-white focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={handleQuickPinApply}
                          disabled={quickPin.length !== 6 || isDetectingLocation}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-45 cursor-pointer shrink-0"
                        >
                          Check
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Mobile Number Form */}
                  <form onSubmit={handleSendPhoneOtp} className="space-y-3">
                    <div>
                      <label
                        htmlFor="shopper-mobile-input"
                        className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300 mb-1.5"
                      >
                        Mobile Number
                      </label>
                      <div
                        className={`flex items-center rounded-xl bg-white dark:bg-[#111115] border px-3.5 py-2.5 shadow-2xs transition-colors ${
                          isPhoneValid
                            ? 'border-emerald-500 dark:border-emerald-500'
                            : 'border-stone-300 dark:border-zinc-800 focus-within:border-emerald-500'
                        }`}
                      >
                        <span className="text-xs font-bold text-stone-800 dark:text-zinc-200 flex items-center gap-1.5 shrink-0 select-none pr-3 mr-3 border-r border-stone-200 dark:border-zinc-700">
                          <span aria-hidden="true">🇮🇳</span>
                          <span>+91</span>
                        </span>
                        <input
                          id="shopper-mobile-input"
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel-national"
                          value={phoneNumber}
                          onChange={handlePhoneChange}
                          placeholder="Enter 10-digit mobile number"
                          maxLength={14}
                          className="w-full min-w-0 bg-transparent text-[16px] sm:text-sm font-semibold tracking-wide text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none"
                        />
                        {isPhoneValid && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 ml-2" />
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={!isPhoneValid || isLoading}
                      className={`w-full min-h-[48px] py-2.5 px-4 rounded-xl font-heading font-bold text-xs flex items-center justify-between transition-all ${
                        isPhoneValid && !isLoading
                          ? 'bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white shadow-md cursor-pointer'
                          : 'bg-stone-200 text-stone-500 border border-stone-300 dark:bg-[#18181E] dark:text-zinc-400 dark:border-zinc-800 cursor-not-allowed'
                      }`}
                    >
                      {isLoading ? (
                        <div className="w-full flex items-center justify-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Sending OTP...</span>
                        </div>
                      ) : (
                        <>
                          <span className="flex-1 text-center">Continue with OTP</span>
                          <span
                            className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                              isPhoneValid
                                ? 'bg-emerald-700 text-white'
                                : 'bg-stone-300/60 dark:bg-zinc-800 text-stone-500 dark:text-zinc-400'
                            }`}
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </>
                      )}
                    </button>
                  </form>

                  {/* Subtle Partner Switch Link */}
                  <div className="pt-2 border-t border-stone-200/70 dark:border-zinc-800/80 flex items-center justify-between text-xs">
                    <span className="text-stone-500 dark:text-zinc-400">
                      Partnering with CartPilot?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPortalMode('MERCHANT');
                        setErrorMessage(null);
                        setShakeError(false);
                      }}
                      className="inline-flex items-center gap-1 font-heading font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>Merchant Login →</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* ── Step 2: 6-Digit SMS OTP Verification ────────────────────── */
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneStep('NUMBER');
                        setErrorMessage(null);
                        setShakeError(false);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Change Number</span>
                    </button>
                    <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-full">
                      {otpDigits.length}-Digit OTP
                    </span>
                  </div>

                  {/* Dev / Test Quick-Fill Helper (hidden in production when simulatedCode is omitted) */}
                  {simulatedCode && (
                    <button
                      type="button"
                      onClick={() => autoFillSimulatedCode(simulatedCode)}
                      className="w-full p-2.5 px-3 rounded-xl bg-stone-900 dark:bg-[#1E2124] text-white flex items-center justify-between cursor-pointer hover:bg-stone-800 transition-colors border border-stone-700 text-left"
                    >
                      <span className="text-xs">
                        Dev Code:{' '}
                        <strong className="font-mono text-emerald-400">{simulatedCode}</strong>
                      </span>
                      <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                        {copiedPill ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedPill ? 'Applied' : 'Tap to Fill'}</span>
                      </span>
                    </button>
                  )}

                  <div className="text-center space-y-1">
                    <h2 className="font-heading font-extrabold text-xl text-stone-900 dark:text-white">
                      Verify Phone Number
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-zinc-400">
                      Enter the {otpDigits.length}-digit code sent to{' '}
                      <span className="font-semibold text-stone-800 dark:text-zinc-200 font-mono">
                        {formatIndianPhoneDisplay(phoneNumber)}
                      </span>
                    </p>
                  </div>

                  {/* 6 OTP Boxes with Auto-Submit & SMS Autofill */}
                  <div
                    className={`flex items-center justify-center gap-1.5 sm:gap-2.5 ${
                      shakeError ? 'animate-shake' : ''
                    }`}
                  >
                    {otpDigits.map((digit, idx) => (
                      <input
                        key={idx}
                        ref={(el) => (digitRefs.current[idx] = el)}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                        aria-label={`OTP digit ${idx + 1} of ${otpDigits.length}`}
                        maxLength={idx === 0 ? otpDigits.length : 1}
                        value={digit}
                        onChange={(e) => handleDigitChange(idx, e.target.value)}
                        onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                        onPaste={handlePasteOtp}
                        className={`w-10 sm:w-11 h-12 text-center text-[18px] sm:text-xl font-heading font-black rounded-xl border-2 focus:outline-none shadow-2xs transition-colors ${
                          digit
                            ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300'
                            : 'bg-white dark:bg-[#16181A] border-stone-300 dark:border-[#2A2D31] text-stone-900 dark:text-white focus:border-emerald-600'
                        }`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => verifyPhoneOtp(otpDigits.join(''))}
                    disabled={otpDigits.some((d) => d === '') || isLoading}
                    className="w-full min-h-[48px] py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 active:scale-[0.99] text-white font-heading font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying Code...</span>
                      </>
                    ) : (
                      <span>Verify &amp; Continue</span>
                    )}
                  </button>

                  <div className="text-center text-xs text-stone-500 dark:text-zinc-400">
                    {phoneCooldown > 0 ? (
                      <span>
                        Resend OTP in 00:
                        {phoneCooldown < 10 ? `0${phoneCooldown}` : phoneCooldown}s
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleResendPhoneOtp}
                        disabled={isLoading}
                        className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Resend OTP Code
                      </button>
                    )}
                  </div>
                </div>
              )
            ) : (
              /* ── Mode B: Merchant Partner Login ────────────────────────────── */
              <form onSubmit={handleEmailLogin} className="space-y-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setPortalMode('SHOPPER');
                    setErrorMessage(null);
                    setShakeError(false);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Shopper Login</span>
                </button>

                <div className="text-left space-y-0.5">
                  <h2 className="font-heading font-extrabold text-xl text-stone-900 dark:text-white">
                    Merchant Partner Hub
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    Manage your pure-veg grocery catalog, dark-store sync, and inventory.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="merchant-email-input"
                    className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300 mb-1"
                  >
                    Merchant Email
                  </label>
                  <div className="flex items-center rounded-xl bg-white dark:bg-[#111115] border border-stone-300 dark:border-zinc-800 px-3.5 py-2.5 focus-within:border-emerald-500 shadow-2xs transition-colors">
                    <Mail className="w-4 h-4 text-stone-400 mr-2 shrink-0" />
                    <input
                      id="merchant-email-input"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="merchant@freshgrocers.com"
                      required
                      className="w-full min-w-0 bg-transparent text-[16px] sm:text-sm font-medium text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="merchant-password-input"
                      className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300"
                    >
                      Password
                    </label>
                    <Link
                      to="/forgot-password"
                      className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline font-semibold"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="flex items-center rounded-xl bg-white dark:bg-[#111115] border border-stone-300 dark:border-zinc-800 px-3.5 py-2.5 focus-within:border-emerald-500 shadow-2xs transition-colors">
                    <Lock className="w-4 h-4 text-stone-400 mr-2 shrink-0" />
                    <input
                      id="merchant-password-input"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      required
                      className="w-full min-w-0 bg-transparent text-[16px] sm:text-sm font-medium text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="text-stone-400 hover:text-stone-600 dark:hover:text-zinc-200 transition-colors cursor-pointer shrink-0"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[48px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-heading font-bold text-xs flex items-center justify-between shadow-md transition-all cursor-pointer"
                >
                  {isLoading ? (
                    <div className="w-full flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Signing in...</span>
                    </div>
                  ) : (
                    <>
                      <span className="flex-1 text-center">Sign In to Merchant Hub</span>
                      <span className="w-6 h-6 rounded-lg bg-emerald-700 flex items-center justify-center text-white shrink-0">
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </>
                  )}
                </button>

                <div className="text-center text-xs text-stone-500 dark:text-zinc-400 pt-1">
                  <span>Want to sell on CartPilot? </span>
                  <Link
                    to="/become-merchant"
                    className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Apply as a Merchant →
                  </Link>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Pinned Bottom Micro Footer */}
        <footer className="w-full shrink-0 border-t border-stone-200/70 dark:border-zinc-800/80 bg-[#FAFAFB]/95 dark:bg-[#09090B]/95 px-4 sm:px-8 lg:px-10 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))]">
          <div className="w-full max-w-md lg:max-w-none mx-auto text-center text-[11px] text-stone-500 dark:text-zinc-400 flex flex-col sm:flex-row items-center justify-between gap-1.5">
            <span>
              By continuing, you agree to our{' '}
              <Link to="/terms" className="underline hover:text-stone-800 dark:hover:text-zinc-200">
                Terms
              </Link>{' '}
              &amp;{' '}
              <Link
                to="/privacy"
                className="underline hover:text-stone-800 dark:hover:text-zinc-200"
              >
                Privacy Policy
              </Link>
            </span>
            <div className="flex items-center gap-4">
              <Link
                to="/oms/login"
                className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors inline-flex items-center gap-1 font-medium"
              >
                <Store className="w-3 h-3" />
                <span>Order Hub</span>
              </Link>
              <Link
                to="/admin/login"
                className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors inline-flex items-center gap-1 font-medium"
              >
                <Lock className="w-3 h-3" />
                <span>Master Admin</span>
              </Link>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
};
