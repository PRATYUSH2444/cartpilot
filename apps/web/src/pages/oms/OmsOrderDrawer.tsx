import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatLocaleDate } from '../../utils/shopperDisplay';
import {
  AlertCircle,
  Barcode,
  Check,
  ClipboardList,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  History,
  MapPin,
  Minus,
  Package,
  PauseCircle,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { SmartCartCircularLoader } from '../../components/loading';
import {
  OmsOrder,
  OmsPrintJob,
  OmsStoreOption,
  OmsTimelineEvent,
  formatCurrencyPaiseExact,
  formatIstTimestamp,
  formatItemCount,
  getDisplayCustomerName,
  getDisplayPhone,
  getDisplaySlot,
  getShortAddress,
} from './oms.types';
import { OmsConfirmDialog, OmsSlaChip, OmsStatusBadge } from './oms.ui';

interface OmsOrderDrawerProps {
  order: OmsOrder | null;
  stores: OmsStoreOption[];
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onClose: () => void;
  onOrderUpdated: (updated?: OmsOrder) => void;
  onPrint: (job: OmsPrintJob) => void;
  onOpenInvoice: (order: OmsOrder) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type DrawerTab = 'summary' | 'items' | 'timeline' | 'payment';

export const OmsOrderDrawer: React.FC<OmsOrderDrawerProps> = ({
  order,
  stores,
  authFetch,
  onClose,
  onOrderUpdated,
  onPrint,
  onOpenInvoice,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('summary');
  const [revealPhone, setRevealPhone] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Fulfilment inputs
  const [pickerName, setPickerName] = useState('');
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [bagCount, setBagCount] = useState(1);

  // OTP & COD inputs
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '']);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [codRupees, setCodRupees] = useState('');
  const [otpResendCooldown, setOtpResendCooldown] = useState(0);

  // Pick checklist & short-pick state
  const [pickingLines, setPickingLines] = useState<any[]>([]);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [shortPickItem, setShortPickItem] = useState<any | null>(null);
  const [shortPickAction, setShortPickAction] = useState<
    'PARTIAL_REFUND' | 'SUBSTITUTE' | 'CANCEL'
  >('PARTIAL_REFUND');
  const [shortPickReason, setShortPickReason] = useState('Shelf stock exhausted');
  const [shortPickQty, setShortPickQty] = useState(0);
  const [substituteSkuId, setSubstituteSkuId] = useState('');

  // Store catalog & edit mode
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);
  const [isEditingItems, setIsEditingItems] = useState(false);
  const [draftItems, setDraftItems] = useState<any[]>([]);
  const [editNotes, setEditNotes] = useState('');

  // Timeline
  const [timeline, setTimeline] = useState<OmsTimelineEvent[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  // Print & confirm dialogs
  const [showPrintMenu, setShowPrintMenu] = useState(false);
  const [confirmState, setConfirmState] = useState<null | {
    kind: 'CANCEL' | 'ON_HOLD' | 'DELIVERY_FAILED';
    title: string;
    description: string;
    confirmLabel: string;
  }>(null);

  // Reassign store
  const [selectedStoreForOrder, setSelectedStoreForOrder] = useState('');

  // Return inspection
  const [returnCondition, setReturnCondition] = useState<
    'DAMAGED' | 'EXPIRED' | 'UNOPENED' | 'WRONG_ITEM'
  >('UNOPENED');
  const [returnRefundPercent, setReturnRefundPercent] = useState(100);

  useEffect(() => {
    if (!order) return;
    setActiveTab('summary');
    setRevealPhone(false);
    setConflictNotice(null);
    setErrorBanner(null);
    setPickerName(order.pickerName || '');
    setRiderName(order.riderName || '');
    setRiderPhone(order.riderPhone || '');
    setBagCount(order.bagCount || 1);
    setOtpDigits(['', '', '', '']);
    setCodRupees(((order.pricingSnapshot?.totalPaise || 0) / 100).toFixed(2));
    setSelectedStoreForOrder(order.storeId || '');
    setIsEditingItems(false);
    setShortPickItem(null);
    setEditNotes(order.deliveryNote || '');
    setDraftItems(
      (order.items || []).map((i) => ({
        productId: i.productId,
        name: i.name,
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
        packageSize: i.packageSize,
        packageUnit: i.packageUnit,
      }))
    );
  }, [order?._id, order?.version]);

  useEffect(() => {
    if (otpResendCooldown <= 0) return;
    const t = setTimeout(() => setOtpResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [otpResendCooldown]);

  const loadPickingList = useCallback(async () => {
    if (!order?._id) return;
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/picking-list`);
      if (res.ok) {
        const d = await res.json();
        setPickingLines(d.data?.items || []);
      }
    } catch {}
  }, [order?._id, authFetch]);

  const loadTimeline = useCallback(async () => {
    if (!order?._id) return;
    setTimelineLoading(true);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/timeline`);
      if (res.ok) {
        const d = await res.json();
        setTimeline(d.data || []);
      }
    } catch {
    } finally {
      setTimelineLoading(false);
    }
  }, [order?._id, authFetch]);

  const loadCatalog = useCallback(async () => {
    if (!order) return;
    try {
      const storeQuery = order.storeId ? `&storeId=${encodeURIComponent(order.storeId)}` : '';
      const res = await authFetch(`${API_BASE}/catalog?limit=60${storeQuery}`);
      if (res.ok) {
        const d = await res.json();
        setCatalogProducts(d.data || []);
      } else {
        onNotify('error', 'Unable to load store product catalog');
      }
    } catch {
      onNotify('error', 'Network error loading product catalog');
    }
  }, [order?.storeId, authFetch, onNotify]);

  useEffect(() => {
    if (!order) return;
    if (activeTab === 'items') {
      loadPickingList();
      if (catalogProducts.length === 0) loadCatalog();
    } else if (activeTab === 'timeline') {
      loadTimeline();
    }
  }, [order?._id, activeTab, loadPickingList, loadTimeline, loadCatalog, catalogProducts.length]);

  useEffect(() => {
    if (shortPickAction === 'SUBSTITUTE' && catalogProducts.length === 0) {
      loadCatalog();
    }
  }, [shortPickAction, catalogProducts.length, loadCatalog]);

  if (!order || !order._id) return null;

  const isCodCollect = order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID';
  const editableStatus = ['PENDING_PAYMENT', 'CONFIRMED', 'PICKING', 'PACKING', 'ON_HOLD'].includes(
    order.status
  );
  const allPickedOrResolved =
    order.items?.length > 0 &&
    order.items.every((i) => i.isPicked || i.substitutionStatus === 'OUT_OF_STOCK');

  const handleCopyPhone = () => {
    const num = getDisplayPhone(order, true);
    try {
      navigator.clipboard.writeText(num);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {}
  };

  const handleReloadOrder = async () => {
    setBusyAction('RELOAD');
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}`);
      if (res.ok) {
        const d = await res.json();
        setConflictNotice(null);
        setErrorBanner(null);
        onOrderUpdated(d.data);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const executeTransition = async (targetStatus: string, extra: Record<string, any> = {}) => {
    setBusyAction(targetStatus);
    setErrorBanner(null);
    setConflictNotice(null);
    try {
      const payload = {
        targetStatus,
        expectedVersion: order.version,
        idempotencyKey: `ui_${order._id}_${targetStatus}_${order.version}`,
        ...extra,
      };
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 409) {
        setConflictNotice(
          data?.error?.message ||
            'This order was updated by another operator. Reload latest version.'
        );
        return false;
      }
      if (!res.ok) {
        const msg = data?.error?.message || `Failed to move order to ${targetStatus}`;
        setErrorBanner(msg);
        onNotify('error', msg);
        return false;
      }
      onNotify('success', `${order.orderNumber} updated to ${targetStatus}`);
      onOrderUpdated(data?.data);
      return true;
    } catch {
      setErrorBanner('Network error communicating with Order Hub API');
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const handleTogglePickItem = async (item: any, nextPicked: boolean) => {
    setBusyAction(`PICK_${item.productId}`);
    setErrorBanner(null);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/pick-items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pickerName: pickerName.trim() || undefined,
          items: [
            {
              productId: item.productId,
              isPicked: nextPicked,
              pickedQuantity: nextPicked ? item.quantity : 0,
              batchNumber: item.batchNumber || undefined,
              binLocation: item.binLocation || undefined,
            },
          ],
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = d?.error?.message || 'Failed to persist pick check';
        setErrorBanner(msg);
        onNotify('error', msg);
        return;
      }
      await loadPickingList();
      onOrderUpdated(d.data);
    } finally {
      setBusyAction(null);
    }
  };

  const handleBarcodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = barcodeInput.trim().toLowerCase();
    if (!query) return;
    const match = (pickingLines.length ? pickingLines : order.items).find(
      (i: any) =>
        String(i.productId).toLowerCase() === query ||
        String(i.binLocation || '').toLowerCase() === query ||
        String(i.name || '')
          .toLowerCase()
          .includes(query)
    );
    if (!match) {
      onNotify('error', `No item matching "${barcodeInput}" in this order`);
      return;
    }
    setBarcodeInput('');
    await handleTogglePickItem(match, true);
  };

  const handleShortPickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortPickItem) return;
    if (shortPickAction === 'SUBSTITUTE' && !substituteSkuId) {
      onNotify('error', 'Select a substitute product first');
      return;
    }
    setBusyAction('SHORT_PICK');
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/short-pick`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: shortPickItem.productId,
          action: shortPickAction,
          availableQuantity: shortPickQty,
          substituteProductId: shortPickAction === 'SUBSTITUTE' ? substituteSkuId : undefined,
          reason: shortPickReason.trim() || 'Short pick adjustment',
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || 'Short-pick update failed');
        return;
      }
      onNotify('success', 'Short-pick adjustment saved');
      setShortPickItem(null);
      await loadPickingList();
      onOrderUpdated(d.data);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveItemEdits = async () => {
    if (draftItems.length === 0) {
      onNotify('error', 'Order must keep at least 1 item');
      return;
    }
    setBusyAction('EDIT_ITEMS');
    setErrorBanner(null);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedVersion: order.version,
          items: draftItems.map((d) => ({ productId: d.productId, quantity: d.quantity })),
          notes: editNotes.trim(),
        }),
      });
      const d = await res.json().catch(() => null);
      if (res.status === 409) {
        setConflictNotice(d?.error?.message || 'Version conflict. Reload order.');
        return;
      }
      if (!res.ok) {
        const msg = d?.error?.message || 'Failed to save item changes';
        setErrorBanner(msg);
        onNotify('error', msg);
        return;
      }
      setIsEditingItems(false);
      onNotify('success', 'Order items repriced & updated');
      onOrderUpdated(d.data);
    } finally {
      setBusyAction(null);
    }
  };

  const handleResendOtp = async () => {
    setBusyAction('RESEND_OTP');
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/otp/resend`, {
        method: 'POST',
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || 'Could not resend handover OTP');
        return;
      }
      setOtpResendCooldown(30);
      onNotify('success', 'Fresh 4-digit handover OTP sent to customer');
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyDeliver = async () => {
    const code = otpDigits.join('');
    if (code.length !== 4) {
      setErrorBanner('Enter all 4 digits of the customer handover OTP');
      return;
    }
    const extra: Record<string, any> = { handoverOtp: code, verifyOtp: true };
    if (isCodCollect) {
      const paise = Math.round(Number(codRupees) * 100);
      if (!Number.isFinite(paise) || paise <= 0) {
        setErrorBanner('Enter valid COD amount collected from customer');
        return;
      }
      extra.codCollectedPaise = paise;
    }
    await executeTransition('DELIVERED', extra);
  };

  const handleReassignStore = async () => {
    if (!selectedStoreForOrder) return;
    setBusyAction('REASSIGN');
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/reassign-store`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId: selectedStoreForOrder }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || 'Failed to reassign dark store');
        return;
      }
      onNotify('success', 'Order assigned to dark store');
      onOrderUpdated(d.data);
    } finally {
      setBusyAction(null);
    }
  };

  const handleInspectReturn = async () => {
    setBusyAction('RETURN_INSPECT');
    try {
      const maxPaise = order.pricingSnapshot?.totalPaise || 0;
      const refundAmountPaise = Math.round((maxPaise * returnRefundPercent) / 100);
      const res = await authFetch(`${API_BASE}/orders/${order._id}/return-inspect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          condition: returnCondition,
          refundAmountPaise,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || 'Failed to complete return inspection');
        return;
      }
      onNotify('success', 'Return inspection completed & refund processed');
      handleReloadOrder();
    } finally {
      setBusyAction(null);
    }
  };

  const draftSubtotalPaise = draftItems.reduce(
    (sum, i) => sum + (i.unitPricePaise || 0) * (i.quantity || 1),
    0
  );
  const draftDiffPaise = draftSubtotalPaise - (order.pricingSnapshot?.subtotalPaise || 0);

  return (
    <>
      <div
        className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-xs flex justify-end oms-no-print"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={`Order ${order.orderNumber || order._id} details`}
      >
        <div
          className="w-full max-w-[600px] h-[100dvh] bg-[var(--oms-surface)] border-l border-[var(--oms-line)] shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Sticky Drawer Header */}
          <div className="px-4 py-3 border-b border-[var(--oms-line)] bg-[var(--oms-surface)] flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-mono text-xs font-bold">
                  {order.tokenNumber ||
                    (order.orderNumber ? `TKN-${order.orderNumber.slice(-3)}` : 'TKN-000')}
                </span>
                <span className="font-mono text-sm font-bold text-[var(--oms-ink)]">
                  {order.orderNumber}
                </span>
                <OmsStatusBadge status={order.status} />
                <OmsSlaChip order={order} />
                <span className="font-mono text-[10px] text-[var(--oms-muted)]">
                  v{order.version}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--oms-muted)]">
                <span>{formatIstTimestamp(order.placedAt)}</span>
                <span>•</span>
                <span>{getDisplaySlot(order.deliverySlot)}</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-[var(--oms-ink)] font-medium">
                  <Store className="w-3 h-3" />
                  {order.storeName || order.storeId || 'Unassigned Store'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 relative">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowPrintMenu((s) => !s)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-xs font-medium text-[var(--oms-ink)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Print</span>
                </button>
                {showPrintMenu && (
                  <div
                    className="absolute right-0 mt-1 w-52 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] shadow-xl py-1 z-30 text-xs"
                    onMouseLeave={() => setShowPrintMenu(false)}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowPrintMenu(false);
                        onPrint({ mode: 'PACKING_SLIP_A4', orders: [order] });
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--oms-surface-2)] flex items-center gap-2 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Packing Slip (A4)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPrintMenu(false);
                        onPrint({ mode: 'PACKING_SLIP_80MM', orders: [order] });
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--oms-surface-2)] flex items-center gap-2 cursor-pointer"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      <span>Thermal Receipt (80mm)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPrintMenu(false);
                        onPrint({ mode: 'BAG_LABEL', orders: [order], bagCount });
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--oms-surface-2)] flex items-center gap-2 cursor-pointer"
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>
                        Bag Sticker ({bagCount} bag{bagCount > 1 ? 's' : ''})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPrintMenu(false);
                        onOpenInvoice(order);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--oms-surface-2)] flex items-center gap-2 border-t border-[var(--oms-line)] cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Tax Invoice Modal</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)] cursor-pointer"
                aria-label="Close drawer (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Alerts: Conflict / Errors / Legacy Store Warning */}
          {(conflictNotice ||
            errorBanner ||
            order.unassignedStore ||
            order.storeAssignmentMismatch) && (
            <div className="px-4 py-2.5 border-b border-[var(--oms-line)] space-y-2 bg-[var(--oms-surface-2)] shrink-0">
              {conflictNotice && (
                <div className="p-2.5 rounded-lg border border-[var(--oms-warn)]/40 bg-[var(--oms-warn-bg)] text-xs flex items-center justify-between gap-2">
                  <span className="text-[var(--oms-warn)] font-medium">{conflictNotice}</span>
                  <button
                    type="button"
                    onClick={handleReloadOrder}
                    className="px-2.5 py-1 rounded bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-semibold text-[11px] shrink-0 cursor-pointer inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Reload
                  </button>
                </div>
              )}
              {errorBanner && (
                <div className="p-2.5 rounded-lg border border-[var(--oms-late)]/35 bg-[var(--oms-late-bg)] text-[var(--oms-late)] text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorBanner}</span>
                </div>
              )}
              {(order.unassignedStore || order.storeAssignmentMismatch) && (
                <div className="p-2.5 rounded-lg border border-[var(--oms-warn)]/35 bg-[var(--oms-warn-bg)] text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--oms-warn)] font-medium">
                    {order.unassignedStore
                      ? 'Order is not bound to a valid dark store.'
                      : 'Delivery PIN does not match the currently assigned dark store.'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={selectedStoreForOrder}
                      onChange={(e) => setSelectedStoreForOrder(e.target.value)}
                      className="px-2 py-1 rounded border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs text-[var(--oms-ink)]"
                    >
                      <option value="">Select store...</option>
                      {stores.map((s) => (
                        <option key={s.storeId} value={s.storeId}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedStoreForOrder || busyAction === 'REASSIGN'}
                      onClick={handleReassignStore}
                      className="px-2.5 py-1 rounded bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Assign
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Drawer Sub-Tabs */}
          <div className="px-4 border-b border-[var(--oms-line)] bg-[var(--oms-surface)] flex items-center gap-1 shrink-0 overflow-x-auto">
            {[
              { id: 'summary' as DrawerTab, label: 'Summary', icon: User },
              {
                id: 'items' as DrawerTab,
                label: `Items (${order.items?.filter((i) => i.isPicked).length || 0}/${order.items?.length || 0})`,
                icon: Package,
              },
              { id: 'timeline' as DrawerTab, label: 'Timeline', icon: History },
              { id: 'payment' as DrawerTab, label: 'Payment', icon: CreditCard },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === t.id
                    ? 'border-[var(--oms-ink)] text-[var(--oms-ink)]'
                    : 'border-transparent text-[var(--oms-muted)] hover:text-[var(--oms-ink)]'
                }`}
              >
                <t.icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* Drawer Body (Independent Scroll Area) */}
          <div className="flex-1 min-h-0 oms-scroll p-4 space-y-4">
            {activeTab === 'summary' && (
              <>
                {/* Customer & Address */}
                <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-canvas)] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--oms-muted)]">
                        Recipient
                      </div>
                      <div className="text-sm font-semibold text-[var(--oms-ink)]">
                        {getDisplayCustomerName(order)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs text-[var(--oms-ink)]">
                        {getDisplayPhone(order, revealPhone)}
                      </span>
                      {order.customerRawPhone && (
                        <button
                          type="button"
                          onClick={() => setRevealPhone((r) => !r)}
                          className="p-1 rounded border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)] cursor-pointer"
                          title={revealPhone ? 'Mask phone' : 'Reveal full phone'}
                          aria-label={
                            revealPhone ? 'Mask phone number' : 'Reveal full phone number'
                          }
                        >
                          {revealPhone ? (
                            <EyeOff className="w-3 h-3" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCopyPhone}
                        className="p-1 rounded border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)] cursor-pointer"
                        title="Copy phone number"
                        aria-label="Copy phone number"
                      >
                        {copiedPhone ? (
                          <Check className="w-3 h-3 text-[var(--oms-ok)]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-xs text-[var(--oms-muted)]">
                    <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--oms-ink)]" />
                    <span>{getShortAddress(order)}</span>
                  </div>
                  {order.deliveryNote && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-[var(--oms-warn-bg)] border border-[var(--oms-warn)]/25 text-[11px] text-[var(--oms-warn)]">
                      Note: {order.deliveryNote}
                    </div>
                  )}
                  {(order.onHoldReason || order.deliveryFailedReason || order.cancelReason) && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-[var(--oms-late-bg)] border border-[var(--oms-late)]/25 text-[11px] text-[var(--oms-late)]">
                      Reason:{' '}
                      {order.onHoldReason || order.deliveryFailedReason || order.cancelReason}
                    </div>
                  )}
                </div>

                {/* Fulfilment Stage Actions */}
                <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--oms-muted)]">
                      Fulfilment Actions
                    </h4>
                    <span className="text-[11px] text-[var(--oms-muted)] oms-tabular">
                      {formatItemCount(order.items)} ·{' '}
                      {formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}
                    </span>
                  </div>

                  {order.status === 'PENDING_PAYMENT' && (
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => executeTransition('CONFIRMED')}
                      className="w-full py-2 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50"
                    >
                      Accept &amp; Confirm Order
                    </button>
                  )}

                  {(order.status === 'CONFIRMED' || order.status === 'ON_HOLD') && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] text-[var(--oms-muted)] mb-1">
                          Assign Shelf Picker (optional)
                        </label>
                        <input
                          type="text"
                          value={pickerName}
                          onChange={(e) => setPickerName(e.target.value)}
                          placeholder="Enter staff name..."
                          className="w-full px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs text-[var(--oms-ink)]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={!!busyAction}
                        onClick={() =>
                          executeTransition('PICKING', {
                            pickerName: pickerName.trim() || undefined,
                          })
                        }
                        className="w-full py-2 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50"
                      >
                        Start Picking
                      </button>
                    </div>
                  )}

                  {(order.status === 'PICKING' || order.status === 'PACKING') && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--oms-canvas)] border border-[var(--oms-line)] text-xs">
                        <span>
                          Picked lines:{' '}
                          <strong className="oms-tabular">
                            {
                              order.items.filter(
                                (i) => i.isPicked || i.substitutionStatus === 'OUT_OF_STOCK'
                              ).length
                            }{' '}
                            / {order.items.length}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('items')}
                          className="text-xs font-semibold text-[var(--oms-info)] hover:underline cursor-pointer"
                        >
                          Open Pick Checklist →
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="text-[11px] text-[var(--oms-muted)] shrink-0">
                          Sealed Bags:
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={bagCount}
                          onChange={(e) => setBagCount(Math.max(1, Number(e.target.value) || 1))}
                          className="w-20 px-2.5 py-1 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs font-mono text-[var(--oms-ink)]"
                        />
                      </div>

                      {order.status === 'PICKING' && (
                        <button
                          type="button"
                          disabled={!!busyAction}
                          onClick={() =>
                            executeTransition('PACKING', {
                              pickerName: pickerName.trim() || undefined,
                            })
                          }
                          className="w-full py-2 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface-2)] hover:bg-[var(--oms-line)] text-xs font-semibold text-[var(--oms-ink)] cursor-pointer"
                        >
                          Move to Packing Station
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={!!busyAction || !allPickedOrResolved}
                        onClick={() => executeTransition('PACKED', { bagCount })}
                        title={
                          allPickedOrResolved
                            ? 'Mark order packed'
                            : 'Verify all items picked or short-picked in Items tab first'
                        }
                        className="w-full py-2 rounded-lg bg-[var(--oms-ok)] text-white text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Verify Picked &amp; Mark Packed ({bagCount} bag{bagCount > 1 ? 's' : ''})
                      </button>
                    </div>
                  )}

                  {(order.status === 'PACKED' || order.status === 'DELIVERY_FAILED') && (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--oms-muted)] mb-1">
                            Rider Name *
                          </label>
                          <input
                            type="text"
                            value={riderName}
                            onChange={(e) => setRiderName(e.target.value)}
                            placeholder="Assigned rider name..."
                            className="w-full px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs text-[var(--oms-ink)]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--oms-muted)] mb-1">
                            Rider Phone *
                          </label>
                          <input
                            type="tel"
                            value={riderPhone}
                            onChange={(e) => setRiderPhone(e.target.value)}
                            placeholder="+91 9XXXXXXXXX"
                            className="w-full px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs text-[var(--oms-ink)]"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!!busyAction || !riderName.trim() || !riderPhone.trim()}
                        onClick={() =>
                          executeTransition('OUT_FOR_DELIVERY', {
                            riderName: riderName.trim(),
                            riderPhone: riderPhone.trim(),
                          })
                        }
                        className="w-full py-2 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Dispatch with Rider</span>
                      </button>
                    </div>
                  )}

                  {order.status === 'OUT_FOR_DELIVERY' && (
                    <div className="space-y-3">
                      <div className="p-2.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[var(--oms-ink)]">
                            Rider: {order.riderName || 'Assigned'}
                          </div>
                          <div className="text-[11px] text-[var(--oms-muted)] font-mono">
                            {order.riderPhone || 'Phone unavailable'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={otpResendCooldown > 0 || busyAction === 'RESEND_OTP'}
                          onClick={handleResendOtp}
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-[11px] font-semibold text-[var(--oms-ink)] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          <span>
                            {otpResendCooldown > 0
                              ? `Resend (${otpResendCooldown}s)`
                              : 'Resend OTP'}
                          </span>
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-semibold text-[var(--oms-ink)]">
                            Customer 4-Digit Handover OTP
                          </label>
                          <span className="text-[10px] text-[var(--oms-muted)] oms-tabular">
                            Attempts: {order.handoverOtpAttempts || 0} / 5
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--oms-muted)]">
                          Ask the customer for the 4-digit OTP displayed in their SMARTCART app/SMS.
                          Operators never view customer OTPs.
                        </p>
                        <div className="flex items-center gap-2">
                          {otpDigits.map((digit, idx) => (
                            <input
                              key={idx}
                              ref={(el) => {
                                otpRefs.current[idx] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              maxLength={1}
                              value={digit}
                              onPaste={(e) => {
                                const text = e.clipboardData
                                  .getData('text')
                                  .replace(/\D/g, '')
                                  .slice(0, 4);
                                if (text.length > 0) {
                                  e.preventDefault();
                                  const next = ['', '', '', ''];
                                  for (let i = 0; i < text.length; i++) next[i] = text[i];
                                  setOtpDigits(next);
                                  otpRefs.current[Math.min(3, text.length)]?.focus();
                                }
                              }}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, '').slice(-1);
                                const next = [...otpDigits];
                                next[idx] = val;
                                setOtpDigits(next);
                                if (val && idx < 3) otpRefs.current[idx + 1]?.focus();
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
                                  otpRefs.current[idx - 1]?.focus();
                                }
                              }}
                              aria-label={`OTP digit ${idx + 1}`}
                              className="w-11 h-11 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-center font-mono text-base font-bold text-[var(--oms-ink)] focus:outline-none focus:border-[var(--oms-ink)]"
                            />
                          ))}
                        </div>
                      </div>

                      {isCodCollect && (
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--oms-warn)] mb-1">
                            COD Cash / UPI Collected (₹) — Expected{' '}
                            {formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={codRupees}
                            onChange={(e) => setCodRupees(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-[var(--oms-warn)]/40 bg-[var(--oms-canvas)] font-mono text-xs font-semibold text-[var(--oms-ink)]"
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!!busyAction || otpDigits.join('').length !== 4}
                        onClick={handleVerifyDeliver}
                        className="w-full py-2 rounded-lg bg-[var(--oms-ok)] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Verify Handover OTP &amp; Mark Delivered</span>
                      </button>
                    </div>
                  )}

                  {order.status === 'RETURN_REQUESTED' && (
                    <div className="space-y-2.5 p-3 rounded-lg border border-[var(--oms-warn)]/30 bg-[var(--oms-warn-bg)]">
                      <div className="text-xs font-semibold text-[var(--oms-warn)]">
                        Return Inspection Required
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={returnCondition}
                          onChange={(e) => setReturnCondition(e.target.value as any)}
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs"
                        >
                          <option value="UNOPENED">Unopened / Restockable</option>
                          <option value="WRONG_ITEM">Wrong Item Delivered</option>
                          <option value="EXPIRED">Expired Batch</option>
                          <option value="DAMAGED">Damaged</option>
                        </select>
                        <select
                          value={returnRefundPercent}
                          onChange={(e) => setReturnRefundPercent(Number(e.target.value))}
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs"
                        >
                          <option value={100}>100% Refund</option>
                          <option value={50}>50% Partial Refund</option>
                          <option value={0}>0% (Reject Refund)</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={!!busyAction}
                        onClick={handleInspectReturn}
                        className="w-full py-1.5 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold cursor-pointer"
                      >
                        Complete Return QA
                      </button>
                    </div>
                  )}

                  {/* Secondary Hold / Fail / Cancel Strip */}
                  {!['DELIVERED', 'CANCELLED', 'REFUNDED', 'RETURNED'].includes(order.status) && (
                    <div className="pt-2 border-t border-[var(--oms-line)] flex flex-wrap items-center gap-2">
                      {order.status !== 'ON_HOLD' && order.status !== 'OUT_FOR_DELIVERY' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              kind: 'ON_HOLD',
                              title: 'Put Order On Hold',
                              description: `Pause fulfilment for ${order.orderNumber}. Stock stays reserved until resumed or cancelled.`,
                              confirmLabel: 'Place On Hold',
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[11px] font-medium text-[var(--oms-warn)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                          <span>Hold</span>
                        </button>
                      )}
                      {order.status === 'OUT_FOR_DELIVERY' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              kind: 'DELIVERY_FAILED',
                              title: 'Mark Delivery Failed',
                              description: `Record delivery failure for ${order.orderNumber} (e.g., customer unreachable / refused). Moves order to Exceptions for re-attempt or cancellation.`,
                              confirmLabel: 'Record Failure',
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-warn)]/40 hover:bg-[var(--oms-warn-bg)] text-[11px] font-medium text-[var(--oms-warn)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Delivery Failed</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            kind: 'CANCEL',
                            title: `Cancel Order ${order.orderNumber}`,
                            description:
                              'Cancelling releases reserved dark-store inventory, voids uncompleted deliveries, and records a mandatory audit reason.',
                            confirmLabel: 'Cancel Order',
                          })
                        }
                        className="ml-auto px-2.5 py-1.5 rounded-lg border border-[var(--oms-late)]/35 hover:bg-[var(--oms-late-bg)] text-[11px] font-medium text-[var(--oms-late)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel Order</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Compact Items Preview */}
                <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--oms-ink)]">
                      Order Line Summary
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('items')}
                      className="text-[11px] font-semibold text-[var(--oms-info)] hover:underline cursor-pointer"
                    >
                      Manage / Pick Items →
                    </button>
                  </div>
                  <div className="divide-y divide-[var(--oms-line)]">
                    {order.items.map((item, idx) => (
                      <div
                        key={idx}
                        className="py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              item.isPicked
                                ? 'bg-[var(--oms-ok)]'
                                : item.substitutionStatus === 'OUT_OF_STOCK'
                                  ? 'bg-[var(--oms-late)]'
                                  : 'bg-[var(--oms-line)]'
                            }`}
                          />
                          <span className="truncate font-medium text-[var(--oms-ink)]">
                            {item.name}
                          </span>
                          {item.binLocation && (
                            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-[var(--oms-surface-2)] text-[var(--oms-muted)]">
                              {item.binLocation}
                            </span>
                          )}
                        </div>
                        <div className="shrink-0 font-mono text-[11px] text-[var(--oms-ink)] oms-tabular">
                          x{item.quantity} · {formatCurrencyPaiseExact(item.subtotalPaise)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'items' && (
              <div className="space-y-3">
                {/* Barcode Quick Check + Edit Mode Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <form onSubmit={handleBarcodeSubmit} className="flex-1 min-w-[200px] relative">
                    <Barcode className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      placeholder="Scan barcode, bin (A-01), or SKU name & press Enter..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs text-[var(--oms-ink)]"
                    />
                  </form>

                  {editableStatus && (
                    <button
                      type="button"
                      onClick={() => setIsEditingItems((e) => !e)}
                      className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-xs font-semibold text-[var(--oms-ink)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{isEditingItems ? 'Cancel Edit' : 'Modify Items'}</span>
                    </button>
                  )}
                </div>

                {isEditingItems ? (
                  <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-canvas)] p-3.5 space-y-3">
                    <div className="text-xs font-semibold text-[var(--oms-ink)]">
                      Edit Quantities &amp; Reprice (Live Server Quote)
                    </div>
                    <div className="space-y-2">
                      {draftItems.map((d, idx) => (
                        <div
                          key={d.productId}
                          className="p-2 rounded-lg bg-[var(--oms-surface)] border border-[var(--oms-line)] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium truncate text-[var(--oms-ink)]">
                              {d.name}
                            </div>
                            <div className="text-[11px] text-[var(--oms-muted)] font-mono">
                              {formatCurrencyPaiseExact(d.unitPricePaise)} each
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setDraftItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, quantity: Math.max(1, row.quantity - 1) }
                                      : row
                                  )
                                )
                              }
                              className="p-1 rounded border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center font-mono font-bold">
                              {d.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, quantity: row.quantity + 1 } : row
                                  )
                                )
                              }
                              className="p-1 rounded border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1 rounded text-[var(--oms-late)] hover:bg-[var(--oms-late-bg)] cursor-pointer ml-1"
                              title="Remove line item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {catalogProducts.length > 0 && (
                      <div>
                        <label className="block text-[11px] text-[var(--oms-muted)] mb-1">
                          Add SKU from Dark Store
                        </label>
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            const prod = catalogProducts.find((p) => p._id === e.target.value);
                            if (prod && !draftItems.some((d) => d.productId === prod._id)) {
                              setDraftItems((prev) => [
                                ...prev,
                                {
                                  productId: prod._id,
                                  name: prod.name,
                                  quantity: 1,
                                  unitPricePaise: prod.pricePaise,
                                  packageSize: prod.packageSize,
                                  packageUnit: prod.packageUnit,
                                },
                              ]);
                            }
                            e.target.value = '';
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs"
                        >
                          <option value="">+ Add catalog SKU...</option>
                          {catalogProducts.map((p) => (
                            <option key={p._id} value={p._id}>
                              {p.name} ({p.packageSize} {p.packageUnit}) —{' '}
                              {formatCurrencyPaiseExact(p.pricePaise)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] text-[var(--oms-muted)] mb-1">
                        Customer / Packing Note
                      </label>
                      <input
                        type="text"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs"
                      />
                    </div>

                    <div className="p-2.5 rounded-lg bg-[var(--oms-surface)] border border-[var(--oms-line)] flex items-center justify-between text-xs">
                      <span>Subtotal Diff Preview:</span>
                      <span
                        className={`font-mono font-bold ${
                          draftDiffPaise === 0
                            ? 'text-[var(--oms-muted)]'
                            : draftDiffPaise > 0
                              ? 'text-[var(--oms-warn)]'
                              : 'text-[var(--oms-ok)]'
                        }`}
                      >
                        {draftDiffPaise >= 0 ? '+' : ''}
                        {formatCurrencyPaiseExact(draftDiffPaise)} (New items subtotal:{' '}
                        {formatCurrencyPaiseExact(draftSubtotalPaise)})
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={busyAction === 'EDIT_ITEMS'}
                      onClick={handleSaveItemEdits}
                      className="w-full py-2 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save &amp; Reprice Order</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(pickingLines.length ? pickingLines : order.items).map(
                      (item: any, idx: number) => (
                        <div
                          key={`${item.productId}_${idx}`}
                          className={`p-3 rounded-xl border transition-colors ${
                            item.isPicked
                              ? 'border-[var(--oms-ok)]/35 bg-[var(--oms-ok-bg)]/40'
                              : item.substitutionStatus === 'OUT_OF_STOCK'
                                ? 'border-[var(--oms-late)]/35 bg-[var(--oms-late-bg)]/40'
                                : 'border-[var(--oms-line)] bg-[var(--oms-surface)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                              <input
                                type="checkbox"
                                checked={!!item.isPicked}
                                disabled={
                                  !editableStatus || busyAction === `PICK_${item.productId}`
                                }
                                onChange={(e) => handleTogglePickItem(item, e.target.checked)}
                                className="mt-1 w-4 h-4 accent-[var(--oms-ink)] cursor-pointer"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[var(--oms-ink)]">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-[var(--oms-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                                  <span className="font-mono">
                                    Qty: <strong>{item.quantity}</strong>
                                  </span>
                                  {item.packageSize && (
                                    <span>
                                      ({item.packageSize} {item.packageUnit})
                                    </span>
                                  )}
                                  <span className="font-mono px-1.5 rounded bg-[var(--oms-surface-2)] text-[var(--oms-ink)]">
                                    Bin: {item.binLocation || 'A-01'}
                                  </span>
                                  {item.batchNumber && (
                                    <span className="font-mono">Batch: {item.batchNumber}</span>
                                  )}
                                  {item.expiryDate && (
                                    <span className="font-mono">
                                      Exp: {formatLocaleDate(item.expiryDate)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </label>

                            <div className="text-right shrink-0 space-y-1">
                              <div className="font-mono text-xs font-bold text-[var(--oms-ink)]">
                                {formatCurrencyPaiseExact(item.subtotalPaise)}
                              </div>
                              {editableStatus &&
                                !item.isPicked &&
                                item.substitutionStatus !== 'OUT_OF_STOCK' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShortPickItem(item);
                                      setShortPickAction('PARTIAL_REFUND');
                                      setShortPickQty(0);
                                    }}
                                    className="text-[10px] font-semibold text-[var(--oms-warn)] hover:underline cursor-pointer"
                                  >
                                    Short-Pick / Sub
                                  </button>
                                )}
                            </div>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}

                {shortPickItem && (
                  <form
                    onSubmit={handleShortPickSubmit}
                    className="rounded-xl border border-[var(--oms-warn)]/40 bg-[var(--oms-warn-bg)] p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--oms-warn)]">
                        Short-Pick Resolution: {shortPickItem.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShortPickItem(null)}
                        className="text-[var(--oms-muted)] hover:text-[var(--oms-ink)] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={shortPickAction}
                        onChange={(e) => setShortPickAction(e.target.value as any)}
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)]"
                      >
                        <option value="PARTIAL_REFUND">Out of Stock &amp; Partial Refund</option>
                        <option value="SUBSTITUTE">Substitute Alternative SKU</option>
                        <option value="CANCEL">Cancel Full Order</option>
                      </select>
                      {shortPickAction === 'PARTIAL_REFUND' && (
                        <input
                          type="number"
                          min={0}
                          max={Math.max(0, (shortPickItem.quantity || 1) - 1)}
                          value={shortPickQty}
                          onChange={(e) =>
                            setShortPickQty(Math.max(0, Number(e.target.value) || 0))
                          }
                          placeholder="Available qty picked"
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)]"
                        />
                      )}
                      {shortPickAction === 'SUBSTITUTE' && (
                        <select
                          value={substituteSkuId}
                          onChange={(e) => setSubstituteSkuId(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)]"
                        >
                          <option value="">Choose substitute SKU...</option>
                          {catalogProducts
                            .filter((p) => p._id !== shortPickItem.productId)
                            .map((p) => (
                              <option key={p._id} value={p._id}>
                                {p.name} ({formatCurrencyPaiseExact(p.pricePaise)})
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                    <input
                      type="text"
                      value={shortPickReason}
                      onChange={(e) => setShortPickReason(e.target.value)}
                      placeholder="Audit reason..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)]"
                    />
                    <button
                      type="submit"
                      disabled={busyAction === 'SHORT_PICK'}
                      className="w-full py-1.5 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-semibold cursor-pointer"
                    >
                      Confirm Short-Pick Adjustment
                    </button>
                  </form>
                )}
              </div>
            )}

            {activeTab === 'timeline' && (
              <div className="space-y-2.5">
                {timelineLoading ? (
                  <div className="py-8 flex justify-center text-[var(--oms-muted)]">
                    <SmartCartCircularLoader size="md" label="Loading timeline..." />
                  </div>
                ) : timeline.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--oms-muted)] border border-[var(--oms-line)] rounded-xl">
                    No immutable audit events logged for this order yet.
                  </div>
                ) : (
                  timeline.map((evt) => (
                    <div
                      key={evt._id}
                      className="p-3 rounded-xl border border-[var(--oms-line)] bg-[var(--oms-canvas)] space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[var(--oms-ink)]">
                          {evt.eventType}
                        </span>
                        <span className="text-[11px] text-[var(--oms-muted)]">
                          {formatIstTimestamp(evt.timestamp)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--oms-muted)] flex items-center gap-2">
                        <span>Actor: {evt.actorName || evt.actorRole || 'System'}</span>
                        {evt.metadata?.targetStatus && <span>→ {evt.metadata.targetStatus}</span>}
                        {evt.metadata?.reason && <span>· {evt.metadata.reason}</span>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'payment' && (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-canvas)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--oms-muted)]">Method</span>
                    <span className="font-mono font-bold text-[var(--oms-ink)]">
                      {order.paymentMethod || order.paymentDetails?.method || 'ONLINE'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--oms-muted)]">Payment Status</span>
                    <span className="font-mono font-semibold text-[var(--oms-ok)]">
                      {order.paymentStatus || order.paymentDetails?.status || 'VERIFIED'}
                    </span>
                  </div>
                  {(order.paymentDetails?.razorpayPaymentId ||
                    order.paymentDetails?.gatewayPaymentId) && (
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--oms-muted)]">Gateway Ref</span>
                      <span className="font-mono text-[11px]">
                        {order.paymentDetails.razorpayPaymentId ||
                          order.paymentDetails.gatewayPaymentId}
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-3.5 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[var(--oms-muted)]">Items Subtotal</span>
                    <span className="font-mono">
                      {formatCurrencyPaiseExact(order.pricingSnapshot?.subtotalPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--oms-muted)]">Delivery &amp; Handling</span>
                    <span className="font-mono">
                      {formatCurrencyPaiseExact(
                        (order.pricingSnapshot?.deliveryFeePaise || 0) +
                          (order.pricingSnapshot?.platformFeePaise || 0)
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--oms-muted)]">Taxes</span>
                    <span className="font-mono">
                      {formatCurrencyPaiseExact(order.pricingSnapshot?.taxPaise)}
                    </span>
                  </div>
                  {(order.pricingSnapshot?.discountPaise || 0) > 0 && (
                    <div className="flex justify-between text-[var(--oms-ok)]">
                      <span>Discount</span>
                      <span className="font-mono">
                        -{formatCurrencyPaiseExact(order.pricingSnapshot?.discountPaise)}
                      </span>
                    </div>
                  )}
                  {(order.refundedAmountPaise || 0) > 0 && (
                    <div className="flex justify-between text-[var(--oms-late)]">
                      <span>Refunded Amount</span>
                      <span className="font-mono">
                        -{formatCurrencyPaiseExact(order.refundedAmountPaise)}
                      </span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-[var(--oms-line)] flex justify-between text-sm font-bold">
                    <span>Grand Total</span>
                    <span className="font-mono">
                      {formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenInvoice(order)}
                  className="w-full py-2 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] font-semibold text-xs text-[var(--oms-ink)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Open Official Tax Invoice</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <OmsConfirmDialog
        open={!!confirmState}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        tone={confirmState?.kind === 'CANCEL' ? 'danger' : 'neutral'}
        requireReason
        busy={!!busyAction}
        onCancel={() => setConfirmState(null)}
        onConfirm={async (reason) => {
          if (!confirmState) return;
          const ok = await executeTransition(
            confirmState.kind === 'CANCEL'
              ? 'CANCELLED'
              : confirmState.kind === 'ON_HOLD'
                ? 'ON_HOLD'
                : 'DELIVERY_FAILED',
            { reason }
          );
          if (ok) setConfirmState(null);
        }}
      />
    </>
  );
};
