import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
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
  Minus,
  Trash2,
  X,
  KeyRound,
  Search,
  Receipt,
  ArrowRight,
  Edit3,
  LayoutGrid,
  List,
  Lock,
  Check,
  Save,
  Package,
  MapPin,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE, getWsUrl } from '../../config/api';
import { ModalPortal } from '../../components/common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { InvoiceModal } from '../../components/shopper/InvoiceModal';
import {
  AdminTodayBoardView,
  AdminFulfilmentHubView,
} from '../../components/admin/AdminFulfilmentViews';

type OmsTab = 'queue' | 'fulfilment' | 'today';
type WorkbenchTab = 'picking' | 'edit' | 'ops';

const PIPELINE_STAGES = [
  { key: 'CONFIRMED', label: 'Received' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PACKING', label: 'Picking' },
  { key: 'PACKED', label: 'Packed' },
  { key: 'OUT_FOR_DELIVERY', label: 'Dispatch' },
  { key: 'DELIVERED', label: 'Delivered' },
];

function getPipelineIndex(status: string): number {
  switch (status) {
    case 'PENDING_PAYMENT':
    case 'PAID':
    case 'CONFIRMED':
      return 0;
    case 'ACCEPTED':
      return 1;
    case 'PREPARING':
    case 'PACKING':
      return 2;
    case 'PACKED':
    case 'READY_FOR_HANDOVER':
      return 3;
    case 'DISPATCHED':
    case 'OUT_FOR_DELIVERY':
      return 4;
    case 'DELIVERED':
      return 5;
    default:
      return -1;
  }
}

function getStatusPillClasses(status: string): string {
  if (status === 'DELIVERED') {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
  }
  if (['PACKING', 'PREPARING', 'PACKED', 'READY_FOR_HANDOVER'].includes(status)) {
    return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25';
  }
  if (['CANCELLED', 'REJECTED', 'FAILED', 'REFUNDED'].includes(status)) {
    return 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25';
  }
  return 'bg-zinc-900/5 dark:bg-white/10 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700';
}

function playOmsChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore autoplay restrictions
  }
}

