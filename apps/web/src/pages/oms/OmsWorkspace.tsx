import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  Bell,
  Boxes,
  CheckCircle2,
  ClipboardList,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Sun,
  Truck,
  User,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { API_BASE, connectRealtimeSocket, safeCloseSocket } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { SmartCartIcon, SmartCartLogo } from '../../components/BrandMark';
import { InvoiceModal } from '../../components/shopper/InvoiceModal';
import {
  OmsOrder,
  OmsPrintJob,
  OmsSectionId,
  OmsStoreOption,
  OmsSummary,
  formatIstTimestamp,
  playNotificationBeep,
} from './oms.types';
import { OmsLockScreen, OmsPrintDocument } from './oms.ui';
import { OmsOrdersSection } from './OmsOrdersSection';
import { OmsOrderDrawer } from './OmsOrderDrawer';
import {
  OmsDispatchView,
  OmsPackingView,
  OmsPickingView,
  OmsTodayView,
} from './OmsFulfilmentSections';
import {
  OmsExceptionsView,
  OmsHistoryView,
  OmsInventoryView,
  OmsReportsView,
  OmsSettingsView,
} from './OmsOpsSections';
import { OmsManualOrderModal } from './OmsManualOrderModal';

const VALID_SECTIONS: OmsSectionId[] = [
  'today',
  'orders',
  'picking',
  'packing',
  'dispatch',
  'inventory',
  'exceptions',
  'history',
  'reports',
  'settings',
];

function resolveSectionFromPath(
  pathname: string
): OmsSectionId | 'REDIRECT_ORDERS' | 'REDIRECT_PACKING' {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/oms' || clean === '/orders-hub') return 'REDIRECT_ORDERS';
  if (clean.endsWith('/fulfilment')) return 'REDIRECT_PACKING';
  const seg = clean.split('/').pop() as OmsSectionId;
  if (VALID_SECTIONS.includes(seg)) return seg;
  return 'REDIRECT_ORDERS';
}

