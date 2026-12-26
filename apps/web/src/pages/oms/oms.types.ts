export type OmsSectionId =
  | 'today'
  | 'orders'
  | 'picking'
  | 'packing'
  | 'dispatch'
  | 'inventory'
  | 'exceptions'
  | 'history'
  | 'reports'
  | 'settings';

export interface OmsOrderItem {
  productId: string;
  name: string;
  packageSize?: string | number;
  packageUnit?: string;
  imageUrl?: string;
  quantity: number;
  unitPricePaise: number;
  subtotalPaise: number;
  substitutionStatus?: 'NONE' | 'PENDING_SUBSTITUTION' | 'SUBSTITUTED' | 'OUT_OF_STOCK';
  substituteProductId?: string;
  substituteProductName?: string;
  substitutePriceDiffPaise?: number;
  isPicked?: boolean;
  pickedQuantity?: number;
  pickedBy?: string;
  pickedAt?: string;
  shortageReason?: string;
  batchNumber?: string;
  binLocation?: string;
}

export interface OmsOrder {
  _id: string;
  orderNumber: string;
  tokenNumber?: string;
  version: number;
  userId?: string;
  storeId?: string;
  storeName?: string;
  status: string;
  statusLabel?: string;
  fulfilmentStage?: string;
  deliverySlot?: string;
  deliverySlotLabel?: string;
  deliveryNote?: string;
  placedAt: string;
  createdAt?: string;
  updatedAt?: string;
  expectedDispatchBy?: string;
  expectedDeliveryBy?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  onHoldReason?: string;
  deliveryFailedReason?: string;
  deliveryFailedAt?: string;
  customerName?: string;
  customerPhone?: string;
  customerRawPhone?: string;
  customerMaskedPhone?: string;
  customerEmail?: string;
  shippingAddressSnapshot?: {
    name?: string;
    phone?: string;
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    label?: string;
    landmark?: string;
  };
  items: OmsOrderItem[];
  pricingSnapshot: {
    subtotalPaise: number;
    taxPaise?: number;
    deliveryFeePaise?: number;
    platformFeePaise?: number;
    discountPaise?: number;
    totalPaise: number;
    currency?: string;
    couponCode?: string;
  };
  paymentMethod?: string;
  paymentStatus?: string;
  paymentDetails?: {
    method?: string;
    status?: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    gatewayPaymentId?: string;
    refundedPaise?: number;
  };
  refundedAmountPaise?: number;
  codCollectedPaise?: number;
  walletAmountPaidPaise?: number;
  pickerName?: string;
  riderName?: string;
  riderPhone?: string;
  bagCount?: number;
  packedByName?: string;
  modifiedByName?: string;
  handoverOtpRequired?: boolean;
  handoverOtpVerified?: boolean;
  handoverOtpExpiresAt?: string;
  handoverOtpAttempts?: number;
  handoverOtpLastSentAt?: string;
  slaSeverity?: 'on_track' | 'warning' | 'late' | 'closed';
  ageMinutes?: number;
  pickedCount?: number;
  totalLines?: number;
  unassignedStore?: boolean;
  storeAssignmentMismatch?: boolean;
  returnInspection?: {
    reason?: string;
    condition?: string;
    status?: string;
    refundAmountPaise?: number;
  };
}

export interface OmsSummary {
  totalOrders: number;
  activeOrders: number;
  newOrders: number;
  accepted: number;
  picking: number;
  packing: number;
  ready: number;
  packed: number;
  outForDelivery: number;
  delivered: number;
  cancelled: number;
  onHold: number;
  deliveryFailed: number;
  lateCount: number;
  exceptionsCount: number;
  todayOrders: number;
  todayDelivered: number;
  todayRevenuePaise: number;
  pendingApprovals: number;
  pendingSubstitutions: number;
}

export interface OmsStoreOption {
  storeId: string;
  name: string;
  city?: string;
  pincodes?: string[];
  legalName?: string;
  gstin?: string;
  fssaiNumber?: string;
}

