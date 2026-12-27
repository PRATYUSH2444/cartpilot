import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { API_BASE, connectRealtimeSocket, safeCloseSocket } from '../../config/api';
import { ModalPortal } from '../../components/common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import {
  MerchantTab,
  MerchantStoreData,
  StaffMemberData,
  MerchantStoreAnalytics,
  Product,
} from '../../components/merchant/types';
import { MerchantSidebar } from '../../components/merchant/MerchantSidebar';
import { MerchantHeader } from '../../components/merchant/MerchantHeader';
import { MerchantCommandPalette } from '../../components/merchant/MerchantCommandPalette';
import {
  MerchantNotificationsDrawer,
  SupplierAlertsData,
} from '../../components/merchant/MerchantNotificationsDrawer';
import { MerchantHomeView } from '../../components/merchant/MerchantHomeView';
import { MerchantShopView } from '../../components/merchant/MerchantShopView';
import { MerchantFulfilmentView } from '../../components/merchant/MerchantFulfilmentView';
import { MerchantProductsView } from '../../components/merchant/MerchantProductsView';
import { MerchantProductFormModal } from '../../components/merchant/MerchantProductFormModal';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { SmartCartCircularLoader } from '../../components/loading';

export const MerchantWorkspace: React.FC = () => {
  const { token, user, logout, authFetch } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const mainScrollRef = useRef<HTMLElement>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cartpilot_theme');
      if (saved) return saved === 'dark';
    } catch {}
    return false; // Default = Light per user specifications
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  // State
  const [activeTab, setActiveTab] = useState<MerchantTab>('home');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Sync route from URL (supports both /supplier/* and legacy /merchant/*)
  useEffect(() => {
    const path = location.pathname.toLowerCase();
    if (path.includes('/shipments') || path.includes('/fulfilment')) {
      setActiveTab('fulfilment');
    } else if (
      path.includes('/products') ||
      path.includes('/inventory') ||
      path.includes('/categories')
    ) {
      setActiveTab('products');
    } else if (path.includes('/support')) {
      setActiveTab('support');
    } else if (path.includes('/finance')) {
      setActiveTab('finance');
    } else if (path.includes('/staff')) {
      setActiveTab('staff');
    } else if (path.includes('/security')) {
      setActiveTab('security');
    } else if (
      path.includes('/shop') ||
      path.includes('/store-profile') ||
      path.includes('/analytics') ||
      path.includes('/marketing') ||
      path.includes('/notifications')
    ) {
      setActiveTab('shop');
    } else {
      setActiveTab('home');
    }
  }, [location.pathname]);

  const handleSelectTab = useCallback(
    (tab: MerchantTab) => {
      setActiveTab(tab);
      let targetSubpath = '';
      if (tab === 'home' || tab === 'overview') targetSubpath = '';
      else if (tab === 'fulfilment' || tab === 'orders') targetSubpath = '/shipments';
      else if (tab === 'products' || tab === 'inventory' || tab === 'categories')
        targetSubpath = '/products';
      else if (tab === 'support') targetSubpath = '/support';
      else if (tab === 'finance') targetSubpath = '/finance';
      else if (tab === 'staff') targetSubpath = '/staff';
      else if (tab === 'security') targetSubpath = '/security';
      else targetSubpath = '/shop';

      const baseRoute = location.pathname.toLowerCase().startsWith('/merchant')
        ? '/merchant'
        : '/supplier';
      const fullPath = `${baseRoute}${targetSubpath}`;
      if (location.pathname !== fullPath) {
        navigate(fullPath);
      }
    },
    [location.pathname, navigate]
  );

  // Data (Strict Supplier Isolation — zero customer order state or PII)
  const [store, setStore] = useState<MerchantStoreData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [staffList, setStaffList] = useState<StaffMemberData[]>([]);
  const [storeAnalytics, setStoreAnalytics] = useState<MerchantStoreAnalytics | null>(null);
  const [supplyAlerts, setSupplyAlerts] = useState<SupplierAlertsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Modals & Drawers
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);
  const [isSubmittingProduct, setIsSubmittingProduct] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isInvitingStaff, setIsInvitingStaff] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [isConfirmingAction, setIsConfirmingAction] = useState(false);

  // Banner notifications
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showBanner = (type: 'success' | 'error', message: string) => {
    setBanner({ type, message });
    setTimeout(() => setBanner(null), 4000);
  };

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cartpilot_theme', next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  };

  // ── Smart In-App Back Navigation & History Trap (Merchant) ─────────────────
  // Prevents browser back button from leaking into Google OAuth or Login.
  const merchantBackStateRef = useRef({
    hasOpenModal: false,
    closeAllModals: () => {},
    activeTab: 'home',
    goToHome: () => {},
  });

  merchantBackStateRef.current = {
    hasOpenModal: Boolean(
      isCommandPaletteOpen ||
      isNotificationsOpen ||
      isAddProductOpen ||
      productToEdit ||
      confirmAction ||
      isMobileSidebarOpen
    ),
    closeAllModals: () => {
      setIsCommandPaletteOpen(false);
      setIsNotificationsOpen(false);
      setIsAddProductOpen(false);
      setProductToEdit(null);
      setConfirmAction(null);
      setIsMobileSidebarOpen(false);
    },
    activeTab,
    goToHome: () => {
      setActiveTab('home');
      navigate('/supplier');
    },
  };

  useEffect(() => {
    window.history.replaceState({ cartpilotMerchant: true }, '', window.location.pathname);
    window.history.pushState(
      { cartpilotMerchant: true, guard: true },
      '',
      window.location.pathname
    );

    const handlePopState = () => {
      // 1. Immediately re-arm guard on current path
      window.history.pushState(
        { cartpilotMerchant: true, guard: true },
        '',
        window.location.pathname
      );

      const navState = merchantBackStateRef.current;

      // 2. Close open merchant modals
      if (navState.hasOpenModal) {
        navState.closeAllModals();
        return;
      }

      // 3. Return to 'home' if on another tab
      if (navState.activeTab !== 'home' && navState.activeTab !== 'overview') {
        navState.goToHome();
        return;
      }

      // 4. Anchor on merchant home
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [navigate]);

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Fetch real data from central backend
  const fetchMerchantData = useCallback(
    async (silent = false) => {
      if (!token || (user && user.role !== 'MERCHANT' && user.role !== 'ADMIN')) return;
      if (!silent) setIsLoading(true);

      try {
        // 1. Fetch store profile
        const storeRes = await authFetch(`${API_BASE}/merchants/my-store`);

        if (storeRes.status === 401 || storeRes.status === 403) {
          return;
        }

        if (storeRes.ok) {
          const storeData = await storeRes.json();
          setStore(storeData.data);
        }

        // 2. Fetch Supplier's own SKU catalog & proposals (includes PENDING/REJECTED)
        const catRes = await authFetch(`${API_BASE}/supply/products`);
        if (catRes.ok) {
          const catData = await catRes.json();
          setProducts(catData.data || []);
        }

        // 2b. Fetch supplier low-stock & near-expiry alerts
        const alertsRes = await authFetch(`${API_BASE}/supply/alerts`);
        if (alertsRes.ok) {
          const alData = await alertsRes.json();
          setSupplyAlerts(alData.data || null);
        }

        // 3. Fetch staff list
        const staffRes = await authFetch(`${API_BASE}/merchants/staff`);
        if (staffRes.ok) {
          const sData = await staffRes.json();
          const list = Array.isArray(sData.data)
            ? sData.data
            : Array.isArray(sData.data?.staff)
              ? sData.data.staff
              : [];
          setStaffList(list);
        }

        // 5. Fetch store aggregated analytics
        const analyticsRes = await authFetch(`${API_BASE}/merchants/my-store/analytics`);
        if (analyticsRes.ok) {
          const aData = await analyticsRes.json();
          setStoreAnalytics(aData.data);
        }
      } catch {
        if (!silent) {
          showBanner('error', 'Failed to synchronize merchant portal data');
        }
      } finally {
        if (!silent) {
          setIsLoading(false);
        }
      }
    },
    [token, user, authFetch]
  );

  useEffect(() => {
    fetchMerchantData();
  }, [fetchMerchantData]);

  // Proactive live synchronization polling + real-time WebSocket updates
  useEffect(() => {
    if (!token || (user && user.role !== 'MERCHANT' && user.role !== 'ADMIN')) return;
    const pollInterval = setInterval(() => {
      fetchMerchantData(true);
    }, 15000);

    let ws: WebSocket | null = null;
    let isMounted = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let lastEventTs = 0;

    const connectWs = () => {
      if (!isMounted) return;
      try {
        ws = connectRealtimeSocket(token, lastEventTs);
        ws.onopen = () => {
          attempt = 0;
        };
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (typeof msg.timestamp === 'number') {
              lastEventTs = Math.max(lastEventTs, msg.timestamp);
            }
            if (
              msg.event === 'stock:changed' ||
              msg.event === 'shipment:received' ||
              msg.event === 'notification:new'
            ) {
              fetchMerchantData(true);
            }
          } catch {}
        };
        ws.onclose = () => {
          if (!isMounted) return;
          attempt += 1;
          retryTimer = setTimeout(connectWs, Math.min(15000, 1500 * attempt));
        };
      } catch {}
    };

    const connectTimer = setTimeout(connectWs, 30);

    return () => {
      isMounted = false;
      clearTimeout(connectTimer);
      if (retryTimer) clearTimeout(retryTimer);
      clearInterval(pollInterval);
      safeCloseSocket(ws);
    };
  }, [token, user, fetchMerchantData]);

  // Handle Propose / Update SKU Proposal (Dark Store v2 governance)
  const handleProductSubmit = async (formData: any) => {
    if (!token) return;
    setIsSubmittingProduct(true);

    try {
      const isEdit = !!productToEdit;
      const url = isEdit
        ? `${API_BASE}/supply/products/${productToEdit._id}`
        : `${API_BASE}/supply/products`;
      const method = isEdit ? 'PATCH' : 'POST';

      const res = await authFetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      const data = await res.json();
      if (res.ok) {
        showBanner(
          'success',
          isEdit
            ? `Proposal "${data.data.name}" updated cleanly`
            : `SKU "${data.data.name}" submitted for Admin catalog review`
        );
        setIsAddProductOpen(false);
        setProductToEdit(null);
        fetchMerchantData(true);
      } else {
        showBanner('error', data.error?.message || 'Failed to save SKU proposal');
      }
    } catch {
      showBanner('error', 'Network error saving SKU proposal');
    } finally {
      setIsSubmittingProduct(false);
    }
  };

  // Handle Archive Product
  const handleArchiveProduct = async (productId: string, productName: string) => {
    if (!token) return;
    setConfirmAction({
      title: 'Archive Product',
      message: `Archive "${productName}" from your active store catalogue?`,
      confirmLabel: 'Archive Product',
      onConfirm: async () => {
        try {
          const res = await authFetch(`${API_BASE}/merchants/my-store/products/${productId}`, {
            method: 'DELETE',
          });
          if (res.ok) {
            setProducts((prev) => prev.filter((p) => p._id !== productId));
            showBanner('success', `Product "${productName}" archived`);
          } else {
            const err = await res.json();
            showBanner('error', err.error?.message || 'Failed to archive product');
          }
        } catch {
          showBanner('error', 'Network error archiving product');
        }
      },
    });
  };

  // Handle Save Store Profile
  const handleSaveStoreProfile = async (updates: Partial<MerchantStoreData>) => {
    if (!token) return;
    setIsSavingProfile(true);

    try {
      const res = await authFetch(`${API_BASE}/merchants/my-store`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
      });

      const data = await res.json();
      if (res.ok) {
        setStore(data.data);
        showBanner('success', 'Store profile settings saved to database');
      } else {
        showBanner('error', data.error?.message || 'Failed to update store profile');
      }
    } catch {
      showBanner('error', 'Network error updating store settings');
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Toggle Online/Offline
  const handleToggleStoreOnline = async () => {
    if (!store) return;
    const newStatus = !store.isActive;
    await handleSaveStoreProfile({ isActive: newStatus });
  };

  // Handle Staff Invitation
  const handleInviteStaff = async (
    name: string,
    email: string,
    permissions: string[],
    role?: string
  ) => {
    if (!token) return null;
    setIsInvitingStaff(true);

    try {
      const res = await authFetch(`${API_BASE}/merchants/staff/invite`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name, email, permissions, role }),
      });

      const data = await res.json();
      if (res.ok) {
        showBanner('success', `Invitation generated for ${email}`);
        fetchMerchantData(true);
        return {
          token: data.data.token,
          link: data.data.inviteLink,
          email,
        };
      } else {
        showBanner('error', data.error?.message || 'Failed to send invite');
        return null;
      }
    } catch {
      showBanner('error', 'Network error sending staff invitation');
      return null;
    } finally {
      setIsInvitingStaff(false);
    }
  };

  // Handle Revoke Staff
  const handleRevokeStaff = async (staffUserId: string) => {
    if (!token) return;
    setConfirmAction({
      title: 'Revoke Staff Access',
      message: 'Revoke store portal access for this team member?',
      confirmLabel: 'Revoke Access',
      onConfirm: async () => {
        try {
          const res = await authFetch(`${API_BASE}/merchants/staff/${staffUserId}`, {
            method: 'DELETE',
          });
          if (res.ok) {
            setStaffList((prev) => prev.filter((s) => s.userId !== staffUserId));
            showBanner('success', 'Staff access revoked');
          } else {
            const err = await res.json();
            showBanner('error', err.error?.message || 'Failed to revoke staff');
          }
        } catch {
          showBanner('error', 'Network error revoking staff access');
        }
      },
    });
  };

  const lowStockCount = products.filter((p) => p.availableStock <= 10).length;

  // Background page scroll lock when any dialog or drawer is active
  const isAnyModalOpen =
    isAddProductOpen ||
    isCommandPaletteOpen ||
    isNotificationsOpen ||
    Boolean(confirmAction) ||
    isMobileSidebarOpen;

  useScrollLock(isAnyModalOpen);

  return (
    <div
      className="merchant-app-shell font-sans text-slate-800 dark:text-slate-100 transition-colors duration-150"
      style={
        { '--sidebar-col-width': isSidebarCollapsed ? '72px' : '250px' } as React.CSSProperties
      }
    >
      {/* Banner Notification */}
      {banner && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl text-xs font-semibold animate-in slide-in-from-top duration-200 ${
            banner.type === 'success'
              ? 'bg-emerald-600 text-white shadow-emerald-500/20'
              : 'bg-rose-600 text-white shadow-rose-500/20'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
          )}
          <span>{banner.message}</span>
          <button onClick={() => setBanner(null)} className="ml-2 hover:opacity-80 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Desktop Fixed Left Sidebar Cell */}
      <div className="hidden md:block merchant-sidebar-cell">
        <MerchantSidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          store={store}
          pendingOrdersCount={0}
          lowStockCount={lowStockCount}
          user={user}
          onLogout={logout}
        />
      </div>

      {/* Mobile Sidebar Overlay Drawer (Rendered via Portal with backdrop & scroll-lock) */}
      {isMobileSidebarOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs animate-in fade-in"
              onClick={() => setIsMobileSidebarOpen(false)}
            />
            <div className="relative w-64 h-full bg-white dark:bg-slate-900 shadow-2xl z-10 flex flex-col animate-in slide-in-from-left duration-200">
              <MerchantSidebar
                activeTab={activeTab}
                onSelectTab={(tab) => {
                  handleSelectTab(tab);
                  setIsMobileSidebarOpen(false);
                }}
                isCollapsed={false}
                onToggleCollapse={() => {}}
                store={store}
                pendingOrdersCount={0}
                lowStockCount={lowStockCount}
                user={user}
                onLogout={logout}
              />
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Fixed Top Global Header Cell */}
      <div className="merchant-header-cell">
        <MerchantHeader
          store={store}
          user={user}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenNotifications={() => setIsNotificationsOpen(true)}
          unreadNotificationsCount={lowStockCount}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          onNavigate={handleSelectTab}
          onLogout={logout}
          onToggleStoreOnline={handleToggleStoreOnline}
          isUpdatingOnline={isSavingProfile}
          onToggleSidebarMobile={() => setIsMobileSidebarOpen(true)}
        />
      </div>

      {/* Main Independently-Scrollable Content Cell */}
      <main
        id="merchant-main-scroll"
        ref={mainScrollRef}
        className="merchant-main-cell p-4 sm:p-6 lg:p-8 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800"
      >
        <div className="max-w-[1540px] w-full mx-auto">
          {isLoading && !store && (
            <div className="flex items-center justify-center p-8 text-[--mut]">
              <SmartCartCircularLoader size="md" label="Loading merchant workspace..." />
            </div>
          )}
          {(activeTab === 'home' || activeTab === 'overview') && (
            <MerchantHomeView
              store={store}
              analytics={storeAnalytics}
              products={products}
              user={user}
              onNavigate={handleSelectTab}
            />
          )}

          {(activeTab === 'fulfilment' || activeTab === 'orders') && (
            <MerchantFulfilmentView products={products} showBanner={showBanner} />
          )}

          {(activeTab === 'products' ||
            activeTab === 'inventory' ||
            activeTab === 'categories') && (
            <MerchantProductsView
              products={products}
              onOpenAddProduct={() => {
                setProductToEdit(null);
                setIsAddProductOpen(true);
              }}
              onEditProduct={(p) => {
                setProductToEdit(p);
                setIsAddProductOpen(true);
              }}
              onSendStock={() => handleSelectTab('fulfilment')}
              onArchiveProduct={handleArchiveProduct}
              onQuickAddProduct={handleProductSubmit}
            />
          )}

          {(activeTab === 'shop' ||
            activeTab === 'store-profile' ||
            activeTab === 'staff' ||
            activeTab === 'finance' ||
            activeTab === 'analytics' ||
            activeTab === 'marketing' ||
            activeTab === 'notifications' ||
            activeTab === 'security' ||
            activeTab === 'support') && (
            <MerchantShopView
              store={store}
              staffList={staffList}
              analytics={storeAnalytics}
              token={token}
              authFetch={authFetch}
              showBanner={showBanner}
              initialSubTab={
                activeTab === 'finance'
                  ? 'earnings'
                  : activeTab === 'staff'
                    ? 'staff'
                    : activeTab === 'security'
                      ? 'security'
                      : activeTab === 'support'
                        ? 'support'
                        : 'business'
              }
              onSaveProfile={handleSaveStoreProfile}
              isSavingProfile={isSavingProfile}
              onInviteStaff={handleInviteStaff}
              onRevokeStaff={handleRevokeStaff}
              isInvitingStaff={isInvitingStaff}
            />
          )}
        </div>
      </main>

      {/* Global Linear-style Command Palette (Ctrl+K) */}
      <MerchantCommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={handleSelectTab}
        products={products}
        onOpenAddProduct={() => {
          setProductToEdit(null);
          setIsAddProductOpen(true);
        }}
        onToggleTheme={toggleTheme}
        onToggleStoreOnline={handleToggleStoreOnline}
      />

      {/* Slide-over Notification Center */}
      <MerchantNotificationsDrawer
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        products={products}
        alerts={supplyAlerts}
      />

      {/* Structured Add / Edit Product Modal */}
      <MerchantProductFormModal
        isOpen={isAddProductOpen}
        onClose={() => {
          setIsAddProductOpen(false);
          setProductToEdit(null);
        }}
        productToEdit={productToEdit}
        onSubmit={handleProductSubmit}
        isSubmitting={isSubmittingProduct}
      />

      {confirmAction && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {confirmAction.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {confirmAction.message}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isConfirmingAction}
                  onClick={() => setConfirmAction(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isConfirmingAction}
                  onClick={async () => {
                    setIsConfirmingAction(true);
                    try {
                      await confirmAction.onConfirm();
                    } finally {
                      setIsConfirmingAction(false);
                      setConfirmAction(null);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isConfirmingAction ? 'Processing...' : confirmAction.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