export const OmsWorkspace: React.FC = () => {
  const { token, authFetch, logout, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<OmsTab>('queue');
  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [refreshTick, setRefreshTick] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isWsLive, setIsWsLive] = useState(false);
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

  // Queue & Summary State
  const [orders, setOrders] = useState<any[]>([]);
  const [summary, setSummary] = useState<any | null>(null);
  const [stores, setStores] = useState<any[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [slotFilter, setSlotFilter] = useState('ALL');
  const [searchQ, setSearchQ] = useState('');
  const [isLoadingQueue, setIsLoadingQueue] = useState(false);
  const prevConfirmedIdsRef = useRef<Set<string>>(new Set());

  // Workbench & CRUD State
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('picking');
  const [pickingListData, setPickingListData] = useState<any | null>(null);
  const [pickedLines, setPickedLines] = useState<Set<string>>(new Set());
  const [pickerName, setPickerName] = useState('');
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [subOrigProductId, setSubOrigProductId] = useState('');
  const [subNewProductId, setSubNewProductId] = useState('');
  const [subReason, setSubReason] = useState('Shelf shortage; offering fresh equivalent');
  const [isActionPending, setIsActionPending] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<any | null>(null);

  // Full Order Edit (CRUD) Draft State
  const [editDraft, setEditDraft] = useState({
    name: '',
    phone: '',
    street: '',
    city: '',
    state: '',
    postalCode: '',
    deliverySlot: 'EVENING' as 'MORNING' | 'EVENING',
    deliveryNote: '',
    internalNotes: '',
    items: [] as Array<{ productId: string; name: string; unitPricePaise: number; quantity: number }>,
  });
  const [addItemProductId, setAddItemProductId] = useState('');
  const [cancelReason, setCancelReason] = useState('Cancelled by Dark Store Order Desk');

  // Create Manual / Phone / Walk-in Order Modal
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

  useScrollLock(Boolean(selectedOrder) || isManualOpen || Boolean(invoiceOrder), {
    onEscape: () => {
      if (invoiceOrder) setInvoiceOrder(null);
      else if (isManualOpen) setIsManualOpen(false);
      else setSelectedOrder(null);
    },
  });

  useEffect(() => {
    const p = location.pathname.toLowerCase();
    if (p.includes('/fulfilment') || p.includes('/picking')) setActiveTab('fulfilment');
    else if (p.includes('/today')) setActiveTab('today');
    else setActiveTab('queue');
  }, [location.pathname]);

  const basePath = location.pathname.toLowerCase().startsWith('/orders-hub') ? '/orders-hub' : '/oms';

  const handleSelectTab = useCallback(
    (tab: OmsTab) => {
      setActiveTab(tab);
      const sub = tab === 'queue' ? '' : `/${tab}`;
      const nextPath = `${basePath}${sub}`;
      if (location.pathname !== nextPath) navigate(nextPath);
    },
    [basePath, location.pathname, navigate]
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
        if (slotFilter !== 'ALL') params.set('slot', slotFilter);

        const summaryUrl =
          storeFilter !== 'ALL'
            ? `${API_BASE}/oms/summary?storeId=${encodeURIComponent(storeFilter)}`
            : `${API_BASE}/oms/summary`;

        const [ordRes, sumRes, strRes, catRes] = await Promise.all([
          authFetch(`${API_BASE}/oms/orders?${params.toString()}`),
          authFetch(summaryUrl),
          authFetch(`${API_BASE}/inventory/dark-stores`),
          authFetch(`${API_BASE}/catalog?limit=150`),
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
        if (sumRes.ok) {
          const sj = await sumRes.json();
          setSummary(sj.data || null);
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
          const prods = cj.data || [];
          setCatalogProducts(prods);
          if (!addItemProductId && prods.length > 0) {
            const firstInStock = prods.find((p: any) => p.availableStock > 0) || prods[0];
            setAddItemProductId(firstInStock._id);
          }
        }
      } catch {
        if (!silent) showBanner('error', 'Failed to refresh Dark Store Order Hub');
      } finally {
        if (!silent) setIsLoadingQueue(false);
      }
    },
    [token, authFetch, statusFilter, storeFilter, slotFilter, soundEnabled, manualForm.storeId, addItemProductId, showBanner]
  );

  useEffect(() => {
    fetchOmsData(false);
    const interval = setInterval(() => fetchOmsData(true), 15000);
    return () => clearInterval(interval);
  }, [fetchOmsData]);

  // Real-time WebSocket sync (Orders, Stock, Substitutions)
  useEffect(() => {
    if (!token) return;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(getWsUrl(token));
      ws.onopen = () => setIsWsLive(true);
      ws.onclose = () => setIsWsLive(false);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (
            msg.event === 'order:updated' ||
            msg.event === 'stock:changed' ||
            msg.event === 'substitution:decided' ||
            msg.event === 'substitution:requested'
          ) {
            fetchOmsData(true);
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
  }, [token, fetchOmsData]);

  const syncEditDraftFromOrder = useCallback((order: any) => {
    setEditDraft({
      name: order.shippingAddressSnapshot?.name || '',
      phone: order.shippingAddressSnapshot?.phone || '',
      street: order.shippingAddressSnapshot?.street || '',
      city: order.shippingAddressSnapshot?.city || '',
      state: order.shippingAddressSnapshot?.state || '',
      postalCode: order.shippingAddressSnapshot?.postalCode || '',
      deliverySlot: order.deliverySlot === 'MORNING' ? 'MORNING' : 'EVENING',
      deliveryNote: order.deliveryNote || '',
      internalNotes: order.internalNotes || '',
      items: (order.items || []).map((it: any) => ({
        productId: String(it.productId),
        name: it.name,
        unitPricePaise: it.unitPricePaise,
        quantity: it.quantity,
      })),
    });
  }, []);

  const openOrderWorkbench = useCallback(
    async (order: any, initialTab: WorkbenchTab = 'picking') => {
      setSelectedOrder(order);
      setWorkbenchTab(initialTab);
      setPickerName(order.pickerName || user?.name || '');
      setRiderName(order.riderName || '');
      setRiderPhone(order.riderPhone || '');
      setOtpInput('');
      setPickedLines(new Set());
      setSubOrigProductId(order.items?.[0]?.productId || '');
      const inStockProd = catalogProducts.find((p) => p.availableStock > 0);
      setSubNewProductId(inStockProd?._id || catalogProducts[0]?._id || '');
      setPickingListData(null);
      syncEditDraftFromOrder(order);

      try {
        const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/picking-list`);
        if (res.ok) {
          const j = await res.json();
          setPickingListData(j.data);
        }
      } catch {}
    },
    [authFetch, catalogProducts, syncEditDraftFromOrder, user?.name]
  );

  // Support deep link ?orderId=... (e.g., launched from Admin Console)
  useEffect(() => {
    const targetId = searchParams.get('orderId');
    if (!targetId || orders.length === 0) return;
    const match = orders.find((o) => o._id === targetId || o.orderNumber === targetId);
    if (match) {
      openOrderWorkbench(match);
      const next = new URLSearchParams(searchParams);
      next.delete('orderId');
      setSearchParams(next, { replace: true });
    }
  }, [orders, searchParams, setSearchParams, openOrderWorkbench]);

  const handleTransition = async (orderObj: any, targetStatus: string, verifyOtp = false) => {
    if (!orderObj) return;
    setIsActionPending(true);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${orderObj._id}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetStatus,
          expectedVersion: orderObj.version || 1,
          pickerName: (selectedOrder?._id === orderObj._id ? pickerName : orderObj.pickerName || user?.name)?.trim() || undefined,
          riderName: (selectedOrder?._id === orderObj._id ? riderName : orderObj.riderName)?.trim() || undefined,
          riderPhone: (selectedOrder?._id === orderObj._id ? riderPhone : orderObj.riderPhone)?.trim() || undefined,
          handoverOtp: selectedOrder?._id === orderObj._id ? otpInput.trim() || undefined : undefined,
          verifyOtp,
        }),
      });
      const j = await res.json();
      if (res.ok) {
        showBanner('success', j.message || `Order moved to ${targetStatus}`);
        if (selectedOrder?._id === orderObj._id) {
          setSelectedOrder(j.data);
          syncEditDraftFromOrder(j.data);
        }
        fetchOmsData(true);
      } else {
        showBanner('error', j.error?.message || 'Transition failed');
        if (res.status === 409) fetchOmsData(true);
      }
    } finally {
      setIsActionPending(false);
    }
  };

  const handleSaveOrderEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setIsActionPending(true);
    try {
      const canEditItems = ['PAID', 'CONFIRMED', 'ACCEPTED', 'PREPARING', 'PACKING'].includes(selectedOrder.status);
      const payload: Record<string, any> = {
        expectedVersion: selectedOrder.version || 1,
        deliverySlot: editDraft.deliverySlot,
        deliveryNote: editDraft.deliveryNote,
        internalNotes: editDraft.internalNotes,
        pickerName: pickerName.trim() || undefined,
        riderName: riderName.trim() || undefined,
        riderPhone: riderPhone.trim() || undefined,
        shippingAddress: {
          name: editDraft.name,
          phone: editDraft.phone,
          street: editDraft.street,
          city: editDraft.city,
          state: editDraft.state,
          postalCode: editDraft.postalCode,
        },
        ...(canEditItems
          ? {
              items: editDraft.items.map((it) => ({
                productId: it.productId,
                quantity: it.quantity,
              })),
            }
          : {}),
      };

      const res = await authFetch(`${API_BASE}/oms/orders/${selectedOrder._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await res.json();
      if (res.ok) {
        showBanner('success', j.message || 'Order updated and inventory synced');
        setSelectedOrder(j.data);
        syncEditDraftFromOrder(j.data);
        fetchOmsData(true);
      } else {
        showBanner('error', j.error?.message || 'Failed to update order');
        if (res.status === 409) fetchOmsData(true);
      }
    } finally {
      setIsActionPending(false);
    }
  };

  const handleCancelAndRestock = async () => {
    if (!selectedOrder) return;
    if (!window.confirm(`Cancel ${selectedOrder.orderNumber} and restock all items back to Dark Store inventory?`)) {
      return;
    }
    setIsActionPending(true);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${selectedOrder._id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: cancelReason.trim() || 'Cancelled by Dark Store Order Desk' }),
      });
      const j = await res.json();
      if (res.ok) {
        showBanner('success', j.message || 'Order cancelled & stock restored');
        setSelectedOrder(j.data);
        fetchOmsData(true);
      } else {
        showBanner('error', j.error?.message || 'Failed to cancel order');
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
        showBanner('success', j.message || 'Manual order created & stock deducted');
        setIsManualOpen(false);
        fetchOmsData(true);
      } else {
        showBanner('error', j.error?.message || 'Failed to create manual order');
      }
    } finally {
      setIsActionPending(false);
    }
  };

  const filteredOrders = useMemo(() => {
    if (!searchQ.trim()) return orders;
    const q = searchQ.toLowerCase();
    return orders.filter(
      (o) =>
        o.orderNumber?.toLowerCase().includes(q) ||
        o.tokenNumber?.toLowerCase().includes(q) ||
        o.shippingAddressSnapshot?.name?.toLowerCase().includes(q) ||
        o.shippingAddressSnapshot?.phone?.toLowerCase().includes(q) ||
        o.shippingAddressSnapshot?.postalCode?.toLowerCase().includes(q)
    );
  }, [orders, searchQ]);

  const inStockCatalog = useMemo(() => catalogProducts.filter((p) => p.availableStock > 0), [catalogProducts]);
  const pendingActionCount = (summary?.newOrders || 0) + (summary?.accepted || 0) + (summary?.packing || 0);

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-950 dark:text-zinc-100 flex flex-col font-sans selection:bg-zinc-900 selection:text-white dark:selection:bg-white dark:selection:text-zinc-950">
      {/* Top Monochrome Command Header */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/95 dark:bg-[#0C0C0E]/95 backdrop-blur border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center shadow-xs shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-heading font-black text-sm tracking-tight truncate">
                CartPilot Order Hub
              </span>
              <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800">
                Dark Store
              </span>
              {pendingActionCount > 0 && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                  {pendingActionCount} Active
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 hidden sm:block truncate">
              Token Queue, FEFO Picking, Fulfilment Staging &amp; Live Inventory Sync ({user?.email})
            </p>
          </div>
        </div>

        {/* Workspace Navigation */}
        <nav className="hidden md:flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
          {[
            { id: 'queue' as OmsTab, label: 'Order Desk', icon: ShoppingBag },
            { id: 'fulfilment' as OmsTab, label: 'Fulfilment Hub', icon: PackageCheck },
            { id: 'today' as OmsTab, label: 'Dispatch Board', icon: LayoutDashboard },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleSelectTab(item.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Utility Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              const firstProd = inStockCatalog[0] || catalogProducts[0];
              setManualItems(firstProd ? [{ productId: firstProd._id, quantity: '1' }] : []);
              setIsManualOpen(true);
            }}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
            <span>New Order</span>
          </button>

          <span
            className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-[10px] font-mono text-zinc-500"
            title={isWsLive ? 'WebSocket live sync active' : 'Polling every 15s'}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isWsLive ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-400'}`} />
            {isWsLive ? 'LIVE' : 'SYNC'}
          </span>

          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-300 cursor-pointer"
            title={soundEnabled ? 'Mute new-order chime' : 'Unmute new-order chime'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            onClick={() => fetchOmsData(false)}
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-300 cursor-pointer"
            title="Refresh queue"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingQueue ? 'animate-spin' : ''}`} />
          </button>

          {user?.role === 'ADMIN' && (
            <button
              onClick={() => navigate('/admin')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Admin</span>
            </button>
          )}

          <button
            onClick={() => navigate('/account-security')}
            className="hidden lg:inline-flex p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
            title="Account & Security"
          >
            <Lock className="w-4 h-4" />
          </button>

          <button
            onClick={toggleTheme}
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
            title="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={async () => {
              await logout();
              navigate('/oms/login', { replace: true });
            }}
            className="p-2 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile Tab Switcher */}
      <div className="md:hidden px-4 pt-3 flex items-center gap-1.5 overflow-x-auto">
        {[
          { id: 'queue' as OmsTab, label: 'Order Desk' },
          { id: 'fulfilment' as OmsTab, label: 'Fulfilment Hub' },
          { id: 'today' as OmsTab, label: 'Dispatch Board' },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => handleSelectTab(item.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
              activeTab === item.id
                ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-500'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <main className="flex-1 max-w-[1560px] w-full mx-auto p-4 sm:p-6 space-y-5">
        {banner && (
          <div
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between border ${
              banner.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
            }`}
          >
            <span>{banner.message}</span>
            <button onClick={() => setBanner(null)} className="ml-3 cursor-pointer">
              ×
            </button>
          </div>
        )}

        {activeTab === 'queue' && (
          <div className="space-y-5">
            {/* Monochrome KPI Strip (Click any tile to filter stage) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'New / Received', count: summary?.newOrders ?? 0, filter: 'NEW', tone: 'text-emerald-600 dark:text-emerald-400' },
                { label: 'Accepted', count: summary?.accepted ?? 0, filter: 'ACCEPTED', tone: 'text-zinc-900 dark:text-white' },
                { label: 'Picking / Packing', count: summary?.packing ?? 0, filter: 'PACKING', tone: 'text-amber-600 dark:text-amber-400' },
                { label: 'Packed · OTP', count: summary?.packed ?? 0, filter: 'PACKED', tone: 'text-zinc-900 dark:text-white' },
                { label: 'Out for Delivery', count: summary?.outForDelivery ?? 0, filter: 'OUT_FOR_DELIVERY', tone: 'text-zinc-900 dark:text-white' },
              ].map((kpi) => (
                <button
                  key={kpi.filter}
                  onClick={() => setStatusFilter((prev) => (prev === kpi.filter ? 'ALL' : kpi.filter))}
                  className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                    statusFilter === kpi.filter
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-zinc-950 dark:border-white shadow-sm'
                      : 'bg-white dark:bg-[#111114] border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  <div className="text-[10px] font-mono uppercase tracking-wider opacity-60">{kpi.label}</div>
                  <div className={`text-2xl font-heading font-black mt-1 ${statusFilter === kpi.filter ? '' : kpi.tone}`}>
                    {kpi.count}
                  </div>
                </button>
              ))}

              <div className="p-4 rounded-2xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between">
                <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">Today Revenue</div>
                <div className="text-2xl font-heading font-black mt-1">
                  ₹{((summary?.todayRevenuePaise ?? 0) / 100).toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {/* Filter & View Bar */}
            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[230px] max-w-md">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  placeholder="Search TKN-#, CP-#, customer, phone or pincode..."
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl text-xs border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:border-zinc-950 dark:focus:border-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={storeFilter}
                  onChange={(e) => setStoreFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-semibold"
                >
                  <option value="ALL">All Dark Stores</option>
                  {stores.map((s) => (
                    <option key={s.storeId} value={s.storeId}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <select
                  value={slotFilter}
                  onChange={(e) => setSlotFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-semibold"
                >
                  <option value="ALL">All Slots</option>
                  <option value="MORNING">Morning (6–10 AM)</option>
                  <option value="EVENING">Evening (5–9 PM)</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-semibold"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="NEW">New / Confirmed</option>
                  <option value="ACCEPTED">Accepted</option>
                  <option value="PACKING">Picking / Packing</option>
                  <option value="PACKED">Packed (OTP Ready)</option>
                  <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
                  <option value="DELIVERED">Delivered</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>

                <div className="flex items-center p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                  <button
                    onClick={() => setViewMode('board')}
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      viewMode === 'board' ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950' : 'text-zinc-400'
                    }`}
                    title="Pipeline Cards"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setViewMode('table')}
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      viewMode === 'table' ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950' : 'text-zinc-400'
                    }`}
                    title="Ledger Table"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  onClick={() => {
                    const firstProd = inStockCatalog[0] || catalogProducts[0];
                    setManualItems(firstProd ? [{ productId: firstProd._id, quantity: '1' }] : []);
                    setIsManualOpen(true);
                  }}
                  className="sm:hidden inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> New Order
                </button>
              </div>
            </div>

            {/* View Mode 1: Step-by-Step Pipeline Cards */}
            {viewMode === 'board' ? (
              filteredOrders.length === 0 ? (
                <div className="p-14 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] text-center text-xs text-zinc-500">
                  No orders match current Dark Store filters.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredOrders.map((o) => {
                    const age = o.ageMinutes ?? 0;
                    const isSlaHot = age > 45 && !['DELIVERED', 'CANCELLED', 'FAILED'].includes(o.status);
                    const stageIdx = getPipelineIndex(o.status);
                    const tokenBadge = o.tokenNumber || `TKN-${String(o.orderNumber || '').slice(-3)}`;

                    return (
                      <div
                        key={o._id}
                        className="p-5 rounded-2xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 transition-all flex flex-col justify-between gap-4 shadow-2xs"
                      >
                        <div className="space-y-3.5">
                          {/* Card Top: Token + Order # + Status */}
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="px-2 py-0.5 rounded-md bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-mono font-black text-[11px] tracking-wider">
                                  {tokenBadge}
                                </span>
                                <span className="font-mono font-bold text-xs text-zinc-900 dark:text-zinc-100">
                                  {o.orderNumber}
                                </span>
                                <span className="font-mono text-[10px] text-zinc-400">v{o.version || 1}</span>
                              </div>
                              <div
                                className={`mt-1 text-[10px] font-mono inline-flex items-center gap-1 ${
                                  isSlaHot ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-zinc-500'
                                }`}
                              >
                                <Clock className="w-3 h-3" /> {age}m ago · {o.deliverySlot || 'EVENING'}
                                {o.orderSource === 'PHONE_MANUAL' ? ' · DESK' : ''}
                              </div>
                            </div>

                            <span
                              className={`px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold uppercase ${getStatusPillClasses(o.status)}`}
                            >
                              {o.status}
                            </span>
                          </div>

                          {/* 6-Step Progress Strip */}
                          {stageIdx >= 0 && (
                            <div className="space-y-1">
                              <div className="grid grid-cols-6 gap-1">
                                {PIPELINE_STAGES.map((st, idx) => (
                                  <div
                                    key={st.key}
                                    className={`h-1.5 rounded-full transition-colors ${
                                      idx <= stageIdx
                                        ? o.status === 'DELIVERED'
                                          ? 'bg-emerald-500'
                                          : 'bg-zinc-950 dark:bg-white'
                                        : 'bg-zinc-200 dark:bg-zinc-800'
                                    }`}
                                    title={st.label}
                                  />
                                ))}
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono">
                                <span>Step {stageIdx + 1}/6: {PIPELINE_STAGES[stageIdx]?.label}</span>
                                {o.handoverOtp && (
                                  <span className="text-amber-600 dark:text-amber-400 font-bold">OTP: {o.handoverOtp}</span>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Customer & Address */}
                          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/70 dark:border-zinc-800 space-y-1 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                {o.shippingAddressSnapshot?.name || 'Shopper'}
                              </span>
                              <span className="font-mono text-[11px] text-zinc-500">
                                {o.shippingAddressSnapshot?.phone}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-500 truncate flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {o.shippingAddressSnapshot?.street}, {o.shippingAddressSnapshot?.postalCode}
                              </span>
                            </div>
                          </div>

                          {/* Line Items & Total */}
                          <div className="flex items-center justify-between text-xs pt-0.5">
                            <div className="min-w-0 pr-2">
                              <span className="font-bold">{o.items?.length || 0} SKUs</span>
                              <div className="text-[11px] text-zinc-500 truncate">
                                {o.items?.map((i: any) => `${i.quantity}× ${i.name}`).join(', ')}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-mono font-black text-sm">
                                ₹{((o.pricingSnapshot?.totalPaise || 0) / 100).toFixed(2)}
                              </div>
                              <div className="text-[10px] font-mono text-zinc-500">{o.paymentMethod || 'ONLINE'}</div>
                            </div>
                          </div>
                        </div>

                        {/* What's Next + CRUD Actions */}
                        <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => openOrderWorkbench(o, 'picking')}
                              className="px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Manage</span>
                            </button>
                            <button
                              onClick={() => setInvoiceOrder(o)}
                              className="px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                              title="Tax Invoice"
                            >
                              <Receipt className="w-3 h-3" />
                              <span>Bill</span>
                            </button>
                          </div>

                          {o.nextStep && (
                            <button
                              disabled={isActionPending}
                              onClick={() => {
                                if (o.nextStep.targetStatus === 'DELIVERED') {
                                  openOrderWorkbench(o, 'picking');
                                } else {
                                  handleTransition(o, o.nextStep.targetStatus);
                                }
                              }}
                              className="px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <span>{o.nextStep.label}</span>
                              <ArrowRight className="w-3 h-3 text-emerald-400 dark:text-emerald-600" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              /* View Mode 2: Dense Monochrome Table */
              <div className="rounded-2xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-zinc-500 font-mono text-[10px] uppercase">
                        <th className="py-3.5 px-4">Token / Order #</th>
                        <th className="py-3.5 px-3">Hub / Slot</th>
                        <th className="py-3.5 px-3">Customer</th>
                        <th className="py-3.5 px-3">Items</th>
                        <th className="py-3.5 px-3">Total / Method</th>
                        <th className="py-3.5 px-3">Stage (v)</th>
                        <th className="py-3.5 px-4 text-right">Next Step &amp; CRUD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                      {filteredOrders.map((o) => {
                        const age = o.ageMinutes ?? 0;
                        const isSlaHot = age > 45 && !['DELIVERED', 'CANCELLED', 'FAILED'].includes(o.status);
                        const tokenBadge = o.tokenNumber || `TKN-${String(o.orderNumber || '').slice(-3)}`;
                        return (
                          <tr key={o._id} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-900/40">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <span className="px-1.5 py-0.5 rounded bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-mono font-bold text-[10px]">
                                  {tokenBadge}
                                </span>
                                <span className="font-mono font-bold">{o.orderNumber}</span>
                              </div>
                              <div className={`text-[10px] font-mono inline-flex items-center gap-1 mt-0.5 ${isSlaHot ? 'text-rose-500 font-bold' : 'text-zinc-400'}`}>
                                <Clock className="w-3 h-3" /> {age}m ago {o.orderSource === 'PHONE_MANUAL' ? '• DESK' : ''}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono text-[11px]">
                              <div>{o.storeId || 'store_blr_01'}</div>
                              <div className="text-[10px] text-zinc-400">{o.deliverySlot || 'EVENING'}</div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-semibold">{o.shippingAddressSnapshot?.name || 'Shopper'}</div>
                              <div className="text-[10px] text-zinc-400">
                                {o.shippingAddressSnapshot?.phone} • {o.shippingAddressSnapshot?.postalCode}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <span className="font-bold">{o.items?.length || 0} SKUs</span>
                              <div className="text-[10px] text-zinc-400 truncate max-w-[170px]">
                                {o.items?.map((i: any) => `${i.quantity}× ${i.name}`).join(', ')}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono">
                              <div className="font-bold">₹{((o.pricingSnapshot?.totalPaise || 0) / 100).toFixed(2)}</div>
                              <div className="text-[10px] text-zinc-400">{o.paymentMethod || 'ONLINE'}</div>
                            </td>
                            <td className="py-3 px-3">
                              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold ${getStatusPillClasses(o.status)}`}>
                                {o.status}
                              </span>
                              <span className="ml-1 font-mono text-[10px] text-zinc-400">v{o.version || 1}</span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {o.nextStep && (
                                  <button
                                    disabled={isActionPending}
                                    onClick={() => {
                                      if (o.nextStep.targetStatus === 'DELIVERED') openOrderWorkbench(o, 'picking');
                                      else handleTransition(o, o.nextStep.targetStatus);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-bold text-[11px] cursor-pointer"
                                  >
                                    {o.nextStep.label}
                                  </button>
                                )}
                                <button
                                  onClick={() => openOrderWorkbench(o, 'picking')}
                                  className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 font-semibold text-[11px] cursor-pointer"
                                >
                                  Edit / View
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredOrders.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-zinc-400">
                            No orders match current filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'fulfilment' && (
          <AdminFulfilmentHubView
            key={`fulfil-${refreshTick}`}
            token={token}
            authFetch={authFetch}
            showBanner={showBanner}
          />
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
      </main>

      {/* FULL ORDER CRUD & STEP WORKBENCH MODAL */}
      {selectedOrder && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedOrder(null);
            }}
          >
            <div
              className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 space-y-5 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Workbench Header */}
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-md bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-mono font-black text-xs">
                      {selectedOrder.tokenNumber || `TKN-${String(selectedOrder.orderNumber || '').slice(-3)}`}
                    </span>
                    <h2 className="text-base font-black font-mono">{selectedOrder.orderNumber}</h2>
                    <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold ${getStatusPillClasses(selectedOrder.status)}`}>
                      {selectedOrder.status} • v{selectedOrder.version || 1}
                    </span>
                    {selectedOrder.handoverOtp && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                        <KeyRound className="w-3 h-3" /> OTP: {selectedOrder.handoverOtp}
                      </span>
                    )}
                  </div>
                  <p className="text-zinc-500 mt-1">
                    {selectedOrder.shippingAddressSnapshot?.name} • {selectedOrder.shippingAddressSnapshot?.phone} •{' '}
                    {selectedOrder.shippingAddressSnapshot?.street}, {selectedOrder.shippingAddressSnapshot?.postalCode}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setInvoiceOrder(selectedOrder)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-900 font-semibold cursor-pointer"
                  >
                    <Receipt className="w-3.5 h-3.5" /> Tax Bill
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-900 font-semibold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Packing Slip
                  </button>
                  <button
                    onClick={() => setSelectedOrder(null)}
                    className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Visual What's Next Stepper */}
              <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800">
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PIPELINE_STAGES.map((st, idx) => {
                    const currentIdx = getPipelineIndex(selectedOrder.status);
                    const done = currentIdx > idx || (currentIdx === 5 && idx === 5);
                    const active = currentIdx === idx && currentIdx < 5;
                    return (
                      <div
                        key={st.key}
                        className={`p-2 rounded-xl border text-center transition-all ${
                          active
                            ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-zinc-950 dark:border-white font-bold'
                            : done
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold'
                              : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-400'
                        }`}
                      >
                        <div className="text-[10px] font-mono">0{idx + 1}</div>
                        <div className="text-[11px] truncate">{st.label}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Workbench Sub-Tabs */}
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 w-fit">
                {[
                  { id: 'picking' as WorkbenchTab, label: 'Picking & Next Step', icon: Package },
                  { id: 'edit' as WorkbenchTab, label: 'Edit Order & Items (CRUD)', icon: Edit3 },
                  { id: 'ops' as WorkbenchTab, label: 'Substitute & Return QA', icon: ArrowRightLeft },
                ].map((tb) => {
                  const Icon = tb.icon;
                  return (
                    <button
                      key={tb.id}
                      onClick={() => setWorkbenchTab(tb.id)}
                      className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                        workbenchTab === tb.id
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                          : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tb.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: PICKING & NEXT STEP */}
              {workbenchTab === 'picking' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">
                        FEFO Bin Picking Sheet — {pickingListData?.darkStore?.name || selectedOrder.storeId || 'Dark Store Hub'}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-400">
                        {pickedLines.size}/{(pickingListData?.lines || selectedOrder.items || []).length} Checked
                      </span>
                    </div>
                    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="bg-zinc-50 dark:bg-zinc-950 text-[10px] font-mono text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                            <th className="py-2 px-3 w-10">Pick</th>
                            <th className="py-2 px-3">SKU</th>
                            <th className="py-2 px-3">Qty</th>
                            <th className="py-2 px-3">Shelf Bin</th>
                            <th className="py-2 px-3">FEFO Batch Queue</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                          {(pickingListData?.lines || selectedOrder.items || []).map((ln: any, idx: number) => {
                            const key = String(ln.productId || idx);
                            const isPicked = pickedLines.has(key);
                            return (
                              <tr
                                key={key}
                                onClick={() => {
                                  const next = new Set(pickedLines);
                                  if (next.has(key)) next.delete(key);
                                  else next.add(key);
                                  setPickedLines(next);
                                }}
                                className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                              >
                                <td className="py-2 px-3">
                                  <span
                                    className={`w-5 h-5 rounded-md border inline-flex items-center justify-center ${
                                      isPicked
                                        ? 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'border-zinc-300 dark:border-zinc-700'
                                    }`}
                                  >
                                    {isPicked && <Check className="w-3 h-3" />}
                                  </span>
                                </td>
                                <td className={`py-2 px-3 font-semibold ${isPicked ? 'line-through text-zinc-400' : ''}`}>
                                  {ln.name}
                                </td>
                                <td className="py-2 px-3 font-mono font-bold">{ln.quantity}</td>
                                <td className="py-2 px-3 font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                                  {ln.binLocation || 'A1-01'}
                                </td>
                                <td className="py-2 px-3 font-mono text-[10px] text-zinc-500">
                                  {(ln.fefoBatches || []).map((b: any) => `${b.batchNumber} (${b.qtyRemaining}u)`).join(' • ') || 'Default batch'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Operator Assignments + Step Progression */}
                  <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Picker Name"
                        value={pickerName}
                        onChange={(e) => setPickerName(e.target.value)}
                        className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                      />
                      <input
                        type="text"
                        placeholder="Delivery Rider Name"
                        value={riderName}
                        onChange={(e) => setRiderName(e.target.value)}
                        className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                      />
                      <input
                        type="text"
                        placeholder="Rider Phone"
                        value={riderPhone}
                        onChange={(e) => setRiderPhone(e.target.value)}
                        className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {['CONFIRMED', 'PAID'].includes(selectedOrder.status) && (
                        <button
                          disabled={isActionPending}
                          onClick={() => handleTransition(selectedOrder, 'ACCEPTED')}
                          className="px-3.5 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 font-bold cursor-pointer"
                        >
                          Step 1: Accept Order
                        </button>
                      )}
                      {['CONFIRMED', 'PAID', 'ACCEPTED'].includes(selectedOrder.status) && (
                        <button
                          disabled={isActionPending}
                          onClick={() => handleTransition(selectedOrder, 'PACKING')}
                          className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                        >
                          Step 2: Start Picking / Packing
                        </button>
                      )}
                      {['PACKING', 'PREPARING'].includes(selectedOrder.status) && (
                        <button
                          disabled={isActionPending}
                          onClick={() => handleTransition(selectedOrder, 'PACKED')}
                          className="px-3.5 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 font-bold cursor-pointer"
                        >
                          Step 3: Mark Packed &amp; Gen OTP
                        </button>
                      )}
                      {['PACKED', 'READY_FOR_HANDOVER'].includes(selectedOrder.status) && (
                        <button
                          disabled={isActionPending}
                          onClick={() => handleTransition(selectedOrder, 'OUT_FOR_DELIVERY')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 font-bold cursor-pointer"
                        >
                          <Truck className="w-3.5 h-3.5" /> Step 4: Dispatch Rider
                        </button>
                      )}
                      {['OUT_FOR_DELIVERY', 'DISPATCHED'].includes(selectedOrder.status) && (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="4-digit OTP"
                            value={otpInput}
                            onChange={(e) => setOtpInput(e.target.value)}
                            className="w-32 p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono font-bold"
                          />
                          <button
                            disabled={isActionPending}
                            onClick={() => handleTransition(selectedOrder, 'DELIVERED', Boolean(otpInput.trim()))}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Step 5: Confirm Delivered
                          </button>
                        </div>
                      )}
                      {['PENDING_PAYMENT', 'PAID', 'CONFIRMED', 'ACCEPTED', 'PACKING', 'PACKED'].includes(selectedOrder.status) && (
                        <button
                          disabled={isActionPending}
                          onClick={handleCancelAndRestock}
                          className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 font-bold cursor-pointer ml-auto"
                        >
                          Cancel &amp; Restock
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: FULL ORDER CRUD & STOCK SYNC */}
              {workbenchTab === 'edit' && (
                <form onSubmit={handleSaveOrderEdits} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      placeholder="Recipient Name"
                      value={editDraft.name}
                      onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                      className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                    />
                    <input
                      placeholder="Recipient Phone"
                      value={editDraft.phone}
                      onChange={(e) => setEditDraft((d) => ({ ...d, phone: e.target.value }))}
                      className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                    />
                    <input
                      placeholder="Street Address"
                      value={editDraft.street}
                      onChange={(e) => setEditDraft((d) => ({ ...d, street: e.target.value }))}
                      className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 sm:col-span-2"
                    />
                    <input
                      placeholder="City"
                      value={editDraft.city}
                      onChange={(e) => setEditDraft((d) => ({ ...d, city: e.target.value }))}
                      className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        placeholder="Pincode"
                        value={editDraft.postalCode}
                        onChange={(e) => setEditDraft((d) => ({ ...d, postalCode: e.target.value }))}
                        className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-mono"
                      />
                      <select
                        value={editDraft.deliverySlot}
                        onChange={(e) => setEditDraft((d) => ({ ...d, deliverySlot: e.target.value as any }))}
                        className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-semibold"
                      >
                        <option value="MORNING">MORNING</option>
                        <option value="EVENING">EVENING</option>
                      </select>
                    </div>
                    <input
                      placeholder="Customer Delivery Note"
                      value={editDraft.deliveryNote}
                      onChange={(e) => setEditDraft((d) => ({ ...d, deliveryNote: e.target.value }))}
                      className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                    />
                    <input
                      placeholder="Internal Dark Store Notes"
                      value={editDraft.internalNotes}
                      onChange={(e) => setEditDraft((d) => ({ ...d, internalNotes: e.target.value }))}
                      className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                    />
                  </div>

                  {/* Pre-Pack Item Quantity & SKU Editor */}
                  {['PAID', 'CONFIRMED', 'ACCEPTED', 'PREPARING', 'PACKING'].includes(selectedOrder.status) && (
                    <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold">Line Items (Auto-syncs Dark Store &amp; Merchant Stock)</span>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          Subtotal: ₹
                          {(
                            editDraft.items.reduce((acc, i) => acc + i.unitPricePaise * i.quantity, 0) / 100
                          ).toFixed(2)}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {editDraft.items.map((it, idx) => (
                          <div
                            key={it.productId}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold truncate">{it.name}</div>
                              <div className="text-[10px] font-mono text-zinc-500">
                                ₹{(it.unitPricePaise / 100).toFixed(2)} / unit
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = [...editDraft.items];
                                  if (next[idx].quantity > 1) {
                                    next[idx].quantity -= 1;
                                    setEditDraft((d) => ({ ...d, items: next }));
                                  }
                                }}
                                className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-7 text-center font-mono font-bold">{it.quantity}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = [...editDraft.items];
                                  next[idx].quantity += 1;
                                  setEditDraft((d) => ({ ...d, items: next }));
                                }}
                                className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={editDraft.items.length <= 1}
                                onClick={() =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    items: d.items.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="p-1.5 text-rose-500 disabled:opacity-30 cursor-pointer ml-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {inStockCatalog.length > 0 && (
                        <div className="flex items-center gap-2 pt-1">
                          <select
                            value={addItemProductId}
                            onChange={(e) => setAddItemProductId(e.target.value)}
                            className="flex-1 p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                          >
                            {inStockCatalog.map((p) => (
                              <option key={p._id} value={p._id}>
                                {p.name} — ₹{(p.pricePaise / 100).toFixed(0)} ({p.availableStock} left)
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const prod = catalogProducts.find((p) => p._id === addItemProductId);
                              if (!prod) return;
                              setEditDraft((d) => {
                                const idx = d.items.findIndex((i) => i.productId === prod._id);
                                if (idx >= 0) {
                                  const next = [...d.items];
                                  next[idx].quantity += 1;
                                  return { ...d, items: next };
                                }
                                return {
                                  ...d,
                                  items: [
                                    ...d.items,
                                    {
                                      productId: prod._id,
                                      name: prod.name,
                                      unitPricePaise: prod.pricePaise,
                                      quantity: 1,
                                    },
                                  ],
                                };
                              });
                            }}
                            className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 font-bold hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                          >
                            + Add SKU
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    {['PENDING_PAYMENT', 'PAID', 'CONFIRMED', 'ACCEPTED', 'PACKING', 'PACKED'].includes(selectedOrder.status) && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Cancellation reason..."
                          className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 w-52"
                        />
                        <button
                          type="button"
                          disabled={isActionPending}
                          onClick={handleCancelAndRestock}
                          className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                        >
                          Cancel &amp; Restock
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isActionPending}
                      className="px-4 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 font-bold inline-flex items-center gap-1.5 cursor-pointer ml-auto"
                    >
                      <Save className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                      <span>{isActionPending ? 'Syncing...' : 'Save Order & Sync Stock'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 3: SUBSTITUTIONS & RETURN QA */}
              {workbenchTab === 'ops' && (
                <div className="space-y-4">
                  {['CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'PACKING'].includes(selectedOrder.status) && inStockCatalog.length > 0 && (
                    <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                      <div className="font-bold flex items-center gap-1.5">
                        <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-600" /> Pre-Pack Substitution Proposal (Shopper Approval Required)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={subOrigProductId}
                          onChange={(e) => setSubOrigProductId(e.target.value)}
                          className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900"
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
                          className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900"
                        >
                          {inStockCatalog.map((p) => (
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
                          className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 sm:col-span-2"
                        />
                        <button
                          disabled={isActionPending}
                          onClick={handleProposeSubstitution}
                          className="px-3.5 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 font-bold cursor-pointer"
                        >
                          Request Shopper Approval
                        </button>
                      </div>
                    </div>
                  )}

                  {['DELIVERED', 'DISPATCHED', 'OUT_FOR_DELIVERY'].includes(selectedOrder.status) &&
                    (!selectedOrder.returnInspectionStatus || selectedOrder.returnInspectionStatus === 'NONE') && (
                      <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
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

                  {!['CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'PACKING', 'DELIVERED', 'DISPATCHED', 'OUT_FOR_DELIVERY'].includes(selectedOrder.status) && (
                    <div className="p-6 text-center text-zinc-500 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
                      No substitution or return inspection actions apply to status {selectedOrder.status}.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </ModalPortal>
      )}

      {/* MANUAL / WALK-IN / PHONE ORDER CREATE MODAL */}
      {isManualOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsManualOpen(false);
            }}
          >
            <form
              onSubmit={handleCreateManualOrder}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between pb-2 border-b border-zinc-200 dark:border-zinc-800">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <PhoneCall className="w-4 h-4 text-emerald-600" /> Create Dark Store Desk / Phone Order
                </h3>
                <button type="button" onClick={() => setIsManualOpen(false)} className="text-zinc-400 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Customer Name *"
                  value={manualForm.customerName}
                  onChange={(e) => setManualForm((f) => ({ ...f, customerName: e.target.value }))}
                  className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                />
                <input
                  required
                  placeholder="Phone Number *"
                  value={manualForm.customerPhone}
                  onChange={(e) => setManualForm((f) => ({ ...f, customerPhone: e.target.value }))}
                  className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                />
                <input
                  required
                  placeholder="Street Address *"
                  value={manualForm.street}
                  onChange={(e) => setManualForm((f) => ({ ...f, street: e.target.value }))}
                  className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 sm:col-span-2"
                />
                <input
                  required
                  placeholder="City"
                  value={manualForm.city}
                  onChange={(e) => setManualForm((f) => ({ ...f, city: e.target.value }))}
                  className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                />
                <input
                  required
                  placeholder="Pincode"
                  value={manualForm.postalCode}
                  onChange={(e) => setManualForm((f) => ({ ...f, postalCode: e.target.value }))}
                  className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-mono"
                />
                <select
                  value={manualForm.paymentMethod}
                  onChange={(e) => setManualForm((f) => ({ ...f, paymentMethod: e.target.value as any }))}
                  className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-semibold"
                >
                  <option value="COD">Cash on Delivery (Confirmed Immediately)</option>
                  <option value="PAYMENT_LINK">Generate Payment Link</option>
                </select>
                <select
                  value={manualForm.storeId}
                  onChange={(e) => setManualForm((f) => ({ ...f, storeId: e.target.value }))}
                  className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-semibold"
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
                  <span className="font-bold">Items (Live Dark Store Stock)</span>
                  <button
                    type="button"
                    onClick={() =>
                      inStockCatalog[0] &&
                      setManualItems((prev) => [...prev, { productId: inStockCatalog[0]._id, quantity: '1' }])
                    }
                    className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1 cursor-pointer"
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
                      className="flex-1 p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                    >
                      {inStockCatalog.map((p) => (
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
                      className="w-16 p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-mono font-bold"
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
                disabled={isActionPending || manualItems.length === 0}
                className="w-full py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 font-bold cursor-pointer disabled:opacity-50"
              >
                {isActionPending ? 'Creating Order...' : 'Place Order & Sync Stock'}
              </button>
            </form>
          </div>
        </ModalPortal>
      )}

      <InvoiceModal
        isOpen={Boolean(invoiceOrder)}
        onClose={() => setInvoiceOrder(null)}
        order={invoiceOrder}
        viewerRole="ADMIN"
      />
    </div>
  );
};