export const OmsWorkspace: React.FC = () => {
  const { user, token, authFetch, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const routeResolution = resolveSectionFromPath(location.pathname);
  const activeSection: OmsSectionId =
    routeResolution === 'REDIRECT_ORDERS'
      ? 'orders'
      : routeResolution === 'REDIRECT_PACKING'
        ? 'packing'
        : routeResolution;

  useEffect(() => {
    if (routeResolution === 'REDIRECT_ORDERS') {
      navigate('/oms/orders', { replace: true });
    } else if (routeResolution === 'REDIRECT_PACKING') {
      navigate('/oms/packing', { replace: true });
    }
  }, [routeResolution, navigate]);

  // Shell & preferences state
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('oms_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cartpilot_theme');
      if (saved) return saved === 'dark';
    } catch {}
    return document.documentElement.classList.contains('dark');
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('oms_sound_enabled') !== '0';
    } catch {
      return true;
    }
  });
  const [soundVolume, setSoundVolume] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('oms_sound_volume') || 65);
    } catch {
      return 65;
    }
  });
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('oms_autolock_mins') || 0);
    } catch {
      return 0;
    }
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('oms_locked') === '1';
    } catch {
      return false;
    }
  });

  // Live store, orders, summary & WS state
  const [stores, setStores] = useState<OmsStoreOption[]>([]);
  const [storeId, setStoreId] = useState<string>(() => {
    try {
      return localStorage.getItem('oms_selected_store') || 'ALL';
    } catch {
      return 'ALL';
    }
  });
  const [summary, setSummary] = useState<OmsSummary | null>(null);
  const [orders, setOrders] = useState<OmsOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(new Date().toISOString());
  const [wsState, setWsState] = useState<'LIVE' | 'RECONNECTING' | 'OFFLINE'>('RECONNECTING');
  const [pendingNewCount, setPendingNewCount] = useState(0);

  // Filters for /oms/orders
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [slotFilter, setSlotFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [lateOnly, setLateOnly] = useState(false);
  const [sortMode, setSortMode] = useState<'sla' | 'newest'>('sla');

  // Interactive UI overlays
  const [selectedOrder, setSelectedOrder] = useState<OmsOrder | null>(null);
  const [showManualModal, setShowManualModal] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<OmsOrder | null>(null);
  const [printJob, setPrintJob] = useState<OmsPrintJob | null>(null);
  const [notifications, setNotifications] = useState<
    Array<{ id: string; text: string; time: string }>
  >([]);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const activeSectionRef = useRef(activeSection);
  activeSectionRef.current = activeSection;
  const selectedOrderRef = useRef(selectedOrder);
  selectedOrderRef.current = selectedOrder;
  const lastWsEventTsRef = useRef<number>(0);

  const showToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist theme & preferences (unified cartpilot_theme key)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('cartpilot_theme', darkMode ? 'dark' : 'light');
    } catch {}
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem('oms_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
    } catch {}
  }, [sidebarCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem('oms_sound_enabled', soundEnabled ? '1' : '0');
      localStorage.setItem('oms_sound_volume', String(soundVolume));
      localStorage.setItem('oms_autolock_mins', String(autoLockMinutes));
      localStorage.setItem('oms_selected_store', storeId);
    } catch {}
  }, [soundEnabled, soundVolume, autoLockMinutes, storeId]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Load dark stores for switcher
  const loadStores = useCallback(async () => {
    if (!token) return;
    try {
      const res = await authFetch(`${API_BASE}/inventory/dark-stores`);
      if (res.ok) {
        const d = await res.json();
        setStores(d.data || []);
      }
    } catch {}
  }, [token, authFetch]);

  const loadSummaryAndOrders = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setLoadingOrders(true);
      try {
        const sumQs = storeId !== 'ALL' ? `?storeId=${encodeURIComponent(storeId)}` : '';
        const ordParams = new URLSearchParams({
          tab: 'active',
          limit: '100',
          sort: sortMode,
        });
        if (storeId !== 'ALL') ordParams.set('storeId', storeId);
        if (statusFilter !== 'ALL') ordParams.set('status', statusFilter);
        if (slotFilter !== 'ALL') ordParams.set('slot', slotFilter);
        if (paymentFilter !== 'ALL') ordParams.set('paymentMethod', paymentFilter);
        if (lateOnly) ordParams.set('lateOnly', 'true');
        if (debouncedSearch) ordParams.set('q', debouncedSearch);

        const [sumRes, ordRes] = await Promise.all([
          authFetch(`${API_BASE}/oms/summary${sumQs}`),
          authFetch(`${API_BASE}/oms/orders?${ordParams.toString()}`),
        ]);

        if (sumRes.ok) {
          const s = await sumRes.json();
          setSummary(s.data);
        }
        if (ordRes.ok) {
          const o = await ordRes.json();
          const list: OmsOrder[] = o.data || [];
          setOrders(list);
          setPendingNewCount(0);
          setLastSyncedAt(new Date().toISOString());
          setSelectedOrder((prev) => {
            if (!prev) return null;
            return list.find((item) => item._id === prev._id) || prev;
          });
        }
      } catch {
        if (!silent) showToast('error', 'Failed to sync active order queue');
      } finally {
        if (!silent) setLoadingOrders(false);
      }
    },
    [
      token,
      storeId,
      statusFilter,
      slotFilter,
      paymentFilter,
      lateOnly,
      debouncedSearch,
      sortMode,
      authFetch,
      showToast,
    ]
  );

  useEffect(() => {
    loadStores();
  }, [loadStores]);

  useEffect(() => {
    loadSummaryAndOrders();
  }, [loadSummaryAndOrders]);

  // Real-time WebSocket connection
  useEffect(() => {
    if (!token) return;
    let ws: WebSocket | null = null;
    let closedByEffect = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByEffect) return;
      setWsState('RECONNECTING');
      try {
        ws = connectRealtimeSocket(token, lastWsEventTsRef.current);
        ws.onopen = () => {
          attempt = 0;
          setWsState('LIVE');
        };
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (typeof msg.timestamp === 'number') {
              lastWsEventTsRef.current = Math.max(lastWsEventTsRef.current, msg.timestamp);
            }
            if (msg.event === 'order:created' || msg.event === 'order:updated') {
              const evtData = msg.data || msg.payload || {};
              const num = evtData.orderNumber || 'Order';
              setNotifications((prev) => [
                {
                  id: `${Date.now()}_${Math.random()}`,
                  text: `${num} ${msg.event === 'order:created' ? 'placed' : `updated (${evtData.status || 'live'})`}`,
                  time: formatIstTimestamp(new Date().toISOString()),
                },
                ...prev.slice(0, 14),
              ]);
              if (msg.event === 'order:created' && soundEnabled) {
                playNotificationBeep(soundVolume);
              }
              if (activeSectionRef.current === 'orders' && selectedOrderRef.current) {
                setPendingNewCount((c) => c + 1);
              } else {
                loadSummaryAndOrders(true);
              }
            } else if (msg.event === 'stock:changed') {
              setLastSyncedAt(new Date().toISOString());
            }
          } catch {}
        };
        ws.onerror = () => {
          setWsState('OFFLINE');
        };
        ws.onclose = () => {
          if (closedByEffect) return;
          setWsState('OFFLINE');
          attempt += 1;
          const delay = Math.min(15000, 1500 * attempt);
          retryTimer = setTimeout(connect, delay);
        };
      } catch {
        setWsState('OFFLINE');
      }
    };

    const connectTimer = setTimeout(connect, 30);
    return () => {
      closedByEffect = true;
      clearTimeout(connectTimer);
      if (retryTimer) clearTimeout(retryTimer);
      safeCloseSocket(ws);
    };
  }, [token, soundEnabled, soundVolume, loadSummaryAndOrders]);

  // Global keyboard shortcuts (/, Ctrl+K, N, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isLocked) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (showManualModal) setShowManualModal(false);
        else if (selectedOrder) setSelectedOrder(null);
        else if (showNotifMenu) setShowNotifMenu(false);
        else if (showProfileMenu) setShowProfileMenu(false);
        return;
      }
      if (inInput) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setShowManualModal(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLocked, showManualModal, selectedOrder, showNotifMenu, showProfileMenu]);

  // Idle auto-lock timer
  useEffect(() => {
    if (autoLockMinutes <= 0 || isLocked) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          sessionStorage.setItem('oms_locked', '1');
        } catch {}
        setIsLocked(true);
      }, autoLockMinutes * 60000);
    };
    reset();
    const events = ['mousemove', 'keydown', 'click'];
    events.forEach((ev) => window.addEventListener(ev, reset));
    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [autoLockMinutes, isLocked]);

  const triggerLock = () => {
    try {
      sessionStorage.setItem('oms_locked', '1');
    } catch {}
    setShowProfileMenu(false);
    setIsLocked(true);
  };

  const verifyLockPassword = async (password: string) => {
    try {
      const res = await authFetch(`${API_BASE}/oms/verify-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const d = await res.json().catch(() => null);
      if (res.ok && d?.success) {
        return { ok: true };
      }
      return { ok: false, error: d?.error?.message || 'Incorrect password' };
    } catch {
      return { ok: false, error: 'Network error verifying credentials' };
    }
  };

  const handlePrintJob = useCallback((job: OmsPrintJob) => {
    setPrintJob(job);
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
      }, 60);
    });
  }, []);

  const navigateTo = (section: OmsSectionId) => {
    setMobileNavOpen(false);
    navigate(`/oms/${section}`);
  };

  const navGroups: Array<{
    label: string;
    items: Array<{
      id: OmsSectionId;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
      dangerBadge?: boolean;
    }>;
  }> = [
    {
      label: 'Live Operations',
      items: [
        {
          id: 'today' as OmsSectionId,
          label: 'Today',
          icon: LayoutDashboard,
          badge: summary?.todayOrders,
        },
        {
          id: 'orders' as OmsSectionId,
          label: 'Orders',
          icon: ShoppingBag,
          badge: summary?.activeOrders,
        },
        {
          id: 'picking' as OmsSectionId,
          label: 'Picking',
          icon: ClipboardList,
          badge: (summary?.accepted ?? 0) + (summary?.picking ?? 0),
        },
        {
          id: 'packing' as OmsSectionId,
          label: 'Packing',
          icon: Package,
          badge: (summary?.packing ?? 0) + (summary?.packed ?? 0),
        },
        {
          id: 'dispatch' as OmsSectionId,
          label: 'Dispatch',
          icon: Truck,
          badge: summary?.outForDelivery,
        },
      ],
    },
    {
      label: 'Store & Governance',
      items: [
        { id: 'inventory' as OmsSectionId, label: 'Inventory & GRN', icon: Boxes },
        {
          id: 'exceptions' as OmsSectionId,
          label: 'Exceptions',
          icon: AlertTriangle,
          badge: summary?.exceptionsCount,
          dangerBadge: (summary?.exceptionsCount ?? 0) > 0,
        },
        { id: 'history' as OmsSectionId, label: 'History', icon: Archive },
        { id: 'reports' as OmsSectionId, label: 'Reports', icon: BarChart3 },
        { id: 'settings' as OmsSectionId, label: 'Settings', icon: Settings },
      ],
    },
  ];

  const handleOrderDrawerUpdated = (updated?: OmsOrder) => {
    if (updated) setSelectedOrder(updated);
    loadSummaryAndOrders(true);
  };

  return (
    <>
      <div
        className="oms-shell"
        style={
          {
            '--oms-sidebar-width': sidebarCollapsed ? '64px' : '232px',
          } as React.CSSProperties
        }
      >
        {/* ── Sidebar (Desktop Fixed Cell) ── */}
        <aside className="oms-sidebar hidden md:flex">
          <div className="h-[52px] px-3 border-b border-[var(--oms-line)] flex items-center justify-between gap-2 shrink-0">
            {!sidebarCollapsed && (
              <div className="flex items-center gap-2 min-w-0">
                <SmartCartIcon className="w-7 h-7 rounded-lg" />
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">SMARTCART OMS</div>
                  <div className="text-[10px] text-[var(--oms-muted)] truncate">Dark Store Hub</div>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="p-1.5 rounded-lg hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)] cursor-pointer mx-auto"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          <nav className="flex-1 min-h-0 oms-scroll p-2 space-y-4">
            {navGroups.map((group) => (
              <div key={group.label} className="space-y-1">
                {!sidebarCollapsed && (
                  <div className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--oms-muted)]">
                    {group.label}
                  </div>
                )}
                {group.items.map((item) => {
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-semibold'
                          : 'text-[var(--oms-ink)] hover:bg-[var(--oms-surface-2)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <item.icon className="w-4 h-4 shrink-0" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold oms-tabular ${
                            active
                              ? 'bg-white/20 text-current'
                              : item.dangerBadge
                                ? 'bg-[var(--oms-late-bg)] text-[var(--oms-late)]'
                                : 'bg-[var(--oms-surface-2)] text-[var(--oms-muted)]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Compact Operator Footer */}
          <div className="p-2.5 border-t border-[var(--oms-line)] shrink-0">
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={triggerLock}
                title="Lock terminal"
                className="w-full p-2 rounded-lg hover:bg-[var(--oms-surface-2)] flex justify-center text-[var(--oms-muted)] cursor-pointer"
              >
                <Lock className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{user?.name || 'Operator'}</div>
                  <div className="text-[10px] font-mono text-[var(--oms-muted)] truncate">
                    {user?.role}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={triggerLock}
                  title="Lock Terminal"
                  className="p-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)] cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* ── Mobile Slide-over Drawer Nav (< 768px) ── */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-[100] bg-black/50 md:hidden flex"
            onClick={() => setMobileNavOpen(false)}
          >
            <div
              className="w-64 h-full bg-[var(--oms-surface)] border-r border-[var(--oms-line)] flex flex-col p-3 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 border-b border-[var(--oms-line)]">
                <div className="flex items-center gap-2">
                  <SmartCartLogo size="xs" />
                  <span className="text-xs font-bold">OMS</span>
                </div>
                <button type="button" onClick={() => setMobileNavOpen(false)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 oms-scroll space-y-3">
                {navGroups.map((g) => (
                  <div key={g.label} className="space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--oms-muted)] px-2">
                      {g.label}
                    </div>
                    {g.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        className={`w-full px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-between ${
                          activeSection === item.id
                            ? 'bg-[var(--oms-accent)] text-[var(--oms-accent-ink)]'
                            : 'hover:bg-[var(--oms-surface-2)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <item.icon className="w-4 h-4" />
                          <span>{item.label}</span>
                        </span>
                        {typeof item.badge === 'number' && item.badge > 0 && (
                          <span className="font-mono text-[10px]">{item.badge}</span>
                        )}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── Slim Top Header Bar ── */}
        <header className="oms-topbar px-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="md:hidden p-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Dark Store Switcher */}
            <div className="relative hidden sm:flex items-center">
              <Store className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-2.5 pointer-events-none" />
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                aria-label="Select Dark Store"
                className="pl-8 pr-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs font-semibold text-[var(--oms-ink)] max-w-[180px]"
              >
                <option value="ALL">All Dark Stores</option>
                {stores.map((s) => (
                  <option key={s.storeId} value={s.storeId}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Global Search */}
            <div className="relative flex-1 max-w-md min-w-0">
              <Search className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeSection !== 'orders') navigateTo('orders');
                }}
                placeholder="Search order #, token, phone, SKU... (/)"
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs text-[var(--oms-ink)] placeholder:text-[var(--oms-muted)] focus:outline-none focus:border-[var(--oms-ink)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--oms-muted)] hover:text-[var(--oms-ink)] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Live Sync Indicator */}
            <div
              className={`hidden lg:inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-medium ${
                wsState === 'LIVE'
                  ? 'border-[var(--oms-ok)]/30 bg-[var(--oms-ok-bg)] text-[var(--oms-ok)]'
                  : wsState === 'RECONNECTING'
                    ? 'border-[var(--oms-warn)]/30 bg-[var(--oms-warn-bg)] text-[var(--oms-warn)]'
                    : 'border-[var(--oms-late)]/30 bg-[var(--oms-late-bg)] text-[var(--oms-late)]'
              }`}
              title={`Last synced ${formatIstTimestamp(lastSyncedAt)}`}
            >
              {wsState === 'LIVE' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              <span>
                {wsState === 'LIVE' ? 'Live' : wsState === 'RECONNECTING' ? 'Syncing' : 'Offline'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => loadSummaryAndOrders()}
              className="p-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)] cursor-pointer"
              title="Refresh active queue"
              aria-label="Refresh active queue"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setShowManualModal(true)}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold inline-flex items-center gap-1 hover:opacity-90 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New order</span>
            </button>

            {/* Notifications Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu(false);
                  setShowNotifMenu((s) => !s);
                }}
                className="p-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-ink)] relative cursor-pointer"
                aria-label="Live activity notifications"
              >
                <Bell className="w-3.5 h-3.5" />
                {notifications.length > 0 && (
                  <span className="w-2 h-2 rounded-full bg-[var(--oms-ok)] absolute top-1 right-1" />
                )}
              </button>

              {showNotifMenu && (
                <div className="absolute right-0 mt-1.5 w-72 rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] shadow-xl z-40 overflow-hidden text-xs">
                  <div className="px-3 py-2 border-b border-[var(--oms-line)] flex items-center justify-between">
                    <span className="font-semibold">Live Activity Feed</span>
                    <button
                      type="button"
                      onClick={() => setSoundEnabled((s) => !s)}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--oms-muted)] hover:text-[var(--oms-ink)] cursor-pointer"
                    >
                      {soundEnabled ? (
                        <Volume2 className="w-3.5 h-3.5" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5" />
                      )}
                      <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
                    </button>
                  </div>
                  <div className="max-h-60 oms-scroll divide-y divide-[var(--oms-line)]">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-[var(--oms-muted)]">
                        No live events in this session yet
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="px-3 py-2">
                          <div className="font-medium">{n.text}</div>
                          <div className="text-[10px] text-[var(--oms-muted)]">{n.time}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Operator Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifMenu(false);
                  setShowProfileMenu((s) => !s);
                }}
                className="p-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-ink)] inline-flex items-center gap-1.5 cursor-pointer"
                aria-label="Operator menu"
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden xl:inline text-xs font-semibold max-w-[90px] truncate">
                  {user?.name?.split(' ')[0] || 'Ops'}
                </span>
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] shadow-xl z-40 py-1 text-xs">
                  <div className="px-3 py-2 border-b border-[var(--oms-line)]">
                    <div className="font-semibold truncate">
                      {user?.name || 'Dark Store Operator'}
                    </div>
                    <div className="text-[11px] text-[var(--oms-muted)] truncate">
                      {user?.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      setDarkMode((d) => !d);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-[var(--oms-surface-2)] flex items-center gap-2 cursor-pointer"
                  >
                    {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                    <span>{darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      navigateTo('settings');
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-[var(--oms-surface-2)] flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Workstation Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={triggerLock}
                    className="w-full px-3 py-2 text-left hover:bg-[var(--oms-surface-2)] flex items-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock Terminal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="w-full px-3 py-2 text-left hover:bg-[var(--oms-late-bg)] text-[var(--oms-late)] border-t border-[var(--oms-line)] flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* ── Main Content Cell ── */}
        <main className="oms-main p-3 md:p-4">
          {toast && (
            <div
              className={`mb-2.5 px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 shrink-0 ${
                toast.type === 'error'
                  ? 'border-[var(--oms-late)]/35 bg-[var(--oms-late-bg)] text-[var(--oms-late)]'
                  : toast.type === 'info'
                    ? 'border-[var(--oms-info)]/35 bg-[var(--oms-info-bg)] text-[var(--oms-info)]'
                    : 'border-[var(--oms-ok)]/35 bg-[var(--oms-ok-bg)] text-[var(--oms-ok)]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{toast.message}</span>
              </span>
              <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeSection === 'today' && (
            <OmsTodayView
              orders={orders}
              summary={summary}
              storeId={storeId}
              authFetch={authFetch}
              onSelectOrder={setSelectedOrder}
              onRefresh={() => loadSummaryAndOrders()}
              onNavigate={navigateTo}
              onPrint={handlePrintJob}
              onNotify={showToast}
            />
          )}

          {activeSection === 'orders' && (
            <OmsOrdersSection
              orders={orders}
              summary={summary}
              loading={loadingOrders}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              slotFilter={slotFilter}
              onSlotFilterChange={setSlotFilter}
              paymentFilter={paymentFilter}
              onPaymentFilterChange={setPaymentFilter}
              lateOnly={lateOnly}
              onLateOnlyChange={setLateOnly}
              sortMode={sortMode}
              onSortModeChange={setSortMode}
              pendingNewBannerCount={pendingNewCount}
              onApplyNewOrdersBanner={() => loadSummaryAndOrders()}
              selectedOrderId={selectedOrder?._id || null}
              onSelectOrder={setSelectedOrder}
              authFetch={authFetch}
              onRefresh={() => loadSummaryAndOrders(true)}
              onPrint={handlePrintJob}
              onOpenInvoice={setInvoiceOrder}
              onNotify={showToast}
            />
          )}

          {activeSection === 'picking' && (
            <OmsPickingView
              orders={orders}
              summary={summary}
              storeId={storeId}
              authFetch={authFetch}
              onSelectOrder={setSelectedOrder}
              onRefresh={() => loadSummaryAndOrders(true)}
              onNavigate={navigateTo}
              onPrint={handlePrintJob}
              onNotify={showToast}
            />
          )}

          {activeSection === 'packing' && (
            <OmsPackingView
              orders={orders}
              summary={summary}
              storeId={storeId}
              authFetch={authFetch}
              onSelectOrder={setSelectedOrder}
              onRefresh={() => loadSummaryAndOrders(true)}
              onNavigate={navigateTo}
              onPrint={handlePrintJob}
              onNotify={showToast}
            />
          )}

          {activeSection === 'dispatch' && (
            <OmsDispatchView
              orders={orders}
              summary={summary}
              storeId={storeId}
              authFetch={authFetch}
              onSelectOrder={setSelectedOrder}
              onRefresh={() => loadSummaryAndOrders(true)}
              onNavigate={navigateTo}
              onPrint={handlePrintJob}
              onNotify={showToast}
            />
          )}

          {activeSection === 'inventory' && (
            <OmsInventoryView
              storeId={storeId}
              stores={stores}
              authFetch={authFetch}
              onNotify={showToast}
            />
          )}

          {activeSection === 'exceptions' && (
            <OmsExceptionsView
              storeId={storeId}
              stores={stores}
              authFetch={authFetch}
              onSelectOrder={setSelectedOrder}
              onRefresh={() => loadSummaryAndOrders(true)}
              onNotify={showToast}
            />
          )}

          {activeSection === 'history' && (
            <OmsHistoryView
              storeId={storeId}
              authFetch={authFetch}
              onSelectOrder={setSelectedOrder}
              onOpenInvoice={setInvoiceOrder}
            />
          )}

          {activeSection === 'reports' && (
            <OmsReportsView storeId={storeId} authFetch={authFetch} />
          )}

          {activeSection === 'settings' && (
            <OmsSettingsView
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((s) => !s)}
              soundVolume={soundVolume}
              onSoundVolumeChange={setSoundVolume}
              autoLockMinutes={autoLockMinutes}
              onAutoLockChange={setAutoLockMinutes}
              onLockNow={triggerLock}
            />
          )}
        </main>

        {/* ── Mobile Bottom Bar (< 768px) ── */}
        <nav
          className="md:hidden col-start-1 row-start-3 border-t border-[var(--oms-line)] bg-[var(--oms-surface)] grid grid-cols-5 items-center text-[10px] font-semibold"
          aria-label="Mobile OMS Navigation"
        >
          {[
            { id: 'orders' as OmsSectionId, label: 'Orders', icon: ShoppingBag },
            { id: 'picking' as OmsSectionId, label: 'Picking', icon: ClipboardList },
            { id: 'packing' as OmsSectionId, label: 'Packing', icon: Package },
            { id: 'dispatch' as OmsSectionId, label: 'Dispatch', icon: Truck },
            { id: 'exceptions' as OmsSectionId, label: 'Alerts', icon: AlertTriangle },
          ].map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => navigateTo(b.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 ${
                activeSection === b.id
                  ? 'text-[var(--oms-ink)] font-bold'
                  : 'text-[var(--oms-muted)]'
              }`}
            >
              <b.icon className="w-4 h-4" />
              <span>{b.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* Slide-over Order Detail Drawer */}
      <OmsOrderDrawer
        order={selectedOrder}
        stores={stores}
        authFetch={authFetch}
        onClose={() => setSelectedOrder(null)}
        onOrderUpdated={handleOrderDrawerUpdated}
        onPrint={handlePrintJob}
        onOpenInvoice={setInvoiceOrder}
        onNotify={showToast}
      />

      {/* Manual New Order Modal */}
      <OmsManualOrderModal
        open={showManualModal}
        defaultStoreId={storeId}
        stores={stores}
        authFetch={authFetch}
        onClose={() => setShowManualModal(false)}
        onCreated={(created) => {
          setShowManualModal(false);
          loadSummaryAndOrders(true);
          if (created) setSelectedOrder(created);
        }}
        onNotify={showToast}
      />

      {/* Official Tax Invoice Modal */}
      <InvoiceModal
        isOpen={!!invoiceOrder}
        onClose={() => setInvoiceOrder(null)}
        order={invoiceOrder as any}
        viewerRole="ADMIN"
      />

      {/* Password-Authenticated Lock Screen */}
      {isLocked && (
        <OmsLockScreen
          operatorEmail={user?.email || ''}
          operatorName={user?.name || 'Operator'}
          verifyPassword={verifyLockPassword}
          onUnlocked={() => {
            try {
              sessionStorage.removeItem('oms_locked');
            } catch {}
            setIsLocked(false);
          }}
          onSignOut={() => logout()}
        />
      )}

      {/* Print-Only Dedicated Sheets */}
      <OmsPrintDocument job={printJob} />
    </>
  );
};
