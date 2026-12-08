import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingBag,
  PackageCheck,
  ShieldCheck,
  Sun,
  Moon,
  LogOut,
  RefreshCw,
  PhoneCall,
  Volume2,
  VolumeX,
  Printer,
  Clock,
  Truck,
  CheckCircle2,
  ArrowRightLeft,
  RotateCcw,
  Plus,
  Trash2,
  X,
  KeyRound,
  Search,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE } from '../../config/api';
import {
  AdminTodayBoardView,
  AdminFulfilmentHubView,
} from '../../components/admin/AdminFulfilmentViews';

type OmsTab = 'queue' | 'today' | 'fulfilment';

function playOmsChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore autoplay blocks cleanly
  }
}

export const OmsWorkspace: React.FC = () => {
  const { token, authFetch, logout, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [activeTab, setActiveTab] = useState<OmsTab>('queue');
  const [refreshTick, setRefreshTick] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const showBanner = useCallback((type: 'success' | 'error', message: string) => {
    setBanner({ type, message });
    setTimeout(() => setBanner(null), 4000);
  }, []);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cartpilot_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDark]);

  // Queue state
  const [orders, setOrders] = useState<any[]>([]);
  const [stores, setStores] = useState<any[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [searchQ, setSearchQ] = useState('');
  const [isLoadingQueue, setIsLoadingQueue] = useState(false);
  const prevConfirmedIdsRef = useRef<Set<string>>(new Set());

  // Selected Order Workbench state
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [pickingListData, setPickingListData] = useState<any | null>(null);
  const [pickerName, setPickerName] = useState('');
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [subOrigProductId, setSubOrigProductId] = useState('');
  const [subNewProductId, setSubNewProductId] = useState('');
  const [subReason, setSubReason] = useState('Shelf shortage; offering equivalent quality');
  const [isActionPending, setIsActionPending] = useState(false);

  // Manual Phone Order Modal
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    storeId: '',
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    street: '',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560103',
    paymentMethod: 'COD' as 'COD' | 'PAYMENT_LINK',
    deliverySlot: 'EVENING' as 'MORNING' | 'EVENING',
    deliveryNote: '',
  });
  const [manualItems, setManualItems] = useState<Array<{ productId: string; quantity: string }>>([]);

  useEffect(() => {
    const p = location.pathname.toLowerCase();
    if (p.includes('/fulfilment') || p.includes('/picking')) setActiveTab('fulfilment');
    else if (p.includes('/today')) setActiveTab('today');
    else setActiveTab('queue');
  }, [location.pathname]);

  const handleSelectTab = useCallback(
    (tab: OmsTab) => {
      setActiveTab(tab);
      const sub = tab === 'queue' ? '' : `/${tab}`;
      const nextPath = `/oms${sub}`;
      if (location.pathname !== nextPath) navigate(nextPath);
    },
    [location.pathname, navigate]
  );

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cartpilot_theme', next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  };

  const fetchOmsData = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setIsLoadingQueue(true);
      try {
        const params = new URLSearchParams();
        if (statusFilter !== 'ALL') params.set('status', statusFilter);
        if (storeFilter !== 'ALL') params.set('storeId', storeFilter);

        const [ordRes, strRes, catRes] = await Promise.all([
          authFetch(`${API_BASE}/oms/orders?${params.toString()}`),
          authFetch(`${API_BASE}/inventory/dark-stores`),
          authFetch(`${API_BASE}/catalog?limit=100`),
        ]);

        if (ordRes.ok) {
          const oj = await ordRes.json();
          const list: any[] = oj.data || [];
          setOrders(list);

          const currentConfirmed = new Set(
            list.filter((o) => o.status === 'CONFIRMED' || o.status === 'PAID').map((o) => o._id)
          );
          if (prevConfirmedIdsRef.current.size > 0) {
            const hasNew = Array.from(currentConfirmed).some((id) => !prevConfirmedIdsRef.current.has(id));
            if (hasNew && soundEnabled) {
              playOmsChime();
            }
          }
          prevConfirmedIdsRef.current = currentConfirmed;
        }
        if (strRes.ok) {
          const sj = await strRes.json();
          const sList = sj.data || [];
          setStores(sList);
          if (!manualForm.storeId && sList.length > 0) {
            setManualForm((f) => ({ ...f, storeId: sList[0].storeId }));
          }
        }
        if (catRes.ok) {
          const cj = await catRes.json();
          const prods = (cj.data || []).filter((p: any) => p.availableStock > 0);
          setCatalogProducts(prods);
        }
      } catch {
        if (!silent) showBanner('error', 'Failed to refresh OMS queue');
      } finally {
        if (!silent) setIsLoadingQueue(false);
      }
    },
    [token, authFetch, statusFilter, storeFilter, soundEnabled, manualForm.storeId, showBanner]
  );

  useEffect(() => {
    fetchOmsData();
    const timer = setInterval(() => fetchOmsData(true), 20000);
    return () => clearInterval(timer);
  }, [fetchOmsData, refreshTick]);

  // Real-time WebSocket listener for instant OMS queue updates
  useEffect(() => {
    if (!token) return;
    let ws: WebSocket | null = null;
    try {
      let wsHost = window.location.host;
      let wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const explicitWsUrl = import.meta.env.VITE_WS_URL as string | undefined;
      if (explicitWsUrl && explicitWsUrl.trim()) {
        const url = new URL(explicitWsUrl.trim());
        wsHost = url.host;
        wsProtocol = url.protocol;
      } else if (API_BASE && API_BASE.startsWith('http')) {
        const url = new URL(API_BASE);
        wsHost = url.host;
        wsProtocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      }
      ws = new WebSocket(`${wsProtocol}//${wsHost}/ws?token=${encodeURIComponent(token)}`);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.event === 'order:updated' || msg.event === 'substitution:decided') {
            setRefreshTick((t) => t + 1);
          }
        } catch {}
      };
    } catch {}

    return () => {
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        try {
          ws.close();
        } catch {}
      }
    };
  }, [token]);

  const openOrderWorkbench = async (order: any) => {
    setSelectedOrder(order);
    setPickerName(order.pickerName || user?.name || '');
    setRiderName(order.riderName || '');
    setRiderPhone(order.riderPhone || '');
    setOtpInput('');
    setSubOrigProductId(order.items?.[0]?.productId || '');
    setSubNewProductId(catalogProducts[0]?._id || '');
    setPickingListData(null);

    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/picking-list`);
      if (res.ok) {
        const j = await res.json();
        setPickingListData(j.data);
      }
    } catch {}
  };

  const handleTransition = async (targetStatus: string, verifyOtp = false) => {
    if (!selectedOrder) return;
    setIsActionPending(true);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${selectedOrder._id}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetStatus,
          expectedVersion: selectedOrder.version || 1,
          pickerName: pickerName.trim() || undefined,
          riderName: riderName.trim() || undefined,
          riderPhone: riderPhone.trim() || undefined,
          handoverOtp: otpInput.trim() || undefined,
          verifyOtp,
        }),
      });
      const j = await res.json();
      if (res.ok) {
        showBanner('success', j.message || `Moved to ${targetStatus}`);
        setSelectedOrder(j.data);
        fetchOmsData(true);
      } else {
        showBanner('error', j.error?.message || 'Transition failed');
        if (res.status === 409) fetchOmsData(true);
      }
    } finally {
      setIsActionPending(false);
    }
  };

  const handleProposeSubstitution = async () => {
    if (!selectedOrder || !subOrigProductId || !subNewProductId) return;
    setIsActionPending(true);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${selectedOrder._id}/substitute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalProductId: subOrigProductId,
          substituteProductId: subNewProductId,
          reason: subReason,
        }),
      });
      const j = await res.json();
      if (res.ok) showBanner('success', j.message || 'Substitution sent to shopper for approval');
      else showBanner('error', j.error?.message || 'Could not propose substitution');
    } finally {
      setIsActionPending(false);
    }
  };

  const handleReturnInspect = async (outcome: 'RESTOCK' | 'DAMAGED') => {
    if (!selectedOrder) return;
    setIsActionPending(true);
    try {
      const res = await authFetch(`${API_BASE}/orders/${selectedOrder._id}/return-inspect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outcome,
          notes: `Inspected at Dark Store OMS dock (${outcome})`,
        }),
      });
      const j = await res.json();
      if (res.ok) {
        showBanner('success', j.message || `Return marked ${outcome}`);
        setSelectedOrder(j.data);
        fetchOmsData(true);
      } else {
        showBanner('error', j.error?.message || 'Return inspection failed');
      }
    } finally {
      setIsActionPending(false);
    }
  };

  const handleCreateManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualItems.length === 0) return;
    setIsActionPending(true);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/manual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...manualForm,
          items: manualItems.map((i) => ({
            productId: i.productId,
            quantity: Math.max(1, parseInt(i.quantity || '1', 10)),
          })),
        }),
      });
      const j = await res.json();
      if (res.ok) {
        showBanner('success', j.message || 'Manual phone order created');
        setIsManualOpen(false);
        fetchOmsData(true);
      } else {
        showBanner('error', j.error?.message || 'Failed to create manual order');
      }
    } finally {
      setIsActionPending(false);
    }
  };

  const pendingActionCount = orders.filter((o) => ['CONFIRMED', 'PAID', 'ACCEPTED', 'PACKING'].includes(o.status)).length;
  const filteredOrders = orders.filter((o) => {
    if (!searchQ.trim()) return true;
    const q = searchQ.toLowerCase();
    return (
      o.orderNumber?.toLowerCase().includes(q) ||
      o.shippingAddressSnapshot?.name?.toLowerCase().includes(q) ||
      o.shippingAddressSnapshot?.phone?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#FAFAF7] dark:bg-[#0B0C0E] text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/95 dark:bg-[#111317]/95 backdrop-blur border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-black text-sm tracking-tight">CartPilot OMS</span>
              <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                Dark Store Desk
              </span>
              {pendingActionCount > 0 && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500 text-white">
                  {pendingActionCount} Active
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 hidden sm:block">
              Company Picking, FEFO Packing, Rider Handover &amp; Phone Desk ({user?.email})
            </p>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-900 p-1 rounded-xl border border-slate-200/70 dark:border-zinc-800">
          {[
            { id: 'queue' as OmsTab, label: 'Order Queue', icon: ShoppingBag },
            { id: 'today' as OmsTab, label: 'Live Board', icon: LayoutDashboard },
            { id: 'fulfilment' as OmsTab, label: 'Packing Runs', icon: PackageCheck },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleSelectTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setManualItems(catalogProducts[0] ? [{ productId: catalogProducts[0]._id, quantity: '1' }] : []);
              setIsManualOpen(true);
            }}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shadow-xs"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Phone Order</span>
          </button>

          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 cursor-pointer"
            title={soundEnabled ? 'Mute new-order chime' : 'Unmute new-order chime'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-600" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            onClick={() => fetchOmsData(false)}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 cursor-pointer"
            title="Refresh queue"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingQueue ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => navigate('/admin')}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Admin</span>
          </button>

          <button
            onClick={toggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={async () => {
              await logout();
              navigate('/admin/login', { replace: true });
            }}
            className="p-2 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1540px] w-full mx-auto p-4 sm:p-6 space-y-5">
        {banner && (
          <div
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between ${
              banner.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
            }`}
          >
            <span>{banner.message}</span>
            <button onClick={() => setBanner(null)} className="ml-3 cursor-pointer">×</button>
          </div>
        )}

        {activeTab === 'queue' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search order #, customer name or phone..."
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={storeFilter}
                  onChange={(e) => setStoreFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-semibold"
                >
                  <option value="ALL">All Dark Stores</option>
                  {stores.map((s) => (
                    <option key={s.storeId} value={s.storeId}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-semibold"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="CONFIRMED">Confirmed (New)</option>
                  <option value="ACCEPTED">Accepted</option>
                  <option value="PACKING">Picking / Packing</option>
                  <option value="PACKED">Packed</option>
                  <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
                  <option value="DELIVERED">Delivered</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>

                <button
                  onClick={() => {
                    setManualItems(catalogProducts[0] ? [{ productId: catalogProducts[0]._id, quantity: '1' }] : []);
                    setIsManualOpen(true);
                  }}
                  className="sm:hidden inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold"
                >
                  <PhoneCall className="w-3.5 h-3.5" /> Phone Order
                </button>
              </div>
            </div>

            {/* Live Queue Table */}
            <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/40 text-slate-400 font-mono text-[10px] uppercase">
                      <th className="py-3 px-4">Order / Age</th>
                      <th className="py-3 px-3">Hub / Slot</th>
                      <th className="py-3 px-3">Customer</th>
                      <th className="py-3 px-3">Items</th>
                      <th className="py-3 px-3">Total / Method</th>
                      <th className="py-3 px-3">Status (v)</th>
                      <th className="py-3 px-4 text-right">OMS Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {filteredOrders.map((o) => {
                      const age = o.ageMinutes ?? 0;
                      const isSlaHot = age > 45 && !['DELIVERED', 'CANCELLED', 'FAILED'].includes(o.status);
                      return (
                        <tr key={o._id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40">
                          <td className="py-3 px-4">
                            <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {o.orderNumber}
                            </div>
                            <div className={`text-[10px] font-mono inline-flex items-center gap-1 ${isSlaHot ? 'text-rose-500 font-bold' : 'text-slate-400'}`}>
                              <Clock className="w-3 h-3" /> {age}m ago {o.orderSource === 'PHONE_MANUAL' ? '• PHONE' : ''}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px]">
                            <div>{o.storeId || 'default'}</div>
                            <div className="text-[10px] text-slate-400">{o.deliverySlot || 'MORNING'}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold">{o.shippingAddressSnapshot?.name || 'Shopper'}</div>
                            <div className="text-[10px] text-slate-400">
                              {o.shippingAddressSnapshot?.phone} • {o.shippingAddressSnapshot?.postalCode}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-bold">{o.items?.length || 0} SKUs</span>
                            <div className="text-[10px] text-slate-400 truncate max-w-[170px]">
                              {o.items?.map((i: any) => `${i.quantity}× ${i.name}`).join(', ')}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono">
                            <div className="font-bold">₹{((o.pricingSnapshot?.totalPaise || 0) / 100).toFixed(2)}</div>
                            <div className="text-[10px] text-slate-400">{o.paymentMethod || 'ONLINE'}</div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-zinc-800">
                              {o.status}
                            </span>
                            <span className="ml-1 font-mono text-[10px] text-slate-400">v{o.version || 1}</span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => openOrderWorkbench(o)}
                              className="px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-bold text-[11px] cursor-pointer"
                            >
                              Process
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredOrders.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400">
                          No orders match current queue filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'today' && (
          <AdminTodayBoardView
            key={`today-${refreshTick}`}
            token={token}
            authFetch={authFetch}
            showBanner={showBanner}
            onNavigateTab={(tab: string) => {
              if (tab === 'orders' || tab === 'queue') handleSelectTab('queue');
              else if (tab === 'fulfilment') handleSelectTab('fulfilment');
            }}
          />
        )}

        {activeTab === 'fulfilment' && (
          <AdminFulfilmentHubView
            key={`fulfil-${refreshTick}`}
            token={token}
            authFetch={authFetch}
            showBanner={showBanner}
          />
        )}
      </main>

      {/* OMS WORKBENCH DRAWER / MODAL */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl p-6 space-y-5 text-xs">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-black font-mono text-emerald-600">{selectedOrder.orderNumber}</h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-zinc-800">
                    {selectedOrder.status} • v{selectedOrder.version || 1}
                  </span>
                  {selectedOrder.handoverOtp && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-100 text-amber-800">
                      <KeyRound className="w-3 h-3" /> OTP: {selectedOrder.handoverOtp}
                    </span>
                  )}
                </div>
                <p className="text-slate-500 mt-0.5">
                  {selectedOrder.shippingAddressSnapshot?.name} • {selectedOrder.shippingAddressSnapshot?.phone} •{' '}
                  {selectedOrder.shippingAddressSnapshot?.street}, {selectedOrder.shippingAddressSnapshot?.postalCode}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Packing Slip
                </button>
                <button
                  onClick={() => setSelectedOrder(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Picking List with Bins & FEFO Batches */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Dark Store Picking List — {pickingListData?.darkStore?.name || selectedOrder.storeId || 'Hub'}
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {pickingListData?.darkStore?.address || 'CartPilot Dark Store Fulfillment Center'}
                </span>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-zinc-950/40 text-[10px] font-mono text-slate-400 border-b border-slate-200 dark:border-zinc-800">
                      <th className="py-2 px-3">SKU</th>
                      <th className="py-2 px-3">Qty</th>
                      <th className="py-2 px-3">Shelf Bin</th>
                      <th className="py-2 px-3">FEFO Batch Queue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {(pickingListData?.lines || selectedOrder.items || []).map((ln: any, idx: number) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-semibold">{ln.name}</td>
                        <td className="py-2 px-3 font-mono font-bold">{ln.quantity}</td>
                        <td className="py-2 px-3 font-mono text-emerald-600 font-bold">
                          {ln.binLocation || 'A1-01'}
                        </td>
                        <td className="py-2 px-3 font-mono text-[10px] text-slate-500">
                          {(ln.fefoBatches || []).map((b: any) => `${b.batchNumber} (${b.qtyRemaining}u)`).join(' • ') || 'Default batch'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* State Transition Controls */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder="Picker Name"
                  value={pickerName}
                  onChange={(e) => setPickerName(e.target.value)}
                  className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                />
                <input
                  type="text"
                  placeholder="Delivery Rider Name"
                  value={riderName}
                  onChange={(e) => setRiderName(e.target.value)}
                  className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                />
                <input
                  type="text"
                  placeholder="Rider Phone"
                  value={riderPhone}
                  onChange={(e) => setRiderPhone(e.target.value)}
                  className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedOrder.status === 'CONFIRMED' && (
                  <button
                    disabled={isActionPending}
                    onClick={() => handleTransition('ACCEPTED')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                  >
                    Accept Order
                  </button>
                )}
                {['CONFIRMED', 'ACCEPTED'].includes(selectedOrder.status) && (
                  <button
                    disabled={isActionPending}
                    onClick={() => handleTransition('PACKING')}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                  >
                    Start Picking / Packing
                  </button>
                )}
                {['PACKING', 'PREPARING'].includes(selectedOrder.status) && (
                  <button
                    disabled={isActionPending}
                    onClick={() => handleTransition('PACKED')}
                    className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                  >
                    Mark Packed &amp; Generate OTP
                  </button>
                )}
                {['PACKED', 'READY_FOR_HANDOVER'].includes(selectedOrder.status) && (
                  <button
                    disabled={isActionPending}
                    onClick={() => handleTransition('OUT_FOR_DELIVERY')}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5" /> Assign Rider &amp; Dispatch
                  </button>
                )}
                {['OUT_FOR_DELIVERY', 'DISPATCHED'].includes(selectedOrder.status) && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="4-digit Handover OTP"
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value)}
                      className="w-36 p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono font-bold"
                    />
                    <button
                      disabled={isActionPending}
                      onClick={() => handleTransition('DELIVERED', Boolean(otpInput.trim()))}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Delivered
                    </button>
                  </div>
                )}
                {['PENDING_PAYMENT', 'PAID', 'CONFIRMED', 'ACCEPTED', 'PACKING', 'PACKED'].includes(selectedOrder.status) && (
                  <button
                    disabled={isActionPending}
                    onClick={() => handleTransition('CANCELLED')}
                    className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer ml-auto"
                  >
                    Cancel &amp; Restock
                  </button>
                )}
              </div>
            </div>

            {/* Pre-pack Substitutions */}
            {['CONFIRMED', 'ACCEPTED', 'PREPARING', 'PACKING'].includes(selectedOrder.status) && catalogProducts.length > 0 && (
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 space-y-2.5">
                <div className="font-bold flex items-center gap-1.5">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-600" /> Pre-Pack Substitution Proposal (Shopper Approval Required)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={subOrigProductId}
                    onChange={(e) => setSubOrigProductId(e.target.value)}
                    className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800"
                  >
                    {selectedOrder.items?.map((i: any) => (
                      <option key={i.productId} value={i.productId}>
                        Original: {i.name} (×{i.quantity})
                      </option>
                    ))}
                  </select>
                  <select
                    value={subNewProductId}
                    onChange={(e) => setSubNewProductId(e.target.value)}
                    className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800"
                  >
                    {catalogProducts.map((p) => (
                      <option key={p._id} value={p._id}>
                        Sub: {p.name} (₹{(p.pricePaise / 100).toFixed(0)}, {p.availableStock} left)
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Reason for substitution"
                    value={subReason}
                    onChange={(e) => setSubReason(e.target.value)}
                    className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 sm:col-span-2"
                  />
                  <button
                    disabled={isActionPending}
                    onClick={handleProposeSubstitution}
                    className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-bold cursor-pointer"
                  >
                    Request Shopper Approval
                  </button>
                </div>
              </div>
            )}

            {/* Return Inspection */}
            {['DELIVERED', 'DISPATCHED', 'OUT_FOR_DELIVERY'].includes(selectedOrder.status) &&
              (!selectedOrder.returnInspectionStatus || selectedOrder.returnInspectionStatus === 'NONE') && (
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold">
                    <RotateCcw className="w-4 h-4 text-amber-500" /> Return / Refused Delivery QA Inspection
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={isActionPending}
                      onClick={() => handleReturnInspect('RESTOCK')}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer"
                    >
                      Pass QA &amp; Restock
                    </button>
                    <button
                      disabled={isActionPending}
                      onClick={() => handleReturnInspect('DAMAGED')}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold cursor-pointer"
                    >
                      Mark Damaged (Write-Off)
                    </button>
                  </div>
                </div>
              )}
          </div>
        </div>
      )}

      {/* MANUAL PHONE ORDER MODAL */}
      {isManualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <form
            onSubmit={handleCreateManualOrder}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-zinc-800">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <PhoneCall className="w-4 h-4 text-emerald-600" /> Create Manual / Phone Order
              </h3>
              <button type="button" onClick={() => setIsManualOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Customer Name *"
                value={manualForm.customerName}
                onChange={(e) => setManualForm((f) => ({ ...f, customerName: e.target.value }))}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800"
              />
              <input
                required
                placeholder="Phone Number *"
                value={manualForm.customerPhone}
                onChange={(e) => setManualForm((f) => ({ ...f, customerPhone: e.target.value }))}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800"
              />
              <input
                required
                placeholder="Street Address *"
                value={manualForm.street}
                onChange={(e) => setManualForm((f) => ({ ...f, street: e.target.value }))}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 sm:col-span-2"
              />
              <input
                required
                placeholder="City"
                value={manualForm.city}
                onChange={(e) => setManualForm((f) => ({ ...f, city: e.target.value }))}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800"
              />
              <input
                required
                placeholder="Pincode"
                value={manualForm.postalCode}
                onChange={(e) => setManualForm((f) => ({ ...f, postalCode: e.target.value }))}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-mono"
              />
              <select
                value={manualForm.paymentMethod}
                onChange={(e) => setManualForm((f) => ({ ...f, paymentMethod: e.target.value as any }))}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-semibold"
              >
                <option value="COD">Cash on Delivery (Confirmed Immediately)</option>
                <option value="PAYMENT_LINK">Generate Payment Link</option>
              </select>
              <select
                value={manualForm.storeId}
                onChange={(e) => setManualForm((f) => ({ ...f, storeId: e.target.value }))}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-semibold"
              >
                {stores.map((s) => (
                  <option key={s.storeId} value={s.storeId}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold">Items</span>
                <button
                  type="button"
                  onClick={() =>
                    catalogProducts[0] &&
                    setManualItems((prev) => [...prev, { productId: catalogProducts[0]._id, quantity: '1' }])
                  }
                  className="text-emerald-600 font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </button>
              </div>
              {manualItems.map((it, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={it.productId}
                    onChange={(e) => {
                      const next = [...manualItems];
                      next[idx].productId = e.target.value;
                      setManualItems(next);
                    }}
                    className="flex-1 p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800"
                  >
                    {catalogProducts.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} — ₹{(p.pricePaise / 100).toFixed(0)} ({p.availableStock} left)
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={it.quantity}
                    onChange={(e) => {
                      const next = [...manualItems];
                      next[idx].quantity = e.target.value;
                      setManualItems(next);
                    }}
                    className="w-16 p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-mono font-bold"
                  />
                  <button
                    type="button"
                    disabled={manualItems.length === 1}
                    onClick={() => setManualItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-rose-500 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={isActionPending}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
            >
              {isActionPending ? 'Creating Order...' : 'Place Manual Order'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
