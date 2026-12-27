import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  ExternalLink,
  Package,
  PackageCheck,
  Printer,
  RefreshCw,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { SmartCartCircularLoader } from '../../components/loading';
import {
  OmsOrder,
  OmsPrintJob,
  OmsSectionId,
  OmsSummary,
  formatCurrencyPaiseExact,
  formatItemCount,
  getDisplayCustomerName,
  getDisplayPhone,
  getDisplaySlot,
  getShortAddress,
} from './oms.types';
import { OmsEmptyState, OmsSlaChip, OmsStatusBadge } from './oms.ui';

interface SectionBaseProps {
  orders: OmsOrder[];
  summary: OmsSummary | null;
  storeId: string;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onSelectOrder: (order: OmsOrder) => void;
  onRefresh: () => void;
  onNavigate: (section: OmsSectionId) => void;
  onPrint: (job: OmsPrintJob) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const OmsTodayView: React.FC<SectionBaseProps> = ({
  orders,
  summary,
  storeId,
  authFetch,
  onSelectOrder,
  onNavigate,
}) => {
  const [board, setBoard] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = storeId && storeId !== 'ALL' ? `?storeId=${encodeURIComponent(storeId)}` : '';
      const res = await authFetch(`${API_BASE}/orders/admin/today-board${qs}`);
      if (res.ok) {
        const d = await res.json();
        setBoard(d.data);
      }
    } finally {
      setLoading(false);
    }
  }, [storeId, authFetch]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard, orders.length]);

  const urgentOrders = orders
    .filter((o) => o.slaSeverity === 'late' || o.slaSeverity === 'warning')
    .slice(0, 6);

  return (
    <div className="flex-1 min-h-0 oms-scroll space-y-4">
      <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--oms-ink)]">
            Dark Store Today Operations
          </h2>
          <p className="text-xs text-[var(--oms-muted)]">
            Scheduled Next-Day Delivery · Morning (6–10 AM) &amp; Evening (5–9 PM) slots
          </p>
        </div>
        <button
          type="button"
          onClick={loadBoard}
          className="px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Board</span>
        </button>
      </div>

      {/* Primary Today Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--oms-muted)]">
            <span>Today Orders</span>
            <ShoppingBag className="w-4 h-4 text-[var(--oms-ok)]" />
          </div>
          <div className="text-2xl font-bold oms-tabular mt-1">
            {board?.totalOrders ?? summary?.todayOrders ?? 0}
          </div>
          <div className="text-[11px] text-[var(--oms-muted)] mt-0.5">
            {board?.delivered ?? summary?.todayDelivered ?? 0} delivered today
          </div>
        </div>

        <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--oms-muted)]">
            <span>Today Net Revenue</span>
            <DollarSign className="w-4 h-4 text-[var(--oms-ok)]" />
          </div>
          <div className="text-2xl font-bold oms-tabular mt-1">
            {formatCurrencyPaiseExact(board?.revenuePaise ?? summary?.todayRevenuePaise ?? 0)}
          </div>
          <div className="text-[11px] text-[var(--oms-muted)] mt-0.5">Settled less refunds</div>
        </div>

        <div
          onClick={() => onNavigate('exceptions')}
          className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:border-[var(--oms-ink)]/40 p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-[var(--oms-muted)]">
            <span>SLA Breached / Late</span>
            <AlertTriangle className="w-4 h-4 text-[var(--oms-late)]" />
          </div>
          <div className="text-2xl font-bold oms-tabular mt-1 text-[var(--oms-late)]">
            {summary?.lateCount ?? 0}
          </div>
          <div className="text-[11px] text-[var(--oms-muted)] mt-0.5">
            {summary?.exceptionsCount ?? 0} total exceptions →
          </div>
        </div>

        <div
          onClick={() => onNavigate('inventory')}
          className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:border-[var(--oms-ink)]/40 p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-[var(--oms-muted)]">
            <span>Active Pipeline</span>
            <Boxes className="w-4 h-4 text-[var(--oms-ink)]" />
          </div>
          <div className="text-2xl font-bold oms-tabular mt-1">
            {summary?.activeOrders ?? orders.length}
          </div>
          <div className="text-[11px] text-[var(--oms-muted)] mt-0.5">
            Open shelf inventory &amp; GRN →
          </div>
        </div>
      </div>

      {/* Stage Stations */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          {
            title: '1. Inbound & Confirmed',
            count: (summary?.newOrders ?? 0) + (summary?.accepted ?? 0),
            desc: 'Accept new orders and verify bin availability',
            target: 'orders' as OmsSectionId,
            cta: 'Open Queue',
          },
          {
            title: '2. Shelf Picking',
            count: (summary?.picking ?? 0) + (summary?.accepted ?? 0),
            desc: 'FEFO batch shelf picking by bin location',
            target: 'picking' as OmsSectionId,
            cta: 'Open Picking Floor',
          },
          {
            title: '3. Packing & Bagging',
            count: (summary?.packing ?? 0) + (summary?.packed ?? 0),
            desc: 'Seal bags, weigh & print packing slips',
            target: 'packing' as OmsSectionId,
            cta: 'Open Packing Bench',
          },
          {
            title: '4. Rider Dispatch',
            count: summary?.outForDelivery ?? 0,
            desc: 'Out for delivery & OTP handover verification',
            target: 'dispatch' as OmsSectionId,
            cta: 'Open Dispatch Board',
          },
        ].map((stage) => (
          <div
            key={stage.title}
            onClick={() => onNavigate(stage.target)}
            className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:border-[var(--oms-ink)]/40 p-4 flex flex-col justify-between gap-3 cursor-pointer transition-colors"
          >
            <div>
              <div className="text-xs font-semibold text-[var(--oms-ink)]">{stage.title}</div>
              <div className="text-2xl font-bold oms-tabular mt-1.5">{stage.count}</div>
              <p className="text-[11px] text-[var(--oms-muted)] mt-1">{stage.desc}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oms-ink)]">
              <span>{stage.cta}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        ))}
      </div>

      {/* Attention Needed List */}
      <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--oms-line)] flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--oms-muted)]">
            Priority SLA Watchlist
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-xs font-semibold text-[var(--oms-ink)] hover:underline cursor-pointer"
          >
            View All Active →
          </button>
        </div>
        {urgentOrders.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--oms-muted)]">
            All active orders are currently on track within SLA targets.
          </div>
        ) : (
          <div className="divide-y divide-[var(--oms-line)]">
            {urgentOrders.map((o) => (
              <div
                key={o._id}
                onClick={() => onSelectOrder(o)}
                className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--oms-canvas)] cursor-pointer text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono font-bold text-[var(--oms-ink)]">
                    {o.tokenNumber || o.orderNumber}
                  </span>
                  <span className="truncate text-[var(--oms-muted)]">
                    {getDisplayCustomerName(o)}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <OmsStatusBadge status={o.status} compact />
                  <OmsSlaChip order={o} />
                  <ExternalLink className="w-3.5 h-3.5 text-[var(--oms-muted)]" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const OmsPickingView: React.FC<SectionBaseProps> = ({
  orders,
  authFetch,
  onSelectOrder,
  onRefresh,
  onNotify,
}) => {
  const [pickerInputs, setPickerInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const pickQueue = orders.filter((o) => ['CONFIRMED', 'PICKING', 'PACKING'].includes(o.status));

  const toggleItemPicked = async (
    order: OmsOrder,
    productId: string,
    nextPicked: boolean,
    quantity: number
  ) => {
    setBusyId(`${order._id}_${productId}`);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/pick-items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pickerName: pickerInputs[order._id]?.trim() || order.pickerName || undefined,
          items: [{ productId, isPicked: nextPicked, pickedQuantity: nextPicked ? quantity : 0 }],
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        onNotify('error', d?.error?.message || 'Failed to persist pick check');
        return;
      }
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const advanceToPacking = async (order: OmsOrder, targetStatus: 'PICKING' | 'PACKING') => {
    setBusyId(order._id);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetStatus,
          expectedVersion: order.version,
          pickerName: pickerInputs[order._id]?.trim() || order.pickerName || undefined,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || `Failed to move order to ${targetStatus}`);
        return;
      }
      onNotify('success', `${order.orderNumber} → ${targetStatus}`);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 oms-scroll space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[var(--oms-ink)]">Dark Store Picking Floor</h2>
          <p className="text-xs text-[var(--oms-muted)]">
            Persisted item checks sorted by bin location. Every item must be verified or
            short-picked before sealing.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-md border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs font-mono font-bold oms-tabular">
          {pickQueue.length} Orders
        </span>
      </div>

      {pickQueue.length === 0 ? (
        <OmsEmptyState
          icon={<ClipboardCheck className="w-5 h-5" />}
          title="No orders awaiting shelf picking"
          description="Confirmed orders and active picking lists appear here automatically."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {pickQueue.map((order) => {
            const items = order.items || [];
            const pickedLines = items.filter(
              (i) => i.isPicked || i.substitutionStatus === 'OUT_OF_STOCK'
            ).length;
            const totalLines = items.length;
            const allPicked = totalLines > 0 && pickedLines === totalLines;
            return (
              <div
                key={order._id}
                className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--oms-line)]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-mono text-[10px] font-bold">
                        {order.tokenNumber ||
                          (order.orderNumber ? `TKN-${order.orderNumber.slice(-3)}` : 'TKN-000')}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectOrder(order)}
                        className="font-mono text-xs font-bold text-[var(--oms-ink)] hover:underline cursor-pointer truncate"
                      >
                        {order.orderNumber}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <OmsSlaChip order={order} />
                      <OmsStatusBadge status={order.status} compact />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={pickerInputs[order._id] ?? order.pickerName ?? ''}
                      onChange={(e) =>
                        setPickerInputs((p) => ({ ...p, [order._id]: e.target.value }))
                      }
                      placeholder="Assign picker staff..."
                      className="flex-1 px-2.5 py-1 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs"
                    />
                    <span className="text-[11px] font-mono font-bold text-[var(--oms-muted)] oms-tabular">
                      {pickedLines}/{totalLines} picked
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-52 oms-scroll pr-1">
                    {order.items.map((item, idx) => (
                      <label
                        key={`${item.productId}_${idx}`}
                        className={`p-2 rounded-lg border flex items-center justify-between gap-2 text-xs cursor-pointer ${
                          item.isPicked
                            ? 'border-[var(--oms-ok)]/30 bg-[var(--oms-ok-bg)]/40'
                            : 'border-[var(--oms-line)] bg-[var(--oms-canvas)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={!!item.isPicked}
                            disabled={busyId === `${order._id}_${item.productId}`}
                            onChange={(e) =>
                              toggleItemPicked(
                                order,
                                item.productId,
                                e.target.checked,
                                item.quantity
                              )
                            }
                            className="w-4 h-4 accent-[var(--oms-ink)] cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--oms-ink)] truncate">
                              {item.name}
                            </div>
                            <div className="text-[10px] font-mono text-[var(--oms-muted)]">
                              Bin {item.binLocation || 'A-01'}{' '}
                              {item.batchNumber ? `· ${item.batchNumber}` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono font-bold shrink-0">x{item.quantity}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-[var(--oms-line)] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectOrder(order)}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-xs font-medium cursor-pointer"
                  >
                    Short-Pick / Details
                  </button>
                  {order.status === 'CONFIRMED' ? (
                    <button
                      type="button"
                      disabled={busyId === order._id}
                      onClick={() => advanceToPacking(order, 'PICKING')}
                      className="px-3 py-1.5 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold cursor-pointer"
                    >
                      Start Picking
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === order._id || !allPicked || order.status === 'PACKING'}
                      onClick={() => advanceToPacking(order, 'PACKING')}
                      className="px-3 py-1.5 rounded-lg bg-[var(--oms-ok)] text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
                    >
                      {order.status === 'PACKING' ? 'At Packing Bench' : 'Send to Packing →'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const OmsPackingView: React.FC<SectionBaseProps> = ({
  orders,
  authFetch,
  onSelectOrder,
  onRefresh,
  onPrint,
  onNotify,
}) => {
  const [bagCounts, setBagCounts] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const packList = orders.filter((o) => ['PICKING', 'PACKING', 'PACKED'].includes(o.status));

  const markPacked = async (order: OmsOrder) => {
    const bagCount = bagCounts[order._id] || order.bagCount || 1;
    setBusyId(order._id);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetStatus: 'PACKED',
          expectedVersion: order.version,
          bagCount,
          idempotencyKey: `pack_${order._id}_${order.version}`,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || 'Complete item picking before sealing');
        if (res.status === 400) onSelectOrder(order);
        return;
      }
      onNotify(
        'success',
        `${order.orderNumber} packed in ${bagCount} bag${bagCount > 1 ? 's' : ''}`
      );
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 oms-scroll space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[var(--oms-ink)]">
            Packing Bench &amp; Label Printing
          </h2>
          <p className="text-xs text-[var(--oms-muted)]">
            Seal bags, record bag counts, and print A4/80mm packing slips or bag labels.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-md border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs font-mono font-bold">
          {packList.length} Bins
        </span>
      </div>

      {packList.length === 0 ? (
        <OmsEmptyState
          icon={<Package className="w-5 h-5" />}
          title="Packing bench is clear"
          description="Orders move here once picking begins and stay staged until dispatched."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {packList.map((order) => {
            const bags = bagCounts[order._id] ?? order.bagCount ?? 1;
            const pickedLines = order.items.filter(
              (i) => i.isPicked || i.substitutionStatus === 'OUT_OF_STOCK'
            ).length;
            const allPicked = order.items.length > 0 && pickedLines === order.items.length;
            return (
              <div
                key={order._id}
                className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--oms-line)]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-xs text-[var(--oms-ink)]">
                      {order.tokenNumber || order.orderNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectOrder(order)}
                      className="font-mono text-xs text-[var(--oms-muted)] hover:text-[var(--oms-ink)] hover:underline cursor-pointer truncate"
                    >
                      {order.orderNumber}
                    </button>
                  </div>
                  <OmsStatusBadge status={order.status} compact />
                </div>

                <div className="text-xs space-y-1">
                  <div className="font-semibold text-[var(--oms-ink)]">
                    {getDisplayCustomerName(order)} · {formatItemCount(order.items)}
                  </div>
                  <div className="text-[11px] text-[var(--oms-muted)]">
                    Picked:{' '}
                    <strong className="oms-tabular">
                      {pickedLines}/{order.items.length}
                    </strong>{' '}
                    · {getDisplaySlot(order.deliverySlot)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--oms-line)]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPrint({ mode: 'PACKING_SLIP_A4', orders: [order] })}
                      className="px-2 py-1 rounded border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3 h-3" />
                      Slip
                    </button>
                    <button
                      type="button"
                      onClick={() => onPrint({ mode: 'PACKING_SLIP_80MM', orders: [order] })}
                      className="px-2 py-1 rounded border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[11px] font-medium cursor-pointer"
                    >
                      80mm
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPrint({ mode: 'BAG_LABEL', orders: [order], bagCount: bags })
                      }
                      className="px-2 py-1 rounded border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[11px] font-medium cursor-pointer"
                    >
                      Bag Label
                    </button>
                  </div>

                  {order.status !== 'PACKED' ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={bags}
                        onChange={(e) =>
                          setBagCounts((prev) => ({
                            ...prev,
                            [order._id]: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        aria-label="Bag count"
                        className="w-12 px-1.5 py-1 rounded border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-center font-mono text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyId === order._id || !allPicked}
                        onClick={() => markPacked(order)}
                        className="px-3 py-1.5 rounded-lg bg-[var(--oms-ok)] text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
                      >
                        {busyId === order._id ? 'Saving...' : 'Mark Packed'}
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oms-ok)]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Staged ({bags} bag{bags > 1 ? 's' : ''})
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const OmsDispatchView: React.FC<SectionBaseProps> = ({
  orders,
  authFetch,
  onSelectOrder,
  onRefresh,
  onPrint,
  onNotify,
}) => {
  const [riderForm, setRiderForm] = useState<Record<string, { name: string; phone: string }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const dispatchOrders = orders.filter((o) => ['PACKED', 'OUT_FOR_DELIVERY'].includes(o.status));

  const dispatchOrder = async (order: OmsOrder) => {
    const form = riderForm[order._id] || {
      name: order.riderName || '',
      phone: order.riderPhone || '',
    };
    if (!form.name.trim() || !form.phone.trim()) {
      onNotify('error', 'Rider name and valid phone number are required before dispatch');
      return;
    }
    setBusyId(order._id);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetStatus: 'OUT_FOR_DELIVERY',
          expectedVersion: order.version,
          riderName: form.name.trim(),
          riderPhone: form.phone.trim(),
          idempotencyKey: `disp_${order._id}_${order.version}`,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || 'Dispatch failed');
        return;
      }
      onNotify('success', `${order.orderNumber} dispatched with ${form.name.trim()}`);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 oms-scroll space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--oms-ink)]">
            Rider Dispatch &amp; Handover
          </h2>
          <p className="text-xs text-[var(--oms-muted)]">
            Assign delivery partners to packed bags, print Rider Run Sheets, and complete OTP
            handover.
          </p>
        </div>
        {dispatchOrders.length > 0 && (
          <button
            type="button"
            onClick={() => onPrint({ mode: 'RUN_SHEET', orders: dispatchOrders })}
            className="px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Rider Run Sheet ({dispatchOrders.length})</span>
          </button>
        )}
      </div>

      {dispatchOrders.length === 0 ? (
        <OmsEmptyState
          icon={<Truck className="w-5 h-5" />}
          title="No orders queued for rider dispatch"
          description="Packed orders ready for rider pickup and orders currently out for delivery appear here."
        />
      ) : (
        <div className="space-y-2.5">
          {dispatchOrders.map((order) => {
            const form = riderForm[order._id] || {
              name: order.riderName || '',
              phone: order.riderPhone || '',
            };
            return (
              <div
                key={order._id}
                className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-mono text-[10px] font-bold">
                      {order.tokenNumber || order.orderNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectOrder(order)}
                      className="font-mono text-xs font-bold hover:underline cursor-pointer"
                    >
                      {order.orderNumber}
                    </button>
                    <OmsStatusBadge status={order.status} compact />
                    <OmsSlaChip order={order} />
                  </div>
                  <div className="text-xs font-semibold text-[var(--oms-ink)]">
                    {getDisplayCustomerName(order)} · {getDisplayPhone(order, false)}
                  </div>
                  <div className="text-[11px] text-[var(--oms-muted)]">
                    {getShortAddress(order)}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--oms-ink)]">
                    {order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID'
                      ? `COD Collect: ${formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}`
                      : `Prepaid (${order.paymentMethod || 'ONLINE'}) · ${formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}`}
                  </div>
                </div>

                {order.status === 'PACKED' ? (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) =>
                        setRiderForm((prev) => ({
                          ...prev,
                          [order._id]: { ...form, name: e.target.value },
                        }))
                      }
                      placeholder="Rider name *"
                      className="w-36 px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs"
                    />
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={(e) =>
                        setRiderForm((prev) => ({
                          ...prev,
                          [order._id]: { ...form, phone: e.target.value },
                        }))
                      }
                      placeholder="Rider phone *"
                      className="w-36 px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === order._id}
                      onClick={() => dispatchOrder(order)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {busyId === order._id && <SmartCartCircularLoader size="sm" />}
                      <span>Dispatch</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right text-xs mr-1">
                      <div className="font-semibold">{order.riderName || 'Rider assigned'}</div>
                      <div className="font-mono text-[11px] text-[var(--oms-muted)]">
                        {order.riderPhone}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectOrder(order)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--oms-ok)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      <span>Enter Customer OTP</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
