import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useLocation } from '../../context/LocationContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  CartData,
  MandateData,
  PolicyEvaluation,
  OrderData,
  ChatMessage,
  LampStatus,
  ToolCallItem,
  Product,
  UserAddress,
} from '../../types';
import {
  API_BASE,
  getOrCreateGuestToken,
  isRealRazorpayKey,
  loadRazorpayCheckoutScript,
} from '../../config/api';
import i18n from '../../i18n';
import { realtimeClient } from '../../lib/realtimeClient';
import { BottomTabBar, TabKey } from '../../components/shopper/BottomTabBar';
import { HomeScreen } from '../../components/shopper/HomeScreen';
import { BrowseScreen } from '../../components/shopper/BrowseScreen';
import { AIShopScreen } from '../../components/shopper/AIShopScreen';
import { RecalculateParams } from '../../components/cards/ItemsCard';
import { CartScreen } from '../../components/shopper/CartScreen';
import { AccountScreen } from '../../components/shopper/AccountScreen';
import { ConversationDrawer } from '../../components/shopper/ConversationDrawer';
import { CheckoutModal } from '../../components/shopper/CheckoutModal';
import { LiveTrackingModal } from '../../components/shopper/LiveTrackingModal';
import { GlobalSearchModal } from '../../components/shopper/GlobalSearchModal';
import { hasCompletedStartupSplash } from '../../components/loading/splashState';
import { SmartCartPageTransition } from '../../components/loading';
import { WelcomeSheet } from '../../components/shopper/WelcomeSheet';
import { GuidedTour } from '../../components/shopper/GuidedTour';
import { PhoneLoginModal } from '../../components/shopper/PhoneLoginModal';
import { ProductSheet } from '../../components/shopper/ProductSheet';
import { AddressModal } from '../../components/shopper/AddressModal';
import { UnserviceableModal } from '../../components/shopper/UnserviceableModal';
import { ComingSoonScreen } from '../../components/shopper/ComingSoonScreen';
import { OrdersSheet } from '../../components/shopper/OrdersSheet';
import { RulesSheet } from '../../components/shopper/RulesSheet';
import { ProfileModal } from '../../components/shopper/ProfileModal';
import { ContextPanel } from '../../components/shopper/ContextPanel';
import { DesktopHeader } from '../../components/shopper/DesktopHeader';
import { WishlistModal } from '../../components/shopper/WishlistModal';
import { WalletModal } from '../../components/shopper/WalletModal';
import { CouponsModal } from '../../components/shopper/CouponsModal';
import { validateAndComputeCoupon } from '../../config/couponConfig';
import { NotificationsModal, NotificationItem } from '../../components/shopper/NotificationsModal';
import { NotificationToast } from '../../components/shopper/NotificationToast';
import { DynamicIsland } from '../../components/shopper/DynamicIsland';
import { StickyCartBar } from '../../components/shopper/StickyCartBar';
import { useScrollLock } from '../../hooks/useScrollLock';
import { updateCartOptimistically, calculateOptimisticPricing } from '../../utils/optimisticCart';
import {
  formatLocaleTime,
  formatRupeesAmount,
  getShopperDisplayName,
} from '../../utils/shopperDisplay';
import { toFriendlyError } from '../../utils/friendlyError';
import type { ReviewStockIssue } from '../../components/cards/ReviewCard';
import {
  applyThemePreference,
  getStoredThemePreference,
  saveThemePreference,
  subscribeSystemThemeChange,
  ThemePreference,
} from '../../lib/theme';

interface ServerChatMessage {
  _id: string;
  sender: string;
  content: string;
  createdAt: string;
  source?: ChatMessage['source'];
  modelUsed?: string;
  toolCalls?: ToolCallItem[];
  cardType?: ChatMessage['cardType'];
  cardData?: unknown;
  rehydrateSpec?: ChatMessage['rehydrateSpec'];
  feedback?: ChatMessage['feedback'];
}