export interface OmsTimelineEvent {
  _id: string;
  eventType: string;
  actorId?: string;
  actorRole?: string;
  actorName?: string;
  timestamp: string;
  metadata?: Record<string, any>;
}

export interface OmsPrintJob {
  mode: 'PACKING_SLIP_A4' | 'PACKING_SLIP_80MM' | 'BAG_LABEL' | 'RUN_SHEET' | 'BATCH_SLIPS';
  orders: OmsOrder[];
  bagCount?: number;
}

export function formatCurrencyPaise(paise?: number | null): string {
  const value = (paise ?? 0) / 100;
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCurrencyPaiseExact(paise?: number | null): string {
  const value = (paise ?? 0) / 100;
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatHumanDuration(fromIso?: string | null): string {
  if (!fromIso) return '—';
  const diffMs = Math.max(0, Date.now() - new Date(fromIso).getTime());
  const totalMins = Math.floor(diffMs / 60000);
  if (totalMins < 1) return '< 1m';
  if (totalMins < 60) return `${totalMins}m`;
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours < 24) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

export function formatIstTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatIstDateOnly(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatItemCount(items?: OmsOrderItem[]): string {
  const lineCount = items?.length ?? 0;
  if (lineCount === 1) return '1 item';
  return `${lineCount} items`;
}

export function getDisplaySlot(slot?: string): string {
  if (!slot) return 'EXPRESS';
  const upper = slot.toUpperCase();
  if (upper === 'MORNING') return 'Morning (6–10 AM)';
  if (upper === 'EVENING') return 'Evening (5–9 PM)';
  return upper;
}

export function getDisplayCustomerName(order: OmsOrder): string {
  return order.customerName?.trim() || order.shippingAddressSnapshot?.name?.trim() || 'Customer';
}

export function getDisplayPhone(order: OmsOrder, revealed = false): string {
  if (revealed && order.customerRawPhone) return order.customerRawPhone;
  return (
    order.customerMaskedPhone ||
    order.customerPhone ||
    order.shippingAddressSnapshot?.phone ||
    'Phone unavailable'
  );
}

export function getShortAddress(order: OmsOrder): string {
  const a = order.shippingAddressSnapshot;
  if (!a) return 'Address unavailable';
  const parts = [a.street, a.city].filter(Boolean);
  const base = parts.join(', ');
  return a.postalCode ? `${base} - ${a.postalCode}` : base || 'India';
}

export interface StatusMeta {
  label: string;
  tone: 'ok' | 'warn' | 'late' | 'neutral' | 'info';
  step: number;
}

export const ORDER_STATUS_META: Record<string, StatusMeta> = {
  PENDING_PAYMENT: { label: 'New · Unpaid', tone: 'warn', step: 1 },
  CONFIRMED: { label: 'Accepted · New', tone: 'info', step: 2 },
  PICKING: { label: 'Picking', tone: 'warn', step: 3 },
  PACKING: { label: 'Packing', tone: 'warn', step: 3 },
  PACKED: { label: 'Ready · Packed', tone: 'ok', step: 4 },
  OUT_FOR_DELIVERY: { label: 'Dispatched', tone: 'info', step: 5 },
  DELIVERED: { label: 'Delivered', tone: 'ok', step: 6 },
  DELIVERY_FAILED: { label: 'Delivery Failed', tone: 'late', step: 5 },
  ON_HOLD: { label: 'On Hold', tone: 'warn', step: 2 },
  CANCELLED: { label: 'Cancelled', tone: 'late', step: 0 },
  REFUNDED: { label: 'Refunded', tone: 'neutral', step: 0 },
  RETURN_REQUESTED: { label: 'Return Req', tone: 'warn', step: 6 },
  RETURNED: { label: 'Returned', tone: 'neutral', step: 6 },
};

export function getStatusMeta(status?: string): StatusMeta {
  return (
    ORDER_STATUS_META[status || ''] || {
      label: status || 'Unknown',
      tone: 'neutral',
      step: 1,
    }
  );
}

export function getPrimaryNextAction(order: OmsOrder): {
  label: string;
  targetStatus: string | null;
  requiresDrawer?: boolean;
} {
  switch (order.status) {
    case 'PENDING_PAYMENT':
      return { label: 'Accept Order', targetStatus: 'CONFIRMED' };
    case 'CONFIRMED':
      return { label: 'Start Picking', targetStatus: 'PICKING' };
    case 'PICKING': {
      const total = order.items?.length || 0;
      const picked =
        order.items?.filter((i) => i.isPicked || i.substitutionStatus === 'OUT_OF_STOCK').length ||
        0;
      if (total > 0 && picked < total) {
        return { label: `Pick (${picked}/${total})`, targetStatus: 'PACKED', requiresDrawer: true };
      }
      return { label: 'Move to Packing', targetStatus: 'PACKING' };
    }
    case 'PACKING': {
      const total = order.items?.length || 0;
      const picked =
        order.items?.filter((i) => i.isPicked || i.substitutionStatus === 'OUT_OF_STOCK').length ||
        0;
      if (total > 0 && picked < total) {
        return { label: `Pick (${picked}/${total})`, targetStatus: 'PACKED', requiresDrawer: true };
      }
      return { label: 'Mark Packed', targetStatus: 'PACKED' };
    }
    case 'PACKED':
      if (!order.riderName?.trim() || !order.riderPhone?.trim()) {
        return {
          label: 'Assign Rider & Dispatch',
          targetStatus: 'OUT_FOR_DELIVERY',
          requiresDrawer: true,
        };
      }
      return { label: 'Dispatch Rider', targetStatus: 'OUT_FOR_DELIVERY' };
    case 'OUT_FOR_DELIVERY':
      return { label: 'Verify OTP', targetStatus: 'DELIVERED', requiresDrawer: true };
    case 'ON_HOLD':
      return { label: 'Resume Picking', targetStatus: 'PICKING' };
    case 'DELIVERY_FAILED':
      return {
        label: 'Re-attempt Dispatch',
        targetStatus: 'OUT_FOR_DELIVERY',
        requiresDrawer: true,
      };
    default:
      return { label: 'View', targetStatus: null, requiresDrawer: true };
  }
}

export function playNotificationBeep(volumePercent = 65): void {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.14);
    const vol = Math.max(0.05, Math.min(1, volumePercent / 100)) * 0.12;
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
    setTimeout(() => ctx.close().catch(() => {}), 300);
  } catch {}
}

export interface OmsResolvedProductRef {
  productId: string;
  name: string;
  packLabel: string;
  category: string;
  lowStockThreshold: number;
}

export interface NormalizedOmsInventoryItem {
  rowKey: string;
  productId: string;
  name: string;
  packLabel: string;
  category: string;
  supplierName: string;
  binLocation: string;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  primaryBatchNumber: string;
  primaryBatchExpiry: string;
  batchCount: number;
  raw: any;
}

export interface NormalizedOmsLedgerEntry {
  rowKey: string;
  timestamp: string;
  type: string;
  productName: string;
  packLabel: string;
  batchNumber: string;
  delta: number;
  onHandBefore?: number;
  onHandAfter?: number;
  reason: string;
}

export interface NormalizedOmsShipmentLine {
  productId: string;
  name: string;
  packLabel: string;
  qty: number;
  binLocation: string;
}

export function resolveOmsProductRef(record: any): OmsResolvedProductRef {
  const prodObj =
    record?.productId && typeof record.productId === 'object' ? record.productId : null;
  const productId =
    typeof record?.productId === 'string'
      ? record.productId
      : prodObj?._id
        ? String(prodObj._id)
        : '';

  const explicitName =
    typeof record?.productName === 'string'
      ? record.productName
      : typeof record?.name === 'string'
        ? record.name
        : '';

  const name =
    explicitName.trim() ||
    (typeof prodObj?.name === 'string' ? prodObj.name.trim() : '') ||
    (productId ? `SKU-${productId.slice(-6).toUpperCase()}` : 'Unnamed SKU');

  const size = prodObj?.packageSize ?? record?.packageSize;
  const unit = prodObj?.packageUnit ?? record?.packageUnit;
  const packLabel =
    size !== undefined && size !== null && unit ? `${size} ${String(unit).toUpperCase()}` : '';

  const category =
    typeof prodObj?.category === 'string'
      ? prodObj.category.replace(/_/g, ' ')
      : typeof record?.category === 'string'
        ? record.category.replace(/_/g, ' ')
        : '';

  const rawThreshold = prodObj?.lowStockThreshold ?? record?.reorderThreshold;
  const lowStockThreshold =
    typeof rawThreshold === 'number' && Number.isFinite(rawThreshold) ? rawThreshold : 10;

  return { productId, name, packLabel, category, lowStockThreshold };
}

export function normalizeOmsInventoryItem(item: any, index = 0): NormalizedOmsInventoryItem {
  const prod = resolveOmsProductRef(item);
  const onHand = Number(item?.onHand ?? 0);
  const reserved = Number(item?.reserved ?? item?.reservedUnits ?? 0);
  const available = Number(
    item?.available ?? item?.availableUnits ?? Math.max(0, onHand - reserved)
  );
  const batches = Array.isArray(item?.batches) ? item.batches : [];
  const primaryBatch = batches[0] || null;
  const binLocation = String(
    item?.defaultBinLocation || item?.binLocation || primaryBatch?.binLocation || 'A1-01'
  );
  const supplierName =
    typeof item?.supplierName === 'string'
      ? item.supplierName
      : typeof item?.supplierId === 'object' && typeof item.supplierId?.businessName === 'string'
        ? item.supplierId.businessName
        : '';

  return {
    rowKey: String(item?._id || prod.productId || `inv_${index}`),
    productId: prod.productId,
    name: prod.name,
    packLabel: prod.packLabel,
    category: prod.category,
    supplierName,
    binLocation,
    onHand,
    reserved,
    available,
    lowStockThreshold: prod.lowStockThreshold,
    isLowStock: available <= prod.lowStockThreshold,
    primaryBatchNumber:
      typeof primaryBatch?.batchNumber === 'string' ? primaryBatch.batchNumber : '',
    primaryBatchExpiry: primaryBatch?.expiryDate ? String(primaryBatch.expiryDate) : '',
    batchCount: batches.length,
    raw: item,
  };
}

export function normalizeOmsLedgerEntry(entry: any, index = 0): NormalizedOmsLedgerEntry {
  const prod = resolveOmsProductRef(entry);
  const delta = Number(entry?.quantityDelta ?? entry?.delta ?? 0);
  return {
    rowKey: String(entry?._id || `ledger_${index}`),
    timestamp: String(entry?.createdAt || entry?.timestamp || ''),
    type: String(entry?.type || entry?.eventType || 'MOVEMENT'),
    productName: prod.name,
    packLabel: prod.packLabel,
    batchNumber: typeof entry?.batchNumber === 'string' ? entry.batchNumber : '',
    delta: Number.isFinite(delta) ? delta : 0,
    onHandBefore:
      typeof entry?.onHandBefore === 'number' && Number.isFinite(entry.onHandBefore)
        ? entry.onHandBefore
        : undefined,
    onHandAfter:
      typeof entry?.onHandAfter === 'number' && Number.isFinite(entry.onHandAfter)
        ? entry.onHandAfter
        : undefined,
    reason: typeof entry?.reason === 'string' && entry.reason.trim() ? entry.reason : '—',
  };
}

export function normalizeOmsShipmentLine(line: any): NormalizedOmsShipmentLine {
  const prod = resolveOmsProductRef(line);
  const qty = Number(
    line?.submittedQty ??
      line?.receivedQty ??
      line?.dispatchedQuantity ??
      line?.requestedQuantity ??
      line?.quantity ??
      0
  );
  return {
    productId: prod.productId,
    name: prod.name,
    packLabel: prod.packLabel,
    qty: Number.isFinite(qty) ? qty : 0,
    binLocation: String(line?.binLocation || 'A1-01'),
  };
}
