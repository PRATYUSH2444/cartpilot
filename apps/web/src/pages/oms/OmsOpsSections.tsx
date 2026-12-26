import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  BarChart3,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  History,
  Keyboard,
  Lock,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Truck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import {
  NormalizedOmsInventoryItem,
  OmsOrder,
  OmsStoreOption,
  formatCurrencyPaiseExact,
  formatIstDateOnly,
  formatIstTimestamp,
  getDisplayCustomerName,
  normalizeOmsInventoryItem,
  normalizeOmsLedgerEntry,
  normalizeOmsShipmentLine,
  playNotificationBeep,
} from './oms.types';
import { OmsEmptyState, OmsSkeletonRows, OmsSlaChip, OmsStatusBadge } from './oms.ui';

/* ── 1. INVENTORY & INBOUND SUPPLY GRN ───────────────────────────────────── */
export const OmsInventoryView: React.FC<{
  storeId: string;
  stores: OmsStoreOption[];
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ storeId, stores, authFetch, onNotify }) => {
  const effectiveStoreId =
    storeId && storeId !== 'ALL' ? storeId : stores[0]?.storeId || 'store_blr_01';
  const [subTab, setSubTab] = useState<'stock' | 'inbound' | 'ledger'>('stock');
  const [stockItems, setStockItems] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const encodedStore = encodeURIComponent(effectiveStoreId);
      if (subTab === 'stock') {
        const res = await authFetch(`${API_BASE}/inventory/stock?storeId=${encodedStore}`);
        const d = await res.json().catch(() => null);
        if (res.ok) {
          setStockItems(Array.isArray(d?.data) ? d.data : []);
        } else {
          onNotify('error', d?.error?.message || 'Unable to load store shelf stock');
        }
      } else if (subTab === 'inbound') {
        const res = await authFetch(`${API_BASE}/supply/admin/shipments?storeId=${encodedStore}`);
        const d = await res.json().catch(() => null);
        if (res.ok) {
          setShipments(Array.isArray(d?.data) ? d.data : []);
        } else {
          onNotify('error', d?.error?.message || 'Unable to load inbound GRN shipments');
        }
      } else {
        const res = await authFetch(`${API_BASE}/inventory/ledger?storeId=${encodedStore}`);
        const d = await res.json().catch(() => null);
        if (res.ok) {
          setLedger(Array.isArray(d?.data) ? d.data : []);
        } else {
          onNotify('error', d?.error?.message || 'Unable to load stock movement ledger');
        }
      }
    } catch {
      onNotify('error', 'Connection error while syncing Dark Store inventory');
    } finally {
      setLoading(false);
    }
  }, [subTab, effectiveStoreId, authFetch, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const adjustStock = async (item: NormalizedOmsInventoryItem, delta: number, reason: string) => {
    if (!item.productId) {
      onNotify('error', 'Missing product reference for this SKU row');
      return;
    }
    const actionKey = `${item.productId}_${delta}`;
    setBusyId(actionKey);
    try {
      const res = await authFetch(`${API_BASE}/inventory/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: effectiveStoreId,
          productId: item.productId,
          quantityDelta: delta,
          type: delta >= 0 ? 'ADJUSTED' : 'DAMAGED',
          reason,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || 'Stock adjustment failed');
        return;
      }
      onNotify('success', `Adjusted ${item.name} by ${delta > 0 ? `+${delta}` : delta}`);
      loadData();
    } finally {
      setBusyId(null);
    }
  };

  const sweepExpired = async () => {
    setBusyId('SWEEP');
    try {
      const res = await authFetch(`${API_BASE}/inventory/batches/sweep-expired`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId: effectiveStoreId }),
      });
      const d = await res.json().catch(() => null);
      if (res.ok) {
        onNotify('success', d?.message || 'Expired FEFO batches swept cleanly');
        loadData();
      } else {
        onNotify('error', d?.error?.message || 'Sweep failed');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleGrnAction = async (shipment: any, action: 'start' | 'receive') => {
    setBusyId(shipment._id);
    try {
      const url =
        action === 'start'
          ? `${API_BASE}/supply/admin/shipments/${shipment._id}/start-receiving`
          : `${API_BASE}/supply/admin/shipments/${shipment._id}/receive`;
      const body =
        action === 'receive'
          ? {
              lines: (shipment.items || [])
                .map((i: any) => {
                  const line = normalizeOmsShipmentLine(i);
                  return {
                    productId: line.productId,
                    receivedQty: line.qty,
                    acceptedQty: line.qty,
                    rejectedQty: 0,
                    binLocation: line.binLocation,
                    batchNumber: typeof i?.batchNumber === 'string' ? i.batchNumber : undefined,
                  };
                })
                .filter((line: { productId: string }) => Boolean(line.productId)),
            }
          : {};
      const res = await authFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify('error', d?.error?.message || 'GRN action failed');
        return;
      }
      onNotify(
        'success',
        action === 'start' ? 'Receiving started' : 'Consignment received into dark store stock'
      );
      loadData();
    } finally {
      setBusyId(null);
    }
  };

  const normalizedStock = stockItems.map((row, idx) => normalizeOmsInventoryItem(row, idx));
  const totalSellableUnits = normalizedStock.reduce((sum, item) => sum + item.available, 0);
  const totalReservedUnits = normalizedStock.reduce((sum, item) => sum + item.reserved, 0);
  const lowStockCount = normalizedStock.filter((item) => item.isLowStock).length;

  const filteredStock = normalizedStock.filter((item) => {
    if (lowStockOnly && !item.isLowStock) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      item.packLabel.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.binLocation.toLowerCase().includes(q) ||
      item.primaryBatchNumber.toLowerCase().includes(q)
    );
  });

  const normalizedLedger = ledger.map((entry, idx) => normalizeOmsLedgerEntry(entry, idx));
  const filteredLedger = normalizedLedger.filter((entry) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      entry.productName.toLowerCase().includes(q) ||
      entry.type.toLowerCase().includes(q) ||
      entry.batchNumber.toLowerCase().includes(q) ||
      entry.reason.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shrink-0">
        <div className="p-0.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] inline-flex items-center overflow-x-auto max-w-full">
          {[
            { id: 'stock', label: 'Shelf Stock & FEFO' },
            { id: 'inbound', label: 'Inbound Supply (GRN)' },
            { id: 'ledger', label: 'Stock Ledger' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as 'stock' | 'inbound' | 'ledger')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                subTab === t.id
                  ? 'bg-[var(--oms-accent)] text-[var(--oms-accent-ink)]'
                  : 'text-[var(--oms-muted)] hover:text-[var(--oms-ink)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(subTab === 'stock' || subTab === 'ledger') && (
            <div className="relative flex-1 sm:flex-initial min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  subTab === 'stock'
                    ? 'Filter SKU, bin, or batch...'
                    : 'Filter SKU, type, or reason...'
                }
                className="w-full sm:w-56 pl-8 pr-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs text-[var(--oms-ink)] placeholder:text-[var(--oms-muted)] focus:outline-none focus:border-[var(--oms-ink)]"
              />
            </div>
          )}
          {subTab === 'stock' && (
            <button
              type="button"
              disabled={busyId === 'SWEEP'}
              onClick={sweepExpired}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {busyId === 'SWEEP' ? 'Sweeping...' : 'Sweep Expired'}
            </button>
          )}
          <button
            type="button"
            onClick={loadData}
            className="p-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] cursor-pointer"
            title="Refresh inventory"
            aria-label="Refresh inventory"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Store Stock Health Summary Strip */}
      {subTab === 'stock' && !loading && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
          <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] px-3 py-2.5">
            <div className="text-[11px] font-medium text-[var(--oms-muted)]">Hub SKUs</div>
            <div className="text-base font-bold font-mono oms-tabular text-[var(--oms-ink)]">
              {normalizedStock.length}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] px-3 py-2.5">
            <div className="text-[11px] font-medium text-[var(--oms-muted)]">Sellable Units</div>
            <div className="text-base font-bold font-mono oms-tabular text-[var(--oms-ok)]">
              {totalSellableUnits}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] px-3 py-2.5">
            <div className="text-[11px] font-medium text-[var(--oms-muted)]">Reserved Orders</div>
            <div className="text-base font-bold font-mono oms-tabular text-[var(--oms-warn)]">
              {totalReservedUnits}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLowStockOnly((v) => !v)}
            className={`text-left rounded-xl border px-3 py-2.5 cursor-pointer transition-colors ${
              lowStockOnly
                ? 'border-[var(--oms-late)] bg-[var(--oms-late-bg)]'
                : 'border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)]'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-[var(--oms-muted)]">
              <span>Low / Out Stock</span>
              {lowStockOnly && (
                <span className="text-[10px] font-semibold text-[var(--oms-late)]">Filtered</span>
              )}
            </div>
            <div className="text-base font-bold font-mono oms-tabular text-[var(--oms-late)]">
              {lowStockCount}
            </div>
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 oms-scroll">
        {loading ? (
          <OmsSkeletonRows rows={6} />
        ) : subTab === 'stock' ? (
          filteredStock.length === 0 ? (
            <OmsEmptyState
              icon={<Boxes className="w-5 h-5" />}
              title={lowStockOnly ? 'No low-stock SKUs' : 'No inventory SKUs found'}
              description={
                lowStockOnly
                  ? 'Every tracked SKU in this Dark Store is above its reorder threshold.'
                  : 'Dark store SKU stock records will appear here.'
              }
            />
          ) : (
            <>
              {/* Mobile Responsive Cards (< md) */}
              <div className="md:hidden space-y-2.5">
                {filteredStock.map((item) => (
                  <div
                    key={item.rowKey}
                    className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-3 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--oms-ink)] leading-snug">
                          {item.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--oms-muted)]">
                          {item.packLabel && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--oms-surface-2)] font-mono text-[10px]">
                              {item.packLabel}
                            </span>
                          )}
                          <span className="font-mono">Bin {item.binLocation}</span>
                          {item.primaryBatchNumber && (
                            <span className="font-mono truncate max-w-[160px]">
                              • {item.primaryBatchNumber}
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full font-mono text-[11px] font-bold oms-tabular ${
                          item.isLowStock
                            ? 'bg-[var(--oms-late-bg)] text-[var(--oms-late)]'
                            : 'bg-[var(--oms-ok-bg)] text-[var(--oms-ok)]'
                        }`}
                      >
                        {item.available} avail
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[var(--oms-line)] gap-2">
                      <div className="flex items-center gap-3 text-[11px] text-[var(--oms-muted)] font-mono oms-tabular">
                        <span>Hand {item.onHand}</span>
                        <span>Res {item.reserved}</span>
                        <span>Min {item.lowStockThreshold}</span>
                      </div>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={
                            !item.productId ||
                            busyId === `${item.productId}_-1` ||
                            item.available <= 0
                          }
                          onClick={() => adjustStock(item, -1, 'Damaged / wastage write-off')}
                          className="h-8 px-2.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-late-bg)] hover:text-[var(--oms-late)] font-mono font-semibold cursor-pointer disabled:opacity-40"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          disabled={!item.productId || busyId === `${item.productId}_5`}
                          onClick={() => adjustStock(item, 5, 'Manual shelf replenishment')}
                          className="h-8 px-2.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-ok-bg)] hover:text-[var(--oms-ok)] font-mono font-semibold cursor-pointer disabled:opacity-40"
                        >
                          +5
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop / Tablet Table (md+) */}
              <div className="hidden md:block rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-[var(--oms-surface-2)] border-b border-[var(--oms-line)] text-[11px] font-semibold uppercase tracking-wider text-[var(--oms-muted)]">
                      <tr>
                        <th className="py-2.5 px-3">SKU &amp; FEFO Batch</th>
                        <th className="py-2.5 px-3">Bin</th>
                        <th className="py-2.5 px-3 text-right">Sellable</th>
                        <th className="py-2.5 px-3 text-right">Reserved</th>
                        <th className="py-2.5 px-3 text-right">On Hand</th>
                        <th className="py-2.5 px-3 text-right">Reorder At</th>
                        <th className="py-2.5 px-3 text-right">Quick Adjust</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--oms-line)]">
                      {filteredStock.map((item) => (
                        <tr key={item.rowKey} className="hover:bg-[var(--oms-canvas)]">
                          <td className="py-2.5 px-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[var(--oms-ink)]">
                                {item.name}
                              </span>
                              {item.packLabel && (
                                <span className="px-1.5 py-0.5 rounded bg-[var(--oms-surface-2)] text-[10px] font-mono text-[var(--oms-muted)]">
                                  {item.packLabel}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-[var(--oms-muted)] mt-0.5">
                              {item.primaryBatchNumber
                                ? `FEFO Batch: ${item.primaryBatchNumber}${
                                    item.primaryBatchExpiry
                                      ? ` · Exp ${formatIstDateOnly(item.primaryBatchExpiry)}`
                                      : ''
                                  }`
                                : item.category || 'No active FEFO batch'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                            {item.binLocation}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold oms-tabular">
                            <span
                              className={
                                item.isLowStock ? 'text-[var(--oms-late)]' : 'text-[var(--oms-ok)]'
                              }
                            >
                              {item.available}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono oms-tabular text-[var(--oms-muted)]">
                            {item.reserved}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono oms-tabular text-[var(--oms-muted)]">
                            {item.onHand}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono oms-tabular text-[var(--oms-muted)]">
                            {item.lowStockThreshold}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={
                                  !item.productId ||
                                  busyId === `${item.productId}_-1` ||
                                  item.available <= 0
                                }
                                onClick={() => adjustStock(item, -1, 'Damaged / wastage write-off')}
                                className="px-2 py-1 rounded border border-[var(--oms-line)] hover:bg-[var(--oms-late-bg)] hover:text-[var(--oms-late)] font-mono cursor-pointer disabled:opacity-40"
                              >
                                -1
                              </button>
                              <button
                                type="button"
                                disabled={!item.productId || busyId === `${item.productId}_5`}
                                onClick={() => adjustStock(item, 5, 'Manual shelf replenishment')}
                                className="px-2 py-1 rounded border border-[var(--oms-line)] hover:bg-[var(--oms-ok-bg)] hover:text-[var(--oms-ok)] font-mono cursor-pointer disabled:opacity-40"
                              >
                                +5
                              </button>
                              <button
                                type="button"
                                disabled={!item.productId || busyId === `${item.productId}_10`}
                                onClick={() => adjustStock(item, 10, 'Bulk shelf replenishment')}
                                className="px-2 py-1 rounded border border-[var(--oms-line)] hover:bg-[var(--oms-ok-bg)] hover:text-[var(--oms-ok)] font-mono cursor-pointer disabled:opacity-40"
                              >
                                +10
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )
        ) : subTab === 'inbound' ? (
          shipments.length === 0 ? (
            <OmsEmptyState
              icon={<Truck className="w-5 h-5" />}
              title="No inbound supplier shipments"
              description="Approved supplier replenishments queued for Goods Receipt (GRN) appear here."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {shipments.map((s) => {
                const supplierLabel =
                  typeof s.supplierId === 'object' && typeof s.supplierId?.businessName === 'string'
                    ? s.supplierId.businessName
                    : '';
                return (
                  <div
                    key={s._id}
                    className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--oms-line)] pb-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold">
                          {s.shipmentNumber || (s._id ? String(s._id).slice(-8) : 'GRN')}
                        </div>
                        <div className="text-[11px] text-[var(--oms-muted)] truncate">
                          {supplierLabel ? `${supplierLabel} · ` : ''}
                          Store: {s.storeId || effectiveStoreId}
                        </div>
                      </div>
                      <OmsStatusBadge status={s.status} compact />
                    </div>
                    <div className="space-y-1 text-xs">
                      {(s.items || []).map((rawItem: any, idx: number) => {
                        const line = normalizeOmsShipmentLine(rawItem);
                        return (
                          <div key={line.productId || idx} className="flex justify-between gap-2">
                            <span className="truncate">
                              {line.name}
                              {line.packLabel ? ` (${line.packLabel})` : ''}
                            </span>
                            <span className="font-mono font-bold shrink-0">x{line.qty}</span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="pt-2 border-t border-[var(--oms-line)] flex justify-end gap-2">
                      {s.status === 'SENT' && (
                        <button
                          type="button"
                          disabled={busyId === s._id}
                          onClick={() => handleGrnAction(s, 'start')}
                          className="px-3 py-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Start Receiving
                        </button>
                      )}
                      {(s.status === 'RECEIVING' || s.status === 'SENT') && (
                        <button
                          type="button"
                          disabled={busyId === s._id}
                          onClick={() => handleGrnAction(s, 'receive')}
                          className="px-3 py-1.5 rounded-lg bg-[var(--oms-ok)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {busyId === s._id ? 'Receiving...' : 'Receive GRN to Stock'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : filteredLedger.length === 0 ? (
          <OmsEmptyState
            icon={<History className="w-5 h-5" />}
            title="No inventory movements recorded yet"
            description="Stock reservations, GRN receipts, and shelf adjustments are logged here."
          />
        ) : (
          <>
            {/* Mobile Ledger Cards (< md) */}
            <div className="md:hidden space-y-2">
              {filteredLedger.slice(0, 60).map((entry) => (
                <div
                  key={entry.rowKey}
                  className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded bg-[var(--oms-surface-2)] font-mono text-[10px] font-semibold">
                      {entry.type}
                    </span>
                    <span
                      className={`font-mono font-bold oms-tabular ${
                        entry.delta >= 0 ? 'text-[var(--oms-ok)]' : 'text-[var(--oms-late)]'
                      }`}
                    >
                      {entry.delta >= 0 ? `+${entry.delta}` : entry.delta}
                    </span>
                  </div>
                  <div className="font-semibold text-[var(--oms-ink)]">
                    {entry.productName}
                    {entry.packLabel ? ` · ${entry.packLabel}` : ''}
                  </div>
                  <div className="text-[11px] text-[var(--oms-muted)]">{entry.reason}</div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[var(--oms-muted)] pt-1 border-t border-[var(--oms-line)]">
                    <span>{formatIstTimestamp(entry.timestamp)}</span>
                    {entry.onHandBefore !== undefined && entry.onHandAfter !== undefined && (
                      <span>
                        Hand: {entry.onHandBefore} → {entry.onHandAfter}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Ledger Table (md+) */}
            <div className="hidden md:block rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-[var(--oms-surface-2)] border-b border-[var(--oms-line)] text-[11px] font-semibold uppercase tracking-wider text-[var(--oms-muted)]">
                    <tr>
                      <th className="py-2.5 px-3">Timestamp</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">SKU &amp; Batch</th>
                      <th className="py-2.5 px-3 text-right">Qty Δ</th>
                      <th className="py-2.5 px-3 text-right">On Hand</th>
                      <th className="py-2.5 px-3">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--oms-line)]">
                    {filteredLedger.slice(0, 60).map((entry) => (
                      <tr key={entry.rowKey} className="hover:bg-[var(--oms-canvas)]">
                        <td className="py-2.5 px-3 whitespace-nowrap text-[var(--oms-muted)]">
                          {formatIstTimestamp(entry.timestamp)}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold">{entry.type}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[var(--oms-ink)]">
                            {entry.productName}
                            {entry.packLabel ? ` (${entry.packLabel})` : ''}
                          </div>
                          {entry.batchNumber && (
                            <div className="text-[10px] font-mono text-[var(--oms-muted)]">
                              Batch: {entry.batchNumber}
                            </div>
                          )}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold oms-tabular ${
                            entry.delta >= 0 ? 'text-[var(--oms-ok)]' : 'text-[var(--oms-late)]'
                          }`}
                        >
                          {entry.delta >= 0 ? `+${entry.delta}` : entry.delta}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono oms-tabular text-[var(--oms-muted)] whitespace-nowrap">
                          {entry.onHandBefore !== undefined && entry.onHandAfter !== undefined
                            ? `${entry.onHandBefore} → ${entry.onHandAfter}`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--oms-muted)] truncate max-w-[260px]">
                          {entry.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ── 2. EXCEPTIONS WORKBENCH ─────────────────────────────────────────────── */
interface OmsExceptionReason {
  type: string;
  severity: 'HIGH' | 'MEDIUM';
  message: string;
}

interface OmsExceptionRecord {
  order: OmsOrder;
  primaryType?: string;
  severity?: 'HIGH' | 'MEDIUM';
  reasons?: OmsExceptionReason[];
}

export const OmsExceptionsView: React.FC<{
  storeId: string;
  stores: OmsStoreOption[];
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onSelectOrder: (order: OmsOrder) => void;
  onRefresh: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ storeId, stores, authFetch, onSelectOrder, onRefresh, onNotify }) => {
  const [items, setItems] = useState<OmsExceptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [assignMap, setAssignMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadExceptions = useCallback(async () => {
    setLoading(true);
    try {
      const qs = storeId && storeId !== 'ALL' ? `?storeId=${encodeURIComponent(storeId)}` : '';
      const res = await authFetch(`${API_BASE}/oms/exceptions${qs}`);
      if (res.ok) {
        const d = await res.json();
        const rawList = Array.isArray(d.data) ? d.data : [];
        const normalized: OmsExceptionRecord[] = rawList
          .map((entry: any): OmsExceptionRecord | null => {
            const order: OmsOrder | undefined = entry?.order || (entry?._id ? entry : undefined);
            if (!order || !order._id) return null;
            return {
              order,
              primaryType: entry.primaryType || entry.exceptionType || 'EXCEPTION',
              severity: entry.severity === 'HIGH' ? 'HIGH' : 'MEDIUM',
              reasons: Array.isArray(entry.reasons) ? entry.reasons : [],
            };
          })
          .filter((x: OmsExceptionRecord | null): x is OmsExceptionRecord => Boolean(x));
        setItems(normalized);
      } else {
        onNotify('error', 'Failed to load operational exceptions');
      }
    } finally {
      setLoading(false);
    }
  }, [storeId, authFetch, onNotify]);

  useEffect(() => {
    loadExceptions();
  }, [loadExceptions]);

  const handleAssignStore = async (orderId: string) => {
    const targetStore = assignMap[orderId] || stores[0]?.storeId;
    if (!targetStore) return;
    setBusyId(orderId);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/${orderId}/reassign-store`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId: targetStore }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        onNotify('error', d?.error?.message || 'Store assignment failed');
        return;
      }
      onNotify('success', 'Order assigned to dark store');
      loadExceptions();
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      <div className="flex items-center justify-between shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-[var(--oms-ink)]">
            Exceptions &amp; Legacy Anomaly Workbench
          </h2>
          <p className="text-xs text-[var(--oms-muted)]">
            Late orders, unassigned stores, on-hold orders, failed deliveries, and returns requiring
            manual resolution.
          </p>
        </div>
        <button
          type="button"
          onClick={loadExceptions}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 oms-scroll">
        {loading ? (
          <OmsSkeletonRows rows={5} />
        ) : items.length === 0 ? (
          <OmsEmptyState
            icon={<CheckCircle2 className="w-5 h-5 text-[var(--oms-ok)]" />}
            title="Zero exceptions pending"
            description="No SLA breaches, failed deliveries, unassigned stores, or return inspections currently queued."
          />
        ) : (
          <div className="space-y-2">
            {items.map((entry) => {
              const o = entry.order;
              const tokenLabel =
                o.tokenNumber || (o.orderNumber ? `TKN-${o.orderNumber.slice(-3)}` : 'TKN-000');
              const reasonSummary =
                entry.reasons && entry.reasons.length > 0
                  ? entry.reasons.map((r) => r.message).join(' • ')
                  : o.deliveryFailedReason || o.onHoldReason || 'Requires operator attention';

              return (
                <div
                  key={o._id}
                  className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                          entry.severity === 'HIGH'
                            ? 'bg-[var(--oms-late-bg)] text-[var(--oms-late)]'
                            : 'bg-[var(--oms-warn-bg)] text-[var(--oms-warn)]'
                        }`}
                      >
                        {entry.primaryType || 'EXCEPTION'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectOrder(o)}
                        className="font-mono font-bold hover:underline cursor-pointer text-[var(--oms-ink)]"
                      >
                        {tokenLabel}
                        {o.orderNumber ? ` · ${o.orderNumber}` : ''}
                      </button>
                      <OmsStatusBadge status={o.status} compact />
                      <OmsSlaChip order={o} />
                    </div>
                    <div className="text-[var(--oms-ink)] font-medium">
                      {getDisplayCustomerName(o)} ·{' '}
                      {formatCurrencyPaiseExact(o.pricingSnapshot?.totalPaise)}
                      {o.storeName || o.storeId ? ` · ${o.storeName || o.storeId}` : ''}
                    </div>
                    <div className="text-[11px] text-[var(--oms-muted)]">{reasonSummary}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(o.unassignedStore || o.storeAssignmentMismatch) && stores.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={assignMap[o._id] ?? o.storeId ?? stores[0]?.storeId ?? ''}
                          onChange={(e) => setAssignMap((p) => ({ ...p, [o._id]: e.target.value }))}
                          className="px-2 py-1 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs"
                        >
                          {stores.map((s) => (
                            <option key={s.storeId} value={s.storeId}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busyId === o._id}
                          onClick={() => handleAssignStore(o._id)}
                          className="px-2.5 py-1 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold cursor-pointer"
                        >
                          Bind Store
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectOrder(o)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface-2)] hover:bg-[var(--oms-line)] font-semibold cursor-pointer"
                    >
                      Resolve in Drawer →
                    </button>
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

/* ── 3. ORDER HISTORY & CSV EXPORT ───────────────────────────────────────── */
export const OmsHistoryView: React.FC<{
  storeId: string;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onSelectOrder: (order: OmsOrder) => void;
  onOpenInvoice: (order: OmsOrder) => void;
}> = ({ storeId, authFetch, onSelectOrder, onOpenInvoice }) => {
  const [rows, setRows] = useState<OmsOrder[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('ALL');
  const [q, setQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        tab: 'history',
        page: String(page),
        limit: '25',
        sort: 'newest',
      });
      if (storeId && storeId !== 'ALL') params.set('storeId', storeId);
      if (status !== 'ALL') params.set('status', status);
      if (q.trim()) params.set('q', q.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await authFetch(`${API_BASE}/oms/orders?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setRows(d.data || []);
        setTotal(d.meta?.total ?? d.data?.length ?? 0);
        setTotalPages(d.meta?.totalPages ?? 1);
      }
    } finally {
      setLoading(false);
    }
  }, [storeId, page, status, q, dateFrom, dateTo, authFetch]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const exportCsv = () => {
    const header = [
      'Token',
      'OrderNumber',
      'PlacedAt',
      'Customer',
      'Status',
      'Payment',
      'TotalINR',
    ];
    const lines = rows.map((r) => [
      r.tokenNumber || '',
      r.orderNumber,
      r.placedAt,
      `"${getDisplayCustomerName(r).replace(/"/g, '""')}"`,
      r.status,
      r.paymentMethod || '',
      ((r.pricingSnapshot?.totalPaise || 0) / 100).toFixed(2),
    ]);
    const csv = [header.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cartpilot-order-history-p${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
            placeholder="Search archived order # or customer..."
            className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs w-56"
          />
          <select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs"
          >
            <option value="ALL">All Closed Orders</option>
            <option value="DELIVERED">Delivered</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="REFUNDED">Refunded</option>
            <option value="RETURNED">Returned</option>
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setPage(1);
              setDateFrom(e.target.value);
            }}
            aria-label="From date"
            className="px-2 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setPage(1);
              setDateTo(e.target.value);
            }}
            aria-label="To date"
            className="px-2 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs"
          />
        </div>

        <button
          type="button"
          disabled={rows.length === 0}
          onClick={exportCsv}
          className="px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV ({rows.length})</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 oms-scroll">
        {loading ? (
          <OmsSkeletonRows rows={6} />
        ) : rows.length === 0 ? (
          <OmsEmptyState
            icon={<Archive className="w-5 h-5" />}
            title="No archived orders match these filters"
            description="Completed deliveries, cancelled orders, and returns appear here cleanly separated from live work."
          />
        ) : (
          <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] overflow-hidden">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[var(--oms-surface-2)] border-b border-[var(--oms-line)] text-[11px] font-semibold uppercase tracking-wider text-[var(--oms-muted)]">
                <tr>
                  <th className="py-2 px-3">Token / Order</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Customer</th>
                  <th className="py-2 px-3">Total</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Documents</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--oms-line)]">
                {rows.map((r) => (
                  <tr
                    key={r._id}
                    onClick={() => onSelectOrder(r)}
                    className="hover:bg-[var(--oms-canvas)] cursor-pointer"
                  >
                    <td className="py-2 px-3 font-mono font-bold">
                      {r.tokenNumber || '—'} · {r.orderNumber}
                    </td>
                    <td className="py-2 px-3 text-[var(--oms-muted)] whitespace-nowrap">
                      {formatIstDateOnly(r.placedAt)}
                    </td>
                    <td className="py-2 px-3">{getDisplayCustomerName(r)}</td>
                    <td className="py-2 px-3 font-mono font-bold oms-tabular">
                      {formatCurrencyPaiseExact(r.pricingSnapshot?.totalPaise)}
                    </td>
                    <td className="py-2 px-3">
                      <OmsStatusBadge status={r.status} compact />
                    </td>
                    <td className="py-2 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(r)}
                        className="px-2 py-1 rounded border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        Invoice
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination Footer */}
      <div className="flex items-center justify-between text-xs text-[var(--oms-muted)] shrink-0">
        <span className="oms-tabular">
          {total} archived order{total === 1 ? '' : 's'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded border border-[var(--oms-line)] bg-[var(--oms-surface)] disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono px-2 oms-tabular">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded border border-[var(--oms-line)] bg-[var(--oms-surface)] disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

/* ── 4. REAL DATABASE REPORTS ────────────────────────────────────────────── */
export const OmsReportsView: React.FC<{
  storeId: string;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
}> = ({ storeId, authFetch }) => {
  const [days, setDays] = useState(7);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ days: String(days) });
      if (storeId && storeId !== 'ALL') qs.set('storeId', storeId);
      const res = await authFetch(`${API_BASE}/oms/reports?${qs.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setReport(d.data);
      }
    } finally {
      setLoading(false);
    }
  }, [storeId, days, authFetch]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const hourly: Array<{ hour: number; count: number }> = report?.hourlyOrdersToday || [];
  const maxHourCount = Math.max(1, ...hourly.map((h) => h.count));

  return (
    <div className="flex-1 min-h-0 oms-scroll space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[var(--oms-ink)]">
            Dark Store Operational Reports
          </h2>
          <p className="text-xs text-[var(--oms-muted)]">
            Live database aggregations (IST day boundary). Zero synthetic projections.
          </p>
        </div>
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] text-xs font-semibold"
        >
          <option value={1}>Last 24 hours</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </div>

      {loading && !report ? (
        <OmsSkeletonRows rows={4} />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              { label: 'Orders in Window', value: report?.totalOrders ?? 0 },
              { label: 'Delivered', value: report?.deliveredCount ?? 0 },
              { label: 'Cancelled', value: report?.cancelledCount ?? 0 },
              {
                label: 'Net Revenue',
                value: formatCurrencyPaiseExact(report?.netRevenuePaise ?? 0),
              },
              { label: 'SLA On-Time', value: `${report?.slaCompliancePct ?? 100}%` },
              { label: 'Avg Fulfilment', value: `${report?.avgFulfilmentMinutes ?? 0}m` },
            ].map((m) => (
              <div
                key={m.label}
                className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-3.5"
              >
                <div className="text-[11px] text-[var(--oms-muted)]">{m.label}</div>
                <div className="text-lg font-bold oms-tabular mt-1">{m.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--oms-ink)] flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4" />
                  Today Hourly Order Volume (IST)
                </span>
              </div>
              {hourly.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--oms-muted)]">
                  No orders recorded yet for today&apos;s IST window.
                </div>
              ) : (
                <div className="flex items-end gap-1 h-32 pt-4">
                  {Array.from({ length: 24 }).map((_, hr) => {
                    const found = hourly.find((h) => h.hour === hr);
                    const count = found?.count ?? 0;
                    const pct =
                      count === 0 ? 4 : Math.max(10, Math.round((count / maxHourCount) * 100));
                    return (
                      <div
                        key={hr}
                        className="flex-1 flex flex-col items-center gap-1 group"
                        title={`${hr}:00 IST — ${count} orders`}
                      >
                        <div
                          className={`w-full rounded-t transition-all ${
                            count > 0 ? 'bg-[var(--oms-accent)]' : 'bg-[var(--oms-surface-2)]'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                        {hr % 4 === 0 && (
                          <span className="text-[9px] font-mono text-[var(--oms-muted)]">
                            {hr}h
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4 space-y-3">
              <div className="text-xs font-semibold text-[var(--oms-ink)]">
                Top Moved SKUs ({days}d)
              </div>
              {!report?.topSkus?.length ? (
                <div className="py-10 text-center text-xs text-[var(--oms-muted)]">
                  No completed order SKUs recorded in this window.
                </div>
              ) : (
                <div className="divide-y divide-[var(--oms-line)] text-xs">
                  {report.topSkus.slice(0, 6).map((s: any, idx: number) => (
                    <div key={idx} className="py-2 flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{s.name}</span>
                      <span className="font-mono font-bold oms-tabular shrink-0">
                        {s.units} units
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

/* ── 5. WORKSTATION SETTINGS ─────────────────────────────────────────────── */
export const OmsSettingsView: React.FC<{
  darkMode: boolean;
  onToggleDarkMode: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  soundVolume: number;
  onSoundVolumeChange: (v: number) => void;
  autoLockMinutes: number;
  onAutoLockChange: (m: number) => void;
  onLockNow: () => void;
}> = ({
  darkMode,
  onToggleDarkMode,
  soundEnabled,
  onToggleSound,
  soundVolume,
  onSoundVolumeChange,
  autoLockMinutes,
  onAutoLockChange,
  onLockNow,
}) => (
  <div className="flex-1 min-h-0 oms-scroll space-y-4 max-w-3xl">
    <div>
      <h2 className="text-sm font-semibold text-[var(--oms-ink)] flex items-center gap-2">
        <Settings className="w-4 h-4" />
        Order Hub Workstation Settings
      </h2>
      <p className="text-xs text-[var(--oms-muted)]">
        Operator terminal preferences are saved locally in your browser session.
      </p>
    </div>

    <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] divide-y divide-[var(--oms-line)] text-xs">
      <div className="p-4 flex items-center justify-between gap-4">
        <div>
          <div className="font-semibold text-[var(--oms-ink)]">Appearance Theme</div>
          <div className="text-[var(--oms-muted)]">
            High-contrast daylight surface or low-glare dark mode
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleDarkMode}
          className="px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface-2)] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          {darkMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          <span>{darkMode ? 'Dark Mode' : 'Light Mode'}</span>
        </button>
      </div>

      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="font-semibold text-[var(--oms-ink)]">Live Order Audio Alerts</div>
            <div className="text-[var(--oms-muted)]">
              Chime when a new paid customer order arrives over WebSocket
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => playNotificationBeep(soundVolume)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] font-medium cursor-pointer"
            >
              Test Chime
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                soundEnabled
                  ? 'bg-[var(--oms-ok-bg)] text-[var(--oms-ok)] border border-[var(--oms-ok)]/30'
                  : 'bg-[var(--oms-surface-2)] text-[var(--oms-muted)] border border-[var(--oms-line)]'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span>{soundEnabled ? 'Enabled' : 'Muted'}</span>
            </button>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-[var(--oms-muted)] w-24">Volume: {soundVolume}%</span>
          <input
            type="range"
            min={10}
            max={100}
            value={soundVolume}
            onChange={(e) => onSoundVolumeChange(Number(e.target.value))}
            className="flex-1 max-w-xs accent-[var(--oms-ink)]"
          />
        </div>
      </div>

      <div className="p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="font-semibold text-[var(--oms-ink)]">Terminal Auto-Lock</div>
          <div className="text-[var(--oms-muted)]">
            Automatically lock screen after inactivity (requires your account password to unlock)
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={autoLockMinutes}
            onChange={(e) => onAutoLockChange(Number(e.target.value))}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] font-medium"
          >
            <option value={0}>Off</option>
            <option value={5}>5 minutes</option>
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
          </select>
          <button
            type="button"
            onClick={onLockNow}
            className="px-3 py-1.5 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock Now</span>
          </button>
        </div>
      </div>
    </div>

    <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-4 space-y-2.5 text-xs">
      <div className="font-semibold text-[var(--oms-ink)] flex items-center gap-2">
        <Keyboard className="w-4 h-4" />
        Keyboard Shortcuts
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[var(--oms-muted)]">
        <div>
          <kbd className="px-1.5 py-0.5 rounded border border-[var(--oms-line)] font-mono text-[var(--oms-ink)]">
            / or Ctrl+K
          </kbd>{' '}
          Focus global search
        </div>
        <div>
          <kbd className="px-1.5 py-0.5 rounded border border-[var(--oms-line)] font-mono text-[var(--oms-ink)]">
            J / K
          </kbd>{' '}
          Move row selection down / up
        </div>
        <div>
          <kbd className="px-1.5 py-0.5 rounded border border-[var(--oms-line)] font-mono text-[var(--oms-ink)]">
            Enter
          </kbd>{' '}
          Open focused order drawer
        </div>
        <div>
          <kbd className="px-1.5 py-0.5 rounded border border-[var(--oms-line)] font-mono text-[var(--oms-ink)]">
            A
          </kbd>{' '}
          Advance focused order stage
        </div>
        <div>
          <kbd className="px-1.5 py-0.5 rounded border border-[var(--oms-line)] font-mono text-[var(--oms-ink)]">
            N
          </kbd>{' '}
          Open manual New Order modal
        </div>
        <div>
          <kbd className="px-1.5 py-0.5 rounded border border-[var(--oms-line)] font-mono text-[var(--oms-ink)]">
            Esc
          </kbd>{' '}
          Close open drawer or modal
        </div>
      </div>
    </div>
  </div>
);