export const ShopperWorkspace: React.FC = () => {
  const { token, user, logout, authFetch, setUserProfile } = useAuth();
  const queryClient = useQueryClient();

  const [themePref, setThemePref] = useState<ThemePreference>(() => getStoredThemePreference());
  const [isDark, setIsDark] = useState<boolean>(() =>
    applyThemePreference(getStoredThemePreference())
  );

  useEffect(() => {
    setIsDark(applyThemePreference(themePref));
    if (themePref !== 'system') return;
    return subscribeSystemThemeChange(() => {
      setIsDark(applyThemePreference('system'));
    });
  }, [themePref]);

  const toggleTheme = useCallback(() => {
    setThemePref((prev) => {
      const next: ThemePreference =
        prev === 'dark' || (prev === 'system' && isDark) ? 'light' : 'dark';
      setIsDark(saveThemePreference(next));
      return next;
    });
  }, [isDark]);

  // Active navigation tab
  const [activeMobileTab, setActiveMobileTab] = useState<TabKey>(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const tabParam = searchParams.get('tab');
      if (tabParam === 'assistant' || tabParam === 'chat') return 'chat';
      if (tabParam === 'browse') return 'browse';
      if (tabParam === 'cart') return 'cart';
      if (tabParam === 'orders') return 'account';
      if (tabParam === 'account') return 'account';
      if (window.location.pathname.includes('/shopper/assistant')) return 'chat';
    } catch {}
    return 'home';
  });
  const [previousTab, setPreviousTab] = useState<TabKey>('home');
  const [selectedBrowseCategory, setSelectedBrowseCategory] = useState<string>('ALL');

  // Core state
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [mandate, setMandate] = useState<MandateData | null>(null);

  const [policyEval, setPolicyEval] = useState<PolicyEvaluation | null>(null);
  const {
    selectedAddress,
    selectAddress,
    isAddressModalOpen,
    openAddressModal,
    closeAddressModal,
    serviceability,
    currentLocation,
    isCelebrationBannerVisible,
    dismissCelebrationBanner,
    detectCurrentLocation,
    refreshAddresses,
  } = useLocation();
  const { language, setLanguage } = useLanguage();
  const activeStoreId = serviceability?.storeId || '';
  const activeStoreIdRef = useRef<string>(activeStoreId);
  useEffect(() => {
    activeStoreIdRef.current = activeStoreId;
  }, [activeStoreId]);

  const storeHeaders = useCallback((extra?: Record<string, string>): Record<string, string> => {
    return {
      ...(activeStoreIdRef.current ? { 'x-store-id': activeStoreIdRef.current } : {}),
      ...(extra || {}),
    };
  }, []);

  const storeAuthFetch = useCallback(
    (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (activeStoreIdRef.current && !headers.has('x-store-id')) {
        headers.set('x-store-id', activeStoreIdRef.current);
      }
      return authFetch(url, { ...init, headers });
    },
    [authFetch]
  );

  const catalogQuery = useQuery<Product[]>({
    queryKey: ['catalog', Boolean(token), activeStoreId, language],
    enabled: true,
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(350 * 2 ** attemptIndex, 2000),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
    queryFn: async ({ signal }) => {
      const url = `${API_BASE}/catalog?limit=100&lang=${encodeURIComponent(language)}${
        activeStoreId ? `&storeId=${encodeURIComponent(activeStoreId)}` : ''
      }`;
      const timeoutController = new AbortController();
      const timeoutId = setTimeout(() => timeoutController.abort(), 8000);
      const combinedSignal =
        signal && typeof AbortSignal !== 'undefined' && 'any' in AbortSignal
          ? AbortSignal.any([signal, timeoutController.signal])
          : timeoutController.signal;
      try {
        const res = await fetch(url, {
          signal: combinedSignal,
          ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          throw new Error(errJson?.error?.message || `Catalog unavailable (${res.status})`);
        }
        const d = await res.json();
        return Array.isArray(d?.data) ? d.data : [];
      } finally {
        clearTimeout(timeoutId);
      }
    },
  });

  useEffect(() => {
    if (catalogQuery.data) {
      setProducts(catalogQuery.data);
      try {
        const match = window.location.pathname.match(/^\/product\/([^/?#]+)/);
        const paramId = match?.[1] || new URLSearchParams(window.location.search).get('product');
        if (paramId) {
          const found = catalogQuery.data.find((p) => p._id === paramId || p.slug === paramId);
          if (found) {
            setSelectedProduct(found);
            setIsProductSheetOpen(true);
          }
        }
      } catch {}
    }
  }, [catalogQuery.data]);

  const isLoadingProducts = catalogQuery.isPending && products.length === 0;
  const productsError =
    products.length === 0 && catalogQuery.isError
      ? catalogQuery.error instanceof Error
        ? catalogQuery.error.message
        : 'Could not reach the store catalog. Please retry.'
      : null;
  const handleRetryProducts = useCallback(() => {
    void catalogQuery.refetch();
  }, [catalogQuery]);
  const pendingPostLoginRef = useRef<'CHECKOUT' | 'ADDRESS_IN_CHAT' | null>(null);

  const [isExploringPreview, setIsExploringPreview] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  // Detect mobile soft keyboard via visualViewport or shrunk viewport so bottom nav hides cleanly
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    let baseline = { width: window.innerWidth, height: window.innerHeight };

    const evaluateKeyboard = () => {
      const curWidth = window.innerWidth;
      const curHeight = vv ? vv.height : window.innerHeight;
      const activeTag = document.activeElement?.tagName;
      const isEditable =
        activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

      if (Math.abs(curWidth - baseline.width) > 40) {
        baseline = { width: curWidth, height: Math.max(window.innerHeight, curHeight) };
      } else if (!isEditable && curHeight > baseline.height) {
        baseline.height = curHeight;
      } else if (!isEditable && Math.abs(window.innerHeight - curHeight) <= 10) {
        baseline.height = Math.max(baseline.height, window.innerHeight);
      }

      if (isEditable && curHeight < baseline.height - 140) {
        setIsKeyboardOpen(true);
      } else {
        setIsKeyboardOpen(false);
      }
    };
    vv?.addEventListener('resize', evaluateKeyboard);
    window.addEventListener('resize', evaluateKeyboard);
    window.addEventListener('focusin', evaluateKeyboard);
    window.addEventListener('focusout', evaluateKeyboard);
    return () => {
      vv?.removeEventListener('resize', evaluateKeyboard);
      window.removeEventListener('resize', evaluateKeyboard);
      window.removeEventListener('focusin', evaluateKeyboard);
      window.removeEventListener('focusout', evaluateKeyboard);
    };
  }, []);

  // Automatically exit unserviceable preview banner when selected location becomes serviceable
  useEffect(() => {
    if (serviceability?.isServiceable) {
      setIsExploringPreview(false);
    }
  }, [serviceability?.isServiceable]);

  // Cart & Checkout configuration state
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountPaise: number;
  } | null>(null);
  const [selectedDeliverySlot, setSelectedDeliverySlot] = useState<'morning' | 'evening'>(
    'morning'
  );

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [composerText, setComposerText] = useState('');
  const [pendingSubstitutions, setPendingSubstitutions] = useState<any[]>([]);
  const [persistedNotifications, setPersistedNotifications] = useState<NotificationItem[]>([]);
  const lastWsEventTsRef = useRef<number>(Date.now());
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [aiProgressLabel, setAiProgressLabel] = useState<string>('');
  const chatAbortControllerRef = useRef<AbortController | null>(null);
  const hasUserMessagedRef = useRef<boolean>(false);
  const [activeChatSessionId, setActiveChatSessionId] = useState<string>('');
  const activeChatSessionIdRef = useRef<string>('');
  useEffect(() => {
    activeChatSessionIdRef.current = activeChatSessionId;
  }, [activeChatSessionId]);
  const [chatSessions, setChatSessions] = useState<
    { _id: string; title: string; updatedAt?: string }[]
  >([]);

  // Modals & Overlays state
  const [isConversationDrawerOpen, setIsConversationDrawerOpen] = useState(false);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [isLiveTrackingOpen, setIsLiveTrackingOpen] = useState(false);
  const [trackedOrder, setTrackedOrder] = useState<OrderData | null>(null);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  // User-scoped persistent storage keys to guarantee isolation across accounts
  const userWelcomeKey = user?.id ? `cartpilot_welcome_${user.id}` : 'cartpilot_welcome_guest';
  const userTourKey = user?.id ? `cartpilot_tour_${user.id}` : 'cartpilot_tour_guest';
  const userFavoritesKey = user?.id
    ? `cartpilot_favorites_${user.id}`
    : 'cartpilot_favorites_guest';
  const userReadNotificationsKey = user?.id
    ? `cartpilot_read_notifications_${user.id}`
    : 'cartpilot_read_notifications_guest';
  const userWalletKey = user?.id ? `cartpilot_wallet_balance_${user.id}` : null;

  // Premium First-Run Flow State (Splash -> Welcome Sheet -> Guided Tour)
  // Premium First-Run Flow (App Startup Splash -> Welcome Sheet -> Guided Tour)
  const [isSplashActive, setIsSplashActive] = useState<boolean>(() => !hasCompletedStartupSplash());
  const [isWelcomeSheetOpen, setIsWelcomeSheetOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);

  const handleSplashComplete = useCallback(() => {
    setIsSplashActive(false);
    if (!token || !user?.id) return;
    try {
      const welcomeSeen = localStorage.getItem(userWelcomeKey) === 'true';
      if (!welcomeSeen && !getShopperDisplayName(user?.name)) {
        setIsWelcomeSheetOpen(true);
      }
    } catch {}
  }, [token, user?.id, userWelcomeKey, user?.name]);

  useEffect(() => {
    if (!isSplashActive) return;
    if (hasCompletedStartupSplash()) {
      handleSplashComplete();
      return;
    }
    const onDone = () => handleSplashComplete();
    window.addEventListener('smartcart:splash-complete', onDone);
    return () => window.removeEventListener('smartcart:splash-complete', onDone);
  }, [isSplashActive, handleSplashComplete]);

  const handleWelcomeComplete = useCallback(() => {
    setIsWelcomeSheetOpen(false);
    try {
      localStorage.setItem(userWelcomeKey, 'true');
    } catch {}
  }, [userWelcomeKey]);

  const handleTourComplete = useCallback(async () => {
    setIsTourOpen(false);
    try {
      localStorage.setItem(userTourKey, 'true');
      if (token && user) {
        await authFetch(`${API_BASE}/users/profile`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hasSeenTour: true }),
        });
        setUserProfile({ ...user, hasSeenTour: true });
      }
    } catch (err) {
      console.warn('Could not persist tour completion to server:', err);
    }
  }, [userTourKey, token, user, authFetch, setUserProfile]);

  const handleReplayTour = useCallback(() => {
    setActiveMobileTab('home');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    try {
      localStorage.removeItem(userTourKey);
    } catch {}
    setIsTourOpen(false);
    setTimeout(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      setIsTourOpen(true);
    }, 150);
  }, [userTourKey]);

  useEffect(() => {
    if (!token || !user?.id) {
      setIsWelcomeSheetOpen(false);
      return;
    }
    if (!isSplashActive) {
      try {
        const welcomeSeen = localStorage.getItem(userWelcomeKey) === 'true';
        if (!welcomeSeen && !getShopperDisplayName(user?.name)) {
          setIsWelcomeSheetOpen(true);
        }
      } catch {}
    }
  }, [isSplashActive, token, user?.id, userWelcomeKey, user?.name]);

  const [isPhoneLoginOpen, setIsPhoneLoginOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isProductSheetOpen, setIsProductSheetOpen] = useState(false);
  const [isUnserviceableModalOpen, setIsUnserviceableModalOpen] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [isWalletLoaded, setIsWalletLoaded] = useState<boolean>(false);

  // Isolate user-scoped state: clear all authenticated shopper state immediately on logout/guest mode
  useEffect(() => {
    try {
      localStorage.removeItem('cartpilot_wallet_balance');
    } catch {}

    if (!token || !user?.id) {
      setIsWelcomeSheetOpen(false);
      setIsCheckoutModalOpen(false);
      setIsLiveTrackingOpen(false);
      setIsOrdersSheetOpen(false);
      setIsRulesSheetOpen(false);
      setIsProfileModalOpen(false);
      setIsWalletOpen(false);
      setIsNotificationsOpen(false);
      setIsConversationDrawerOpen(false);
      setAppliedCoupon(null);
      setComposerText('');
      setWalletBalance(0);
      setIsWalletLoaded(false);
      setOrders([]);
      setTrackedOrder(null);
      setMandate(null);
      setPolicyEval(null);
      setPersistedNotifications([]);
      setPendingSubstitutions([]);
      setChatSessions([]);
      setMessages([]);
      setActiveChatSessionId('');
      setCart(null);
      lastConfirmedCartRef.current = null;
      hasUserMessagedRef.current = false;
      try {
        localStorage.removeItem('cartpilot_active_session_id');
        localStorage.removeItem('cartpilot_guest_session_id');
      } catch {}
      return;
    }

    if (userWalletKey) {
      try {
        const saved = localStorage.getItem(userWalletKey);
        if (saved !== null) {
          setWalletBalance(parseFloat(saved) || 0);
          setIsWalletLoaded(true);
        }
      } catch {}
    }
  }, [token, user?.id, userWalletKey]);

  // Authoritative real-time ledger wallet sync via REST & WebSocket
  useEffect(() => {
    if (!token) return;

    let isMounted = true;

    const syncWalletBalance = async () => {
      try {
        const res = await authFetch(`${API_BASE}/wallet`);
        if (!res.ok) return;
        const data = await res.json();
        if (data?.data?.wallet && typeof data.data.wallet.balancePaise === 'number' && isMounted) {
          const balRupees = data.data.wallet.balancePaise / 100;
          setWalletBalance(balRupees);
          setIsWalletLoaded(true);
          if (userWalletKey) {
            try {
              localStorage.setItem(userWalletKey, balRupees.toString());
            } catch {}
          }
        }
      } catch {}
    };

    // 1. Initial live balance fetch
    syncWalletBalance();

    // 2. Window focus listener to refresh balance whenever user returns to tab
    const handleFocus = () => {
      syncWalletBalance();
    };
    window.addEventListener('focus', handleFocus);

    // 3. Periodic polling fallback (every 45s) for zero-latency balance accuracy
    const pollInterval = setInterval(syncWalletBalance, 45000);

    // 4. Connect to backend WebSocket for instantaneous push updates with exponential-backoff reconnect
    const resolveNotificationCopy = (n: any) => {
      const code = typeof n?.code === 'string' ? n.code : n?.metadata?.code;
      const params = (n?.params || n?.metadata?.params || {}) as Record<string, any>;
      if (
        code === 'ORDER_CONFIRMED' ||
        code === 'ORDER_DELIVERED' ||
        code === 'WALLET_REFUND_PROCESSED' ||
        code === 'WALLET_LOW_BALANCE'
      ) {
        const interp: Record<string, string | number> = { ...params };
        if (code === 'WALLET_REFUND_PROCESSED') {
          interp.amount = formatRupeesAmount(Number(params.refundRupees || 0));
        } else if (code === 'WALLET_LOW_BALANCE') {
          interp.amount = formatRupeesAmount(Number(params.balanceRupees || 0));
        }
        return {
          title: i18n.t(`orders:notifications.${code}.title`, {
            ...interp,
            defaultValue: n?.title || '',
          }),
          message: i18n.t(`orders:notifications.${code}.message`, {
            ...interp,
            defaultValue: n?.message || '',
          }),
        };
      }
      return {
        title: String(n?.title || ''),
        message: String(n?.message || ''),
      };
    };

    const syncSubstitutionsAndNotifications = async () => {
      try {
        const [subRes, notifRes] = await Promise.all([
          authFetch(`${API_BASE}/oms/substitutions/pending`),
          authFetch(`${API_BASE}/notifications`),
        ]);
        if (subRes.ok && isMounted) {
          const sj = await subRes.json();
          setPendingSubstitutions(sj.data || []);
        }
        if (notifRes.ok && isMounted) {
          const nj = await notifRes.json();
          const mapped: NotificationItem[] = (nj.data || []).map((n: any) => {
            const localized = resolveNotificationCopy(n);
            return {
              id: n.notificationId || n._id,
              title: localized.title,
              message: localized.message,
              time: formatLocaleTime(n.createdAt),
              type:
                n.category === 'WALLET'
                  ? 'wallet'
                  : n.category === 'SECURITY'
                    ? 'mandate'
                    : 'order',
              read: Boolean(n.read),
            };
          });
          setPersistedNotifications(mapped);
        }
      } catch {}
    };
    void syncSubstitutionsAndNotifications();

    const releaseWs = realtimeClient.acquire(token);
    const unsubscribeReconnect = realtimeClient.subscribeReconnect(() => {
      syncWalletBalance();
      void syncSubstitutionsAndNotifications();
    });
    const unsubscribeWs = realtimeClient.subscribe((msg) => {
      if (!isMounted) return;
      if (typeof msg.timestamp === 'number') {
        lastWsEventTsRef.current = Math.max(lastWsEventTsRef.current, msg.timestamp);
      }
      if (msg.event === 'preferences:updated' && msg.data?.effectiveLanguage) {
        void setLanguage(msg.data.effectiveLanguage, { persist: false });
        if (user) {
          setUserProfile({
            ...user,
            preferredLanguage: msg.data.preferredLanguage ?? msg.data.effectiveLanguage,
          });
        }
      } else if (msg.event === 'wallet:updated' && msg.data?.balancePaise !== undefined) {
        const updatedRupees = msg.data.balancePaise / 100;
        setWalletBalance(updatedRupees);
        if (userWalletKey) {
          try {
            localStorage.setItem(userWalletKey, updatedRupees.toString());
          } catch {}
        }
      } else if (msg.event === 'cart:updated' && msg.data?.cart) {
        if (pendingQuantitiesRef.current.size === 0) {
          lastConfirmedCartRef.current = msg.data.cart;
          setCart(msg.data.cart);
        }
      } else if (msg.event === 'notifications:read' && msg.data?.readNotificationIds) {
        const incomingIds: string[] = msg.data.readNotificationIds;
        setReadNotificationIds((prev) => {
          const merged = Array.from(new Set([...prev, ...incomingIds]));
          try {
            localStorage.setItem(userReadNotificationsKey, JSON.stringify(merged));
          } catch {}
          return merged;
        });
      } else if (msg.event === 'notifications:dismissed' && msg.data?.dismissedNotificationIds) {
        const incomingIds: string[] = msg.data.dismissedNotificationIds;
        setDismissedNotificationIds((prev) => {
          const merged = Array.from(new Set([...prev, ...incomingIds]));
          try {
            localStorage.setItem(userDismissedNotificationsKey, JSON.stringify(merged));
          } catch {}
          return merged;
        });
      } else if (msg.event === 'stock:changed' && msg.data?.productId) {
        setProducts((prev) =>
          prev.map((p) =>
            p._id === msg.data.productId ? { ...p, availableStock: msg.data.availableStock } : p
          )
        );
        queryClient.setQueryData<Product[]>(['catalog'], (prev) =>
          prev
            ? prev.map((p) =>
                p._id === msg.data.productId ? { ...p, availableStock: msg.data.availableStock } : p
              )
            : prev
        );
      } else if (msg.event === 'price:changed' && msg.data?.productId) {
        setProducts((prev) =>
          prev.map((p) =>
            p._id === msg.data.productId
              ? {
                  ...p,
                  pricePaise: msg.data.pricePaise,
                  mrpPaise: msg.data.mrpPaise ?? p.mrpPaise,
                }
              : p
          )
        );
        queryClient.setQueryData<Product[]>(['catalog'], (prev) =>
          prev
            ? prev.map((p) =>
                p._id === msg.data.productId
                  ? {
                      ...p,
                      pricePaise: msg.data.pricePaise,
                      mrpPaise: msg.data.mrpPaise ?? p.mrpPaise,
                    }
                  : p
              )
            : prev
        );
      } else if (msg.event === 'catalog:updated') {
        void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      } else if (msg.event === 'substitution:requested' && msg.data) {
        setPendingSubstitutions((prev) => {
          const filtered = prev.filter((s) => s._id !== msg.data._id);
          return [msg.data, ...filtered];
        });
      } else if (msg.event === 'substitution:decided' && msg.data?._id) {
        setPendingSubstitutions((prev) => prev.filter((s) => s._id !== msg.data._id));
      } else if (msg.event === 'notification:new' && msg.data?.notification) {
        const rawNotif = msg.data.notification;
        const localized = resolveNotificationCopy(rawNotif);
        const enriched = { ...rawNotif, title: localized.title, message: localized.message };
        setActiveToastNotification(enriched);
        setPersistedNotifications((prev) => [
          {
            id: enriched.id,
            title: enriched.title,
            message: enriched.message,
            time: formatLocaleTime(new Date()),
            type: enriched.category === 'WALLET' ? 'wallet' : 'order',
            read: false,
          },
          ...prev.filter((x) => x.id !== enriched.id),
        ]);
      } else if (msg.event === 'ai:progress' && msg.data?.label) {
        if (!msg.data.sessionId || msg.data.sessionId === activeChatSessionIdRef.current) {
          setAiProgressLabel(String(msg.data.label));
        }
      } else if (msg.event === 'chat:updated' && msg.data?.sessionId) {
        if (
          msg.data.sessionId === activeChatSessionIdRef.current &&
          !chatAbortControllerRef.current
        ) {
          void loadSessionMessages(msg.data.sessionId);
        }
      } else if (
        (msg.event === 'order:updated' || msg.event === 'order:created') &&
        msg.data?.order
      ) {
        const incomingOrder: OrderData = msg.data.order;
        setOrders((prev) => {
          const exists = prev.some((o) => o._id === incomingOrder._id);
          return exists
            ? prev.map((o) => (o._id === incomingOrder._id ? incomingOrder : o))
            : [incomingOrder, ...prev];
        });
        setTrackedOrder((prev) => (prev && prev._id === incomingOrder._id ? incomingOrder : prev));
        setMessages((prev) =>
          prev.map((m) =>
            m.cardType === 'order' &&
            m.cardData &&
            ((m.cardData as any)._id === incomingOrder._id ||
              (m.cardData as any).orderId === incomingOrder._id)
              ? { ...m, cardData: { ...(m.cardData as any), ...incomingOrder } }
              : m
          )
        );
      }
    });

    return () => {
      isMounted = false;
      unsubscribeWs();
      unsubscribeReconnect();
      releaseWs();
      window.removeEventListener('focus', handleFocus);
      clearInterval(pollInterval);
    };
  }, [token, authFetch]);

  useEffect(() => {
    if (!token || !trackedOrder?._id) return;
    return realtimeClient.subscribeOrder(trackedOrder._id);
  }, [token, trackedOrder?._id]);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(userFavoritesKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Re-sync favorites whenever user identity changes
  useEffect(() => {
    try {
      const saved = localStorage.getItem(userFavoritesKey);
      setFavorites(saved ? JSON.parse(saved) : []);
    } catch {
      setFavorites([]);
    }
  }, [userFavoritesKey]);

  // Dynamic user-scoped notifications with full multi-device database persistence
  const userDismissedNotificationsKey = useMemo(() => {
    return user?.id
      ? `cartpilot_dismissed_notifications_${user.id}`
      : 'cartpilot_dismissed_notifications_guest';
  }, [user?.id]);

  const [dismissedNotificationIds, setDismissedNotificationIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(userDismissedNotificationsKey);
      const localIds = saved ? JSON.parse(saved) : [];
      const serverIds = user?.dismissedNotificationIds || [];
      return Array.from(new Set([...localIds, ...serverIds]));
    } catch {
      return user?.dismissedNotificationIds || [];
    }
  });

  const [readNotificationIds, setReadNotificationIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(userReadNotificationsKey);
      const localIds = saved ? JSON.parse(saved) : [];
      const serverIds = user?.readNotificationIds || [];
      return Array.from(new Set([...localIds, ...serverIds]));
    } catch {
      return user?.readNotificationIds || [];
    }
  });

  // Re-sync whenever user profile loads from server (ensures Laptop and Phone match immediately)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(userReadNotificationsKey);
      const localIds = saved ? JSON.parse(saved) : [];
      const serverIds = user?.readNotificationIds || [];
      const merged = Array.from(new Set([...localIds, ...serverIds]));
      setReadNotificationIds(merged);
    } catch {
      setReadNotificationIds(user?.readNotificationIds || []);
    }
  }, [userReadNotificationsKey, user?.readNotificationIds]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(userDismissedNotificationsKey);
      const localIds = saved ? JSON.parse(saved) : [];
      const serverIds = user?.dismissedNotificationIds || [];
      const merged = Array.from(new Set([...localIds, ...serverIds]));
      setDismissedNotificationIds(merged);
    } catch {
      setDismissedNotificationIds(user?.dismissedNotificationIds || []);
    }
  }, [userDismissedNotificationsKey, user?.dismissedNotificationIds]);

  const dynamicNotifications = useMemo<NotificationItem[]>(() => {
    const list: NotificationItem[] = [];
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;

    // Real order notification (only for recent active/placed orders within the last 24 hours)
    if (orders && orders.length > 0) {
      const recentOrders = orders.filter((o) => {
        if (o.status === 'CANCELLED' || o.status === 'FAILED') return false;
        const orderTime = o.createdAt ? new Date(o.createdAt).getTime() : 0;
        // Vanish notifications older than 24 hours
        return orderTime >= oneDayAgo;
      });

      recentOrders.slice(0, 2).forEach((ord) => {
        const stableOrderId = `order_${ord.orderNumber || ord._id}`;
        if (!dismissedNotificationIds.includes(stableOrderId)) {
          const isDelivered = ord.status === 'DELIVERED';
          list.push({
            id: stableOrderId,
            title: isDelivered
              ? `Order #${ord.orderNumber || String(ord._id).slice(-4)} Delivered`
              : `Order #${ord.orderNumber || String(ord._id).slice(-4)} Confirmed`,
            message: isDelivered
              ? 'Delivered fresh to your doorstep. Hope you enjoy the harvest!'
              : (ord as any).deliverySlotLabel ||
                (ord.deliverySlot === 'EVENING'
                  ? 'Scheduled for Evening Dark Store delivery slot.'
                  : 'Scheduled for Morning Dark Store delivery slot.'),
            time:
              ord.status === 'CONFIRMED' ? 'Confirmed' : isDelivered ? 'Delivered' : 'Active Order',
            type: 'order',
            read: readNotificationIds.includes(stableOrderId),
          });
        }
      });
    }

    // Merge DB-persisted notifications not already in dynamic list
    persistedNotifications.forEach((pn) => {
      if (!dismissedNotificationIds.includes(pn.id) && !list.some((x) => x.id === pn.id)) {
        list.push({ ...pn, read: pn.read || readNotificationIds.includes(pn.id) });
      }
    });

    // Real contextual wallet notification (low balance alert only after wallet hydration)
    if (isWalletLoaded && walletBalance < 100) {
      const stableWalletId = 'wallet_low_balance_alert';
      if (!dismissedNotificationIds.includes(stableWalletId)) {
        list.push({
          id: stableWalletId,
          title:
            walletBalance === 0 ? 'Wallet Empty' : `Low Balance: ₹${Math.round(walletBalance)}`,
          message: 'Your wallet balance is low. Top up anytime for 1-tap zero-fee checkout.',
          time: 'Wallet Notice',
          type: 'wallet',
          read: readNotificationIds.includes(stableWalletId),
        });
      }
    }

    // Real spending mandate alert (only when approaching daily budget limit)
    if (
      policyEval &&
      policyEval.dailyBudgetPaise > 0 &&
      policyEval.todaySpentPaise > 0 &&
      policyEval.todaySpentPaise / policyEval.dailyBudgetPaise >= 0.8
    ) {
      const stableMandateId = 'mandate_budget_warning';
      if (!dismissedNotificationIds.includes(stableMandateId)) {
        list.push({
          id: stableMandateId,
          title: 'Daily Budget Alert',
          message: `You have reached ${Math.round(
            (policyEval.todaySpentPaise / policyEval.dailyBudgetPaise) * 100
          )}% of your daily grocery limit.`,
          time: 'Spending Guard',
          type: 'mandate',
          read: readNotificationIds.includes(stableMandateId),
        });
      }
    }

    return list;
  }, [
    orders,
    persistedNotifications,
    walletBalance,
    isWalletLoaded,
    policyEval,
    readNotificationIds,
    dismissedNotificationIds,
  ]);

  const unreadNotificationsCount = useMemo(() => {
    return dynamicNotifications.filter((n: NotificationItem) => !n.read).length;
  }, [dynamicNotifications]);

  const primaryNotificationType = useMemo<
    'order' | 'wallet' | 'mandate' | 'catalog' | 'general'
  >(() => {
    const unread = dynamicNotifications.find((n: NotificationItem) => !n.read);
    return unread ? unread.type : 'general';
  }, [dynamicNotifications]);

  const handleMarkAllNotificationsRead = useCallback(() => {
    const allIds = dynamicNotifications.map((n: NotificationItem) => n.id);
    setReadNotificationIds((prev) => {
      const next = Array.from(new Set([...prev, ...allIds]));
      try {
        localStorage.setItem(userReadNotificationsKey, JSON.stringify(next));
      } catch {}
      return next;
    });

    // Persist to backend database so all devices (Laptop, Phone, etc.) sync in real time
    if (!token) return;
    authFetch(`${API_BASE}/users/notifications/read`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ readIds: allIds, notificationIds: allIds }),
    }).catch(() => {});
    authFetch(`${API_BASE}/notifications/read-all`, { method: 'POST' }).catch(() => {});
  }, [dynamicNotifications, userReadNotificationsKey, authFetch, token]);

  const handleDismissNotification = useCallback(
    (id: string) => {
      setDismissedNotificationIds((prev) => {
        const next = Array.from(new Set([...prev, id]));
        try {
          localStorage.setItem(userDismissedNotificationsKey, JSON.stringify(next));
        } catch {}
        return next;
      });

      // Also mark as read
      setReadNotificationIds((prev) => {
        const next = Array.from(new Set([...prev, id]));
        try {
          localStorage.setItem(userReadNotificationsKey, JSON.stringify(next));
        } catch {}
        return next;
      });

      if (!token) return;
      authFetch(`${API_BASE}/users/notifications/dismiss`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dismissedIds: [id], notificationIds: [id] }),
      }).catch(() => {});
      authFetch(`${API_BASE}/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(
        () => {}
      );
    },
    [userDismissedNotificationsKey, userReadNotificationsKey, authFetch, token]
  );

  const handleClearAllNotifications = useCallback(() => {
    const allIds = dynamicNotifications.map((n) => n.id);
    setDismissedNotificationIds((prev) => {
      const next = Array.from(new Set([...prev, ...allIds]));
      try {
        localStorage.setItem(userDismissedNotificationsKey, JSON.stringify(next));
      } catch {}
      return next;
    });

    setReadNotificationIds((prev) => {
      const next = Array.from(new Set([...prev, ...allIds]));
      try {
        localStorage.setItem(userReadNotificationsKey, JSON.stringify(next));
      } catch {}
      return next;
    });

    if (!token) return;
    authFetch(`${API_BASE}/users/notifications/dismiss`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dismissedIds: allIds, notificationIds: allIds }),
    }).catch(() => {});
  }, [
    dynamicNotifications,
    userDismissedNotificationsKey,
    userReadNotificationsKey,
    authFetch,
    token,
  ]);

  // Real-time humble bottom drawer toast popup for newly arriving notifications
  const [activeToastNotification, setActiveToastNotification] = useState<NotificationItem | null>(
    null
  );
  const seenToastIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    // Only popup for true unread notifications that haven't been shown in toast during this session
    const unread = dynamicNotifications.find(
      (n) => !n.read && !dismissedNotificationIds.includes(n.id)
    );
    if (unread && !seenToastIdsRef.current.has(unread.id)) {
      seenToastIdsRef.current.add(unread.id);
      setActiveToastNotification(unread);
    }
  }, [dynamicNotifications, dismissedNotificationIds]);
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [isCouponsOpen, setIsCouponsOpen] = useState(false);

  const handleOpenCoupons = (_mode: 'view' | 'apply' = 'view') => {
    setIsCouponsOpen(true);
  };

  const calculateCouponDiscount = useCallback(
    (code: string, currentCart: CartData | null): number => {
      const itemsTotal =
        (currentCart?.items || []).reduce((sum, i) => sum + (i.pricePaise || 0) * i.quantity, 0) /
        100;
      const isFirstOrder = orders.length === 0;
      const res = validateAndComputeCoupon(code, itemsTotal, isFirstOrder);
      return res.isValid ? Math.round(res.discountAmount * 100) : 0;
    },
    [orders.length]
  );

  const handleApplyCoupon = useCallback(
    async (code: string): Promise<{ ok: boolean; error?: string }> => {
      const cleanCode = code.trim().toUpperCase();
      const itemsTotalPaise = (cart?.items || []).reduce(
        (sum, i) => sum + (i.pricePaise || 0) * i.quantity,
        0
      );

      if (token) {
        try {
          const res = await authFetch(`${API_BASE}/coupons/validate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: cleanCode, itemsTotalPaise }),
          });
          const json = await res.json();
          if (res.ok && json?.success && json?.data?.isValid) {
            const discountPaise = Number(json.data.discountPaise || 0);
            setAppliedCoupon({
              code: json.data.coupon?.code || cleanCode,
              discountPaise,
            });
            showBanner(
              'success',
              `Coupon '${json.data.coupon?.code || cleanCode}' applied! Saved ₹${Math.round(discountPaise / 100)}`
            );
            return { ok: true };
          }
          const reason =
            json?.data?.reason || json?.error?.message || 'Invalid or ineligible coupon';
          showBanner('error', reason);
          return { ok: false, error: reason };
        } catch {
          // fallback below if network temporarily offline
        }
      }

      const itemsTotal = itemsTotalPaise / 100;
      const isFirstOrder =
        orders.filter((o) => !['CANCELLED', 'REJECTED', 'FAILED'].includes(o.status)).length === 0;
      const res = validateAndComputeCoupon(cleanCode, itemsTotal, isFirstOrder);
      if (res.isValid) {
        setAppliedCoupon({
          code: res.coupon?.code || cleanCode,
          discountPaise: Math.round(res.discountAmount * 100),
        });
        showBanner('success', `Coupon '${res.coupon?.code}' applied! Saved ₹${res.discountAmount}`);
        return { ok: true };
      }
      showBanner('error', res.reason || 'Invalid coupon');
      return { ok: false, error: res.reason || 'Invalid coupon' };
    },
    [cart, orders, token, authFetch]
  );

  const handleRemoveCoupon = useCallback(() => {
    setAppliedCoupon(null);
  }, []);

  // Re-validate applied coupon whenever cart subtotal changes
  useEffect(() => {
    if (!appliedCoupon || !cart) return;
    let cancelled = false;
    const itemsTotalPaise = (cart.items || []).reduce(
      (sum, i) => sum + (i.pricePaise || 0) * i.quantity,
      0
    );
    if (itemsTotalPaise <= 0) {
      setAppliedCoupon(null);
      return;
    }

    if (token) {
      authFetch(`${API_BASE}/coupons/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: appliedCoupon.code, itemsTotalPaise }),
      })
        .then((r) => r.json())
        .then((json) => {
          if (cancelled) return;
          if (json?.success && json?.data?.isValid) {
            const nextPaise = Number(json.data.discountPaise || 0);
            if (nextPaise !== appliedCoupon.discountPaise) {
              setAppliedCoupon((prev) => (prev ? { ...prev, discountPaise: nextPaise } : null));
            }
          } else {
            setAppliedCoupon(null);
          }
        })
        .catch(() => {});
    } else {
      const updatedDiscount = calculateCouponDiscount(appliedCoupon.code, cart);
      if (updatedDiscount !== appliedCoupon.discountPaise) {
        setAppliedCoupon((prev) => (prev ? { ...prev, discountPaise: updatedDiscount } : null));
      }
    }
    return () => {
      cancelled = true;
    };
  }, [cart, calculateCouponDiscount, appliedCoupon, token, authFetch]);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isOrdersSheetOpen, setIsOrdersSheetOpen] = useState(false);
  const [isRulesSheetOpen, setIsRulesSheetOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isContextPanelCollapsed, setIsContextPanelCollapsed] = useState(false);

  // Global indicator for whether any modal, drawer, or popup surface is currently open
  const isAnyModalOpen = Boolean(
    isProductSheetOpen ||
    isCheckoutModalOpen ||
    isLiveTrackingOpen ||
    isGlobalSearchOpen ||
    isAddressModalOpen ||
    isWishlistOpen ||
    isWalletOpen ||
    isCouponsOpen ||
    isNotificationsOpen ||
    isOrdersSheetOpen ||
    isRulesSheetOpen ||
    isProfileModalOpen ||
    isConversationDrawerOpen ||
    isPhoneLoginOpen ||
    isUnserviceableModalOpen ||
    isWelcomeSheetOpen
  );

  // Freeze background page scroll completely on mobile touch and desktop wheel
  useScrollLock(isAnyModalOpen);

  // Optimistic Cart & Background Sync state references
  const lastConfirmedCartRef = useRef<CartData | null>(null);
  const pendingQuantitiesRef = useRef<Map<string, number>>(new Map());
  const debounceTimersRef = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const syncQueueRef = useRef<Map<string, Promise<void>>>(new Map());

  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
    action?: {
      label: string;
      onClick: () => void;
    };
  } | null>(null);

  // Sync theme
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const showBanner = (
    type: 'success' | 'error',
    message: string,
    action?: { label: string; onClick: () => void }
  ) => {
    const cleanMessage = type === 'error' ? toFriendlyError(message, message) : message;
    setFeedbackBanner({ type, message: cleanMessage, action });
    setTimeout(() => {
      setFeedbackBanner((curr) => (curr?.message === cleanMessage ? null : curr));
    }, 2400);
  };

  // Policy derivation
  const deriveLampState = (): {
    status: LampStatus;
    reasonCode: string;
    reasonText: string;
  } => {
    if (!cart?.items?.length) {
      return { status: 'none', reasonCode: 'EMPTY_CART', reasonText: 'Cart is empty.' };
    }
    if (policyEval) {
      if (policyEval.outcome === 'ALLOW') {
        return {
          status: 'go',
          reasonCode: policyEval.reasonCode,
          reasonText: policyEval.explanation,
        };
      }
      if (
        policyEval.outcome === 'NEEDS_HUMAN_APPROVAL' ||
        policyEval.outcome === 'NEEDS_APPROVAL'
      ) {
        return {
          status: 'ask',
          reasonCode: policyEval.reasonCode,
          reasonText: policyEval.explanation,
        };
      }
      return {
        status: 'stop',
        reasonCode: policyEval.reasonCode,
        reasonText: policyEval.explanation,
      };
    }
    return { status: 'none', reasonCode: 'POLICY_UNRESOLVED', reasonText: 'Evaluating policies…' };
  };

  const currentLamp = deriveLampState();

  const evaluatePolicy = useCallback(
    async (_tokenOverride?: string) => {
      if (!token) return;
      try {
        const res = await authFetch(`${API_BASE}/policy/evaluate`);
        if (res.ok) {
          const data = await res.json();
          setPolicyEval(data.data);
        }
      } catch (err) {
        console.warn('Policy evaluation failed:', err);
      }
    },
    [authFetch, token]
  );

  // Initial load (supports both pre-login guest sessions and authenticated shoppers)
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      if (!token) {
        try {
          const guestToken = getOrCreateGuestToken();
          const guestHeaders = storeHeaders({ 'x-guest-token': guestToken });
          const [cartRes, guestSessRes] = await Promise.all([
            fetch(`${API_BASE}/cart/guest`, { headers: guestHeaders }),
            fetch(`${API_BASE}/chat/guest/session`, { headers: guestHeaders }),
          ]);
          if (cancelled) return;
          if (cartRes.ok) {
            const cData = await cartRes.json();
            lastConfirmedCartRef.current = cData.data;
            setCart(cData.data);
          }
          if (guestSessRes.ok && !hasUserMessagedRef.current) {
            const gs = await guestSessRes.json();
            if (cancelled) return;
            if (gs.data?.session?._id) {
              setActiveChatSessionId(gs.data.session._id);
              try {
                localStorage.setItem('cartpilot_guest_session_id', gs.data.session._id);
              } catch {}
            }
            if (Array.isArray(gs.data?.messages)) {
              const mapped = gs.data.messages.map((m: ServerChatMessage) => ({
                id: m._id,
                sender: m.sender.toLowerCase() as 'user' | 'agent' | 'system',
                content: m.content,
                timestamp: formatLocaleTime(m.createdAt),
                createdAt: m.createdAt,
                source: m.source,
                modelUsed: m.modelUsed,
                toolCalls: m.toolCalls,
                cardType: m.cardType,
                cardData: m.cardData,
                rehydrateSpec: m.rehydrateSpec,
                feedback: m.feedback,
              }));
              setMessages((prev) =>
                hasUserMessagedRef.current || prev.length > 0 ? prev : mapped
              );
            }
          }
        } catch (err) {
          console.warn('Guest init error:', err);
        }
        return;
      }

      // Immediately isolate authenticated shopper session from any leftover guest UI chat messages
      hasUserMessagedRef.current = false;
      setMessages([]);
      setActiveChatSessionId('');
      try {
        localStorage.removeItem('cartpilot_guest_session_id');
      } catch {}

      try {
        const [cartRes, mandateRes, orderRes] = await Promise.all([
          storeAuthFetch(`${API_BASE}/cart`),
          authFetch(`${API_BASE}/mandate`),
          authFetch(`${API_BASE}/orders`),
        ]);
        if (cancelled) return;

        if (cartRes.ok) {
          const d = await cartRes.json();
          lastConfirmedCartRef.current = d.data;
          setCart(d.data);
        }
        if (mandateRes.ok) {
          const d = await mandateRes.json();
          setMandate(d.data.mandate);
        }
        if (orderRes.ok) {
          const d = await orderRes.json();
          const ords = d.data || [];
          setOrders(ords);
          if (ords.length > 0) {
            setTrackedOrder(ords[0]);
          }
        }

        await evaluatePolicy();

        // Fetch addresses
        try {
          const addrRes = await authFetch(`${API_BASE}/addresses`);
          if (addrRes.ok) {
            const addrData = await addrRes.json();
            const addrs: UserAddress[] = addrData.data || [];
            const def = addrs.find((a) => a.isDefault) || addrs[0] || null;
            if (def && !selectedAddress) {
              selectAddress(def);
            }
          }
        } catch (e) {
          console.warn('Addresses fetch failed:', e);
        }

        // Fetch Wallet balance from real backend
        try {
          const walletRes = await authFetch(`${API_BASE}/wallet`);
          if (walletRes.ok) {
            const wData = await walletRes.json();
            const bal =
              wData.data?.wallet?.balancePaise !== undefined
                ? wData.data.wallet.balancePaise / 100
                : wData.data?.balanceRupees;
            if (bal !== undefined) {
              setWalletBalance(bal);
              setIsWalletLoaded(true);
              if (userWalletKey) {
                try {
                  localStorage.setItem(userWalletKey, bal.toString());
                } catch {}
              }
            }
          }
        } catch (e) {
          console.warn('Wallet fetch failed:', e);
        }

        // Sync persisted wishlist from MongoDB
        try {
          const wishRes = await authFetch(`${API_BASE}/users/wishlist`);
          if (wishRes.ok) {
            const wJson = await wishRes.json();
            const serverIds: string[] = Array.isArray(wJson?.data?.wishlistProductIds)
              ? wJson.data.wishlistProductIds
              : [];
            let localIds: string[] = [];
            try {
              const saved = localStorage.getItem(userFavoritesKey);
              localIds = saved ? JSON.parse(saved) : [];
            } catch {}
            const merged =
              serverIds.length > 0 ? Array.from(new Set([...serverIds, ...localIds])) : localIds;
            if (merged.length > serverIds.length) {
              await authFetch(`${API_BASE}/users/wishlist`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ productIds: merged }),
              });
            }
            setFavorites(merged);
            try {
              localStorage.setItem(userFavoritesKey, JSON.stringify(merged));
            } catch {}
          }
        } catch {}

        // Fetch Chat sessions
        const sessionRes = await authFetch(`${API_BASE}/chat/sessions`);

        let session = null;
        if (sessionRes.ok) {
          const sData = await sessionRes.json();
          const sessList = sData.data || [];
          setChatSessions(sessList);

          const savedId = localStorage.getItem('cartpilot_active_session_id');
          if (savedId && sessList.some((s: any) => s._id === savedId)) {
            session = sessList.find((s: any) => s._id === savedId);
          } else {
            session = sessList[0];
          }
        }

        if (!session) {
          const createRes = await authFetch(`${API_BASE}/chat/sessions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: 'Weekly Grocery Shopping' }),
          });
          if (createRes.ok) {
            const cData = await createRes.json();
            session = cData.data;
            setChatSessions([session]);
          }
        }

        if (session && !cancelled && !hasUserMessagedRef.current) {
          setActiveChatSessionId(session._id);
          localStorage.setItem('cartpilot_active_session_id', session._id);
          const detailRes = await storeAuthFetch(`${API_BASE}/chat/sessions/${session._id}`);
          if (detailRes.ok && !cancelled && !hasUserMessagedRef.current) {
            const dData = await detailRes.json();
            if (Array.isArray(dData.data?.messages)) {
              const mapped = dData.data.messages.map((m: ServerChatMessage) => ({
                id: m._id,
                sender: m.sender.toLowerCase() as 'user' | 'agent' | 'system',
                content: m.content,
                timestamp: formatLocaleTime(m.createdAt),
                createdAt: m.createdAt,
                source: m.source,
                modelUsed: m.modelUsed,
                toolCalls: m.toolCalls,
                cardType: m.cardType,
                cardData: m.cardData,
                rehydrateSpec: m.rehydrateSpec,
                feedback: m.feedback,
              }));
              setMessages(mapped);
            }
          }
        }

        if (pendingPostLoginRef.current === 'CHECKOUT') {
          pendingPostLoginRef.current = null;
          setIsCheckoutModalOpen(true);
        } else if (pendingPostLoginRef.current === 'ADDRESS_IN_CHAT' && session?._id) {
          pendingPostLoginRef.current = null;
          void (async () => {
            const pRes = await authFetch(
              `${API_BASE}/chat/sessions/${session._id}/proceed-address`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({}),
              }
            );
            if (pRes.ok) {
              await loadSessionMessages(session._id);
            }
          })();
        }
      } catch (err) {
        console.warn('Init error:', err);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [token, evaluatePolicy]);

  // Load session messages on switch
  const loadSessionMessages = useCallback(
    async (sessionId: string) => {
      if (!sessionId) return;
      try {
        const res = await storeAuthFetch(`${API_BASE}/chat/sessions/${sessionId}`);
        if (res.ok) {
          const dData = await res.json();
          if (dData.data?.messages) {
            setMessages(
              dData.data.messages.map((m: ServerChatMessage) => ({
                id: m._id,
                sender: m.sender.toLowerCase() as 'user' | 'agent' | 'system',
                content: m.content,
                timestamp: formatLocaleTime(m.createdAt),
                createdAt: m.createdAt,
                source: m.source,
                modelUsed: m.modelUsed,
                toolCalls: m.toolCalls,
                cardType: m.cardType,
                cardData: m.cardData,
                rehydrateSpec: m.rehydrateSpec,
                feedback: m.feedback,
              }))
            );
          }
        }
      } catch (err) {
        console.warn('Failed to load session messages:', err);
      }
    },
    [authFetch]
  );

  const handleSwitchSession = async (sessionId: string) => {
    setActiveChatSessionId(sessionId);
    localStorage.setItem('cartpilot_active_session_id', sessionId);
    await loadSessionMessages(sessionId);
  };

  const handleNewChat = async () => {
    try {
      const res = await authFetch(`${API_BASE}/chat/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: `Shopping Session #${chatSessions.length + 1}` }),
      });
      if (res.ok) {
        const data = await res.json();
        const newSession = data.data;
        setChatSessions((prev) => [newSession, ...prev]);
        setActiveChatSessionId(newSession._id);
        localStorage.setItem('cartpilot_active_session_id', newSession._id);
        setMessages([]);
        showBanner('success', 'New conversation started');
      }
    } catch {
      showBanner('error', 'Could not create new session');
    }
  };

  const handleRenameSession = async (sessionId: string, newTitle: string) => {
    if (!newTitle || !newTitle.trim()) return;

    try {
      const res = await authFetch(`${API_BASE}/chat/sessions/${sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle.trim() }),
      });
      if (res.ok) {
        setChatSessions((prev) =>
          prev.map((s) => (s._id === sessionId ? { ...s, title: newTitle.trim() } : s))
        );
        showBanner('success', 'Conversation renamed');
      }
    } catch {
      showBanner('error', 'Failed to rename conversation');
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      const res = await authFetch(`${API_BASE}/chat/sessions/${sessionId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const remaining = chatSessions.filter((s) => s._id !== sessionId);
        setChatSessions(remaining);
        showBanner('success', 'Conversation deleted');
        if (activeChatSessionId === sessionId) {
          if (remaining.length > 0) {
            handleSwitchSession(remaining[0]._id);
          } else {
            handleNewChat();
          }
        }
      }
    } catch {
      showBanner('error', 'Failed to delete conversation');
    }
  };

  // ── Rollback Single Item on Network Failure with Retry ─────────────────────
  const handleRollback = useCallback(
    (productId: string, failedQty: number, errorMsg: string) => {
      // If user intended to delete the item (failedQty <= 0), do not roll it back into the cart
      if (failedQty <= 0) {
        pendingQuantitiesRef.current.delete(productId);
        return;
      }

      // 1. Get confirmed item quantity from lastConfirmedCartRef
      const confirmedItem = lastConfirmedCartRef.current?.items?.find(
        (i) => i.productId === productId
      );
      const confirmedQty = confirmedItem?.quantity || 0;

      // 2. Clear pending quantity for this item
      pendingQuantitiesRef.current.delete(productId);

      // 3. Roll back ONLY this item to its last confirmed quantity
      const prod = products.find((p) => p._id === productId) ||
        confirmedItem || { _id: productId, pricePaise: 0 };
      setCart((prev) => updateCartOptimistically(prev, prod, confirmedQty, user?.id || 'shopper'));

      // 4. Non-blocking banner with Retry option
      showBanner('error', `${errorMsg}. Restored previous quantity.`, {
        label: 'Retry',
        onClick: () => {
          handleUpdateQuantity(productId, failedQty);
        },
      });
    },
    [products, user?.id]
  );

  // ── Background Network Synchronization with Debounce & Serialization ──────
  const executeBackgroundSync = useCallback(
    (productId: string) => {
      // Chain onto existing promise for this productId to guarantee serialization
      const currentChain = syncQueueRef.current.get(productId) || Promise.resolve();

      const nextPromise = currentChain.then(async () => {
        const desiredQty = pendingQuantitiesRef.current.get(productId);
        if (desiredQty === undefined) return;

        // Is item already confirmed in the server cart?
        const confirmedItem = lastConfirmedCartRef.current?.items?.find(
          (i) => i.productId === productId
        );
        const isConfirmedInCart = Boolean(confirmedItem);
        const confirmedQty = confirmedItem?.quantity || 0;

        // If desired quantity equals confirmed server quantity, no call needed
        if (desiredQty === confirmedQty) {
          pendingQuantitiesRef.current.delete(productId);
          return;
        }

        const guestToken = !token ? getOrCreateGuestToken() : null;
        const cartHeaders: Record<string, string> = storeHeaders({
          'Content-Type': 'application/json',
          ...(guestToken ? { 'x-guest-token': guestToken } : {}),
        });
        const cartEndpoint = token ? `${API_BASE}/cart/items` : `${API_BASE}/cart/guest/items`;
        const doFetch = (url: string, init: RequestInit) =>
          token ? storeAuthFetch(url, init) : fetch(url, init);

        try {
          let res: Response;
          if (desiredQty <= 0) {
            res = await doFetch(`${cartEndpoint}/${productId}`, {
              method: 'DELETE',
              headers: storeHeaders(guestToken ? { 'x-guest-token': guestToken } : undefined),
            });
          } else if (isConfirmedInCart) {
            res = await doFetch(`${cartEndpoint}/${productId}`, {
              method: 'PATCH',
              headers: cartHeaders,
              body: JSON.stringify({ quantity: desiredQty }),
            });
            if (res.status === 404) {
              res = await doFetch(cartEndpoint, {
                method: 'POST',
                headers: cartHeaders,
                body: JSON.stringify({ productId, quantity: desiredQty }),
              });
            }
          } else {
            res = await doFetch(cartEndpoint, {
              method: 'POST',
              headers: cartHeaders,
              body: JSON.stringify({ productId, quantity: desiredQty }),
            });
          }

          if (res.ok) {
            const data = await res.json();
            const serverCart: CartData = data.data;
            lastConfirmedCartRef.current = serverCart;

            // Reconcile: only replace client cart if user didn't tap again mid-request
            const currentDesired = pendingQuantitiesRef.current.get(productId);
            if (currentDesired === undefined || currentDesired === desiredQty) {
              setCart(serverCart);
              pendingQuantitiesRef.current.delete(productId);
            }

            evaluatePolicy().catch(() => {});
          } else {
            const errData = await res.json().catch(() => ({}));

            // Handle live stock limits (INSUFFICIENT_STOCK 409)
            if (res.status === 409 || errData.error?.code === 'INSUFFICIENT_STOCK') {
              const availableStock =
                errData.error?.details?.availableStock ??
                products.find((p) => p._id === productId)?.availableStock ??
                0;
              const cappedQty = Math.max(0, availableStock);

              showBanner('error', `Only ${cappedQty} units left in stock. Adjusted quantity.`);

              pendingQuantitiesRef.current.set(productId, cappedQty);
              const prod =
                products.find((p) => p._id === productId) ||
                lastConfirmedCartRef.current?.items?.find((i) => i.productId === productId);
              setCart((prev) =>
                updateCartOptimistically(
                  prev,
                  prod || { _id: productId },
                  cappedQty,
                  user?.id || 'shopper'
                )
              );

              // If capped quantity > 0, sync the clamped quantity to the server
              if (cappedQty > 0) {
                executeBackgroundSync(productId);
              }
            } else {
              handleRollback(
                productId,
                desiredQty,
                errData.error?.message || 'Failed to update item'
              );
            }
          }
        } catch {
          handleRollback(productId, desiredQty, 'Network error updating item');
        }
      });

      syncQueueRef.current.set(productId, nextPromise);
    },
    [token, user?.id, products, evaluatePolicy, authFetch, handleRollback]
  );

  // ── Synchronous Instant Optimistic Actions ────────────────────────────────
  const handleAddToCart = useCallback(
    (productId: string, quantity: number = 1) => {
      const prod =
        products.find((p) => p._id === productId) ||
        cart?.items?.find((i) => i.productId === productId);
      const currentQty =
        pendingQuantitiesRef.current.get(productId) ??
        cart?.items?.find((i) => i.productId === productId)?.quantity ??
        0;

      const stock = prod?.availableStock ?? 999;
      if (stock <= 0) {
        showBanner('error', `${prod?.name || 'Item'} is out of stock`);
        return;
      }

      let targetQty = currentQty + quantity;
      if (targetQty > stock) {
        targetQty = stock;
        showBanner('error', `Only ${stock} units available in stock`);
      }

      // 1. Synchronous optimistic state update (client-side first, 0ms latency)
      pendingQuantitiesRef.current.set(productId, targetQty);
      setCart((prev) =>
        updateCartOptimistically(prev, prod || { _id: productId }, targetQty, user?.id || 'shopper')
      );
      showBanner('success', `Added ${prod?.name || 'item'} to cart`);

      // 2. Debounce background synchronization (150ms)
      const existingTimer = debounceTimersRef.current.get(productId);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(() => {
        debounceTimersRef.current.delete(productId);
        executeBackgroundSync(productId);
      }, 150);
      debounceTimersRef.current.set(productId, timer);
    },
    [products, cart?.items, user?.id, executeBackgroundSync]
  );

  const handleRemoveItem = useCallback(
    (productId: string) => {
      const prod =
        products.find((p) => p._id === productId) ||
        cart?.items?.find((i) => i.productId === productId);

      // Cancel any pending debounce timer for this product immediately
      const existingTimer = debounceTimersRef.current.get(productId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        debounceTimersRef.current.delete(productId);
      }

      // 1. Synchronous optimistic removal (0ms instant UI update)
      pendingQuantitiesRef.current.set(productId, 0);
      setCart((prev) =>
        updateCartOptimistically(prev, prod || { _id: productId }, 0, user?.id || 'shopper')
      );

      // 2. Immediate background synchronization with 0ms delay
      executeBackgroundSync(productId);
    },
    [products, cart?.items, user?.id, executeBackgroundSync]
  );

  const handleUpdateQuantity = useCallback(
    (productId: string, quantity: number) => {
      const prod =
        products.find((p) => p._id === productId) ||
        cart?.items?.find((i) => i.productId === productId);

      const stock = prod?.availableStock ?? 999;
      let targetQty = Math.max(0, quantity);

      if (targetQty > stock) {
        targetQty = stock;
        showBanner('error', `Only ${stock} units available in stock`);
      }

      // If user stepped down to 0, delegate immediately to instant removal
      if (targetQty === 0) {
        handleRemoveItem(productId);
        return;
      }

      // 1. Synchronous optimistic state update (client-side first, 0ms latency)
      pendingQuantitiesRef.current.set(productId, targetQty);
      setCart((prev) =>
        updateCartOptimistically(prev, prod || { _id: productId }, targetQty, user?.id || 'shopper')
      );

      // 2. Snappy background synchronization (150ms debounce, no toast spam)
      const existingTimer = debounceTimersRef.current.get(productId);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(() => {
        debounceTimersRef.current.delete(productId);
        executeBackgroundSync(productId);
      }, 150);
      debounceTimersRef.current.set(productId, timer);
    },
    [products, cart?.items, user?.id, executeBackgroundSync, handleRemoveItem]
  );

  const handleClearCart = useCallback(async () => {
    // Clear all pending debounce timers
    debounceTimersRef.current.forEach((t) => clearTimeout(t));
    debounceTimersRef.current.clear();
    pendingQuantitiesRef.current.clear();

    // 1. Synchronous optimistic clear
    setCart((prev) =>
      prev
        ? {
            ...prev,
            items: [],
            itemCount: 0,
            pricing: calculateOptimisticPricing([]),
          }
        : null
    );

    // 2. Background sync (guest or authenticated)
    try {
      const res = token
        ? await storeAuthFetch(`${API_BASE}/cart`, { method: 'DELETE' })
        : await fetch(`${API_BASE}/cart/guest`, {
            method: 'DELETE',
            headers: storeHeaders({ 'x-guest-token': getOrCreateGuestToken() }),
          });
      if (res.ok) {
        const data = await res.json();
        lastConfirmedCartRef.current = data.data;
        setCart(data.data);
        if (token) evaluatePolicy().catch(() => {});
        showBanner('success', 'Cart cleared');
      } else {
        // Rollback
        setCart(lastConfirmedCartRef.current);
        showBanner('error', "Couldn't clear your cart right now. Please try again.");
      }
    } catch {
      // Rollback
      setCart(lastConfirmedCartRef.current);
      showBanner('error', "Couldn't connect right now. Please try again.");
    }
  }, [token, authFetch, evaluatePolicy]);

  const handleAddProposedItems = async (
    items: Array<{ productId: string; quantity: number }>,
    messageId?: string,
    meta?: { planId?: string; planVersion?: number }
  ) => {
    const validItems = items.filter((i) => Boolean(i.productId) && i.quantity > 0);
    if (validItems.length === 0) return;

    setIsLoading(true);
    try {
      const sessionId = activeChatSessionId;
      if (sessionId || !token) {
        const guestToken = !token ? getOrCreateGuestToken() : null;
        const res = token
          ? await storeAuthFetch(`${API_BASE}/chat/sessions/${sessionId}/add-to-cart`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                messageId,
                ...(meta?.planId ? { planId: meta.planId } : {}),
                ...(meta?.planVersion ? { planVersion: meta.planVersion } : {}),
                items: validItems,
              }),
            })
          : await fetch(`${API_BASE}/chat/guest/add-to-cart`, {
              method: 'POST',
              headers: storeHeaders({
                'Content-Type': 'application/json',
                'x-guest-token': guestToken!,
              }),
              body: JSON.stringify({
                ...(sessionId ? { sessionId } : {}),
                messageId,
                ...(meta?.planId ? { planId: meta.planId } : {}),
                ...(meta?.planVersion ? { planVersion: meta.planVersion } : {}),
                items: validItems,
              }),
            });

        if (res.status === 409) {
          const errJson = await res.json().catch(() => ({}));
          toast.warning(
            errJson?.error?.message ||
              'This card was updated; please add items from the latest card.'
          );
          return;
        }

        if (res.ok) {
          const json = await res.json();
          const {
            cart: updatedCart,
            added = [],
            skipped = [],
            previousQuantities = {},
          } = json.data || {};

          if (updatedCart) {
            lastConfirmedCartRef.current = updatedCart;
            setCart(updatedCart);
            if (token) await evaluatePolicy();
          }

          if (skipped.length > 0) {
            toast.warning(`${added.length} added, ${skipped.length} out of stock / skipped`);
          } else {
            toast.success(`Added ${added.length} item${added.length > 1 ? 's' : ''} to cart`, {
              action: {
                label: 'Undo',
                onClick: async () => {
                  try {
                    const guestHdr = !token
                      ? { 'x-guest-token': getOrCreateGuestToken() }
                      : undefined;
                    const itemBase = token
                      ? `${API_BASE}/cart/items`
                      : `${API_BASE}/cart/guest/items`;
                    const doFetch = (u: string, i: RequestInit) =>
                      token ? authFetch(u, i) : fetch(u, i);
                    const entries = Object.entries(previousQuantities as Record<string, number>);
                    for (const [prodId, prevQty] of entries) {
                      if (prevQty <= 0) {
                        await doFetch(`${itemBase}/${prodId}`, {
                          method: 'DELETE',
                          headers: guestHdr,
                        });
                      } else {
                        await doFetch(`${itemBase}/${prodId}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json', ...(guestHdr || {}) },
                          body: JSON.stringify({ quantity: prevQty }),
                        });
                      }
                    }
                    const cRes = await doFetch(
                      token ? `${API_BASE}/cart` : `${API_BASE}/cart/guest`,
                      { headers: guestHdr }
                    );
                    if (cRes.ok) {
                      const cData = await cRes.json();
                      lastConfirmedCartRef.current = cData.data;
                      setCart(cData.data);
                      if (token) await evaluatePolicy();
                    }
                    toast.info('Cart restored');
                  } catch {
                    showBanner('error', 'Failed to undo cart update');
                  }
                },
              },
            });
          }
          return;
        }
      }

      // Fallback sequential addition
      for (const item of validItems) {
        await storeAuthFetch(`${API_BASE}/cart/items`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
      }
      const cartRes = await storeAuthFetch(`${API_BASE}/cart`);
      if (cartRes.ok) {
        const cData = await cartRes.json();
        lastConfirmedCartRef.current = cData.data;
        setCart(cData.data);
        await evaluatePolicy();
      }
      showBanner('success', `Added ${validItems.length} ingredients to cart!`);
    } catch {
      showBanner('error', 'Failed to add items to cart');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecalculateCard = async (params: RecalculateParams) => {
    try {
      const res =
        token && activeChatSessionId
          ? await storeAuthFetch(`${API_BASE}/chat/sessions/${activeChatSessionId}/recalculate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(params),
            })
          : await fetch(`${API_BASE}/chat/guest/recalculate`, {
              method: 'POST',
              headers: storeHeaders({
                'Content-Type': 'application/json',
                'x-guest-token': getOrCreateGuestToken(),
              }),
              body: JSON.stringify({
                ...params,
                ...(activeChatSessionId ? { sessionId: activeChatSessionId } : {}),
              }),
            });
      if (res.ok) {
        const json = await res.json();
        const { cardData, rehydrateSpec } = json.data || {};
        if (cardData && params.messageId) {
          setMessages((prev) =>
            prev.map((m) => (m.id === params.messageId ? { ...m, cardData, rehydrateSpec } : m))
          );
        }
      } else {
        const err = await res.json().catch(() => ({}));
        showBanner('error', err?.error?.message || 'Unable to update servings');
      }
    } catch {
      showBanner('error', 'Network error updating dish ingredients');
    }
  };

  const handleMarkAlreadyHave = async (
    ingredientKey: string,
    haveIt: boolean,
    messageId?: string
  ) => {
    if (!token) {
      setIsPhoneLoginOpen(true);
      toast.info('Sign in to save your kitchen staples across devices');
      return;
    }
    if (!activeChatSessionId) return;
    try {
      const res = await authFetch(`${API_BASE}/chat/sessions/${activeChatSessionId}/pantry-have`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ingredientKey, haveIt, messageId }),
      });
      if (res.ok) {
        const json = await res.json();
        const updatedCardData = json.data?.updatedCardData;
        if (updatedCardData && messageId) {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, cardData: updatedCardData } : m))
          );
        }
        toast.info(haveIt ? 'Marked in your kitchen' : 'Added back to your shopping list');
      }
    } catch {
      showBanner('error', 'Could not update kitchen preference');
    }
  };

  const handleClearChat = async () => {
    if (!activeChatSessionId || !token) return;
    try {
      const res = await authFetch(`${API_BASE}/chat/sessions/${activeChatSessionId}/messages`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setMessages([]);
        toast.info('Chat history cleared');
      }
    } catch {
      showBanner('error', 'Could not clear chat history');
    }
  };

  const handleMessageFeedback = async (messageId: string, rating: 'up' | 'down') => {
    if (!token || !messageId) return;
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, feedback: { rating } } : m))
    );
    try {
      await authFetch(`${API_BASE}/chat/messages/${messageId}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating }),
      });
      toast.success(rating === 'up' ? 'Thanks for the feedback!' : 'Feedback noted for review');
    } catch {
      // Non-fatal
    }
  };

  const handleUpdateDeliveryNote = async (deliveryNote: string) => {
    if (cart) {
      setCart({ ...cart, deliveryNote });
    }
    try {
      await authFetch(`${API_BASE}/cart/delivery-note`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliveryNote }),
      });
    } catch (e) {
      console.warn('Delivery note update failed:', e);
    }
  };

  const handleProceedToAddressInChat = async (sessionOverride?: string) => {
    if (!token) {
      pendingPostLoginRef.current = 'ADDRESS_IN_CHAT';
      setIsPhoneLoginOpen(true);
      return;
    }
    const targetSessionId = sessionOverride || activeChatSessionId;
    if (!targetSessionId) {
      setIsCheckoutModalOpen(true);
      return;
    }
    setIsLoading(true);
    try {
      const res = await authFetch(`${API_BASE}/chat/sessions/${targetSessionId}/proceed-address`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        await loadSessionMessages(targetSessionId);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error?.message || 'Add items before selecting an address');
      }
    } catch {
      toast.error('Could not load delivery address selector');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmChatAddress = async (payload: {
    addressId?: string;
    newAddress?: {
      fullName?: string;
      phone?: string;
      houseFlat: string;
      apartmentStreet: string;
      areaLocality: string;
      landmark?: string;
      city: string;
      state: string;
      pincode: string;
      addressType?: 'HOME' | 'WORK' | 'OTHER';
      latitude?: number;
      longitude?: number;
    };
    deliverySlot: string;
    messageId?: string;
  }) => {
    if (!token || !activeChatSessionId) {
      pendingPostLoginRef.current = 'ADDRESS_IN_CHAT';
      setIsPhoneLoginOpen(true);
      return;
    }
    const res = await authFetch(`${API_BASE}/chat/sessions/${activeChatSessionId}/address`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || 'Unable to confirm delivery address');
    }
    if (data?.data?.address) {
      selectAddress(data.data.address);
    }
    setSelectedDeliverySlot(/5:00|evening/i.test(payload.deliverySlot) ? 'evening' : 'morning');
    if (data?.data?.cardData && payload.messageId) {
      setMessages((prev) =>
        prev.map((m) => (m.id === payload.messageId ? { ...m, cardData: data.data.cardData } : m))
      );
    }
    void refreshAddresses();
    toast.success('Delivery address & slot confirmed');
  };

  const refreshPostOrderClientState = async () => {
    setAppliedCoupon(null);
    const [cartRes, ordersRes, walletRes] = await Promise.allSettled([
      authFetch(`${API_BASE}/cart`),
      authFetch(`${API_BASE}/orders`),
      authFetch(`${API_BASE}/wallet`),
    ]);
    if (cartRes.status === 'fulfilled' && cartRes.value.ok) {
      const c = await cartRes.value.json();
      lastConfirmedCartRef.current = c.data;
      setCart(c.data);
    }
    if (ordersRes.status === 'fulfilled' && ordersRes.value.ok) {
      const o = await ordersRes.value.json();
      const ords = o.data || [];
      setOrders(ords);
      if (ords.length > 0) setTrackedOrder(ords[0]);
    }
    if (walletRes.status === 'fulfilled' && walletRes.value.ok) {
      const w = await walletRes.value.json();
      const bal =
        w.data?.wallet?.balancePaise !== undefined
          ? w.data.wallet.balancePaise / 100
          : w.data?.balanceRupees;
      if (bal !== undefined) {
        setWalletBalance(bal);
        if (userWalletKey) {
          try {
            localStorage.setItem(userWalletKey, bal.toString());
          } catch {}
        }
      }
    }
  };

  const handleOpenReviewInChat = async (opts?: { couponCode?: string; messageId?: string }) => {
    if (!token) {
      pendingPostLoginRef.current = 'ADDRESS_IN_CHAT';
      setIsPhoneLoginOpen(true);
      return;
    }
    if (!activeChatSessionId) {
      setIsCheckoutModalOpen(true);
      return;
    }

    setIsLoading(true);
    try {
      const expectedItemPrices: Record<string, number> = {};
      for (const item of cart?.items || []) {
        expectedItemPrices[item.productId] = item.pricePaise;
      }
      const deliverySlotLabel =
        selectedDeliverySlot === 'evening'
          ? 'Evening 5:00 PM - 9:00 PM'
          : 'Morning 6:00 AM - 10:00 AM';

      const res = await authFetch(`${API_BASE}/chat/sessions/${activeChatSessionId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          addressId: selectedAddress?._id,
          deliverySlot: deliverySlotLabel,
          couponCode: opts?.couponCode !== undefined ? opts.couponCode : appliedCoupon?.code,
          messageId: opts?.messageId,
          expectedTotalPaise: cart?.pricing?.totalPaise,
          expectedItemPrices,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.info(toFriendlyError(json, 'Please verify your delivery address before checkout.'));
        return;
      }
      if (opts?.couponCode !== undefined) {
        if (json?.data?.cardData?.couponValid && json?.data?.cardData?.pricing?.discountPaise > 0) {
          setAppliedCoupon({
            code: json.data.cardData.couponCode,
            discountPaise: json.data.cardData.pricing.discountPaise,
          });
        } else if (!opts.couponCode) {
          setAppliedCoupon(null);
        }
      }
      await loadSessionMessages(activeChatSessionId);
    } catch {
      toast.info("Couldn't refresh order review right now. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAdjustReviewStock = async (stockIssues: ReviewStockIssue[], messageId?: string) => {
    if (!token || !activeChatSessionId) return;
    setIsLoading(true);
    try {
      for (const issue of stockIssues) {
        const nextQty = issue.availableStock > 0 ? issue.availableStock : 0;
        await handleUpdateQuantity(issue.productId, nextQty);
      }
      await handleOpenReviewInChat({ messageId });
      toast.success('Cart adjusted to available store stock.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyChatPayment = async (params: {
    orderId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }) => {
    if (!token || !activeChatSessionId) return;
    setIsLoading(true);
    try {
      const res = await authFetch(
        `${API_BASE}/chat/sessions/${activeChatSessionId}/payment/verify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.info(toFriendlyError(data, "Payment couldn't be confirmed just yet."));
        return;
      }
      await loadSessionMessages(activeChatSessionId);
      await refreshPostOrderClientState();
      toast.success('Order confirmed!');
    } catch {
      toast.info("Couldn't verify payment right now. Tap Check status if debited.");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePayChatOrder = async (cardData: Record<string, any>) => {
    const orderId = String(cardData.orderId || '');
    const razorpayOrderId = String(cardData.razorpayOrderId || '');
    const method = String(cardData.paymentMethod || 'RAZORPAY').toUpperCase();
    const keyId = String(cardData.keyId || '');
    if (!orderId || !razorpayOrderId) return;

    if (method === 'RAZORPAY' && isRealRazorpayKey(keyId)) {
      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !(window as any).Razorpay) {
        toast.error(
          "Razorpay payment window couldn't load. Please check your connection or use Wallet / Cash on Delivery."
        );
        return;
      }
      const rzp = new (window as any).Razorpay({
        key: keyId,
        amount: Number(cardData.amountPaise || 0),
        currency: 'INR',
        name: 'SMARTCART',
        description: `Order #${cardData.orderNumber || orderId.slice(-6).toUpperCase()}`,
        order_id: razorpayOrderId,
        prefill: {
          name: user?.name || '',
          email: user?.email && !user.email.endsWith('.local') ? user.email : '',
          contact: user?.phone || '',
        },
        theme: { color: '#0B7A4B' },
        handler: async (resp: any) => {
          await handleVerifyChatPayment({
            orderId,
            razorpayOrderId: resp.razorpay_order_id || razorpayOrderId,
            razorpayPaymentId: resp.razorpay_payment_id,
            razorpaySignature: resp.razorpay_signature,
          });
        },
        modal: {
          ondismiss: () => {
            toast.info("Checkout closed. If you paid, tap 'Already paid? Check status'.");
          },
        },
      });
      rzp.on('payment.failed', (resp: any) => {
        toast.error(
          toFriendlyError(
            resp?.error?.description,
            'Your payment did not go through. Please try again or switch payment method.'
          )
        );
      });
      rzp.open();
      return;
    }

    await handleVerifyChatPayment({
      orderId,
      razorpayOrderId,
      razorpayPaymentId:
        method === 'WALLET'
          ? `wallet_${Date.now()}`
          : method === 'COD'
            ? `cod_${Date.now()}`
            : `pay_test_${Date.now()}`,
      razorpaySignature: 'simulated_test_signature',
    });
  };

  const handleConfirmChatReviewPay = async (payload: {
    paymentMethod: 'RAZORPAY' | 'WALLET' | 'COD';
    couponCode?: string;
    deliveryNote?: string;
    expectedTotalPaise: number;
    confirmMandateOverride?: boolean;
    messageId?: string;
  }) => {
    if (!token || !activeChatSessionId) return;
    setIsLoading(true);
    try {
      const deliverySlotLabel =
        selectedDeliverySlot === 'evening'
          ? 'Evening 5:00 PM - 9:00 PM'
          : 'Morning 6:00 AM - 10:00 AM';

      const res = await authFetch(`${API_BASE}/chat/sessions/${activeChatSessionId}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          addressId: selectedAddress?._id,
          deliverySlot: deliverySlotLabel,
          paymentMethod: payload.paymentMethod,
          couponCode: payload.couponCode,
          deliveryNote: payload.deliveryNote,
          expectedTotalPaise: payload.expectedTotalPaise,
          confirmMandateOverride: payload.confirmMandateOverride,
          messageId: payload.messageId,
          idempotencyKey: `chat_${activeChatSessionId}_${Date.now()}`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json?.error?.details?.reviewCardData && payload.messageId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === payload.messageId ? { ...m, cardData: json.error.details.reviewCardData } : m
            )
          );
        }
        toast.info(toFriendlyError(json, "Couldn't start payment right now. Please try again."));
        return;
      }

      await loadSessionMessages(activeChatSessionId);
      const createdOrder = json?.data?.order;
      const rzpData = json?.data?.razorpay;

      if (createdOrder?._id && rzpData?.orderId) {
        if (payload.paymentMethod === 'WALLET' || payload.paymentMethod === 'COD') {
          await handleVerifyChatPayment({
            orderId: String(createdOrder._id),
            razorpayOrderId: String(rzpData.orderId),
            razorpayPaymentId:
              payload.paymentMethod === 'WALLET' ? `wallet_${Date.now()}` : `cod_${Date.now()}`,
            razorpaySignature: 'simulated_test_signature',
          });
        } else if (isRealRazorpayKey(rzpData.keyId)) {
          await handlePayChatOrder({
            orderId: String(createdOrder._id),
            orderNumber: createdOrder.orderNumber,
            razorpayOrderId: rzpData.orderId,
            amountPaise: rzpData.amountPaise,
            keyId: rzpData.keyId,
            paymentMethod: payload.paymentMethod,
          });
        }
      }
    } catch {
      toast.info("Couldn't connect right now. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCheckChatPaymentStatus = async (orderId: string) => {
    if (!token || !activeChatSessionId || !orderId) return;
    setIsLoading(true);
    try {
      const res = await authFetch(
        `${API_BASE}/chat/sessions/${activeChatSessionId}/orders/${orderId}/status`
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.data?.recovered) {
        await loadSessionMessages(activeChatSessionId);
        await refreshPostOrderClientState();
        toast.success('Payment verified and order confirmed!');
      } else {
        toast.info('Payment is still pending. You can finish paying above or retry.');
      }
    } catch {
      toast.info("Couldn't check status right now. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelChatPayment = async (orderId: string) => {
    if (!token || !activeChatSessionId || !orderId) return;
    await handleCheckChatPaymentStatus(orderId);
  };

  const handleDetectLiveLocationForChat = async () => {
    const resolved = await detectCurrentLocation();
    if (!resolved) return null;
    return {
      pincode: resolved.pincode,
      locality: resolved.areaLocality,
      city: resolved.city,
      state: resolved.state,
      lat: resolved.latitude,
      lng: resolved.longitude,
      isServiceable: serviceability?.isServiceable ?? true,
      message: serviceability?.message || 'Checked live location',
    };
  };

  // Send Chat message
  const handleSendMessage = async (text: string, sessionIdOverride?: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (chatAbortControllerRef.current) {
      chatAbortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    chatAbortControllerRef.current = abortController;
    hasUserMessagedRef.current = true;

    const userMsgId = `user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        sender: 'user',
        content: trimmed,
        timestamp: formatLocaleTime(new Date()),
        createdAt: Date.now(),
      },
    ]);
    setComposerText('');
    setAiProgressLabel('Understanding');
    setIsLoading(true);

    const timeoutId = setTimeout(() => {
      abortController.abort();
    }, 20000); // 20-second timeout safeguard to prevent hanging

    try {
      if (!token) {
        const guestToken = getOrCreateGuestToken();
        const res = await fetch(`${API_BASE}/chat/guest/messages`, {
          method: 'POST',
          headers: storeHeaders({
            'Content-Type': 'application/json',
            'x-guest-token': guestToken,
          }),
          body: JSON.stringify({
            content: trimmed,
            lang: language,
            ...(activeChatSessionId ? { sessionId: activeChatSessionId } : {}),
          }),
          signal: abortController.signal,
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const errMsg =
            errData.error?.message || 'The AI assistant is momentarily syncing. Please try again.';
          setMessages((prev) => [
            ...prev,
            {
              id: `agent-err-${Date.now()}`,
              sender: 'agent',
              content: errMsg,
              timestamp: formatLocaleTime(new Date()),
              createdAt: Date.now(),
              isError: true,
              retryText: trimmed,
            },
          ]);
        } else {
          const json = await res.json();
          if (json?.data?.sessionId) {
            setActiveChatSessionId(json.data.sessionId);
          }
          const agentMessage: ServerChatMessage | undefined = json?.data?.agentMessage;
          if (agentMessage) {
            setMessages((prev) => [
              ...prev,
              {
                id: agentMessage._id || `agent-${Date.now()}`,
                sender: 'agent',
                content: agentMessage.content,
                timestamp: formatLocaleTime(new Date()),
                createdAt: agentMessage.createdAt || Date.now(),
                source: agentMessage.source,
                modelUsed: agentMessage.modelUsed,
                toolCalls: agentMessage.toolCalls,
                cardType: agentMessage.cardType,
                cardData: agentMessage.cardData,
                rehydrateSpec: agentMessage.rehydrateSpec,
              },
            ]);
            if (agentMessage.cardType === 'cart' || agentMessage.cardType === 'items') {
              const cartRes = await fetch(`${API_BASE}/cart/guest`, {
                headers: storeHeaders({ 'x-guest-token': guestToken }),
              });
              if (cartRes.ok) {
                const cData = await cartRes.json();
                lastConfirmedCartRef.current = cData.data;
                setCart(cData.data);
              }
            }
          }
        }
        return;
      }

      let sessionId = sessionIdOverride || activeChatSessionId;
      if (!sessionId) {
        const createRes = await storeAuthFetch(`${API_BASE}/chat/sessions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: trimmed.slice(0, 30) }),
          signal: abortController.signal,
        });
        if (createRes.ok) {
          const sData = await createRes.json();
          sessionId = sData.data._id;
          setActiveChatSessionId(sessionId);
          if (sessionId) {
            localStorage.setItem('cartpilot_active_session_id', sessionId);
            setChatSessions((prev) =>
              prev.some((s) => s._id === sessionId) ? prev : [sData.data, ...prev]
            );
          }
        }
      }

      if (sessionId) {
        const res = await storeAuthFetch(`${API_BASE}/chat/sessions/${sessionId}/messages/stream`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream, application/json',
          },
          body: JSON.stringify({ content: trimmed, lang: language }),
          signal: abortController.signal,
        });

        const appendAgentMessage = async (agentMessage: ServerChatMessage) => {
          setMessages((prev) => [
            ...prev,
            {
              id: agentMessage._id || `agent-${Date.now()}`,
              sender: 'agent',
              content: agentMessage.content,
              timestamp: formatLocaleTime(new Date()),
              createdAt: agentMessage.createdAt || Date.now(),
              source: agentMessage.source,
              modelUsed: agentMessage.modelUsed,
              toolCalls: agentMessage.toolCalls,
              cardType: agentMessage.cardType,
              cardData: agentMessage.cardData,
              rehydrateSpec: agentMessage.rehydrateSpec,
            },
          ]);

          if (agentMessage.cardType === 'cart' || agentMessage.cardType === 'items') {
            const cartRes = await storeAuthFetch(`${API_BASE}/cart`);
            if (cartRes.ok) {
              const cData = await cartRes.json();
              lastConfirmedCartRef.current = cData.data;
              setCart(cData.data);
              await evaluatePolicy();
            }
          }
        };

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const errMsg =
            errData.error?.message || 'The AI assistant is momentarily syncing. Please try again.';
          setMessages((prev) => [
            ...prev,
            {
              id: `agent-err-${Date.now()}`,
              sender: 'agent',
              content: errMsg,
              timestamp: formatLocaleTime(new Date()),
              createdAt: Date.now(),
              isError: true,
              retryText: trimmed,
            },
          ]);
          showBanner('error', errMsg);
        } else if (res.headers.get('content-type')?.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let doneHandled = false;

          for (let readRes = await reader.read(); !readRes.done; readRes = await reader.read()) {
            buffer += decoder.decode(readRes.value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() || '';

            for (const block of blocks) {
              const eventLine = block.split('\n').find((l) => l.startsWith('event: '));
              const dataLine = block.split('\n').find((l) => l.startsWith('data: '));
              const eventName = eventLine ? eventLine.slice(7).trim() : '';
              if (!dataLine) continue;
              const payload = JSON.parse(dataLine.slice(6));
              if (eventName === 'progress' && payload?.label) {
                setAiProgressLabel(String(payload.label));
              } else if (eventName === 'done' && payload?.data?.agentMessage) {
                doneHandled = true;
                await appendAgentMessage(payload.data.agentMessage);
              } else if (eventName === 'error') {
                doneHandled = true;
                const errMsg = payload?.error?.message || 'Unable to process request';
                setMessages((prev) => [
                  ...prev,
                  {
                    id: `agent-err-${Date.now()}`,
                    sender: 'agent',
                    content: errMsg,
                    timestamp: formatLocaleTime(new Date()),
                    createdAt: Date.now(),
                    isError: true,
                    retryText: trimmed,
                  },
                ]);
              }
            }
          }

          if (!doneHandled) {
            await loadSessionMessages(sessionId);
          }
        } else {
          const data = await res.json();
          if (data?.data?.agentMessage) {
            await appendAgentMessage(data.data.agentMessage);
          }
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        setMessages((prev) => [
          ...prev,
          {
            id: `agent-aborted-${Date.now()}`,
            sender: 'agent',
            content: 'Response generation stopped.',
            timestamp: formatLocaleTime(new Date()),
            createdAt: Date.now(),
            isError: true,
            retryText: trimmed,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `agent-err-${Date.now()}`,
            sender: 'agent',
            content: 'Network connection interrupted. Please try asking again in a moment!',
            timestamp: formatLocaleTime(new Date()),
            createdAt: Date.now(),
            isError: true,
            retryText: trimmed,
          },
        ]);
        showBanner('error', 'Network error connecting to AI agent');
      }
    } finally {
      clearTimeout(timeoutId);
      chatAbortControllerRef.current = null;
      setAiProgressLabel('');
      setIsLoading(false);
    }
  };

  // Spending Mandates
  const handleSelectPreset = async (presetKey: string) => {
    if (!token) {
      setIsPhoneLoginOpen(true);
      return;
    }
    try {
      const res = await authFetch(`${API_BASE}/mandates/preset/${presetKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        setMandate(data.data.mandate);
        await evaluatePolicy();
        showBanner('success', `Activated "${data.data.preset.name}" spending mandate preset`);
      }
    } catch {
      showBanner('error', 'Network error activating preset');
    }
  };

  const handleUpdateCustomLimits = async (
    autoApprovePaise: number,
    perOrderPaise: number,
    dailyPaise: number
  ) => {
    if (!token) {
      setIsPhoneLoginOpen(true);
      return;
    }
    try {
      const res = await authFetch(`${API_BASE}/mandates/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          autoApproveUpToPaise: autoApprovePaise,
          perOrderCapPaise: perOrderPaise,
          dailyBudgetPaise: dailyPaise,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setMandate(data.data);
        await evaluatePolicy();
        showBanner('success', 'Custom spending mandate updated');
      }
    } catch {
      showBanner('error', 'Network error saving limits');
    }
  };

  const handleOrderSuccess = (orderPayload: any) => {
    const rawOrder: OrderData = orderPayload?.order || orderPayload;
    if (!rawOrder) return;

    setOrders((prev) => [rawOrder, ...prev.filter((o) => o?._id !== rawOrder._id)]);
    setAppliedCoupon(null);
    setTrackedOrder(rawOrder);
    setIsLiveTrackingOpen(true);
    const orderNum =
      rawOrder.orderNumber ||
      (rawOrder._id ? String(rawOrder._id).slice(-6).toUpperCase() : 'CONFIRMED');
    showBanner('success', `Order #${orderNum} placed successfully!`);
    // Refresh cart
    if (token) {
      authFetch(`${API_BASE}/cart`)
        .then((r) => r.json())
        .then((d) => setCart(d.data))
        .catch(() => {});
    }
  };

  const handleReorder = async (pastOrder: OrderData) => {
    if (!token || !pastOrder.items || pastOrder.items.length === 0) return;
    const toAdd = pastOrder.items.map((i) => ({
      productId: i.productId,
      quantity: i.quantity,
    }));
    await handleAddProposedItems(toAdd);
    setIsOrdersSheetOpen(false);
    setActiveMobileTab('cart');
    showBanner('success', `Added ${toAdd.length} items from #${pastOrder.orderNumber} to cart`);
  };

  const handleToggleFavorite = async (productId: string) => {
    const previousFavorites = favorites;
    const isAdding = !previousFavorites.includes(productId);
    const optimisticNext = isAdding
      ? [...previousFavorites, productId]
      : previousFavorites.filter((id) => id !== productId);

    setFavorites(optimisticNext);
    try {
      localStorage.setItem(userFavoritesKey, JSON.stringify(optimisticNext));
    } catch {}
    showBanner('success', isAdding ? 'Saved to Wishlist' : 'Removed from Wishlist');

    if (token) {
      try {
        const res = await authFetch(`${API_BASE}/users/wishlist/toggle`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId }),
        });
        if (!res.ok) {
          throw new Error(`Wishlist update failed (${res.status})`);
        }
        const json = await res.json();
        if (Array.isArray(json?.data?.wishlistProductIds)) {
          setFavorites(json.data.wishlistProductIds);
          try {
            localStorage.setItem(userFavoritesKey, JSON.stringify(json.data.wishlistProductIds));
          } catch {}
        }
      } catch {
        setFavorites(previousFavorites);
        try {
          localStorage.setItem(userFavoritesKey, JSON.stringify(previousFavorites));
        } catch {}
        showBanner('error', 'Could not update wishlist. Please try again.');
      }
    }
  };

  const handleCancelOrder = async (orderId: string, reason?: string) => {
    if (!token) return;
    try {
      const res = await authFetch(`${API_BASE}/orders/${orderId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showBanner('error', json?.error?.message || 'Unable to cancel this order');
        return;
      }
      const updatedOrder: OrderData = json.data;
      setOrders((prev) => prev.map((o) => (o._id === orderId ? updatedOrder : o)));
      setTrackedOrder((prev) => (prev && prev._id === orderId ? updatedOrder : prev));

      const refundMsg =
        updatedOrder.refundStatus === 'PROCESSED' && (updatedOrder.refundedAmountPaise || 0) > 0
          ? ` Refund of ₹${((updatedOrder.refundedAmountPaise || 0) / 100).toFixed(2)} processed.`
          : '';
      showBanner('success', `Order #${updatedOrder.orderNumber} cancelled.${refundMsg}`);

      // Refresh wallet balance after refund
      authFetch(`${API_BASE}/wallet`)
        .then((r) => r.json())
        .then((wData) => {
          const bal =
            wData.data?.wallet?.balancePaise !== undefined
              ? wData.data.wallet.balancePaise / 100
              : wData.data?.balanceRupees;
          if (bal !== undefined) {
            setWalletBalance(bal);
            if (userWalletKey) {
              try {
                localStorage.setItem(userWalletKey, bal.toString());
              } catch {}
            }
          }
        })
        .catch(() => {});
    } catch {
      showBanner('error', 'Network error cancelling order');
    }
  };

  const handleSubmitOrderReview = async (orderId: string, rating: number, comment?: string) => {
    if (!token) return;
    try {
      const res = await authFetch(`${API_BASE}/orders/${orderId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, comment }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showBanner('error', json?.error?.message || 'Could not submit rating');
        return;
      }
      const updatedOrder: OrderData = json.data;
      setOrders((prev) => prev.map((o) => (o._id === orderId ? updatedOrder : o)));
      setTrackedOrder((prev) => (prev && prev._id === orderId ? updatedOrder : prev));
      showBanner('success', 'Thank you for rating your delivery!');
      authFetch(`${API_BASE}/catalog?limit=100`)
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.data)) setProducts(d.data);
        })
        .catch(() => {});
    } catch {
      showBanner('error', 'Network error saving rating');
    }
  };

  const refreshActiveCart = useCallback(async () => {
    try {
      const res = token
        ? await storeAuthFetch(`${API_BASE}/cart`)
        : await fetch(`${API_BASE}/cart/guest`, {
            headers: storeHeaders({ 'x-guest-token': getOrCreateGuestToken() }),
          });
      if (res.ok) {
        const json = await res.json();
        lastConfirmedCartRef.current = json.data;
        setCart(json.data);
        if (token) await evaluatePolicy();
      }
    } catch {}
  }, [token, storeAuthFetch, storeHeaders, evaluatePolicy]);

  // Whenever resolved Dark Store changes (e.g. location/address switch), resync catalog, cart & chat stock live
  const prevStoreIdRef = useRef<string>('');
  useEffect(() => {
    if (!activeStoreId) return;
    if (prevStoreIdRef.current !== activeStoreId) {
      prevStoreIdRef.current = activeStoreId;
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      void refreshActiveCart();
      if (token && activeChatSessionIdRef.current && !chatAbortControllerRef.current) {
        void loadSessionMessages(activeChatSessionIdRef.current);
      }
    }
  }, [activeStoreId, token, queryClient, refreshActiveCart, loadSessionMessages]);

  const handleRemoveUnavailableFromCheckout = useCallback(
    async (productIds: string[]) => {
      if (productIds.length === 0) return;
      for (const pid of productIds) {
        handleRemoveItem(pid);
        try {
          const url = token
            ? `${API_BASE}/cart/items/${pid}`
            : `${API_BASE}/cart/guest/items/${pid}`;
          const res = token
            ? await storeAuthFetch(url, { method: 'DELETE' })
            : await fetch(url, {
                method: 'DELETE',
                headers: storeHeaders({ 'x-guest-token': getOrCreateGuestToken() }),
              });
          if (res.ok) {
            const d = await res.json();
            lastConfirmedCartRef.current = d.data;
            setCart(d.data);
          }
        } catch {}
      }
      if (token) await evaluatePolicy();
    },
    [token, handleRemoveItem, storeAuthFetch, storeHeaders, evaluatePolicy]
  );

  useEffect(() => {
    const onTrack = (evt: Event) => {
      const detail = (evt as CustomEvent).detail;
      if (!detail) return;
      const targetOrder = orders.find((o) => o._id === detail.orderId) || detail.order;
      if (targetOrder) {
        setTrackedOrder(targetOrder);
        setIsLiveTrackingOpen(true);
      }
    };
    window.addEventListener('cartpilot:track-order', onTrack);
    return () => window.removeEventListener('cartpilot:track-order', onTrack);
  }, [orders]);

  const handleAddWalletFunds = (amount: number) => {
    setWalletBalance((prev) => {
      const next = prev + amount;
      if (userWalletKey) {
        try {
          localStorage.setItem(userWalletKey, next.toString());
        } catch {}
      }
      showBanner('success', `Added ₹${amount.toFixed(0)} to SMARTCART Wallet`);
      return next;
    });
  };

  const handleDeductWalletFunds = (amount: number) => {
    setWalletBalance((prev) => {
      const next = Math.max(0, prev - amount);
      if (userWalletKey) {
        try {
          localStorage.setItem(userWalletKey, next.toString());
        } catch {}
      }
      return next;
    });
  };

  // ── Smart In-App Back Navigation & History Trap ──────────────────────────────
  // Prevents the browser's back gesture/button from leaking into Google OAuth or Login.
  // 1. Closes any open modal/sheet first.
  // 2. Returns to the 'home' tab if on a sub-tab (browse, chat, cart, account).
  // 3. Anchors on 'home' so user stays safely inside SMARTCART until explicit logout.
  const backNavigationStateRef = useRef({
    hasOpenModal: false,
    closeAllModals: () => {},
    activeTab: 'home' as TabKey,
    goToHome: () => {},
  });

  // Keep state ref updated on each render without tearing down or polluting browser history
  backNavigationStateRef.current = {
    hasOpenModal: Boolean(
      isProductSheetOpen ||
      isCheckoutModalOpen ||
      isLiveTrackingOpen ||
      isGlobalSearchOpen ||
      isAddressModalOpen ||
      isWishlistOpen ||
      isWalletOpen ||
      isCouponsOpen ||
      isNotificationsOpen ||
      isOrdersSheetOpen ||
      isRulesSheetOpen ||
      isProfileModalOpen ||
      isConversationDrawerOpen
    ),
    closeAllModals: () => {
      setIsProductSheetOpen(false);
      setIsCheckoutModalOpen(false);
      setIsLiveTrackingOpen(false);
      setIsGlobalSearchOpen(false);
      closeAddressModal();
      setIsWishlistOpen(false);
      setIsWalletOpen(false);
      setIsCouponsOpen(false);
      setIsNotificationsOpen(false);
      setIsOrdersSheetOpen(false);
      setIsRulesSheetOpen(false);
      setIsProfileModalOpen(false);
      setIsConversationDrawerOpen(false);
    },
    activeTab: activeMobileTab,
    goToHome: () => setActiveMobileTab('home'),
  };

  useEffect(() => {
    // Anchor the root shopper history state
    window.history.replaceState({ cartpilotApp: true, tab: 'home' }, '', window.location.pathname);

    // Push the active guard entry ahead of the history stack
    window.history.pushState({ cartpilotApp: true, guard: true }, '', window.location.pathname);

    const handlePopState = () => {
      // 1. CRITICAL: Immediately re-arm the forward history guard on the current pathname.
      // This prevents ANY backward escape to external domains (accounts.google.com) or /login.
      window.history.pushState({ cartpilotApp: true, guard: true }, '', window.location.pathname);

      const navState = backNavigationStateRef.current;

      // 2. If any modal is open, close the modal first
      if (navState.hasOpenModal) {
        navState.closeAllModals();
        return;
      }

      // 3. If on sub-tab, navigate smoothly back to 'home'
      if (navState.activeTab !== 'home') {
        navState.goToHome();
        return;
      }

      // 4. Already on 'home' with no open overlays: user is safely anchored on Home
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectTab = useCallback((tab: TabKey, categoryId?: string) => {
    setActiveMobileTab((prev) => {
      if (prev !== tab) setPreviousTab(prev);
      return tab;
    });
    if (categoryId) {
      setSelectedBrowseCategory(categoryId);
    }
    if (tab === 'cart') {
      authFetch(`${API_BASE}/cart`)
        .then(async (res) => {
          if (res.ok) {
            const d = await res.json();
            if (pendingQuantitiesRef.current.size === 0) {
              lastConfirmedCartRef.current = d.data;
              setCart(d.data);
            }
          }
        })
        .catch(() => {});
    }
    try {
      const url = new URL(window.location.href);
      if (tab === 'chat') {
        url.searchParams.set('tab', 'assistant');
      } else {
        url.searchParams.set('tab', tab);
      }
      window.history.pushState({ tab }, '', url.toString());
    } catch {}
  }, []);

  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      const tab = e.state?.tab;
      if (tab) {
        setActiveMobileTab(tab);
      } else {
        const searchParams = new URLSearchParams(window.location.search);
        const tabParam = searchParams.get('tab');
        if (tabParam === 'assistant' || tabParam === 'chat') setActiveMobileTab('chat');
        else if (tabParam === 'browse') setActiveMobileTab('browse');
        else if (tabParam === 'cart') setActiveMobileTab('cart');
        else if (tabParam === 'orders') setActiveMobileTab('account');
        else if (tabParam === 'account') setActiveMobileTab('account');
        else if (window.location.pathname.includes('/shopper/assistant'))
          setActiveMobileTab('chat');
        else setActiveMobileTab('home');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleTriggerCookingPrompt = async (prompt: string) => {
    const trimmed = prompt.trim();
    if (!trimmed) return;

    // Immediately switch to the AI Assistant tab and set composer
    setActiveMobileTab('chat');
    setComposerText(trimmed);

    // Create a new fresh chat session for this cooking query
    try {
      if (token) {
        setIsLoading(true);
        const title = trimmed.length > 30 ? `${trimmed.slice(0, 27)}...` : trimmed;
        const createRes = await authFetch(`${API_BASE}/chat/sessions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title }),
        });

        if (createRes.ok) {
          const sData = await createRes.json();
          const newSession = sData.data;
          const newSessionId = newSession._id;

          setActiveChatSessionId(newSessionId);
          localStorage.setItem('cartpilot_active_session_id', newSessionId);
          setChatSessions((prev) => [newSession, ...prev]);
          setMessages([]);

          await handleSendMessage(trimmed, newSessionId);
          return;
        }
      }
    } catch (err) {
      console.warn('Fresh chat session init error, using fallback:', err);
    }

    // Fallback: send through existing session
    setTimeout(() => {
      handleSendMessage(trimmed);
    }, 150);
  };

  // ── Silent Live Data Sync on Tab Visibility / Focus (Zero Banners or Shifts) ──
  useEffect(() => {
    if (!token) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void queryClient.invalidateQueries({ queryKey: ['catalog'] });

        authFetch(`${API_BASE}/cart`)
          .then(async (res) => {
            if (res.ok) {
              const d = await res.json();
              if (pendingQuantitiesRef.current.size === 0) {
                lastConfirmedCartRef.current = d.data;
                setCart(d.data);
              }
            }
          })
          .catch(() => {});

        authFetch(`${API_BASE}/orders`)
          .then(async (res) => {
            if (res.ok) {
              const d = await res.json();
              const ords = d.data || [];
              setOrders(ords);
              if (ords.length > 0) {
                setTrackedOrder(ords[0]);
              }
            }
          })
          .catch(() => {});

        authFetch(`${API_BASE}/wallet`)
          .then(async (res) => {
            if (res.ok) {
              const wData = await res.json();
              const bal =
                wData.data?.wallet?.balancePaise !== undefined
                  ? wData.data.wallet.balancePaise / 100
                  : wData.data?.balanceRupees;
              if (bal !== undefined) {
                setWalletBalance(bal);
                if (userWalletKey) {
                  try {
                    localStorage.setItem(userWalletKey, bal.toString());
                  } catch {}
                }
              }
            }
          })
          .catch(() => {});

        authFetch(`${API_BASE}/chat/sessions`)
          .then(async (res) => {
            if (res.ok) {
              const sData = await res.json();
              setChatSessions(sData.data || []);
            }
          })
          .catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [token, authFetch]);

  // ── Mobile & Desktop Viewport Lock on Chat and Browse (Strictly locks window scrolling and elastic bouncing) ──
  useEffect(() => {
    if (activeMobileTab === 'chat' || activeMobileTab === 'browse') {
      const origHtmlOverflow = document.documentElement.style.overflow;
      const origHtmlHeight = document.documentElement.style.height;
      const origBodyOverflow = document.body.style.overflow;
      const origBodyHeight = document.body.style.height;
      const origBodyPosition = document.body.style.position;
      const origBodyTop = document.body.style.top;
      const origBodyLeft = document.body.style.left;
      const origBodyWidth = document.body.style.width;
      const origBodyOverscroll = document.body.style.overscrollBehaviorY;

      document.documentElement.style.overflow = 'hidden';
      document.documentElement.style.height = '100dvh';
      document.body.style.overflow = 'hidden';
      document.body.style.height = '100dvh';
      document.body.style.position = 'fixed';
      document.body.style.top = '0';
      document.body.style.left = '0';
      document.body.style.width = '100%';
      document.body.style.overscrollBehaviorY = 'none';

      window.scrollTo(0, 0);

      return () => {
        document.documentElement.style.overflow = origHtmlOverflow;
        document.documentElement.style.height = origHtmlHeight;
        document.body.style.overflow = origBodyOverflow;
        document.body.style.height = origBodyHeight;
        document.body.style.position = origBodyPosition;
        document.body.style.top = origBodyTop;
        document.body.style.left = origBodyLeft;
        document.body.style.width = origBodyWidth;
        document.body.style.overscrollBehaviorY = origBodyOverscroll;
      };
    }
  }, [activeMobileTab]);

  const cleanDisplayName = getShopperDisplayName(user?.name);
  const userInitial = cleanDisplayName ? cleanDisplayName.charAt(0).toUpperCase() : 'U';

  return (
    <div
      className={`w-full flex flex-col bg-[var(--bg)] text-[var(--ink)] selection:bg-brand selection:text-white ${
        activeMobileTab === 'chat' || activeMobileTab === 'browse'
          ? 'fixed inset-0 h-[100dvh] max-h-[100dvh] overflow-hidden'
          : activeMobileTab === 'cart'
            ? 'min-h-dvh md:h-[100dvh] md:max-h-[100dvh] md:overflow-hidden'
            : 'min-h-dvh'
      }`}
    >
      {/* ── Desktop & Tablet Top Header (>= 768px) ───────────────── */}
      <DesktopHeader
        activeTab={activeMobileTab}
        onSelectTab={handleSelectTab}
        cart={cart}
        selectedAddress={selectedAddress}
        onOpenAddressModal={openAddressModal}
        onOpenSearchModal={() => setIsGlobalSearchOpen(true)}
        onOpenWishlist={() => setIsWishlistOpen(true)}
        onOpenWallet={() => (token ? setIsWalletOpen(true) : setIsPhoneLoginOpen(true))}
        onOpenNotifications={() =>
          token ? setIsNotificationsOpen(true) : setIsPhoneLoginOpen(true)
        }
        onOpenRules={() => (token ? setIsRulesSheetOpen(true) : setIsPhoneLoginOpen(true))}
        onOpenOrders={() => (token ? setIsOrdersSheetOpen(true) : setIsPhoneLoginOpen(true))}
        onOpenProfile={() => setActiveMobileTab('account')}
        onOpenLogin={() => setIsPhoneLoginOpen(true)}
        onLogout={() => logout()}
        userInitial={userInitial}
        userName={cleanDisplayName || ''}
        avatarUrl={user?.avatarUrl}
        isAuthenticated={Boolean(token && user)}
        walletBalance={walletBalance}
        favoritesCount={favorites.length}
        unreadNotificationsCount={unreadNotificationsCount}
        primaryNotificationType={primaryNotificationType}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        sticky={activeMobileTab !== 'chat'}
      />

      {/* ── Real-time Celebration Banner when area is activated live ───────── */}
      {isCelebrationBannerVisible && (
        <div className="bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] px-4 py-2.5 text-xs font-semibold flex items-center justify-between z-50">
          <div className="flex items-center space-x-2">
            <span>Delivery is now available in {currentLocation?.label || 'your area'}!</span>
          </div>
          <button
            onClick={dismissCelebrationBanner}
            className="text-[var(--on-primary)] hover:opacity-75 font-bold text-sm ml-4 cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center"
          >
            ✕
          </button>
        </div>
      )}

      {/* ── Catalog Preview Mode Indicator Banner ──────────────────────────── */}
      {isExploringPreview && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 text-amber-500 px-4 py-2 text-xs font-semibold flex items-center justify-between z-40">
          <span>
            👁️ Preview Mode: Browsing catalog for {currentLocation?.locality || 'your area'}.
            Deliveries opening soon!
          </span>
          <button
            onClick={() => setIsExploringPreview(false)}
            className="underline text-amber-400 font-bold ml-2 cursor-pointer"
          >
            Return to Waitlist
          </button>
        </div>
      )}

      {/* ── Dynamic Serviceability Check: Show Single-Screen Waitlist on Home Tab ── */}
      {serviceability?.status === 'not_serviceable' &&
      serviceability?.enforcement === 'on' &&
      !isExploringPreview &&
      activeMobileTab === 'home' ? (
        <ComingSoonScreen onExplorePreview={() => setIsExploringPreview(true)} />
      ) : (
        <div
          className={`flex-1 flex min-w-0 w-full relative ${
            activeMobileTab === 'chat' || activeMobileTab === 'browse'
              ? 'min-h-0 overflow-hidden'
              : activeMobileTab === 'cart'
                ? 'min-h-0 md:overflow-hidden'
                : ''
          }`}
        >
          {/* Active Tab Screen */}
          <main
            className={`flex-1 flex flex-col min-w-0 w-full ${
              activeMobileTab === 'chat'
                ? 'min-h-0 overflow-hidden pb-0'
                : activeMobileTab === 'browse'
                  ? 'min-h-0 overflow-hidden pb-[calc(var(--bottom-nav-h,64px)+env(safe-area-inset-bottom,0px))] md:pb-0'
                  : activeMobileTab === 'cart'
                    ? 'min-h-0 overflow-y-auto md:overflow-hidden pb-[calc(var(--bottom-nav-h,64px)+env(safe-area-inset-bottom,0px)+20px)] md:pb-0'
                    : activeMobileTab === 'account'
                      ? 'pb-[calc(var(--bottom-nav-h,64px)+env(safe-area-inset-bottom,0px)+28px)] md:pb-10'
                      : (cart?.itemCount ?? 0) > 0
                        ? 'pb-[calc(var(--bottom-nav-h,64px)+env(safe-area-inset-bottom,0px)+88px)] md:pb-24'
                        : 'pb-[calc(var(--bottom-nav-h,64px)+env(safe-area-inset-bottom,0px)+28px)] md:pb-10'
            }`}
          >
            {activeMobileTab === 'home' && (
              <SmartCartPageTransition key="tab-home">
                <HomeScreen
                  products={products}
                  cart={cart}
                  orders={orders}
                  selectedAddress={selectedAddress}
                  onSelectTab={handleSelectTab}
                  onOpenAddressModal={openAddressModal}
                  onOpenSearchModal={() => setIsGlobalSearchOpen(true)}
                  onOpenProfile={() => setActiveMobileTab('account')}
                  onOpenWallet={() => (token ? setIsWalletOpen(true) : setIsPhoneLoginOpen(true))}
                  onOpenCoupons={() => handleOpenCoupons('view')}
                  onOpenWishlist={() => setIsWishlistOpen(true)}
                  onOpenNotifications={() =>
                    token ? setIsNotificationsOpen(true) : setIsPhoneLoginOpen(true)
                  }
                  unreadNotificationsCount={unreadNotificationsCount}
                  primaryNotificationType={primaryNotificationType}
                  onOpenRules={() =>
                    token ? setIsRulesSheetOpen(true) : setIsPhoneLoginOpen(true)
                  }
                  onApplyCoupon={handleApplyCoupon}
                  appliedCoupon={appliedCoupon}
                  onSelectProduct={(p) => {
                    setSelectedProduct(p);
                    setIsProductSheetOpen(true);
                  }}
                  onAddToCart={handleAddToCart}
                  onUpdateQuantity={handleUpdateQuantity}
                  onOpenTracking={(ord) => {
                    setTrackedOrder(ord);
                    setIsLiveTrackingOpen(true);
                  }}
                  userInitial={userInitial}
                  avatarUrl={user?.avatarUrl}
                  walletBalance={walletBalance}
                  favorites={favorites}
                  onToggleFavorite={handleToggleFavorite}
                  onTriggerAIPrompt={handleTriggerCookingPrompt}
                  isLoadingProducts={isLoadingProducts}
                  productsError={productsError}
                  onRetryProducts={handleRetryProducts}
                />
              </SmartCartPageTransition>
            )}

            {activeMobileTab === 'browse' && (
              <SmartCartPageTransition key="tab-browse" className="flex-1 min-h-0 flex flex-col">
                <BrowseScreen
                  products={products}
                  cart={cart}
                  onAddToCart={handleAddToCart}
                  onUpdateQuantity={handleUpdateQuantity}
                  onSelectProduct={(p) => {
                    setSelectedProduct(p);
                    setIsProductSheetOpen(true);
                  }}
                  initialCategory={selectedBrowseCategory}
                  favorites={favorites}
                  onToggleFavorite={handleToggleFavorite}
                  selectedAddress={selectedAddress}
                  onOpenAddresses={openAddressModal}
                  selectedDeliverySlot={selectedDeliverySlot}
                  onOpenWishlist={() => setIsWishlistOpen(true)}
                  onOpenCart={() => handleSelectTab('cart')}
                  onOpenSearchModal={() => setIsGlobalSearchOpen(true)}
                  onBack={() => handleSelectTab(previousTab || 'home')}
                  isLoadingProducts={isLoadingProducts}
                  productsError={productsError}
                  onRetryProducts={handleRetryProducts}
                />
              </SmartCartPageTransition>
            )}

            {activeMobileTab === 'chat' && (
              <SmartCartPageTransition key="tab-chat" className="flex-1 min-h-0 flex flex-col">
                <AIShopScreen
                  messages={messages}
                  isLoading={isLoading}
                  progressLabel={aiProgressLabel}
                  composerText={composerText}
                  setComposerText={setComposerText}
                  onSendMessage={handleSendMessage}
                  onStopGeneration={() => {
                    if (chatAbortControllerRef.current) {
                      chatAbortControllerRef.current.abort();
                    }
                    setIsLoading(false);
                    setAiProgressLabel('');
                  }}
                  onOpenDrawer={() => setIsConversationDrawerOpen(true)}
                  onOpenCartDrawer={() => {
                    setPreviousTab('chat');
                    handleSelectTab('cart');
                  }}
                  onNewChat={handleNewChat}
                  onClearChat={handleClearChat}
                  cart={cart}
                  onAddToCart={handleAddToCart}
                  onUpdateQuantity={handleUpdateQuantity}
                  onAddProposedItems={handleAddProposedItems}
                  onRecalculateCard={handleRecalculateCard}
                  onMarkAlreadyHave={handleMarkAlreadyHave}
                  onFeedback={handleMessageFeedback}
                  onClearCart={handleClearCart}
                  onInitiateCheckout={() => {
                    if (!token) {
                      pendingPostLoginRef.current = 'CHECKOUT';
                      setIsPhoneLoginOpen(true);
                      return;
                    }
                    evaluatePolicy().catch(() => {});
                    setIsCheckoutModalOpen(true);
                  }}
                  onProceedToAddress={() => void handleProceedToAddressInChat()}
                  onConfirmChatAddress={handleConfirmChatAddress}
                  onDetectLiveLocation={handleDetectLiveLocationForChat}
                  onOpenReviewInChat={handleOpenReviewInChat}
                  onAdjustReviewStock={handleAdjustReviewStock}
                  onConfirmChatReviewPay={handleConfirmChatReviewPay}
                  onPayChatOrder={handlePayChatOrder}
                  onCheckChatPaymentStatus={handleCheckChatPaymentStatus}
                  onCancelChatPayment={handleCancelChatPayment}
                  onOpenRules={() =>
                    token ? setIsRulesSheetOpen(true) : setIsPhoneLoginOpen(true)
                  }
                  mandateRules={mandate}
                  onSelectPreset={handleSelectPreset}
                  isAuthenticated={Boolean(token)}
                  onRequireLogin={() => {
                    pendingPostLoginRef.current = 'ADDRESS_IN_CHAT';
                    setIsPhoneLoginOpen(true);
                  }}
                  onTrackOrder={() => setIsOrdersSheetOpen(true)}
                  lampStatus={currentLamp.status}
                  lampReasonCode={currentLamp.reasonCode}
                  lampReasonText={currentLamp.reasonText}
                  isKeyboardOpen={isKeyboardOpen}
                />
              </SmartCartPageTransition>
            )}

            {activeMobileTab === 'cart' && (
              <SmartCartPageTransition key="tab-cart" className="flex-1 min-h-0 flex flex-col">
                <CartScreen
                  cart={cart}
                  products={products}
                  onAddToCart={handleAddToCart}
                  onUpdateQuantity={handleUpdateQuantity}
                  onRemoveItem={handleRemoveItem}
                  onClearCart={handleClearCart}
                  onProceedToCheckout={() => {
                    if (!token) {
                      pendingPostLoginRef.current = 'CHECKOUT';
                      setIsPhoneLoginOpen(true);
                      return;
                    }
                    setIsCheckoutModalOpen(true);
                  }}
                  onUpdateDeliveryNote={handleUpdateDeliveryNote}
                  onExploreProducts={() => setActiveMobileTab('browse')}
                  onOpenCoupons={() =>
                    handleOpenCoupons((cart?.items?.length ?? 0) > 0 ? 'apply' : 'view')
                  }
                  appliedCoupon={appliedCoupon}
                  onApplyCoupon={handleApplyCoupon}
                  onRemoveCoupon={handleRemoveCoupon}
                  selectedDeliverySlot={selectedDeliverySlot}
                  onSelectDeliverySlot={setSelectedDeliverySlot}
                  onBack={() => handleSelectTab(previousTab || 'browse')}
                  isLoading={isLoading}
                />
              </SmartCartPageTransition>
            )}

            {activeMobileTab === 'account' && (
              <SmartCartPageTransition key="tab-account">
                <AccountScreen
                  user={user}
                  orders={orders}
                  selectedAddress={selectedAddress}
                  walletBalance={walletBalance}
                  favoritesCount={favorites.length}
                  onOpenOrders={() =>
                    token ? setIsOrdersSheetOpen(true) : setIsPhoneLoginOpen(true)
                  }
                  onOpenAddresses={openAddressModal}
                  onOpenRules={() =>
                    token ? setIsRulesSheetOpen(true) : setIsPhoneLoginOpen(true)
                  }
                  onOpenProfileModal={() =>
                    token ? setIsProfileModalOpen(true) : setIsPhoneLoginOpen(true)
                  }
                  onOpenWishlist={() => setIsWishlistOpen(true)}
                  onOpenWallet={() => (token ? setIsWalletOpen(true) : setIsPhoneLoginOpen(true))}
                  onOpenNotifications={() =>
                    token ? setIsNotificationsOpen(true) : setIsPhoneLoginOpen(true)
                  }
                  unreadNotificationsCount={unreadNotificationsCount}
                  onOpenCoupons={() => handleOpenCoupons('view')}
                  onOpenLogin={() => setIsPhoneLoginOpen(true)}
                  onLogout={() => logout()}
                  isDark={isDark}
                  onToggleTheme={toggleTheme}
                  onReplayTour={handleReplayTour}
                />
              </SmartCartPageTransition>
            )}
          </main>

          {/* Desktop Persistent Context Panel (on wide screens >= 1100px when on chat) */}
          {activeMobileTab === 'chat' && (
            <div className="hidden min-[1100px]:flex flex-col h-full min-h-0 border-l border-[--line] w-[clamp(360px,28vw,440px)] flex-shrink-0 overflow-hidden">
              <ContextPanel
                cart={cart}
                mandate={mandate}
                lampStatus={currentLamp.status}
                lampReasonCode={currentLamp.reasonCode}
                lampReasonText={currentLamp.reasonText}
                isCollapsed={isContextPanelCollapsed}
                onToggleCollapse={() => setIsContextPanelCollapsed(!isContextPanelCollapsed)}
                onUpdateQuantity={handleUpdateQuantity}
                onRemoveItem={handleRemoveItem}
                onClearCart={handleClearCart}
                onInitiateCheckout={() => {
                  if (!token) {
                    pendingPostLoginRef.current = 'CHECKOUT';
                    setIsPhoneLoginOpen(true);
                    return;
                  }
                  evaluatePolicy().catch(() => {});
                  setIsCheckoutModalOpen(true);
                }}
                onUpdateDeliveryNote={handleUpdateDeliveryNote}
                onOpenRules={() => setIsRulesSheetOpen(true)}
                onOpenBrowse={() => setActiveMobileTab('browse')}
                selectedAddress={selectedAddress}
                onOpenAddressModal={openAddressModal}
                isLoading={isLoading}
              />
            </div>
          )}
        </div>
      )}

      {/* Sticky "View cart" bar above mobile bottom nav or floating on tablet/desktop */}
      {(activeMobileTab === 'home' || activeMobileTab === 'browse') &&
        (cart?.itemCount ?? 0) > 0 &&
        !isAnyModalOpen &&
        !isKeyboardOpen && (
          <div className="fixed left-0 right-0 z-30 bottom-[calc(var(--bottom-nav-h,64px)+env(safe-area-inset-bottom,0px)+8px)] md:bottom-5 pointer-events-none">
            <StickyCartBar cart={cart} onOpenCart={() => handleSelectTab('cart')} />
          </div>
        )}

      {/* ── Static Bottom 5-Destination Navigation Bar (Visible on mobile < 768px) ────── */}
      <div
        className={`block md:hidden fixed bottom-0 left-0 right-0 z-40 w-full bg-[var(--surface)] border-t border-[var(--line)] transition-all duration-200 ease-in-out ${
          isAnyModalOpen || isKeyboardOpen
            ? 'translate-y-full opacity-0 pointer-events-none invisible'
            : 'translate-y-0 opacity-100 pointer-events-auto'
        }`}
        aria-hidden={isAnyModalOpen || isKeyboardOpen}
      >
        <BottomTabBar
          activeTab={activeMobileTab}
          onSelectTab={handleSelectTab}
          cart={cart}
          hasUnreadNotifications={unreadNotificationsCount > 0}
        />
      </div>

      {/* ── Slide-Over Conversation Drawer (Screen 9) ──────────────────────── */}
      <ConversationDrawer
        isOpen={isConversationDrawerOpen}
        onClose={() => setIsConversationDrawerOpen(false)}
        sessions={chatSessions}
        activeSessionId={activeChatSessionId}
        onSelectSession={handleSwitchSession}
        onNewChat={handleNewChat}
        onRenameSession={handleRenameSession}
        onDeleteSession={handleDeleteSession}
        onOpenOrders={() => (token ? setIsOrdersSheetOpen(true) : setIsPhoneLoginOpen(true))}
        onOpenAddresses={openAddressModal}
        onOpenRules={() => (token ? setIsRulesSheetOpen(true) : setIsPhoneLoginOpen(true))}
        onOpenAccount={() => setActiveMobileTab('account')}
        activeOrdersCount={
          orders.filter(
            (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED' && o.status !== 'FAILED'
          ).length
        }
      />

      {/* ── Checkout Modal (Screen 12) ─────────────────────────────────────── */}
      <CheckoutModal
        isOpen={isCheckoutModalOpen}
        onClose={() => setIsCheckoutModalOpen(false)}
        cart={cart}
        selectedAddress={selectedAddress}
        onOpenAddressSelector={openAddressModal}
        onOrderSuccess={handleOrderSuccess}
        onRemoveUnavailableItems={handleRemoveUnavailableFromCheckout}
        onAdjustItemQuantity={handleUpdateQuantity}
        onRefreshCart={refreshActiveCart}
        token={token}
        walletBalance={walletBalance}
        onDeductWallet={handleDeductWalletFunds}
        initialDeliverySlot={selectedDeliverySlot}
        appliedCoupon={appliedCoupon}
      />

      {/* ── Wishlist & Favorites Modal ─────────────────────────────────────── */}
      <WishlistModal
        isOpen={isWishlistOpen}
        onClose={() => setIsWishlistOpen(false)}
        products={products}
        favoriteIds={favorites}
        onRemoveFavorite={handleToggleFavorite}
        onAddToCart={handleAddToCart}
        onSelectProduct={(p) => {
          setSelectedProduct(p);
          setIsProductSheetOpen(true);
        }}
      />

      {/* ── SMARTCART Wallet Modal ─────────────────────────────────────────── */}
      <WalletModal
        isOpen={isWalletOpen}
        onClose={() => setIsWalletOpen(false)}
        balance={walletBalance}
        onAddFunds={handleAddWalletFunds}
        token={token}
      />

      {/* ── Available Coupons & Offers Modal ───────────────────────────────── */}
      <CouponsModal
        isOpen={isCouponsOpen}
        onClose={() => setIsCouponsOpen(false)}
        showApply={(cart?.items?.length ?? 0) > 0}
        itemsTotalRupees={
          (cart?.items || []).reduce((sum, i) => sum + (i.pricePaise || 0) * i.quantity, 0) / 100
        }
        isFirstOrder={
          orders.filter((o) => !['CANCELLED', 'REJECTED', 'FAILED'].includes(o.status)).length === 0
        }
        onApplyCoupon={(code) => {
          void handleApplyCoupon(code);
          setActiveMobileTab('cart');
        }}
      />

      {/* ── Notifications Center Modal ─────────────────────────────────────── */}
      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        notifications={dynamicNotifications}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onDismissItem={handleDismissNotification}
        onClearAll={handleClearAllNotifications}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onOpenOrders={() => setIsOrdersSheetOpen(true)}
        onOpenWallet={() => setIsWalletOpen(true)}
      />

      {/* ── Real-Time Bottom Drawer Notification Toast ─────────────────────── */}
      <NotificationToast
        notification={activeToastNotification}
        onOpenNotifications={() => {
          setIsNotificationsOpen(true);
          setActiveToastNotification(null);
        }}
        onDismiss={() => {
          if (activeToastNotification) {
            handleDismissNotification(activeToastNotification.id);
          }
          setActiveToastNotification(null);
        }}
      />

      {/* ── Live Substitution Approval Prompt Banner ─────────────────────── */}
      {pendingSubstitutions.length > 0 && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-sm w-[calc(100%-2rem)] p-4 rounded-2xl bg-white dark:bg-zinc-900 border-2 border-amber-500/60 shadow-2xl space-y-2.5 text-xs animate-in slide-in-from-bottom duration-200">
          <div className="font-bold text-amber-700 dark:text-amber-300 flex items-center justify-between">
            <span>Substitution Request • {pendingSubstitutions[0].orderNumber}</span>
          </div>
          <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
            <strong>{pendingSubstitutions[0].originalName}</strong> is out in the bin. Replace with{' '}
            <strong>{pendingSubstitutions[0].substituteName}</strong> (×
            {pendingSubstitutions[0].substituteQty})?
            {pendingSubstitutions[0].priceDeltaPaise !== 0 && (
              <span className="ml-1 font-mono font-bold">
                ({pendingSubstitutions[0].priceDeltaPaise > 0 ? '+' : ''}₹
                {(pendingSubstitutions[0].priceDeltaPaise / 100).toFixed(2)})
              </span>
            )}
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={async () => {
                const subId = pendingSubstitutions[0]._id;
                const res = await authFetch(`${API_BASE}/oms/substitutions/${subId}/respond`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ decision: 'APPROVE' }),
                });
                if (res.ok) {
                  setPendingSubstitutions((p) => p.filter((s) => s._id !== subId));
                }
              }}
              className="flex-1 py-2 rounded-[var(--r-control)] bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--on-primary)] font-bold cursor-pointer"
            >
              Approve Substitute
            </button>
            <button
              onClick={async () => {
                const subId = pendingSubstitutions[0]._id;
                const res = await authFetch(`${API_BASE}/oms/substitutions/${subId}/respond`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ decision: 'REJECT' }),
                });
                if (res.ok) {
                  setPendingSubstitutions((p) => p.filter((s) => s._id !== subId));
                }
              }}
              className="flex-1 py-2 rounded-[var(--r-control)] bg-[var(--error-soft)] text-[var(--error)] font-bold cursor-pointer"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {/* ── Live Tracking Modal (Screen 13) ─────────────────────────────────── */}
      <LiveTrackingModal
        isOpen={isLiveTrackingOpen}
        onClose={() => setIsLiveTrackingOpen(false)}
        order={trackedOrder}
        onCancelOrder={handleCancelOrder}
        onSubmitReview={handleSubmitOrderReview}
        onRefresh={() => {
          if (!token) return;
          authFetch(`${API_BASE}/orders`)
            .then((r) => r.json())
            .then((d) => {
              const ords = d.data || [];
              setOrders(ords);
              if (trackedOrder) {
                const refreshed = ords.find((o: OrderData) => o._id === trackedOrder._id);
                if (refreshed) setTrackedOrder(refreshed);
              }
            })
            .catch(() => {});
        }}
      />

      {/* ── Global Search Modal (Screen 14) ─────────────────────────────────── */}
      <GlobalSearchModal
        isOpen={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
        products={products}
        orders={orders}
        cart={cart}
        chatSessions={chatSessions}
        onSelectProduct={(p) => {
          setSelectedProduct(p);
          setIsProductSheetOpen(true);
        }}
        onAddToCart={handleAddToCart}
        onUpdateQuantity={handleUpdateQuantity}
        onSelectOrder={(ord) => {
          setTrackedOrder(ord);
          setIsLiveTrackingOpen(true);
        }}
        onSelectChat={(id) => {
          handleSwitchSession(id);
          setActiveMobileTab('chat');
        }}
        userId={user?.id}
      />

      {/* ── Product Details Sheet (Screen 4) ───────────────────────────────── */}
      <ProductSheet
        product={selectedProduct}
        allProducts={products}
        isOpen={isProductSheetOpen}
        onClose={() => setIsProductSheetOpen(false)}
        cartItems={cart?.items}
        isWishlisted={Boolean(selectedProduct && favorites.includes(selectedProduct._id))}
        favoriteIds={favorites}
        onToggleFavorite={handleToggleFavorite}
        onSelectProduct={(p) => setSelectedProduct(p)}
        onAddToCart={handleAddToCart}
        onUpdateQuantity={handleUpdateQuantity}
        onViewInChat={(p) => {
          setIsProductSheetOpen(false);
          handleTriggerCookingPrompt(
            `Tell me recipe ideas, nutrition facts, and chef recommendations for ${p.name}`
          );
        }}
      />

      {/* ── Location Selector & Address Management Modal (Screens 7 & 11) ──── */}
      <AddressModal
        isOpen={isAddressModalOpen}
        onClose={closeAddressModal}
        token={token}
        selectedAddressId={selectedAddress?._id}
        onSelectAddress={(addr) => {
          selectAddress(addr);
          if (addr.isServiceable === false) {
            setIsUnserviceableModalOpen(true);
          }
        }}
      />

      {/* ── Unserviceable Location Notice Modal (Reference Screen 5) ────────── */}
      <UnserviceableModal
        isOpen={isUnserviceableModalOpen}
        onClose={() => setIsUnserviceableModalOpen(false)}
        locality={selectedAddress?.areaLocality || selectedAddress?.city}
      />

      {/* ── Orders & Delivery Tracking Sheet (Screen 8) ─────────────────────── */}
      <OrdersSheet
        isOpen={isOrdersSheetOpen}
        onClose={() => setIsOrdersSheetOpen(false)}
        orders={orders}
        onReorder={handleReorder}
        onTrackOrder={(ord) => {
          setTrackedOrder(ord);
          setIsLiveTrackingOpen(true);
        }}
        onCancelOrder={handleCancelOrder}
        onRateOrder={handleSubmitOrderReview}
        isSlideOver={typeof window !== 'undefined' && window.innerWidth >= 641}
      />

      {/* ── Spending Rules Modal (Spending Mandate) ────────────────────────── */}
      <RulesSheet
        isOpen={isRulesSheetOpen}
        onClose={() => setIsRulesSheetOpen(false)}
        mandate={mandate}
        cart={cart}
        onSelectPreset={handleSelectPreset}
        onUpdateCustomLimits={handleUpdateCustomLimits}
        isSlideOver={typeof window !== 'undefined' && window.innerWidth >= 641}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />

      {/* ── Customer Account & Profile Modal ──────────────────────────────── */}
      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        token={token}
        onOpenAddresses={openAddressModal}
        onOpenOrders={() => setIsOrdersSheetOpen(true)}
        onOpenRules={() => setIsRulesSheetOpen(true)}
        onLogout={() => logout()}
      />

      {/* ── Premium First-Run Flow: Welcome Sheet -> Guided Tour ── */}
      <WelcomeSheet
        isOpen={isWelcomeSheetOpen}
        onComplete={handleWelcomeComplete}
        userId={user?.id}
      />

      <GuidedTour isOpen={isTourOpen} onComplete={handleTourComplete} userId={user?.id} />

      {/* ── Phone Login Modal ──────────────────────────────────────────────── */}
      <PhoneLoginModal
        isOpen={isPhoneLoginOpen}
        onClose={() => setIsPhoneLoginOpen(false)}
        onSuccess={() => {
          hasUserMessagedRef.current = false;
        }}
      />

      {/* ── Bottom Floating Dynamic Island (Unified Action Toasts & Proportional Cart Pill) ── */}
      <DynamicIsland
        notification={feedbackBanner}
        onDismissNotification={() => setFeedbackBanner(null)}
        cart={cart}
        activeTab={activeMobileTab}
        isAnyModalOpen={isAnyModalOpen || isTourOpen}
        onOpenCart={() => handleSelectTab('cart')}
        isDark={isDark}
      />
    </div>
  );
};
