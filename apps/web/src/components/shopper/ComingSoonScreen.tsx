import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin,
  CheckCircle2,
  ArrowRight,
  Crosshair,
  Search,
  Loader2,
  X,
  Home,
  Briefcase,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';
import { useLocation } from '../../context/LocationContext';
import { useAuth, isPlaceholderEmail } from '../../context/AuthContext';
import { LocationService } from '../../services/LocationService';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { UserAddress } from '../../types';

interface ComingSoonScreenProps {
  onExplorePreview?: () => void;
}

const INDIAN_MOBILE_10_REGEX = /^[6-9]\d{9}$/;
const PINCODE_6_REGEX = /^[1-9][0-9]{5}$/;
const WAITLIST_CACHE_KEY = 'cartpilot_waitlist_subscriptions_v2';

function extractIndian10Digits(raw?: string | null): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && INDIAN_MOBILE_10_REGEX.test(digits)) return digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    const tail = digits.slice(2);
    if (INDIAN_MOBILE_10_REGEX.test(tail)) return tail;
  }
  if (digits.length > 10) {
    const tail = digits.slice(-10);
    if (INDIAN_MOBILE_10_REGEX.test(tail)) return tail;
  }
  return digits.slice(0, 10);
}

function readCachedSubscription(pincode: string, identityKey: string): boolean {
  if (!pincode) return false;
  try {
    const raw = localStorage.getItem(WAITLIST_CACHE_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, boolean>;
    return Boolean(map[`${identityKey}:${pincode}`] || map[`anon:${pincode}`]);
  } catch {
    return false;
  }
}

function writeCachedSubscription(pincode: string, identityKey: string): void {
  if (!pincode) return;
  try {
    const raw = localStorage.getItem(WAITLIST_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    map[`${identityKey}:${pincode}`] = true;
    localStorage.setItem(WAITLIST_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

interface SearchPlaceItem {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
  latitude?: number;
  longitude?: number;
}

export const ComingSoonScreen: React.FC<ComingSoonScreenProps> = () => {
  const {
    currentLocation,
    selectedAddress,
    savedAddresses,
    serviceability,
    isDetectingLocation,
    locationError,
    detectCurrentLocation,
    setManualLocation,
    selectAddress,
    openAddressModal,
    joinWaitlist,
  } = useLocation();
  const { user, token } = useAuth();

  const [phoneDigits, setPhoneDigits] = useState<string>(() => extractIndian10Digits(user?.phone));
  const hasEditedPhoneRef = useRef(false);

  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isJoined, setIsJoined] = useState(false);

  // Unified Location Sheet state
  const [isLocationSheetOpen, setIsLocationSheetOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [placeSuggestions, setPlaceSuggestions] = useState<SearchPlaceItem[]>([]);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [isApplyingPlace, setIsApplyingPlace] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useScrollLock(isLocationSheetOpen, {
    onEscape: () => setIsLocationSheetOpen(false),
  });

  // Sync user phone into input once /auth/refresh hydrates if user hasn't typed yet
  useEffect(() => {
    if (hasEditedPhoneRef.current) return;
    const prefilled = extractIndian10Digits(user?.phone);
    if (prefilled) {
      setPhoneDigits(prefilled);
    }
  }, [user?.phone]);

  const activePincode = currentLocation?.pincode || selectedAddress?.pincode || '';
  const displayLocality =
    currentLocation?.locality ||
    selectedAddress?.areaLocality ||
    currentLocation?.city ||
    'Your Area';
  const displayCity = currentLocation?.city || selectedAddress?.city || '';
  const displayLabel =
    currentLocation?.label ||
    (displayCity && displayLocality !== displayCity
      ? `${displayLocality}, ${displayCity}`
      : displayLocality);
  const displaySubLabel =
    currentLocation?.subLabel ||
    (displayCity && activePincode
      ? `${displayCity} · ${activePincode}`
      : activePincode
        ? `PIN ${activePincode}`
        : '');

  const waitlistCount = serviceability?.waitlistCount || 0;
  const identityKey = user?.id || phoneDigits || 'guest';

  // Hydrate waitlist subscription status on mount, reload, or PIN switch
  useEffect(() => {
    let cancelled = false;
    if (!activePincode || !PINCODE_6_REGEX.test(activePincode)) {
      setIsJoined(false);
      return;
    }

    if (readCachedSubscription(activePincode, identityKey)) {
      setIsJoined(true);
    } else {
      setIsJoined(false);
    }

    if (token) {
      LocationService.getWaitlistStatus(activePincode, token)
        .then((res) => {
          if (cancelled) return;
          if (res.isSubscribed) {
            setIsJoined(true);
            writeCachedSubscription(activePincode, identityKey);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [activePincode, identityKey, token]);

  // Debounced area autocomplete inside the Location Sheet
  useEffect(() => {
    if (!isLocationSheetOpen) return;
    const q = searchQuery.trim();
    if (q.length < 2 || PINCODE_6_REGEX.test(q)) {
      setPlaceSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingPlaces(true);
      try {
        const list = await LocationService.autocompletePlaces(q);
        setPlaceSuggestions(list.slice(0, 5));
      } catch {
        setPlaceSuggestions([]);
      } finally {
        setIsSearchingPlaces(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [searchQuery, isLocationSheetOpen]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    hasEditedPhoneRef.current = true;
    const cleaned = extractIndian10Digits(e.target.value);
    setPhoneDigits(cleaned);
    if (phoneError) setPhoneError(null);
    if (submitError) setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractIndian10Digits(phoneDigits);
    if (!INDIAN_MOBILE_10_REGEX.test(cleaned)) {
      setPhoneError('Enter a valid 10-digit Indian mobile number starting with 6–9.');
      return;
    }
    if (!PINCODE_6_REGEX.test(activePincode)) {
      setSubmitError('Please select a 6-digit PIN or area via Change location first.');
      setIsLocationSheetOpen(true);
      return;
    }

    setPhoneError(null);
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const safeSecondaryEmail =
        user?.email && !isPlaceholderEmail(user.email) ? user.email.trim() : undefined;

      await joinWaitlist({
        phone: cleaned,
        ...(safeSecondaryEmail ? { email: safeSecondaryEmail } : {}),
        consent: true,
      });

      if (activePincode) {
        writeCachedSubscription(activePincode, identityKey);
      }
      setIsJoined(true);
    } catch (err: any) {
      setSubmitError(err?.message || 'Could not save your request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUseCurrentGps = useCallback(async () => {
    setSheetError(null);
    const detected = await detectCurrentLocation();
    if (detected) {
      setIsLocationSheetOpen(false);
    }
  }, [detectCurrentLocation]);

  const handleSelectSuggestion = async (item: SearchPlaceItem) => {
    setSheetError(null);
    setIsApplyingPlace(true);
    try {
      let lat = item.latitude;
      let lng = item.longitude;

      if ((!lat || !lng) && item.description) {
        const geo = await LocationService.geocodePlace(item.description);
        if (geo) {
          lat = geo.latitude;
          lng = geo.longitude;
        }
      }

      if (typeof lat === 'number' && typeof lng === 'number') {
        const updated = await setManualLocation(lat, lng, {
          areaLocality: item.mainText,
          apartmentStreet: item.description,
        });
        if (updated) {
          setIsLocationSheetOpen(false);
          setSearchQuery('');
          setPlaceSuggestions([]);
        }
      } else {
        setSheetError('Could not pinpoint this area. Try entering a 6-digit PIN code instead.');
      }
    } catch {
      setSheetError('Unable to update location. Please try again.');
    } finally {
      setIsApplyingPlace(false);
    }
  };

  const handleApplyPinSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!PINCODE_6_REGEX.test(q)) {
      if (placeSuggestions.length > 0 && placeSuggestions[0]) {
        await handleSelectSuggestion(placeSuggestions[0]);
      } else {
        setSheetError('Enter a valid 6-digit PIN code or pick an area from suggestions.');
      }
      return;
    }

    setSheetError(null);
    setIsApplyingPlace(true);
    try {
      const updated = await setManualLocation(q);
      if (updated) {
        setIsLocationSheetOpen(false);
        setSearchQuery('');
        setPlaceSuggestions([]);
      } else {
        setSheetError('Could not resolve that PIN code. Please check and try again.');
      }
    } catch {
      setSheetError('Failed to check PIN code serviceability.');
    } finally {
      setIsApplyingPlace(false);
    }
  };

  const handlePickSavedAddress = async (addr: UserAddress) => {
    setSheetError(null);
    setIsApplyingPlace(true);
    try {
      await selectAddress(addr);
      setIsLocationSheetOpen(false);
    } catch {
      setSheetError('Unable to switch to this address.');
    } finally {
      setIsApplyingPlace(false);
    }
  };

  const isResolvingSkeleton = isDetectingLocation && !currentLocation;

  return (
    <div className="w-full max-w-full overflow-x-clip bg-[--bg] text-[--ink] flex flex-col min-h-[calc(100dvh-var(--bottom-nav-h,64px)-env(safe-area-inset-bottom,0px))] lg:min-h-[calc(100dvh-64px)] pb-[calc(var(--bottom-nav-h,64px)+env(safe-area-inset-bottom,0px)+16px)] lg:pb-8">
      {/* ── 1. Sticky Compact Location Bar (56px + safe-area-top) ── */}
      <header
        className="sticky top-0 z-30 w-full bg-[--bg]/95 backdrop-blur-md border-b border-[--line]"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="w-full max-w-[480px] mx-auto px-4 min-h-[56px] py-1.5 flex items-center justify-between gap-2.5">
          {isResolvingSkeleton ? (
            <div className="flex items-center gap-2.5 flex-1 min-w-0 animate-pulse motion-reduce:animate-none">
              <div className="w-8 h-8 rounded-xl bg-[--surface-2] shrink-0" />
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="h-3.5 w-36 rounded bg-[--surface-2]" />
                <div className="h-2.5 w-24 rounded bg-[--surface-2]" />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSheetError(null);
                setIsLocationSheetOpen(true);
              }}
              data-testid="waitlist-location-bar"
              aria-label={`Delivery location ${displayLabel}. Change location`}
              className="flex items-center gap-2.5 flex-1 min-w-0 min-h-[44px] text-left cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-xl"
            >
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-[--ink] truncate leading-tight">
                  {displayLabel}
                </p>
                {displaySubLabel && (
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate leading-tight mt-0.5">
                    {displaySubLabel}
                  </p>
                )}
              </div>
            </button>
          )}

          <div className="shrink-0 flex items-center gap-1.5">
            <span className="px-2 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-[10px] font-semibold whitespace-nowrap">
              Not serviceable yet
            </span>
            <button
              type="button"
              onClick={() => {
                setSheetError(null);
                setIsLocationSheetOpen(true);
              }}
              data-testid="waitlist-change-location-btn"
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[--surface] hover:bg-[--surface-2] border border-[--line] text-xs font-semibold text-[--ink] cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              Change
            </button>
          </div>
        </div>
      </header>

      {/* ── 2. Centered Single-Screen Waitlist Body (max-w-480px across mobile/tablet/desktop) ── */}
      <main className="w-full max-w-[480px] mx-auto px-4 flex-1 flex flex-col justify-center py-4 sm:py-6">
        {isResolvingSkeleton ? (
          <div className="w-full space-y-4 animate-pulse motion-reduce:animate-none">
            <div className="w-[76px] h-[76px] mx-auto rounded-2xl bg-[--surface-2]" />
            <div className="h-6 w-3/4 mx-auto rounded bg-[--surface-2]" />
            <div className="h-4 w-5/6 mx-auto rounded bg-[--surface-2]" />
            <div className="h-48 w-full rounded-2xl bg-[--surface] border border-[--line]" />
          </div>
        ) : (
          <div className="w-full flex flex-col items-center text-center">
            {/* Compact Hub Icon (76px) */}
            <div className="w-[76px] h-[76px] rounded-2xl bg-[--surface] border border-[--line] p-3.5 shadow-sm flex items-center justify-center mb-3.5">
              <svg
                className="w-full h-full text-emerald-500"
                viewBox="0 0 100 100"
                fill="none"
                aria-hidden="true"
              >
                <rect
                  x="24"
                  y="38"
                  width="52"
                  height="42"
                  rx="6"
                  fill="currentColor"
                  fillOpacity="0.14"
                  stroke="currentColor"
                  strokeWidth="2.5"
                />
                <rect
                  x="33"
                  y="52"
                  width="14"
                  height="28"
                  rx="2"
                  fill="currentColor"
                  fillOpacity="0.28"
                />
                <rect
                  x="53"
                  y="52"
                  width="14"
                  height="14"
                  rx="2"
                  fill="currentColor"
                  fillOpacity="0.28"
                />
                <line
                  x1="50"
                  y1="38"
                  x2="50"
                  y2="24"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx="50" cy="21" r="3.2" fill="#10B981" />
                <path
                  d="M41 21C41 16 45 12 50 12C55 12 59 16 59 21"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeDasharray="2 3"
                  opacity="0.7"
                />
                <circle cx="75" cy="74" r="9" fill="#059669" stroke="#10B981" strokeWidth="2" />
                <path
                  d="M72 74L74 76L78 72"
                  stroke="white"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* Crisp Two-Line Hero */}
            <h1 className="text-[22px] sm:text-[26px] font-heading font-extrabold tracking-tight leading-[1.2] text-[--ink] line-clamp-2">
              We&apos;re not in{' '}
              <span className="text-emerald-600 dark:text-emerald-400">{displayLocality}</span> yet.
            </h1>

            <p className="text-[13px] sm:text-sm text-zinc-700 dark:text-zinc-300 mt-1.5 max-w-[360px] leading-snug line-clamp-2">
              We&apos;re opening new areas soon. Get a WhatsApp alert the day we launch here.
            </p>

            {waitlistCount >= 3 && !isJoined && (
              <p className="mt-2.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 px-3 py-1 rounded-full">
                {waitlistCount} neighbors in {displayLocality} already waiting
              </p>
            )}

            {/* ── 3. Single Tight Waitlist Card ── */}
            <div
              className="w-full mt-4 rounded-2xl bg-[--surface] border border-[--line] p-4 sm:p-5 shadow-md text-left transition-all duration-200 motion-reduce:transition-none"
              aria-live="polite"
            >
              {isJoined ? (
                <div
                  data-testid="waitlist-success-card"
                  className="py-2 text-center flex flex-col items-center"
                >
                  <div className="w-11 h-11 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500 mb-2.5">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h2 className="text-base sm:text-lg font-heading font-bold text-[--ink]">
                    You&apos;re on the list for {displayLocality}
                  </h2>
                  <p className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-300 mt-1">
                    We&apos;ll WhatsApp you the day we launch.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsLocationSheetOpen(true)}
                    className="mt-4 min-h-[44px] px-5 py-2 rounded-xl bg-[--surface-2] hover:bg-[--line] border border-[--line] text-xs font-semibold text-[--ink] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    Change location
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-3">
                  <div>
                    <label
                      htmlFor="waitlist-mobile"
                      className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5"
                    >
                      Mobile number for WhatsApp launch alert
                    </label>
                    <div
                      className={`flex items-center rounded-xl bg-[--surface-2] border transition-colors min-h-[48px] px-3 focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500 ${
                        phoneError ? 'border-rose-500' : 'border-[--line]'
                      }`}
                    >
                      <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 pr-2.5 mr-2.5 border-r border-[--line] select-none shrink-0">
                        +91
                      </span>
                      <input
                        id="waitlist-mobile"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        maxLength={10}
                        disabled={isSubmitting}
                        value={phoneDigits}
                        onChange={handlePhoneChange}
                        aria-invalid={Boolean(phoneError)}
                        aria-describedby={phoneError ? 'waitlist-mobile-error' : undefined}
                        placeholder="10-digit mobile number"
                        className="w-full min-w-0 bg-transparent text-[16px] leading-normal font-medium text-[--ink] placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    {phoneError && (
                      <p
                        id="waitlist-mobile-error"
                        role="alert"
                        className="mt-1.5 text-xs font-medium text-rose-500"
                      >
                        {phoneError}
                      </p>
                    )}
                  </div>

                  {submitError && (
                    <p role="alert" className="text-xs font-medium text-rose-500">
                      {submitError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    data-testid="waitlist-submit-btn"
                    className="w-full min-h-[52px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition-all motion-reduce:transition-none flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-emerald-500"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <span>Notify me</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <p className="text-[12px] leading-relaxed text-zinc-600 dark:text-zinc-400 text-center">
                    By tapping Notify me, you agree to receive a one-time launch alert on
                    WhatsApp/SMS.{' '}
                    <Link
                      to="/privacy"
                      className="underline font-medium text-zinc-800 dark:text-zinc-200 hover:text-emerald-500"
                    >
                      Privacy Policy
                    </Link>
                    .
                  </p>
                </form>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ── 4. Unified Location Sheet (Bottom sheet <768px, Modal >=768px) ── */}
      {isLocationSheetOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="waitlist-location-sheet-title"
            className="fixed inset-0 z-[100] flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-4 animate-in fade-in duration-150 motion-reduce:animate-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsLocationSheetOpen(false);
            }}
          >
            <div
              className="w-full md:max-w-md bg-[--surface] text-[--ink] border-t md:border border-[--line] rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] animate-in slide-in-from-bottom-4 md:zoom-in-95 duration-200 motion-reduce:animate-none"
              style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Sheet Header */}
              <div className="px-5 py-4 border-b border-[--line] flex items-center justify-between">
                <div>
                  <h2
                    id="waitlist-location-sheet-title"
                    className="text-base font-heading font-bold text-[--ink]"
                  >
                    Change delivery location
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                    Detect GPS or search another area / PIN code
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsLocationSheetOpen(false)}
                  aria-label="Close location sheet"
                  className="w-11 h-11 rounded-xl flex items-center justify-center text-zinc-500 hover:text-[--ink] hover:bg-[--surface-2] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Sheet Content */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
                {/* 1. Use Current GPS */}
                <button
                  type="button"
                  onClick={handleUseCurrentGps}
                  disabled={isDetectingLocation || isApplyingPlace}
                  data-testid="location-sheet-gps-btn"
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-between gap-3 transition-colors disabled:opacity-60 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <span className="flex items-center gap-2.5">
                    {isDetectingLocation ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <Crosshair className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {isDetectingLocation ? 'Checking GPS location...' : 'Use current location'}
                    </span>
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                    GPS
                  </span>
                </button>

                {/* Inline GPS / Sheet Errors with one-tap focus fallback */}
                {(sheetError || locationError) && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-500 dark:text-rose-400 flex items-start justify-between gap-2"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{sheetError || locationError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => searchInputRef.current?.focus()}
                      className="shrink-0 font-bold underline text-[--ink] cursor-pointer"
                    >
                      Search area instead
                    </button>
                  </div>
                )}

                {/* 2. Search Area or 6-Digit PIN */}
                <form onSubmit={handleApplyPinSearch} className="space-y-2">
                  <label
                    htmlFor="location-sheet-search"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    Search locality or enter 6-digit PIN
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        ref={searchInputRef}
                        id="location-sheet-search"
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          if (sheetError) setSheetError(null);
                        }}
                        placeholder="e.g. Indiranagar or 110001"
                        className="w-full min-h-[44px] pl-9 pr-8 py-2 rounded-xl bg-[--surface-2] border border-[--line] text-[16px] text-[--ink] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />
                      {isSearchingPlaces && (
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-500 absolute right-3 top-1/2 -translate-y-1/2" />
                      )}
                    </div>
                    {PINCODE_6_REGEX.test(searchQuery.trim()) && (
                      <button
                        type="submit"
                        disabled={isApplyingPlace}
                        data-testid="location-sheet-apply-pin"
                        className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {isApplyingPlace ? 'Checking...' : 'Check'}
                      </button>
                    )}
                  </div>
                </form>

                {/* Autocomplete Suggestions */}
                {placeSuggestions.length > 0 && (
                  <div className="rounded-xl border border-[--line] bg-[--surface-2] divide-y divide-[--line] overflow-hidden">
                    {placeSuggestions.map((item) => (
                      <button
                        key={item.placeId}
                        type="button"
                        disabled={isApplyingPlace}
                        onClick={() => handleSelectSuggestion(item)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-left hover:bg-[--bg] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[--ink] truncate">
                            {item.mainText}
                          </p>
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                            {item.secondaryText || item.description}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {/* 3. Saved Addresses (if available) */}
                {savedAddresses.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Saved addresses
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsLocationSheetOpen(false);
                          openAddressModal();
                        }}
                        className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Manage
                      </button>
                    </div>
                    <div className="space-y-2">
                      {savedAddresses.slice(0, 4).map((addr) => (
                        <button
                          key={addr._id}
                          type="button"
                          disabled={isApplyingPlace}
                          onClick={() => handlePickSavedAddress(addr)}
                          className="w-full min-h-[48px] p-3 rounded-xl bg-[--surface-2] hover:bg-[--line]/50 border border-[--line] text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="w-8 h-8 rounded-lg bg-[--surface] border border-[--line] flex items-center justify-center text-emerald-500 shrink-0">
                              {addr.addressType === 'HOME' ? (
                                <Home className="w-4 h-4" />
                              ) : addr.addressType === 'WORK' ? (
                                <Briefcase className="w-4 h-4" />
                              ) : (
                                <MapPin className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-[--ink] truncate">
                                {addr.areaLocality || addr.apartmentStreet}
                              </p>
                              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                                {addr.city} · {addr.pincode}
                              </p>
                            </div>
                          </div>
                          {addr.isServiceable ? (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                              Serviceable
                            </span>
                          ) : (
                            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
