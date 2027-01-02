import React, { useState, useEffect, useCallback } from 'react';
import {
  Package,
  Truck,
  ShieldCheck,
  Plus,
  Send,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  X,
  Trash2,
} from 'lucide-react';
import { Product } from './types';
import { useAuth } from '../../context/AuthContext';
import { API_BASE } from '../../config/api';
import { formatLocaleDate } from '../../utils/shopperDisplay';

interface DarkStoreSummary {
  _id: string;
  storeId: string;
  code?: string;
  name: string;
  city?: string;
  status: string;
}

interface ShipmentLine {
  productId: string;
  productName: string;
  packLabel: string;
  submittedQty: number;
  receivedQty?: number;
  acceptedQty?: number;
  rejectedQty?: number;
  rejectionReason?: string;
  binLocation?: string;
  supplyPricePaise: number;
  batchNumber: string;
  expiryDate?: string;
}

interface SupplyShipment {
  _id: string;
  shipmentNumber: string;
  storeId: string;
  status:
    'DRAFT' | 'SENT' | 'RECEIVING' | 'ACCEPTED' | 'PARTIALLY_ACCEPTED' | 'REJECTED' | 'CANCELLED';
  items: ShipmentLine[];
  totalSubmittedUnits: number;
  totalSubmittedValuePaise: number;
  expectedArrivalAt?: string;
  sentAt?: string;
  receivedAt?: string;
  notes?: string;
  grnId?: {
    grnNumber: string;
    totalAccepted: number;
    totalRejected: number;
    discrepancyCount: number;
    receivedAt: string;
  };
  createdAt: string;
}

interface StockSummaryRow {
  productId: string;
  name: string;
  packLabel: string;
  category: string;
  approvalStatus: string;
  supplyPricePaise: number;
  sellingPricePaise: number;
  sentQty: number;
  acceptedQty: number;
  rejectedQty: number;
  soldQty: number;
  damagedOrExpiredQty: number;
  returnedQty: number;
  onHandQty: number;
}

interface DraftLineInput {
  productId: string;
  submittedQty: string;
  batchNumber: string;
  expiryDate: string;
}

interface FulfilmentViewProps {
  products: Product[];
  showBanner?: (type: 'success' | 'error', msg: string) => void;
}

