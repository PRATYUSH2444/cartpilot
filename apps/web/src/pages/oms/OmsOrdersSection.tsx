import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckSquare,
  Columns3,
  FileText,
  Filter,
  List,
  Printer,
  RotateCcw,
  Square,
  UserCheck,
  X,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { SmartCartCircularLoader } from '../../components/loading';
import {
  OmsOrder,
  OmsPrintJob,
  OmsSummary,
  formatCurrencyPaiseExact,
  formatItemCount,
  getDisplayCustomerName,
  getDisplayPhone,
  getDisplaySlot,
  getPrimaryNextAction,
  getShortAddress,
} from './oms.types';
import { OmsEmptyState, OmsSkeletonRows, OmsSlaChip, OmsStatusBadge } from './oms.ui';

interface OmsOrdersSectionProps {
  orders: OmsOrder[];
  summary: OmsSummary | null;
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  slotFilter: string;
  onSlotFilterChange: (s: string) => void;
  paymentFilter: string;
  onPaymentFilterChange: (p: string) => void;
  lateOnly: boolean;
  onLateOnlyChange: (v: boolean) => void;
  sortMode: 'sla' | 'newest';
  onSortModeChange: (s: 'sla' | 'newest') => void;
  pendingNewBannerCount: number;
  onApplyNewOrdersBanner: () => void;
  selectedOrderId: string | null;
  onSelectOrder: (order: OmsOrder) => void;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onRefresh: () => void;
  onPrint: (job: OmsPrintJob) => void;
  onOpenInvoice: (order: OmsOrder) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const OmsOrdersSection: React.FC<OmsOrdersSectionProps> = ({
  orders,
  summary,
  loading,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  slotFilter,
  onSlotFilterChange,
  paymentFilter,
  onPaymentFilterChange,
  lateOnly,
  onLateOnlyChange,
  sortMode,
  onSortModeChange,
  pendingNewBannerCount,
  onApplyNewOrdersBanner,
  selectedOrderId,
  onSelectOrder,
  authFetch,
  onRefresh,
  onPrint,
  onOpenInvoice,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'queue' | 'board'>(() => {
    try {
      return (localStorage.getItem('oms_orders_view') as 'queue' | 'board') || 'queue';
    } catch {
      return 'queue';
    }
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPickerName, setBulkPickerName] = useState('');
  const [showBulkPicker, setShowBulkPicker] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [bulkResultBanner, setBulkResultBanner] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('oms_orders_view', viewMode);
    } catch {}
  }, [viewMode]);

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => orders.some((o) => o._id === id)));
  }, [orders]);

  // Keyboard shortcuts J / K / Enter / A
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (selectedOrderId) return; // drawer handles its own keys
      if (!orders.length) return;

      if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        setFocusedIndex((idx) => Math.min(orders.length - 1, idx + 1));
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        setFocusedIndex((idx) => Math.max(0, idx <= 0 ? 0 : idx - 1));
      } else if (e.key === 'Enter' && focusedIndex >= 0 && orders[focusedIndex]) {
        e.preventDefault();
        onSelectOrder(orders[focusedIndex]);
      } else if ((e.key === 'a' || e.key === 'A') && focusedIndex >= 0 && orders[focusedIndex]) {
        e.preventDefault();
        handleQuickRowAdvance(orders[focusedIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [orders, focusedIndex, selectedOrderId]);

  const handleQuickRowAdvance = async (order: OmsOrder, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const action = getPrimaryNextAction(order);
    if (action.requiresDrawer || !action.targetStatus) {
      onSelectOrder(order);
      return;
    }
    setRowBusyId(order._id);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${order._id}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetStatus: action.targetStatus,
          expectedVersion: order.version,
          idempotencyKey: `row_${order._id}_${action.targetStatus}_${order.version}`,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify(
          'error',
          d?.error?.message || `Unable to move ${order.orderNumber} to ${action.targetStatus}`
        );
        if (res.status === 400 || res.status === 409) {
          onSelectOrder(order);
        }
        return;
      }
      onNotify('success', `${order.orderNumber} → ${action.targetStatus}`);
      onRefresh();
    } finally {
      setRowBusyId(null);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === orders.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(orders.map((o) => o._id));
    }
  };

  const toggleSelectOne = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  const runBulkAction = async (action: 'ACCEPT' | 'ASSIGN_PICKER') => {
    if (selectedIds.length === 0) return;
    if (action === 'ASSIGN_PICKER' && !bulkPickerName.trim()) {
      onNotify('error', 'Enter a staff picker name first');
      return;
    }
    setBulkBusy(true);
    setBulkResultBanner(null);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          orderIds: selectedIds,
          pickerName: action === 'ASSIGN_PICKER' ? bulkPickerName.trim() : undefined,
          idempotencyKey: `bulk_${action}_${Date.now()}`,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || 'Bulk action failed');
        return;
      }
      const succeeded = d.data?.succeeded?.length || 0;
      const failed = d.data?.failed || [];
      if (failed.length > 0) {
        const msg = `${succeeded} updated, ${failed.length} skipped (${failed
          .slice(0, 2)
          .map((f: any) => f.error)
          .join('; ')})`;
        setBulkResultBanner(msg);
        onNotify('info', msg);
      } else {
        onNotify('success', `${succeeded} orders updated`);
      }
      setSelectedIds([]);
      setShowBulkPicker(false);
      setBulkPickerName('');
      onRefresh();
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBatchPrint = () => {
    const selectedOrders = orders.filter((o) => selectedIds.includes(o._id));
    if (!selectedOrders.length) return;
    onPrint({ mode: 'BATCH_SLIPS', orders: selectedOrders });
  };

  const hasActiveFilters =
    statusFilter !== 'ALL' ||
    slotFilter !== 'ALL' ||
    paymentFilter !== 'ALL' ||
    lateOnly ||
    searchQuery.trim().length > 0;

  const resetAllFilters = () => {
    onSearchChange('');
    onStatusFilterChange('ALL');
    onSlotFilterChange('ALL');
    onPaymentFilterChange('ALL');
    onLateOnlyChange(false);
  };

  const kpis = [
    {
      id: 'ALL',
      label: 'Active Queue',
      count: summary?.activeOrders ?? orders.length,
      filter: () => onStatusFilterChange('ALL'),
    },
    {
      id: 'PENDING_PAYMENT',
      label: 'New',
      count: (summary?.newOrders ?? 0) + (summary?.accepted ?? 0),
      filter: () => onStatusFilterChange('PENDING_PAYMENT'),
    },
    {
      id: 'CONFIRMED',
      label: 'Confirmed',
      count: summary?.accepted ?? 0,
      filter: () => onStatusFilterChange('CONFIRMED'),
    },
    {
      id: 'PICKING',
      label: 'Picking & Packing',
      count: (summary?.picking ?? 0) + (summary?.packing ?? 0),
      filter: () => onStatusFilterChange('PICKING'),
    },
    {
      id: 'PACKED',
      label: 'Ready Dispatch',
      count: summary?.ready ?? summary?.packed ?? 0,
      filter: () => onStatusFilterChange('PACKED'),
    },
    {
      id: 'OUT_FOR_DELIVERY',
      label: 'Dispatched',
      count: summary?.outForDelivery ?? 0,
      filter: () => onStatusFilterChange('OUT_FOR_DELIVERY'),
    },
  ];

  const boardColumns = [
    {
      key: 'NEW',
      title: 'New & Confirmed',
      match: (o: OmsOrder) => ['PENDING_PAYMENT', 'CONFIRMED'].includes(o.status),
    },
    {
      key: 'PICKING',
      title: 'Picking & Packing',
      match: (o: OmsOrder) => ['PICKING', 'PACKING'].includes(o.status),
    },
    { key: 'PACKED', title: 'Ready to Dispatch', match: (o: OmsOrder) => o.status === 'PACKED' },
    {
      key: 'DISPATCHED',
      title: 'Out for Delivery',
      match: (o: OmsOrder) => o.status === 'OUT_FOR_DELIVERY',
    },
  ];

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {/* Compact Clickable Pipeline KPI Strip */}
      <div className="grid grid-cols-3 md:grid-cols-6 gap-2 shrink-0">
        {kpis.map((k) => {
          const active = statusFilter === k.id && !lateOnly;
          return (
            <button
              key={k.id}
              type="button"
              onClick={() => {
                onLateOnlyChange(false);
                k.filter();
              }}
              className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--oms-ink)] bg-[var(--oms-accent)] text-[var(--oms-accent-ink)]'
                  : 'border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-ink)]'
              }`}
            >
              <div
                className={`text-[10px] font-medium uppercase tracking-wider truncate ${
                  active ? 'opacity-80' : 'text-[var(--oms-muted)]'
                }`}
              >
                {k.label}
              </div>
              <div className="text-base font-bold oms-tabular leading-tight mt-0.5">{k.count}</div>
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar + View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            aria-label="Filter by status"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs font-medium text-[var(--oms-ink)]"
          >
            <option value="ALL">All Active Stages</option>
            <option value="PENDING_PAYMENT">New · Unpaid</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="PICKING">Picking</option>
            <option value="PACKING">Packing</option>
            <option value="PACKED">Ready · Packed</option>
            <option value="OUT_FOR_DELIVERY">Dispatched</option>
          </select>

          <select
            value={slotFilter}
            onChange={(e) => onSlotFilterChange(e.target.value)}
            aria-label="Filter by delivery slot"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs font-medium text-[var(--oms-ink)]"
          >
            <option value="ALL">All Slots</option>
            <option value="MORNING">Morning</option>
            <option value="EVENING">Evening</option>
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => onPaymentFilterChange(e.target.value)}
            aria-label="Filter by payment method"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs font-medium text-[var(--oms-ink)]"
          >
            <option value="ALL">All Payments</option>
            <option value="ONLINE">Online / Razorpay</option>
            <option value="COD">Cash on Delivery</option>
            <option value="WALLET">Wallet</option>
          </select>

          <button
            type="button"
            onClick={() => onLateOnlyChange(!lateOnly)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              lateOnly
                ? 'border-[var(--oms-late)] bg-[var(--oms-late-bg)] text-[var(--oms-late)]'
                : 'border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Late ({summary?.lateCount ?? 0})</span>
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface-2)] hover:bg-[var(--oms-line)] text-xs font-medium text-[var(--oms-ink)] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset filters</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={sortMode}
            onChange={(e) => onSortModeChange(e.target.value as 'sla' | 'newest')}
            aria-label="Sort orders"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs font-medium text-[var(--oms-ink)]"
          >
            <option value="sla">Sort: SLA Urgent</option>
            <option value="newest">Sort: Newest</option>
          </select>

          <div className="p-0.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] flex items-center">
            <button
              type="button"
              onClick={() => setViewMode('queue')}
              className={`px-2 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                viewMode === 'queue'
                  ? 'bg-[var(--oms-accent)] text-[var(--oms-accent-ink)]'
                  : 'text-[var(--oms-muted)] hover:text-[var(--oms-ink)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Queue</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`px-2 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                viewMode === 'board'
                  ? 'bg-[var(--oms-accent)] text-[var(--oms-accent-ink)]'
                  : 'text-[var(--oms-muted)] hover:text-[var(--oms-ink)]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Board</span>
            </button>
          </div>
        </div>
      </div>

      {/* Non-jumping New Order Arrival Banner */}
      {pendingNewBannerCount > 0 && (
        <div className="px-3 py-2 rounded-lg border border-[var(--oms-info)]/35 bg-[var(--oms-info-bg)] text-[var(--oms-info)] text-xs flex items-center justify-between gap-2 shrink-0">
          <span className="inline-flex items-center gap-2 font-semibold">
            <BellRing className="w-3.5 h-3.5" />
            {pendingNewBannerCount} new live update{pendingNewBannerCount > 1 ? 's' : ''} received
          </span>
          <button
            type="button"
            onClick={onApplyNewOrdersBanner}
            className="px-2.5 py-1 rounded bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-semibold text-[11px] cursor-pointer"
          >
            Refresh Queue
          </button>
        </div>
      )}

      {/* Bulk Action Selection Bar */}
      {selectedIds.length > 0 && (
        <div className="px-3 py-2 rounded-lg border border-[var(--oms-ink)]/30 bg-[var(--oms-surface)] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 shadow-xs">
          <span className="font-semibold text-[var(--oms-ink)] oms-tabular">
            {selectedIds.length} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction('ACCEPT')}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-semibold text-[11px] cursor-pointer disabled:opacity-50"
            >
              Accept Selected
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setShowBulkPicker((s) => !s)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface-2)] hover:bg-[var(--oms-line)] font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Assign Picker</span>
            </button>
            <button
              type="button"
              onClick={handleBatchPrint}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface-2)] hover:bg-[var(--oms-line)] font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Batch Print Slips</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="p-1 text-[var(--oms-muted)] hover:text-[var(--oms-ink)] cursor-pointer"
              aria-label="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {showBulkPicker && (
            <div className="w-full pt-2 border-t border-[var(--oms-line)] flex items-center gap-2">
              <input
                type="text"
                value={bulkPickerName}
                onChange={(e) => setBulkPickerName(e.target.value)}
                placeholder="Enter picker staff name..."
                className="flex-1 max-w-xs px-2.5 py-1 rounded border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs"
              />
              <button
                type="button"
                disabled={bulkBusy || !bulkPickerName.trim()}
                onClick={() => runBulkAction('ASSIGN_PICKER')}
                className="px-3 py-1 rounded bg-[var(--oms-ok)] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {bulkBusy ? 'Assigning...' : 'Assign & Start Picking'}
              </button>
            </div>
          )}
        </div>
      )}

      {bulkResultBanner && (
        <div className="px-3 py-2 rounded-lg border border-[var(--oms-warn)]/35 bg-[var(--oms-warn-bg)] text-[var(--oms-warn)] text-xs flex items-center justify-between shrink-0">
          <span>{bulkResultBanner}</span>
          <button
            type="button"
            onClick={() => setBulkResultBanner(null)}
            className="cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Queue Table / Board Area (Scrollable Pane) */}
      <div className="flex-1 min-h-0 oms-scroll">
        {loading && orders.length === 0 ? (
          <OmsSkeletonRows rows={8} />
        ) : orders.length === 0 ? (
          <OmsEmptyState
            icon={<Filter className="w-5 h-5" />}
            title={
              hasActiveFilters
                ? 'No matching orders in active queue'
                : 'Active order queue is clear'
            }
            description={
              hasActiveFilters
                ? 'Try clearing filters or search terms, or inspect completed orders in History.'
                : 'New orders placed by customers or via + New order appear here in real time.'
            }
            actionLabel={hasActiveFilters ? 'Reset filters' : undefined}
            onAction={hasActiveFilters ? resetAllFilters : undefined}
          />
        ) : viewMode === 'queue' ? (
          <>
            {/* Desktop Dense Table (10+ rows visible at 1366x768) */}
            <div className="hidden md:block rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] overflow-hidden">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-[var(--oms-surface-2)] border-b border-[var(--oms-line)] text-[11px] font-semibold uppercase tracking-wider text-[var(--oms-muted)]">
                  <tr>
                    <th className="py-2 pl-3 pr-2 w-8">
                      <button
                        type="button"
                        onClick={toggleSelectAll}
                        aria-label="Select all active orders"
                        className="text-[var(--oms-muted)] hover:text-[var(--oms-ink)] cursor-pointer align-middle"
                      >
                        {selectedIds.length === orders.length && orders.length > 0 ? (
                          <CheckSquare className="w-4 h-4 text-[var(--oms-ink)]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </th>
                    <th className="py-2 px-2">Token / Order</th>
                    <th className="py-2 px-2">Customer &amp; Area</th>
                    <th className="py-2 px-2">Items</th>
                    <th className="py-2 px-2">Slot / Store</th>
                    <th className="py-2 px-2">Payment &amp; Total</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2">Age / SLA</th>
                    <th className="py-2 pl-2 pr-3 text-right">Next Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--oms-line)]">
                  {orders.map((order, idx) => {
                    const isChecked = selectedIds.includes(order._id);
                    const isFocused = focusedIndex === idx;
                    const isSelected = selectedOrderId === order._id;
                    const nextAction = getPrimaryNextAction(order);
                    const isBusy = rowBusyId === order._id;
                    return (
                      <tr
                        key={order._id}
                        onClick={() => {
                          setFocusedIndex(idx);
                          onSelectOrder(order);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--oms-surface-2)]'
                            : isFocused
                              ? 'bg-[var(--oms-canvas)]'
                              : 'hover:bg-[var(--oms-canvas)]'
                        }`}
                      >
                        <td
                          className="py-2 pl-3 pr-2"
                          onClick={(e) => toggleSelectOne(order._id, e)}
                        >
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-[var(--oms-ink)]" />
                          ) : (
                            <Square className="w-4 h-4 text-[var(--oms-muted)]" />
                          )}
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-mono text-[10px] font-bold">
                              {order.tokenNumber ||
                                (order.orderNumber
                                  ? `TKN-${order.orderNumber.slice(-3)}`
                                  : 'TKN-000')}
                            </span>
                            <span className="font-mono font-semibold text-[var(--oms-ink)]">
                              {order.orderNumber}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-2 max-w-[220px]">
                          <div className="font-medium text-[var(--oms-ink)] truncate">
                            {getDisplayCustomerName(order)}
                          </div>
                          <div className="text-[11px] text-[var(--oms-muted)] truncate">
                            {getDisplayPhone(order, false)} · {getShortAddress(order)}
                          </div>
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap oms-tabular">
                          <div className="font-medium text-[var(--oms-ink)]">
                            {formatItemCount(order.items)}
                          </div>
                          <div className="text-[10px] text-[var(--oms-muted)]">
                            Picked {order.items.filter((i) => i.isPicked).length}/
                            {order.items.length}
                          </div>
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <div className="font-medium text-[var(--oms-ink)]">
                            {order.deliverySlot || 'EXPRESS'}
                          </div>
                          <div className="text-[10px] text-[var(--oms-muted)] truncate max-w-[130px]">
                            {order.storeName || order.storeId || 'Unassigned'}
                          </div>
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap oms-tabular">
                          <div className="font-mono font-bold text-[var(--oms-ink)]">
                            {formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--oms-muted)]">
                            {order.paymentMethod || 'ONLINE'} · {order.paymentStatus || 'PAID'}
                          </div>
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <OmsStatusBadge status={order.status} compact />
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <OmsSlaChip order={order} />
                        </td>
                        <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
                          <div
                            className="inline-flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onOpenInvoice(order)}
                              title="View Tax Invoice"
                              className="p-1.5 rounded-md border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)] cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={(e) => handleQuickRowAdvance(order, e)}
                              className="px-2.5 py-1 rounded-md bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {isBusy ? (
                                <SmartCartCircularLoader size="sm" />
                              ) : (
                                <>
                                  <span>{nextAction.label}</span>
                                  <ArrowRight className="w-3 h-3" />
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Queue (< 768px, zero horizontal overflow) */}
            <div className="md:hidden space-y-2">
              {orders.map((order) => {
                const nextAction = getPrimaryNextAction(order);
                return (
                  <div
                    key={order._id}
                    onClick={() => onSelectOrder(order)}
                    className="p-3 rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] space-y-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-mono text-[10px] font-bold">
                          {order.tokenNumber ||
                            (order.orderNumber ? `TKN-${order.orderNumber.slice(-3)}` : 'TKN-000')}
                        </span>
                        <span className="font-mono text-xs font-bold truncate">
                          {order.orderNumber}
                        </span>
                      </div>
                      <OmsStatusBadge status={order.status} compact />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{getDisplayCustomerName(order)}</div>
                        <div className="text-[11px] text-[var(--oms-muted)] truncate">
                          {formatItemCount(order.items)} · {getDisplaySlot(order.deliverySlot)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-bold">
                          {formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}
                        </div>
                        <OmsSlaChip order={order} />
                      </div>
                    </div>
                    <div className="pt-2 border-t border-[var(--oms-line)] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenInvoice(order);
                        }}
                        className="px-2.5 py-1 rounded border border-[var(--oms-line)] text-[11px] font-medium cursor-pointer"
                      >
                        Bill
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleQuickRowAdvance(order, e)}
                        className="px-3 py-1 rounded bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>{nextAction.label}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          /* Kanban Board View */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 h-full min-h-0">
            {boardColumns.map((col) => {
              const colOrders = orders.filter(col.match);
              return (
                <div
                  key={col.key}
                  className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface-2)] flex flex-col min-h-[260px] max-h-full overflow-hidden"
                >
                  <div className="px-3 py-2 border-b border-[var(--oms-line)] bg-[var(--oms-surface)] flex items-center justify-between shrink-0">
                    <span className="text-xs font-semibold text-[var(--oms-ink)]">{col.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--oms-surface-2)] font-mono text-[11px] font-bold oms-tabular">
                      {colOrders.length}
                    </span>
                  </div>
                  <div className="p-2 space-y-2 flex-1 min-h-0 oms-scroll">
                    {colOrders.length === 0 ? (
                      <div className="p-4 text-center text-[11px] text-[var(--oms-muted)]">
                        No orders in stage
                      </div>
                    ) : (
                      colOrders.map((order) => {
                        const nextAction = getPrimaryNextAction(order);
                        return (
                          <div
                            key={order._id}
                            onClick={() => onSelectOrder(order)}
                            className="p-2.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:border-[var(--oms-ink)]/40 cursor-pointer space-y-1.5 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-[11px] font-bold text-[var(--oms-ink)]">
                                {order.tokenNumber || order.orderNumber}
                              </span>
                              <OmsSlaChip order={order} />
                            </div>
                            <div className="text-xs font-medium truncate">
                              {getDisplayCustomerName(order)}
                            </div>
                            <div className="text-[11px] text-[var(--oms-muted)] flex justify-between">
                              <span>{formatItemCount(order.items)}</span>
                              <span className="font-mono font-bold text-[var(--oms-ink)]">
                                {formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => handleQuickRowAdvance(order, e)}
                              className="w-full py-1 rounded bg-[var(--oms-surface-2)] hover:bg-[var(--oms-accent)] hover:text-[var(--oms-accent-ink)] text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              {nextAction.label} →
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
