import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { SignInButton, SignUpButton } from '@clerk/clerk-react';
import { useAuth, UserRole } from '../../context/AuthContext';
import { useLocation as useDeliveryLocation } from '../../context/LocationContext';
import { CLERK_PUBLISHABLE_KEY, getRoleHomePath } from '../../config/api';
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
  ChevronDown,
  ShoppingBag,
  Store,
  ShieldCheck,
  Sparkles,
  Clock,
  Sun,
  Moon,
  User,
} from 'lucide-react';

export const LoginPage: React.FC = () => {
  const {
    login,
    register,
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

  // Mode: 'SHOPPER' | 'MERCHANT' | 'REGISTER'
  const [authMode, setAuthMode] = useState<'SHOPPER' | 'MERCHANT' | 'REGISTER'>('SHOPPER');

  // Light / Dark Theme State (Default to Light)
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
    } catch {}
  }, [isDark]);

  const toggleTheme = () => setIsDark((prev) => !prev);

  // Phone OTP state
  const [phoneStep, setPhoneStep] = useState<'NUMBER' | 'OTP'>('NUMBER');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(6).fill(''));
  const [simulatedCode, setSimulatedCode] = useState<string | null>(null);
  const [copiedPill, setCopiedPill] = useState(false);
  const [phoneCooldown, setPhoneCooldown] = useState(60);
  const digitRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Email & Password state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Register form specific state
  const [registerName, setRegisterName] = useState('');
  const [registerPhone, setRegisterPhone] = useState('');

  // Quick PIN entry toggle & input for Delivery Card
  const [showPinEditor, setShowPinEditor] = useState(false);
  const [quickPin, setQuickPin] = useState('');

  // Common UI state
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Redirect target after authentication
  const from = (location.state as any)?.from?.pathname;

  const redirectAfterAuth = (userRole: UserRole) => {
    if (from && from !== '/login') {
      navigate(from, { replace: true });
      return;
    }
    navigate(getRoleHomePath(userRole), { replace: true });
  };

  // Countdown timer for phone OTP resend (unconditional before early return)
  useEffect(() => {
    if (phoneStep !== 'OTP' || phoneCooldown <= 0) return;
    const interval = setInterval(() => {
      setPhoneCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [phoneStep, phoneCooldown]);

  // Auto-triangulate location seamlessly if browser permission was previously granted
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

  // Real GPS multi-sample triangulation & reverse-geocoded locality resolution
  const handleDetectLocation = async () => {
    const resolved = await detectCurrentLocation();
    if (!resolved) {
      setShowPinEditor(true);
    } else {
      setShowPinEditor(false);
    }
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

  // --- Phone OTP Handlers ---
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 10);
    setPhoneNumber(raw);
    if (errorMessage) setErrorMessage(null);
  };

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phoneNumber.length !== 10) {
      setErrorMessage('Please enter a valid 10-digit mobile number');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    const fullPhone = `+91${phoneNumber}`;
    const result = await sendPhoneOtp(fullPhone, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      if (result.simulatedCode) {
        setSimulatedCode(result.simulatedCode);
      }
      const targetLen = result.otpLength || 6;
      setPhoneStep('OTP');
      setPhoneCooldown(60);
      setOtpDigits(Array(targetLen).fill(''));
      setTimeout(() => {
        digitRefs.current[0]?.focus();
      }, 100);
    } else {
      setErrorMessage(result.error || 'Unable to send OTP. Please try again.');
    }
  };

  const handleResendPhoneOtp = async () => {
    if (phoneCooldown > 0 || isLoading) return;
    setIsLoading(true);
    setErrorMessage(null);

    const fullPhone = `+91${phoneNumber}`;
    const result = await sendPhoneOtp(fullPhone, 'PHONE_LOGIN');
    setIsLoading(false);

    if (result.success) {
      if (result.simulatedCode) {
        setSimulatedCode(result.simulatedCode);
      }
      const targetLen = result.otpLength || otpDigits.length || 6;
      setPhoneCooldown(60);
      setOtpDigits(Array(targetLen).fill(''));
      setTimeout(() => {
        digitRefs.current[0]?.focus();
      }, 100);
    } else {
      setErrorMessage(result.error || 'Unable to resend OTP. Please try again.');
    }
  };

  const handleDigitChange = (index: number, value: string) => {
    const digitsOnly = value.replace(/\D/g, '');
    const targetLen = otpDigits.length;

    // Support OS/browser SMS autofill (one-time-code) pasting the full OTP into a single input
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
      const focusIndex = Math.min(chars.length, targetLen - 1);
      digitRefs.current[focusIndex]?.focus();
    }
  };

  const autoFillSimulatedCode = (code: string) => {
    const targetLen = otpDigits.length;
    const cleanCode = code.replace(/\D/g, '').slice(0, targetLen);
    const chars = cleanCode.split('');
    const nextDigits = Array.from({ length: targetLen }, (_, idx) => chars[idx] || '');
    setOtpDigits(nextDigits);
    setCopiedPill(true);
    setTimeout(() => setCopiedPill(false), 2000);
    if (cleanCode.length === targetLen) {
      verifyPhoneOtp(cleanCode);
    }
  };

  const verifyPhoneOtp = async (codeToVerify: string) => {
    setIsLoading(true);
    setErrorMessage(null);

    const fullPhone = `+91${phoneNumber}`;
    const result = await loginWithPhoneOtp(fullPhone, codeToVerify);
    setIsLoading(false);

    if (result.success && result.role) {
      redirectAfterAuth(result.role);
    } else {
      setErrorMessage(result.error || 'Invalid OTP code. Please try again.');
      setOtpDigits((prev) => Array(prev.length).fill(''));
      digitRefs.current[0]?.focus();
    }
  };

  // --- Email/Password Handlers (Merchant Partner) ---
  const handleEmailLogin = async (
    e?: React.FormEvent,
    customEmail?: string,
    customPassword?: string
  ) => {
    if (e) e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    const loginEmail = customEmail || email;
    const loginPassword = customPassword || password;

    const result = await login(loginEmail, loginPassword);
    setIsLoading(false);

    if (result.success && result.role) {
      redirectAfterAuth(result.role);
    } else {
      setErrorMessage(result.error || 'Login failed. Please check your credentials.');
    }
  };

  // --- Registration Handler (Inline Create Account) ---
  const handleRegisterShopper = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!registerName.trim()) {
      setErrorMessage('Please enter your full name');
      return;
    }
    if (!email.trim()) {
      setErrorMessage('Please enter your email address');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters');
      return;
    }

    setIsLoading(true);
    const result = await register(
      registerName.trim(),
      email.trim(),
      password,
      registerPhone ? `+91${registerPhone}` : undefined
    );
    setIsLoading(false);

    if (result.success) {
      navigate('/shopper', { replace: true });
    } else {
      setErrorMessage(result.error || 'Registration failed. Please try again.');
    }
  };

  return (
    <div className="w-full h-[100dvh] max-h-[100dvh] overflow-hidden overflow-x-clip flex flex-col lg:flex-row bg-[#FAFAFB] dark:bg-[#09090B] text-stone-900 dark:text-[#F4F4F5] transition-colors duration-200">
      {/* ── Left Column: Brand Showcase (Desktop only >= 1024px) ──────────────── */}
      <aside className="hidden lg:flex lg:w-[46%] xl:w-[44%] shrink-0 h-full flex-col justify-between p-8 xl:p-12 border-r border-stone-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0D0D10] relative overflow-hidden">
        {/* Top Header: Brand & Theme Toggle */}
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
            className="p-2 rounded-xl bg-stone-50 dark:bg-[#18181E] border border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-300 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer shadow-2xs"
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Hero Value Showcase */}
        <div className="my-auto py-6 space-y-6 relative z-10">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100/70 dark:bg-emerald-500/10 border border-emerald-300/50 dark:border-emerald-500/20 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Next-Gen Pure-Veg Commerce</span>
            </div>
            <h1 className="text-3xl xl:text-4xl font-heading font-black tracking-tight leading-[1.15] text-stone-900 dark:text-white">
              Autonomous Groceries, <br />
              <span className="text-emerald-700 dark:text-emerald-400">Policy-Controlled</span>.
            </h1>
            <p className="text-sm text-stone-600 dark:text-zinc-400 leading-relaxed max-w-md">
              Order fresh farm harvests till midnight. Guaranteed morning and evening delivery slots
              with bank-grade budget mandates.
            </p>
          </div>

          {/* Key Value Cards */}
          <div className="grid grid-cols-2 gap-3 max-w-lg">
            <div className="p-3.5 rounded-2xl bg-stone-50/80 dark:bg-[#111115] border border-stone-200/80 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="font-heading font-bold text-xs text-stone-900 dark:text-white">
                  100% Vegetarian
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                Strictly meat-free, organic certified pantry items.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50/80 dark:bg-[#111115] border border-stone-200/80 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="font-heading font-bold text-xs text-stone-900 dark:text-white">
                  Next-Day Slots
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                Morning 6–10 AM or Evening 5–9 PM scheduled drops.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50/80 dark:bg-[#111115] border border-stone-200/80 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="font-heading font-bold text-xs text-stone-900 dark:text-white">
                  Instant Ledger
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                1-tap wallet checkout with zero gateway friction.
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
                Recipe-to-cart autonomous ingredient matching.
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Social Proof */}
        <div className="pt-4 border-t border-stone-200/60 dark:border-zinc-800/80 flex items-center justify-between text-xs text-stone-500 dark:text-zinc-400 relative z-10">
          <div className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>10,000+ orders delivered</span>
          </div>
          <span>Patna &amp; NCR Hubs</span>
        </div>
      </aside>

      {/* ── Right Column: Viewport-Locked Auth Panel (Zero Outer Scroll) ───────── */}
      <main className="flex-1 min-h-0 h-full w-full flex flex-col overflow-hidden relative">
        {/* Pinned Mobile Header Bar (< 1024px) */}
        <header
          className="w-full shrink-0 flex lg:hidden items-center justify-between px-4 py-2.5 border-b border-stone-200/70 dark:border-zinc-800/80 bg-[#FAFAFB]/95 dark:bg-[#09090B]/95 backdrop-blur-md"
          style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top, 0px))' }}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-2xs shrink-0">
              <Leaf className="w-4 h-4 fill-white" />
            </div>
            <span className="font-heading font-extrabold text-base text-stone-900 dark:text-white tracking-tight leading-none">
              CartPilot
            </span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#111115] border border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-300 flex items-center justify-center shadow-2xs cursor-pointer"
            title="Toggle Theme"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        {/* Scroll-Contained Body */}
        <div className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-clip px-4 sm:px-8 lg:px-10 flex flex-col">
          <div className="w-full max-w-md mx-auto my-auto py-3 space-y-3.5">
            {/* Tri-Pill Mode Switcher (Shopper, Merchant, Register) */}
            <div className="flex items-center p-1 rounded-2xl bg-stone-100 dark:bg-[#111115] border border-stone-200/80 dark:border-zinc-800 shadow-2xs">
              <button
                type="button"
                aria-pressed={authMode === 'SHOPPER'}
                onClick={() => {
                  setAuthMode('SHOPPER');
                  setPhoneStep('NUMBER');
                  setErrorMessage(null);
                }}
                className={`flex-1 py-2 px-2 rounded-xl text-xs font-heading font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  authMode === 'SHOPPER'
                    ? 'bg-white dark:bg-[#18181E] text-emerald-700 dark:text-white shadow-2xs border border-stone-200/60 dark:border-zinc-700/70'
                    : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Shopper</span>
              </button>

              <button
                type="button"
                aria-pressed={authMode === 'MERCHANT'}
                onClick={() => {
                  setAuthMode('MERCHANT');
                  setErrorMessage(null);
                }}
                className={`flex-1 py-2 px-2 rounded-xl text-xs font-heading font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  authMode === 'MERCHANT'
                    ? 'bg-white dark:bg-[#18181E] text-emerald-700 dark:text-white shadow-2xs border border-stone-200/60 dark:border-zinc-700/70'
                    : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>Merchant</span>
              </button>

              <button
                type="button"
                aria-pressed={authMode === 'REGISTER'}
                onClick={() => {
                  setAuthMode('REGISTER');
                  setErrorMessage(null);
                }}
                className={`flex-1 py-2 px-2 rounded-xl text-xs font-heading font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  authMode === 'REGISTER'
                    ? 'bg-white dark:bg-[#18181E] text-emerald-700 dark:text-white shadow-2xs border border-stone-200/60 dark:border-zinc-700/70'
                    : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>New User</span>
              </button>
            </div>

            {/* Error Banner */}
            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">{errorMessage}</span>
              </div>
            )}

            {/* ── Mode A: Shopper Login Form ──────────────────────────────────── */}
            {authMode === 'SHOPPER' && (
              <div className="space-y-3.5">
                {phoneStep === 'NUMBER' ? (
                  <>
                    {/* Delivery Location & Dark Store Triangulation Card */}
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
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 dark:text-zinc-500 leading-none mb-1">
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
                            className="min-h-[30px] px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-[#18181E] border border-stone-200 dark:border-zinc-700 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:bg-stone-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-60"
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
                            className="min-h-[30px] px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-[#18181E] border border-stone-200 dark:border-zinc-700 text-[11px] font-bold text-stone-700 dark:text-zinc-300 hover:bg-stone-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                          >
                            PIN
                          </button>
                        </div>
                      </div>

                      {/* Triangulation / Serviceability / Precision Status */}
                      <div className="text-[11px] text-stone-500 dark:text-zinc-400 flex items-center justify-between gap-2 pl-4">
                        {locationError ? (
                          <span className="text-amber-600 dark:text-amber-400 font-medium truncate">
                            {locationError}
                          </span>
                        ) : serviceability ? (
                          <span
                            className={`font-medium truncate ${
                              serviceability.isServiceable
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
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

                    {/* Phone OTP Submit Form */}
                    <form onSubmit={handleSendPhoneOtp} className="space-y-3">
                      <div>
                        <label className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300 mb-1">
                          Mobile Number
                        </label>
                        <div className="flex items-center rounded-xl bg-white dark:bg-[#111115] border border-stone-300 dark:border-zinc-800 px-3.5 py-2.5 focus-within:border-emerald-500 shadow-2xs transition-colors">
                          <span className="text-xs font-bold text-stone-800 dark:text-zinc-200 flex items-center gap-1 shrink-0 select-none mr-2">
                            <span>🇮🇳</span>
                            <span>+91</span>
                            <ChevronDown className="w-3 h-3 text-stone-400" />
                          </span>
                          <input
                            type="tel"
                            value={phoneNumber}
                            onChange={handlePhoneChange}
                            placeholder="Enter 10-digit mobile number"
                            maxLength={10}
                            className="w-full min-w-0 bg-transparent text-[16px] sm:text-sm font-medium text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={phoneNumber.length !== 10 || isLoading}
                        className={`w-full min-h-[46px] py-2.5 px-4 rounded-xl font-heading font-bold text-xs flex items-center justify-between transition-all ${
                          phoneNumber.length === 10 && !isLoading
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
                                phoneNumber.length === 10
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

                    {/* Google OAuth Option (when Clerk is configured) */}
                    {Boolean(CLERK_PUBLISHABLE_KEY) && (
                      <>
                        <div className="relative my-2 flex items-center justify-center">
                          <div className="w-full border-t border-stone-200 dark:border-zinc-800" />
                          <span className="absolute px-3 bg-[#FAFAFB] dark:bg-[#09090B] text-[10px] font-bold text-stone-400 dark:text-zinc-500 uppercase tracking-widest">
                            OR
                          </span>
                        </div>

                        <SignInButton mode="modal" forceRedirectUrl="/shopper">
                          <button
                            type="button"
                            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-white dark:bg-[#111115] hover:bg-stone-50 dark:hover:bg-[#18181E] border border-stone-300 dark:border-zinc-800 text-stone-800 dark:text-zinc-100 font-bold text-xs flex items-center justify-center gap-2.5 transition-colors cursor-pointer shadow-2xs"
                          >
                            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                              <path
                                fill="#4285F4"
                                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                              />
                              <path
                                fill="#34A853"
                                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                              />
                              <path
                                fill="#FBBC05"
                                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                              />
                              <path
                                fill="#EA4335"
                                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                              />
                            </svg>
                            <span>Continue with Google</span>
                          </button>
                        </SignInButton>
                      </>
                    )}
                  </>
                ) : (
                  /* Step 2: OTP Verification */
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setPhoneStep('NUMBER');
                          setErrorMessage(null);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Change Number</span>
                      </button>
                      <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full">
                        {otpDigits.length}-Digit OTP
                      </span>
                    </div>

                    {/* Simulated Code Quick-Fill Helper */}
                    {simulatedCode && (
                      <div
                        onClick={() => autoFillSimulatedCode(simulatedCode)}
                        className="p-2 px-3 rounded-xl bg-stone-900 dark:bg-[#1E2124] text-white flex items-center justify-between cursor-pointer hover:bg-stone-800 transition-colors border border-stone-700"
                      >
                        <span className="text-xs">
                          Demo Code:{' '}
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
                      </div>
                    )}

                    <div className="text-center space-y-1">
                      <h2 className="font-heading font-extrabold text-lg text-stone-900 dark:text-white">
                        Verify Phone Number
                      </h2>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        Enter the {otpDigits.length}-digit code sent to +91 {phoneNumber}
                      </p>
                    </div>

                    {/* 6 OTP Digits */}
                    <div className="flex items-center justify-center gap-1.5 sm:gap-2.5">
                      {otpDigits.map((digit, idx) => (
                        <input
                          key={idx}
                          ref={(el) => (digitRefs.current[idx] = el)}
                          type="text"
                          inputMode="numeric"
                          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                          aria-label={`OTP digit ${idx + 1} of ${otpDigits.length}`}
                          maxLength={idx === 0 ? otpDigits.length : 1}
                          value={digit}
                          onChange={(e) => handleDigitChange(idx, e.target.value)}
                          onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                          onPaste={handlePasteOtp}
                          className={`w-10 sm:w-11 h-12 text-center text-lg sm:text-xl font-heading font-black rounded-xl border-2 focus:outline-none shadow-2xs transition-colors ${
                            digit
                              ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300'
                              : 'bg-white dark:bg-[#16181A] border-stone-300 dark:border-[#2A2D31] text-stone-900 dark:text-white focus:border-emerald-600'
                          }`}
                        />
                      ))}
                    </div>

                    {/* Manual Verify & Continue */}
                    <button
                      type="button"
                      onClick={() => verifyPhoneOtp(otpDigits.join(''))}
                      disabled={otpDigits.some((d) => d === '') || isLoading}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] text-white font-heading font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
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

                    {/* Resend Timer */}
                    <div className="text-center text-xs text-stone-500 dark:text-stone-400">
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
                )}
              </div>
            )}

            {/* ── Mode B: Merchant Login Form ─────────────────────────────────── */}
            {authMode === 'MERCHANT' && (
              <form onSubmit={handleEmailLogin} className="space-y-3.5">
                <div className="text-left space-y-0.5 mb-2">
                  <h2 className="font-heading font-extrabold text-lg text-stone-900 dark:text-white">
                    Merchant Partner Hub
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Manage your pure-veg grocery catalog and fulfillment.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300 mb-1">
                    Merchant Email
                  </label>
                  <div className="flex items-center rounded-xl bg-white dark:bg-[#111115] border border-stone-300 dark:border-zinc-800 px-3.5 py-2.5 focus-within:border-emerald-500 shadow-2xs transition-colors">
                    <Mail className="w-4 h-4 text-stone-400 mr-2 shrink-0" />
                    <input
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
                    <label className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300">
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
                      className="text-stone-400 hover:text-stone-600 dark:hover:text-zinc-200 transition-colors cursor-pointer shrink-0"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-heading font-bold text-xs flex items-center justify-between shadow-md transition-all cursor-pointer"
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

                <div className="text-center text-xs text-stone-500 dark:text-stone-400 pt-1">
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

            {/* ── Mode C: Inline Registration (Create Account) ────────────────── */}
            {authMode === 'REGISTER' && (
              <form onSubmit={handleRegisterShopper} className="space-y-3">
                <div>
                  <label className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300 mb-1">
                    Full Name
                  </label>
                  <div className="flex items-center rounded-xl bg-white dark:bg-[#111115] border border-stone-300 dark:border-zinc-800 px-3.5 py-2.5 focus-within:border-emerald-500 shadow-2xs">
                    <User className="w-4 h-4 text-stone-400 mr-2 shrink-0" />
                    <input
                      type="text"
                      value={registerName}
                      onChange={(e) => setRegisterName(e.target.value)}
                      placeholder="Enter your full name"
                      required
                      className="w-full min-w-0 bg-transparent text-[16px] sm:text-sm font-medium text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300 mb-1">
                    Email Address
                  </label>
                  <div className="flex items-center rounded-xl bg-white dark:bg-[#111115] border border-stone-300 dark:border-zinc-800 px-3.5 py-2.5 focus-within:border-emerald-500 shadow-2xs">
                    <Mail className="w-4 h-4 text-stone-400 mr-2 shrink-0" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                      className="w-full min-w-0 bg-transparent text-[16px] sm:text-sm font-medium text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300 mb-1">
                      Phone (Optional)
                    </label>
                    <div className="flex items-center rounded-xl bg-white dark:bg-[#111115] border border-stone-300 dark:border-zinc-800 px-3 py-2.5 focus-within:border-emerald-500 shadow-2xs">
                      <input
                        type="tel"
                        value={registerPhone}
                        onChange={(e) =>
                          setRegisterPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                        }
                        placeholder="10 digits"
                        className="w-full min-w-0 bg-transparent text-[16px] sm:text-sm font-medium text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-heading font-bold text-stone-700 dark:text-zinc-300 mb-1">
                      Password
                    </label>
                    <div className="flex items-center rounded-xl bg-white dark:bg-[#111115] border border-stone-300 dark:border-zinc-800 px-3 py-2.5 focus-within:border-emerald-500 shadow-2xs">
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 8 chars"
                        required
                        className="w-full min-w-0 bg-transparent text-[16px] sm:text-sm font-medium text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-heading font-bold text-xs flex items-center justify-between shadow-md transition-all cursor-pointer mt-1"
                >
                  {isLoading ? (
                    <div className="w-full flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating account...</span>
                    </div>
                  ) : (
                    <>
                      <span className="flex-1 text-center">Create Shopper Account</span>
                      <span className="w-6 h-6 rounded-lg bg-emerald-700 flex items-center justify-center text-white shrink-0">
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </>
                  )}
                </button>
              </form>
            )}

            {authMode === 'REGISTER' && Boolean(CLERK_PUBLISHABLE_KEY) && (
              <div className="space-y-2.5 pt-0.5">
                <div className="relative flex items-center justify-center">
                  <div className="w-full border-t border-stone-200 dark:border-zinc-800" />
                  <span className="absolute px-3 bg-[#FAFAFB] dark:bg-[#09090B] text-[10px] font-bold text-stone-400 dark:text-zinc-500 uppercase tracking-widest">
                    OR
                  </span>
                </div>

                <SignUpButton mode="modal" forceRedirectUrl="/shopper">
                  <button
                    type="button"
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-white dark:bg-[#111115] hover:bg-stone-50 dark:hover:bg-[#18181E] border border-stone-300 dark:border-zinc-800 text-stone-800 dark:text-zinc-100 font-bold text-xs flex items-center justify-center gap-2.5 transition-colors cursor-pointer shadow-2xs"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Sign up with Google</span>
                  </button>
                </SignUpButton>
              </div>
            )}
          </div>
        </div>

        {/* Pinned Bottom Micro Footer */}
        <footer className="w-full shrink-0 border-t border-stone-200/70 dark:border-zinc-800/80 bg-[#FAFAFB]/95 dark:bg-[#09090B]/95 px-4 sm:px-8 lg:px-10 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))]">
          <div className="w-full max-w-md lg:max-w-none mx-auto text-center text-[11px] text-stone-500 dark:text-zinc-500 flex flex-col sm:flex-row items-center justify-between gap-1.5">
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