export const MerchantFulfilmentView: React.FC<FulfilmentViewProps> = ({ products, showBanner }) => {
  const { authFetch, token } = useAuth();
  const [subTab, setSubTab] = useState<'shipments' | 'stock'>('shipments');
  const [darkStores, setDarkStores] = useState<DarkStoreSummary[]>([]);
  const [shipments, setShipments] = useState<SupplyShipment[]>([]);
  const [stockRows, setStockRows] = useState<StockSummaryRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [expandedShipmentId, setExpandedShipmentId] = useState<string | null>(null);

  // Create shipment drawer / panel state
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [targetStoreId, setTargetStoreId] = useState('');
  const [expectedArrival, setExpectedArrival] = useState('');
  const [notes, setNotes] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLineInput[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const approvedProducts = products.filter(
    (p) => (p.approvalStatus || 'APPROVED') === 'APPROVED' && p.isActive !== false
  );

  const fetchSupplyData = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const [storesRes, shipsRes, stockRes] = await Promise.all([
        authFetch(`${API_BASE}/supply/dark-stores`),
        authFetch(`${API_BASE}/supply/shipments`),
        authFetch(`${API_BASE}/supply/stock`),
      ]);

      if (storesRes.ok) {
        const sJson = await storesRes.json();
        const stores: DarkStoreSummary[] = sJson.data || [];
        setDarkStores(stores);
        if (!targetStoreId && stores.length > 0) {
          setTargetStoreId(stores[0].storeId);
        }
      }
      if (shipsRes.ok) {
        const shJson = await shipsRes.json();
        setShipments(shJson.data || []);
      }
      if (stockRes.ok) {
        const stJson = await stockRes.json();
        setStockRows(stJson.data || []);
      }
    } catch {
      showBanner?.('error', 'Failed to synchronize dark store supply data');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch, token, targetStoreId, showBanner]);

  useEffect(() => {
    fetchSupplyData();
  }, [fetchSupplyData]);

  const handleOpenComposer = () => {
    const defaultBatch = `BCH-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`;
    const defaultExpiry = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    setDraftLines(
      approvedProducts.length > 0
        ? [
            {
              productId: approvedProducts[0]._id,
              submittedQty: '20',
              batchNumber: defaultBatch,
              expiryDate: defaultExpiry,
            },
          ]
        : []
    );
    setNotes('');
    setExpectedArrival('');
    setIsComposerOpen(true);
  };

  const addDraftLine = () => {
    if (approvedProducts.length === 0) return;
    const defaultBatch = `BCH-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${draftLines.length + 1}`;
    const defaultExpiry = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    setDraftLines((prev) => [
      ...prev,
      {
        productId: approvedProducts[0]._id,
        submittedQty: '20',
        batchNumber: defaultBatch,
        expiryDate: defaultExpiry,
      },
    ]);
  };

  const handleSubmitShipment = async (submitImmediately: boolean) => {
    if (!targetStoreId || draftLines.length === 0) {
      showBanner?.('error', 'Select a Dark Store and add at least one product line');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        storeId: targetStoreId,
        expectedArrivalAt: expectedArrival || undefined,
        notes: notes.trim() || undefined,
        submitImmediately,
        items: draftLines.map((l) => ({
          productId: l.productId,
          submittedQty: Math.max(1, parseInt(l.submittedQty || '1', 10)),
          batchNumber: l.batchNumber.trim(),
          expiryDate: l.expiryDate || undefined,
        })),
      };

      const res = await authFetch(`${API_BASE}/supply/shipments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        showBanner?.('success', json.message || 'Supply shipment created');
        setIsComposerOpen(false);
        fetchSupplyData();
      } else {
        showBanner?.('error', json.error?.message || 'Failed to create shipment');
      }
    } catch {
      showBanner?.('error', 'Network error dispatching shipment');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleShipmentAction = async (shipmentId: string, action: 'SEND' | 'CANCEL') => {
    try {
      const res = await authFetch(`${API_BASE}/supply/shipments/${shipmentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (res.ok) {
        showBanner?.('success', json.message || 'Shipment updated');
        fetchSupplyData();
      } else {
        showBanner?.('error', json.error?.message || 'Failed to update shipment');
      }
    } catch {
      showBanner?.('error', 'Network error updating shipment');
    }
  };

  const statusBadge = (status: SupplyShipment['status']) => {
    const styles: Record<string, string> = {
      DRAFT: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      SENT: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
      RECEIVING: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
      ACCEPTED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
      PARTIALLY_ACCEPTED: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
      REJECTED: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
      CANCELLED: 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400',
    };
    return (
      <span
        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${styles[status] || styles.DRAFT}`}
      >
        {status.replace(/_/g, ' ')}
      </span>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-6 rounded-3xl bg-card border border-brd shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black font-display text-ink tracking-tight">
              Dark Store Supply &amp; GRN
            </h1>
            <span className="text-[10px] font-mono font-bold uppercase bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
              Consignment Intake
            </span>
          </div>
          <p className="text-xs sm:text-sm text-mut mt-1">
            Dispatch inventory batches directly to SMARTCART Dark Stores and track GRN receiving
            discrepancies &amp; real-time stock totals.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchSupplyData}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-brd bg-surface-1 hover:bg-surface-2 text-ink cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
          <button
            type="button"
            onClick={handleOpenComposer}
            disabled={approvedProducts.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Send Stock Shipment</span>
          </button>
        </div>
      </div>

      {/* Isolation notice */}
      <div className="p-3.5 rounded-2xl bg-surface-2 border border-brd text-xs text-ink flex items-center gap-2.5">
        <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-500" />
        <span>
          <strong>Strict Consignment Isolation:</strong> You track aggregate units sent, accepted,
          damaged/expired, returned, sold, and on-hand across Dark Store hubs — zero customer PII or
          order IDs are exposed.
        </span>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-brd pb-px">
        <button
          onClick={() => setSubTab('shipments')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            subTab === 'shipments'
              ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
              : 'border-transparent text-mut hover:text-ink'
          }`}
        >
          Inbound Shipments ({shipments.length})
        </button>
        <button
          onClick={() => setSubTab('stock')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            subTab === 'stock'
              ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
              : 'border-transparent text-mut hover:text-ink'
          }`}
        >
          My Dark Store Stock Totals ({stockRows.length})
        </button>
      </div>

      {/* Create / Send Stock Shipment Panel */}
      {isComposerOpen && (
        <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border-2 border-emerald-500/40 shadow-lg space-y-5 animate-in fade-in duration-150">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Create Consignment Supply Shipment
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setIsComposerOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Destination Dark Store *
              </label>
              <select
                value={targetStoreId}
                onChange={(e) => setTargetStoreId(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {darkStores.map((ds) => (
                  <option key={ds.storeId} value={ds.storeId}>
                    {ds.name} ({ds.code || ds.storeId})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Expected Dock Arrival
              </label>
              <input
                type="date"
                value={expectedArrival}
                onChange={(e) => setExpectedArrival(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Dispatch Note / Vehicle Ref
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Chilled van #4, morning crate"
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Batch Items ({draftLines.length})
              </span>
              <button
                type="button"
                onClick={addDraftLine}
                className="text-xs font-bold text-emerald-600 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add SKU Line
              </button>
            </div>

            {draftLines.map((line, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 text-xs items-end"
              >
                <div className="sm:col-span-4">
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Approved SKU
                  </label>
                  <select
                    value={line.productId}
                    onChange={(e) => {
                      const next = [...draftLines];
                      next[idx].productId = e.target.value;
                      setDraftLines(next);
                    }}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {approvedProducts.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.packageSize} {p.packageUnit}) — Supply ₹
                        {(((p.supplyPricePaise ?? p.pricePaise) || 0) / 100).toFixed(0)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={line.submittedQty}
                    onChange={(e) => {
                      const next = [...draftLines];
                      next[idx].submittedQty = e.target.value;
                      setDraftLines(next);
                    }}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Batch Number *
                  </label>
                  <input
                    type="text"
                    value={line.batchNumber}
                    onChange={(e) => {
                      const next = [...draftLines];
                      next[idx].batchNumber = e.target.value;
                      setDraftLines(next);
                    }}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={line.expiryDate}
                    onChange={(e) => {
                      const next = [...draftLines];
                      next[idx].expiryDate = e.target.value;
                      setDraftLines(next);
                    }}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setDraftLines((prev) => prev.filter((_, i) => i !== idx))}
                    disabled={draftLines.length === 1}
                    className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSubmitShipment(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSubmitShipment(true)}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-600 shadow-xs cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Sending...' : 'Send to Dark Store Now'}</span>
            </button>
          </div>
        </div>
      )}

      {/* SUBTAB 1: Shipments List */}
      {subTab === 'shipments' && (
        <div className="space-y-3">
          {shipments.length === 0 ? (
            <div className="p-12 rounded-3xl bg-card border border-brd text-center space-y-2">
              <Package className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm font-bold text-ink">No supply shipments dispatched yet</p>
              <p className="text-xs text-mut">
                Click &ldquo;Send Stock Shipment&rdquo; above once your SKU proposals are approved
                by Admin.
              </p>
            </div>
          ) : (
            shipments.map((sh) => {
              const isExpanded = expandedShipmentId === sh._id;
              return (
                <div
                  key={sh._id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden"
                >
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center shrink-0">
                        <Truck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                            {sh.shipmentNumber}
                          </span>
                          {statusBadge(sh.status)}
                          {sh.grnId && (
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              GRN: {sh.grnId.grnNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Hub: <span className="font-mono">{sh.storeId}</span> •{' '}
                          {sh.totalSubmittedUnits} units • Consignment value ₹
                          {(sh.totalSubmittedValuePaise / 100).toFixed(2)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {sh.status === 'DRAFT' && (
                        <>
                          <button
                            onClick={() => handleShipmentAction(sh._id, 'SEND')}
                            className="px-3 py-1.5 rounded-xl text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-500 cursor-pointer"
                          >
                            Send Now
                          </button>
                          <button
                            onClick={() => handleShipmentAction(sh._id, 'CANCEL')}
                            className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                      {sh.status === 'SENT' && (
                        <button
                          onClick={() => handleShipmentAction(sh._id, 'CANCEL')}
                          className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          Recall / Cancel
                        </button>
                      )}
                      <button
                        onClick={() => setExpandedShipmentId(isExpanded ? null : sh._id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-4 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="text-[11px] text-slate-400 font-mono border-b border-slate-200 dark:border-slate-700">
                            <th className="pb-2">SKU</th>
                            <th className="pb-2">Batch / Expiry</th>
                            <th className="pb-2 text-right">Sent</th>
                            <th className="pb-2 text-right">Accepted</th>
                            <th className="pb-2 text-right">Rejected</th>
                            <th className="pb-2">Bin / Discrepancy Note</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/60 dark:divide-slate-700/50">
                          {sh.items.map((line, i) => (
                            <tr key={i}>
                              <td className="py-2 font-semibold text-slate-800 dark:text-slate-200">
                                {line.productName}{' '}
                                <span className="text-[10px] text-slate-400 font-normal">
                                  ({line.packLabel})
                                </span>
                              </td>
                              <td className="py-2 font-mono text-[11px] text-slate-500">
                                {line.batchNumber}
                                {line.expiryDate && ` • Exp ${formatLocaleDate(line.expiryDate)}`}
                              </td>
                              <td className="py-2 text-right font-mono">{line.submittedQty}</td>
                              <td className="py-2 text-right font-mono text-emerald-600 font-bold">
                                {line.acceptedQty !== undefined ? line.acceptedQty : '—'}
                              </td>
                              <td className="py-2 text-right font-mono text-rose-600 font-bold">
                                {line.rejectedQty !== undefined && line.rejectedQty > 0
                                  ? line.rejectedQty
                                  : '0'}
                              </td>
                              <td className="py-2 text-[11px] text-slate-500">
                                {line.binLocation && (
                                  <span className="inline-flex items-center gap-1 mr-2 font-mono text-emerald-700 dark:text-emerald-300">
                                    <CheckCircle2 className="w-3 h-3" /> Bin {line.binLocation}
                                  </span>
                                )}
                                {line.rejectionReason && (
                                  <span className="inline-flex items-center gap-1 text-rose-600">
                                    <AlertTriangle className="w-3 h-3" /> {line.rejectionReason}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUBTAB 2: Aggregate Dark Store Stock Ledger */}
      {subTab === 'stock' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-slate-400 font-mono text-[11px]">
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-3 text-right">Supply Rate</th>
                  <th className="py-3 px-3 text-right">Sent</th>
                  <th className="py-3 px-3 text-right">Accepted</th>
                  <th className="py-3 px-3 text-right">Rejected</th>
                  <th className="py-3 px-3 text-right">Sold</th>
                  <th className="py-3 px-3 text-right">Damaged/Exp</th>
                  <th className="py-3 px-3 text-right">Returned</th>
                  <th className="py-3 px-4 text-right">On-Hand</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {stockRows.map((row) => (
                  <tr
                    key={row.productId}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">{row.name}</div>
                      <div className="text-[10px] text-slate-400">{row.packLabel}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      ₹{(row.supplyPricePaise / 100).toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">{row.sentQty}</td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-600">
                      {row.acceptedQty}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-rose-600">
                      {row.rejectedQty}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold">{row.soldQty}</td>
                    <td className="py-3 px-3 text-right font-mono text-amber-600">
                      {row.damagedOrExpiredQty}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-500">
                      {row.returnedQty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-slate-900 dark:text-white">
                      {row.onHandQty}
                    </td>
                  </tr>
                ))}
                {stockRows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      No SKU stock records yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
