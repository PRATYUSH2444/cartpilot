import React, { useState, useEffect, useCallback } from 'react';
import {
  Warehouse,
  CheckCircle2,
  XCircle,
  ClipboardCheck,
  Boxes,
  History,
  Coins,
  RefreshCw,
  Plus,
  AlertTriangle,
  Truck,
  X,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE } from '../../config/api';
import { formatLocaleDateTime } from '../../utils/shopperDisplay';

type DarkStoreSubTab =
  'catalog' | 'receiving' | 'inventory' | 'ledger' | 'stores' | 'payouts' | 'intelligence';

interface AdminDarkStoreOpsViewProps {
  initialSection?: DarkStoreSubTab;
  showBanner: (type: 'success' | 'error', msg: string) => void;
}

export const AdminDarkStoreOpsView: React.FC<AdminDarkStoreOpsViewProps> = ({
  initialSection = 'receiving',
  showBanner,
}) => {
  const { authFetch, token } = useAuth();
  const [section, setSection] = useState<DarkStoreSubTab>(initialSection);
  const [isLoading, setIsLoading] = useState(false);

  // 1. Dark Stores
  const [stores, setStores] = useState<any[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [isCreateStoreOpen, setIsCreateStoreOpen] = useState(false);
  const [newStore, setNewStore] = useState({
    storeId: '',
    code: '',
    name: '',
    address: '',
    city: '',
    state: '',
    serviceablePincodes: '',
    deliveryFeeRupees: '25',
    freeDeliveryThresholdRupees: '199',
    minOrderRupees: '99',
    operatingHours: '06:00 - 22:00',
  });

  // 2. Catalog Proposals
  const [catalogFilter, setCatalogFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>(
    'PENDING'
  );
  const [proposals, setProposals] = useState<any[]>([]);
  const [reviewPriceInputs, setReviewPriceInputs] = useState<
    Record<string, { price: string; mrp: string; reason: string }>
  >({});
  const [translationEdits, setTranslationEdits] = useState<
    Record<string, { hiName: string; guName: string }>
  >({});

  // 3. Shipments / GRN
  const [shipments, setShipments] = useState<any[]>([]);
  const [activeGrnShipment, setActiveGrnShipment] = useState<any | null>(null);
  const [grnNotes, setGrnNotes] = useState('');
  const [grnLinesInput, setGrnLinesInput] = useState<
    Record<
      string,
      {
        receivedQty: string;
        acceptedQty: string;
        rejectedQty: string;
        binLocation: string;
        batchNumber: string;
        rejectionReason: string;
      }
    >
  >({});

  // 4. Inventory & Ledger
  const [inventoryItems, setInventoryItems] = useState<any[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<any[]>([]);
  const [adjustModalItem, setAdjustModalItem] = useState<any | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    type: 'ADJUSTED',
    delta: '0',
    reason: '',
    binLocation: '',
  });

  // 5. Supplier Consignment Statements & Payouts
  const [statements, setStatements] = useState<any[]>([]);
  const [payoutTarget, setPayoutTarget] = useState<any | null>(null);
  const [payoutForm, setPayoutForm] = useState({
    amountRupees: '',
    referenceNumber: '',
    periodLabel: 'Current Cycle',
    notes: '',
  });

  // 6. Ops Intelligence Report
  const [intelReport, setIntelReport] = useState<any | null>(null);

  const loadSectionData = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const storesRes = await authFetch(`${API_BASE}/inventory/dark-stores`);
      if (storesRes.ok) {
        const sJson = await storesRes.json();
        const list = sJson.data || [];
        setStores(list);
        if (!selectedStoreId && list.length > 0) {
          setSelectedStoreId(list[0].storeId);
        }
      }

      if (section === 'catalog') {
        const q = catalogFilter !== 'ALL' ? `?status=${catalogFilter}` : '';
        const res = await authFetch(`${API_BASE}/supply/admin/catalog/proposals${q}`);
        if (res.ok) {
          const j = await res.json();
          setProposals(j.data || []);
        }
      } else if (section === 'receiving') {
        const res = await authFetch(`${API_BASE}/supply/admin/shipments`);
        if (res.ok) {
          const j = await res.json();
          setShipments(j.data || []);
        }
      } else if (section === 'inventory') {
        const q = selectedStoreId ? `?storeId=${encodeURIComponent(selectedStoreId)}` : '';
        const res = await authFetch(`${API_BASE}/inventory/stock${q}`);
        if (res.ok) {
          const j = await res.json();
          setInventoryItems(j.data || []);
        }
      } else if (section === 'ledger') {
        const q = selectedStoreId
          ? `?storeId=${encodeURIComponent(selectedStoreId)}&limit=100`
          : '?limit=100';
        const res = await authFetch(`${API_BASE}/inventory/ledger${q}`);
        if (res.ok) {
          const j = await res.json();
          setLedgerEntries(j.data || []);
        }
      } else if (section === 'payouts') {
        const res = await authFetch(`${API_BASE}/supply/admin/statements`);
        if (res.ok) {
          const j = await res.json();
          setStatements(j.data || []);
        }
      } else if (section === 'intelligence') {
        const q = selectedStoreId ? `?storeId=${encodeURIComponent(selectedStoreId)}` : '';
        const res = await authFetch(`${API_BASE}/inventory/intelligence${q}`);
        if (res.ok) {
          const j = await res.json();
          setIntelReport(j.data || null);
        }
      }
    } catch {
      showBanner('error', 'Failed to load Dark Store operations data');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch, token, section, catalogFilter, selectedStoreId, showBanner]);

  useEffect(() => {
    loadSectionData();
  }, [loadSectionData]);

  // Catalog review action
  const handleCatalogReview = async (prod: any, action: 'APPROVE' | 'REJECT') => {
    const inp = reviewPriceInputs[prod._id] || {
      price: ((prod.pricePaise || prod.supplyPricePaise || 0) / 100).toString(),
      mrp: '',
      reason: '',
    };
    const body =
      action === 'APPROVE'
        ? {
            action: 'APPROVE',
            pricePaise: Math.round(parseFloat(inp.price || '0') * 100),
            mrpPaise: inp.mrp ? Math.round(parseFloat(inp.mrp) * 100) : undefined,
          }
        : {
            action: 'REJECT',
            reason: inp.reason || 'Does not meet SMARTCART catalog standards',
          };

    const res = await authFetch(`${API_BASE}/supply/admin/catalog/${prod._id}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await res.json();
    if (res.ok) {
      showBanner('success', j.message || `Product ${action.toLowerCase()}d`);
      loadSectionData();
    } else {
      showBanner('error', j.error?.message || 'Catalog review failed');
    }
  };

  const handleDraftProductTranslations = async (prod: any) => {
    const res = await authFetch(`${API_BASE}/supply/products/draft-translations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: prod.name,
        description: prod.description,
        packageUnit: prod.packageUnit,
        aliases: prod.aliases || [],
      }),
    });
    const j = await res.json();
    if (res.ok && j?.data?.translations) {
      setTranslationEdits((prev) => ({
        ...prev,
        [prod._id]: {
          hiName: j.data.translations.hi?.name || '',
          guName: j.data.translations.gu?.name || '',
        },
      }));
      showBanner('success', 'Drafted Hindi & Gujarati names for review.');
    } else {
      showBanner('error', j?.error?.message || 'Could not draft translations');
    }
  };

  const handleApproveProductTranslations = async (prod: any) => {
    const edit = translationEdits[prod._id] || {
      hiName: prod.translations?.hi?.name || '',
      guName: prod.translations?.gu?.name || '',
    };
    const res = await authFetch(`${API_BASE}/supply/admin/catalog/${prod._id}/translations`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        approveDrafts: true,
        translations: {
          ...(edit.hiName.trim()
            ? { hi: { name: edit.hiName.trim(), needsApproval: false, source: 'HUMAN' } }
            : {}),
          ...(edit.guName.trim()
            ? { gu: { name: edit.guName.trim(), needsApproval: false, source: 'HUMAN' } }
            : {}),
        },
      }),
    });
    const j = await res.json();
    if (res.ok) {
      showBanner('success', `Published translations for ${prod.name}`);
      loadSectionData();
    } else {
      showBanner('error', j?.error?.message || 'Failed to publish translations');
    }
  };

  // Start receiving shipment & open GRN form
  const handleOpenGrn = async (shipment: any) => {
    if (shipment.status === 'SENT') {
      await authFetch(`${API_BASE}/supply/admin/shipments/${shipment._id}/start-receiving`, {
        method: 'POST',
      });
    }
    const initialMap: Record<string, any> = {};
    for (const line of shipment.items || []) {
      const pid =
        typeof line.productId === 'string' ? line.productId : line.productId?._id || line.productId;
      initialMap[pid] = {
        receivedQty: String(line.submittedQty),
        acceptedQty: String(line.submittedQty),
        rejectedQty: '0',
        binLocation: 'A1-01',
        batchNumber: line.batchNumber || '',
        rejectionReason: '',
      };
    }
    setGrnLinesInput(initialMap);
    setGrnNotes('');
    setActiveGrnShipment(shipment);
  };

  const handleConfirmGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGrnShipment) return;
    const lines = (activeGrnShipment.items || []).map((line: any) => {
      const pid =
        typeof line.productId === 'string' ? line.productId : line.productId?._id || line.productId;
      const inp = grnLinesInput[pid];
      return {
        productId: pid,
        receivedQty: Number(inp?.receivedQty ?? line.submittedQty),
        acceptedQty: Number(inp?.acceptedQty ?? line.submittedQty),
        rejectedQty: Number(inp?.rejectedQty ?? 0),
        rejectionReason: inp?.rejectionReason?.trim() || undefined,
        binLocation: inp?.binLocation?.trim() || 'A1-01',
        batchNumber: inp?.batchNumber?.trim() || line.batchNumber,
      };
    });

    const res = await authFetch(
      `${API_BASE}/supply/admin/shipments/${activeGrnShipment._id}/receive`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: grnNotes, lines }),
      }
    );
    const j = await res.json();
    if (res.ok) {
      showBanner('success', j.message || 'GRN recorded cleanly');
      setActiveGrnShipment(null);
      loadSectionData();
    } else {
      showBanner('error', j.error?.message || 'GRN submission failed');
    }
  };

  // Sweep expired batches
  const handleSweepExpired = async () => {
    const res = await authFetch(`${API_BASE}/inventory/batches/sweep-expired`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId: selectedStoreId || undefined }),
    });
    const j = await res.json();
    if (res.ok) {
      showBanner('success', j.message || 'Expired batch sweep finished');
      loadSectionData();
    } else {
      showBanner('error', j.error?.message || 'Failed to sweep expired batches');
    }
  };

  // Manual Inventory Adjust
  const handleSubmitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModalItem) return;
    const pid =
      typeof adjustModalItem.productId === 'string'
        ? adjustModalItem.productId
        : adjustModalItem.productId?._id;
    const res = await authFetch(`${API_BASE}/inventory/adjust`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: adjustModalItem.storeId,
        productId: pid,
        type: adjustForm.type,
        quantityDelta: Number(adjustForm.delta),
        reason: adjustForm.reason,
        binLocation: adjustForm.binLocation || undefined,
      }),
    });
    const j = await res.json();
    if (res.ok) {
      showBanner('success', j.message || 'Adjustment logged cleanly');
      setAdjustModalItem(null);
      loadSectionData();
    } else {
      showBanner('error', j.error?.message || 'Stock adjustment failed');
    }
  };

  // Create Dark Store
  const handleCreateDarkStore = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch(`${API_BASE}/inventory/dark-stores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: newStore.storeId.trim(),
        code: newStore.code.trim() || undefined,
        name: newStore.name.trim(),
        address: newStore.address.trim(),
        city: newStore.city.trim(),
        state: newStore.state.trim(),
        serviceablePincodes: newStore.serviceablePincodes
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean),
        deliveryFeePaise: Math.round(parseFloat(newStore.deliveryFeeRupees || '25') * 100),
        freeDeliveryThresholdPaise: Math.round(
          parseFloat(newStore.freeDeliveryThresholdRupees || '199') * 100
        ),
        minOrderPaise: Math.round(parseFloat(newStore.minOrderRupees || '99') * 100),
        operatingHours: newStore.operatingHours,
      }),
    });
    const j = await res.json();
    if (res.ok) {
      showBanner('success', j.message || 'Dark Store created');
      setIsCreateStoreOpen(false);
      loadSectionData();
    } else {
      showBanner('error', j.error?.message || 'Failed to create Dark Store');
    }
  };

  // Record Payout
  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutTarget) return;
    const res = await authFetch(`${API_BASE}/supply/admin/payouts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        supplierId: payoutTarget.supplierId,
        amountPaise: Math.round(parseFloat(payoutForm.amountRupees || '0') * 100),
        referenceNumber: payoutForm.referenceNumber.trim(),
        periodLabel: payoutForm.periodLabel.trim(),
        notes: payoutForm.notes.trim() || undefined,
      }),
    });
    const j = await res.json();
    if (res.ok) {
      showBanner('success', j.message || 'Supplier payout recorded');
      setPayoutTarget(null);
      loadSectionData();
    } else {
      showBanner('error', j.error?.message || 'Failed to record payout');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 pb-10">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'receiving', label: 'GRN Receiving', icon: Truck },
            { id: 'catalog', label: 'Catalog & Pricing', icon: ClipboardCheck },
            { id: 'inventory', label: 'Dark Store Stock', icon: Boxes },
            { id: 'ledger', label: 'Stock Ledger', icon: History },
            { id: 'stores', label: 'Dark Stores', icon: Warehouse },
            { id: 'payouts', label: 'Supplier Payouts', icon: Coins },
            { id: 'intelligence', label: 'AI Ops Briefing', icon: Sparkles },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setSection(tab.id as DarkStoreSubTab)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {(section === 'inventory' || section === 'ledger' || section === 'intelligence') &&
            stores.length > 0 && (
              <select
                value={selectedStoreId}
                onChange={(e) => setSelectedStoreId(e.target.value)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {stores.map((s) => (
                  <option key={s.storeId} value={s.storeId}>
                    {s.name} ({s.code || s.storeId})
                  </option>
                ))}
              </select>
            )}
          <button
            onClick={loadSectionData}
            disabled={isLoading}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: CATALOG APPROVALS & RETAIL PRICING */}
      {section === 'catalog' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setCatalogFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  catalogFilter === st
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {proposals.map((p) => {
              const inp = reviewPriceInputs[p._id] || {
                price: ((p.pricePaise || p.supplyPricePaise || 0) / 100).toString(),
                mrp: p.mrpPaise ? (p.mrpPaise / 100).toString() : '',
                reason: '',
              };
              return (
                <div
                  key={p._id}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">
                        {p.name}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                        {p.packageSize} {p.packageUnit} • Shelf {p.shelfLifeDays || 7}d
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          p.approvalStatus === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : p.approvalStatus === 'REJECTED'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {p.approvalStatus || 'APPROVED'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Supplier: <strong>{p.merchantId?.businessName || 'Supplier'}</strong> • Supply
                      Cost:{' '}
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        ₹{(((p.supplyPricePaise ?? p.pricePaise) || 0) / 100).toFixed(2)}
                      </span>{' '}
                      • Current Live Price:{' '}
                      <span className="font-mono font-bold text-emerald-600">
                        ₹{((p.pricePaise || 0) / 100).toFixed(2)}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Selling ₹"
                      value={inp.price}
                      onChange={(e) =>
                        setReviewPriceInputs((prev) => ({
                          ...prev,
                          [p._id]: { ...inp, price: e.target.value },
                        }))
                      }
                      className="w-24 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="MRP ₹"
                      value={inp.mrp}
                      onChange={(e) =>
                        setReviewPriceInputs((prev) => ({
                          ...prev,
                          [p._id]: { ...inp, mrp: e.target.value },
                        }))
                      }
                      className="w-24 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                    />
                    <button
                      onClick={() => handleCatalogReview(p, 'APPROVE')}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Price
                    </button>
                    <input
                      type="text"
                      placeholder="Reject reason"
                      value={inp.reason}
                      onChange={(e) =>
                        setReviewPriceInputs((prev) => ({
                          ...prev,
                          [p._id]: { ...inp, reason: e.target.value },
                        }))
                      }
                      className="w-32 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <button
                      onClick={() => handleCatalogReview(p, 'REJECT')}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>

                  {/* Multilingual Translation Review & Approval */}
                  <div className="w-full pt-2 mt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-[11px]">
                    <input
                      type="text"
                      placeholder="हिन्दी नाम"
                      value={translationEdits[p._id]?.hiName ?? p.translations?.hi?.name ?? ''}
                      onChange={(e) =>
                        setTranslationEdits((prev) => ({
                          ...prev,
                          [p._id]: {
                            hiName: e.target.value,
                            guName: prev[p._id]?.guName ?? p.translations?.gu?.name ?? '',
                          },
                        }))
                      }
                      className="w-40 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <input
                      type="text"
                      placeholder="ગુજરાતી નામ"
                      value={translationEdits[p._id]?.guName ?? p.translations?.gu?.name ?? ''}
                      onChange={(e) =>
                        setTranslationEdits((prev) => ({
                          ...prev,
                          [p._id]: {
                            hiName: prev[p._id]?.hiName ?? p.translations?.hi?.name ?? '',
                            guName: e.target.value,
                          },
                        }))
                      }
                      className="w-40 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => void handleDraftProductTranslations(p)}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold cursor-pointer"
                    >
                      Draft HI/GU
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApproveProductTranslations(p)}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
                    >
                      Approve Translations
                    </button>
                    {(p.translations?.hi?.needsApproval || p.translations?.gu?.needsApproval) && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                        Pending translation review
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {proposals.length === 0 && (
              <div className="p-10 text-center text-xs text-slate-400 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                No product proposals in {catalogFilter} queue.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: GRN RECEIVING QUEUE */}
      {section === 'receiving' && (
        <div className="space-y-4">
          {activeGrnShipment && (
            <form
              onSubmit={handleConfirmGrn}
              className="p-5 rounded-3xl bg-white dark:bg-slate-900 border-2 border-emerald-500/40 shadow-lg space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Confirm Goods Receipt Note (GRN) — {activeGrnShipment.shipmentNumber}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Only accepted quantities enter sellable Dark Store inventory &amp; FEFO batches.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveGrnShipment(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5 text-xs">
                {(activeGrnShipment.items || []).map((line: any) => {
                  const pid =
                    typeof line.productId === 'string'
                      ? line.productId
                      : line.productId?._id || line.productId;
                  const val = grnLinesInput[pid] || {
                    receivedQty: String(line.submittedQty),
                    acceptedQty: String(line.submittedQty),
                    rejectedQty: '0',
                    binLocation: 'A1-01',
                    batchNumber: line.batchNumber || '',
                    rejectionReason: '',
                  };
                  return (
                    <div
                      key={pid}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 items-end"
                    >
                      <div className="md:col-span-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {line.productName}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          Sent: {line.submittedQty} • Batch {line.batchNumber}
                        </div>
                      </div>
                      <div className="md:col-span-1">
                        <label className="text-[10px] text-slate-400 block">Recvd</label>
                        <input
                          type="number"
                          min="0"
                          value={val.receivedQty}
                          onChange={(e) =>
                            setGrnLinesInput((p) => ({
                              ...p,
                              [pid]: { ...val, receivedQty: e.target.value },
                            }))
                          }
                          className="w-full p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div className="md:col-span-1">
                        <label className="text-[10px] text-emerald-600 block">Accepted</label>
                        <input
                          type="number"
                          min="0"
                          value={val.acceptedQty}
                          onChange={(e) => {
                            const acc = Math.max(0, Number(e.target.value || 0));
                            const rej = Math.max(0, Number(line.submittedQty) - acc);
                            setGrnLinesInput((p) => ({
                              ...p,
                              [pid]: {
                                ...val,
                                acceptedQty: e.target.value,
                                rejectedQty: String(rej),
                              },
                            }));
                          }}
                          className="w-full p-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 font-mono font-bold"
                        />
                      </div>
                      <div className="md:col-span-1">
                        <label className="text-[10px] text-rose-500 block">Rejected</label>
                        <input
                          type="number"
                          min="0"
                          value={val.rejectedQty}
                          onChange={(e) =>
                            setGrnLinesInput((p) => ({
                              ...p,
                              [pid]: { ...val, rejectedQty: e.target.value },
                            }))
                          }
                          className="w-full p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="text-[10px] text-slate-400 block">Shelf Bin *</label>
                        <input
                          type="text"
                          value={val.binLocation}
                          onChange={(e) =>
                            setGrnLinesInput((p) => ({
                              ...p,
                              [pid]: { ...val, binLocation: e.target.value },
                            }))
                          }
                          className="w-full p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div className="md:col-span-4">
                        <label className="text-[10px] text-slate-400 block">
                          Rejection / Discrepancy Reason {Number(val.rejectedQty) > 0 ? '*' : ''}
                        </label>
                        <input
                          type="text"
                          required={Number(val.rejectedQty) > 0}
                          placeholder="e.g. Damaged packaging, short count"
                          value={val.rejectionReason}
                          onChange={(e) =>
                            setGrnLinesInput((p) => ({
                              ...p,
                              [pid]: { ...val, rejectionReason: e.target.value },
                            }))
                          }
                          className="w-full p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <input
                  type="text"
                  value={grnNotes}
                  onChange={(e) => setGrnNotes(e.target.value)}
                  placeholder="Optional receiving dock note..."
                  className="flex-1 min-w-[200px] p-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 cursor-pointer"
                >
                  Post GRN &amp; Credit Inventory
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {shipments.map((sh) => (
              <div
                key={sh._id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                      {sh.shipmentNumber}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">
                      {sh.status}
                    </span>
                    {sh.grnId && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                        {sh.grnId.grnNumber} (+{sh.grnId.totalAccepted} acc /{' '}
                        {sh.grnId.totalRejected} rej)
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Supplier: <strong>{sh.supplierId?.businessName || 'Supplier'}</strong> • Hub{' '}
                    <span className="font-mono">{sh.storeId}</span> • {sh.totalSubmittedUnits} units
                    submitted
                  </p>
                </div>

                {['SENT', 'RECEIVING'].includes(sh.status) && (
                  <button
                    onClick={() => handleOpenGrn(sh)}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 cursor-pointer"
                  >
                    Inspect &amp; Receive GRN
                  </button>
                )}
              </div>
            ))}
            {shipments.length === 0 && (
              <div className="p-10 text-center text-xs text-slate-400 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                No supplier shipments awaiting receiving.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: CENTRAL DARK STORE INVENTORY */}
      {section === 'inventory' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={handleSweepExpired}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Sweep Expired FEFO Batches</span>
            </button>
          </div>

          {adjustModalItem && (
            <form
              onSubmit={handleSubmitAdjustment}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border-2 border-emerald-500/40 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-sm">
                  Manual Stock Adjustment — {adjustModalItem.productId?.name || 'SKU'} (
                  {adjustModalItem.storeId})
                </h4>
                <button
                  type="button"
                  onClick={() => setAdjustModalItem(null)}
                  className="text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <select
                  value={adjustForm.type}
                  onChange={(e) => setAdjustForm((p) => ({ ...p, type: e.target.value }))}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="ADJUSTED">Manual Count Adjustment</option>
                  <option value="DAMAGED">Mark Damaged / Spoiled</option>
                  <option value="EXPIRED">Write-off Expired</option>
                  <option value="RETURNED">Restock Return</option>
                  <option value="SENT_BACK">Return to Supplier</option>
                </select>
                <input
                  type="number"
                  required
                  placeholder="Delta e.g. -5 or +10"
                  value={adjustForm.delta}
                  onChange={(e) => setAdjustForm((p) => ({ ...p, delta: e.target.value }))}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold"
                />
                <input
                  type="text"
                  required
                  placeholder="Mandatory audit reason..."
                  value={adjustForm.reason}
                  onChange={(e) => setAdjustForm((p) => ({ ...p, reason: e.target.value }))}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 cursor-pointer"
              >
                Commit Immutable Ledger Entry
              </button>
            </form>
          )}

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-mono text-[11px]">
                    <th className="py-3 px-4">SKU / Bin</th>
                    <th className="py-3 px-3 text-right">On Hand</th>
                    <th className="py-3 px-3 text-right">Reserved</th>
                    <th className="py-3 px-3 text-right">Sellable</th>
                    <th className="py-3 px-3 text-right">In Transit</th>
                    <th className="py-3 px-3 text-right">Dmg / Exp</th>
                    <th className="py-3 px-3">Active FEFO Batches</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {inventoryItems.map((item) => (
                    <tr key={item._id}>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {item.productId?.name || 'SKU'}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          Bin {item.defaultBinLocation || 'A1-01'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold">{item.onHand}</td>
                      <td className="py-3 px-3 text-right font-mono text-amber-600">
                        {item.reserved}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-black text-emerald-600">
                        {item.available ?? Math.max(0, item.onHand - item.reserved)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-sky-600">
                        {item.inTransit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-rose-500">
                        {(item.damaged || 0) + (item.expired || 0)}
                      </td>
                      <td className="py-3 px-3 font-mono text-[10px] text-slate-500">
                        {(item.activeBatches || []).slice(0, 2).map((b: any) => (
                          <div key={b._id}>
                            {b.batchNumber}: {b.qtyRemaining}u ({b.binLocation})
                          </div>
                        ))}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => {
                            setAdjustForm({
                              type: 'ADJUSTED',
                              delta: '-1',
                              reason: '',
                              binLocation: item.defaultBinLocation || '',
                            });
                            setAdjustModalItem(item);
                          }}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Adjust
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: IMMUTABLE INVENTORY LEDGER */}
      {section === 'ledger' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-mono text-[11px]">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">SKU</th>
                  <th className="py-3 px-3 text-right">Qty Δ</th>
                  <th className="py-3 px-3 text-right">OnHand Before→After</th>
                  <th className="py-3 px-4">Reason / Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {ledgerEntries.map((le) => (
                  <tr key={le._id}>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">
                      {formatLocaleDateTime(le.createdAt)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800">
                        {le.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{le.productId?.name || 'SKU'}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      {le.quantityDelta > 0 ? `+${le.quantityDelta}` : le.quantityDelta}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                      {le.onHandBefore} → {le.onHandAfter}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500">{le.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 5: DARK STORES CRUD */}
      {section === 'stores' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setIsCreateStoreOpen((v) => !v)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Dark Store Hub
            </button>
          </div>

          {isCreateStoreOpen && (
            <form
              onSubmit={handleCreateDarkStore}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs"
            >
              <input
                required
                placeholder="Store ID (e.g. store_mum_01)"
                value={newStore.storeId}
                onChange={(e) => setNewStore((s) => ({ ...s, storeId: e.target.value }))}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
              <input
                placeholder="Hub Code (e.g. DARK-MUM-01)"
                value={newStore.code}
                onChange={(e) => setNewStore((s) => ({ ...s, code: e.target.value }))}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
              <input
                required
                placeholder="Hub Name"
                value={newStore.name}
                onChange={(e) => setNewStore((s) => ({ ...s, name: e.target.value }))}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <input
                required
                placeholder="Full Street Address"
                value={newStore.address}
                onChange={(e) => setNewStore((s) => ({ ...s, address: e.target.value }))}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 md:col-span-2"
              />
              <input
                placeholder="Pincodes (comma-separated)"
                value={newStore.serviceablePincodes}
                onChange={(e) =>
                  setNewStore((s) => ({ ...s, serviceablePincodes: e.target.value }))
                }
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold md:col-span-3 justify-self-end cursor-pointer"
              >
                Create Dark Store
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {stores.map((s) => (
              <div
                key={s.storeId}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-emerald-600">
                    {s.code || s.storeId}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                    {s.status} {s.isDefault ? '• DEFAULT' : ''}
                  </span>
                </div>
                <div className="font-bold text-sm text-slate-900 dark:text-white">{s.name}</div>
                <p className="text-slate-500">{s.address}</p>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1">
                  {(s.serviceablePincodes || []).map((pin: string) => (
                    <span
                      key={pin}
                      className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]"
                    >
                      {pin}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 6: SUPPLIER CONSIGNMENT STATEMENTS & PAYOUTS */}
      {section === 'payouts' && (
        <div className="space-y-4">
          {payoutTarget && (
            <form
              onSubmit={handleRecordPayout}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border-2 border-emerald-500/40 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <div className="sm:col-span-4 flex justify-between font-bold text-sm">
                <span>Record Consignment Payout — {payoutTarget.businessName}</span>
                <button
                  type="button"
                  onClick={() => setPayoutTarget(null)}
                  className="text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="number"
                step="0.01"
                required
                placeholder="Amount (₹)"
                value={payoutForm.amountRupees}
                onChange={(e) => setPayoutForm((p) => ({ ...p, amountRupees: e.target.value }))}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold"
              />
              <input
                type="text"
                required
                placeholder="UTR / Bank Reference *"
                value={payoutForm.referenceNumber}
                onChange={(e) => setPayoutForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
              <input
                type="text"
                required
                placeholder="Settlement Period"
                value={payoutForm.periodLabel}
                onChange={(e) => setPayoutForm((p) => ({ ...p, periodLabel: e.target.value }))}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer"
              >
                Record Payout
              </button>
            </form>
          )}

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-mono text-[11px]">
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-3 text-right">Sold Units</th>
                    <th className="py-3 px-3 text-right">Net Earned</th>
                    <th className="py-3 px-3 text-right">Paid to Date</th>
                    <th className="py-3 px-3 text-right">Amount Owed</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {statements.map((st) => (
                    <tr key={st.supplierId}>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {st.businessName}
                        </div>
                        <div className="text-[10px] text-slate-400">{st.contactEmail}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono">{st.totalUnitsSold}</td>
                      <td className="py-3 px-3 text-right font-mono">
                        ₹{(st.netEarnedPaise / 100).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-500">
                        ₹{(st.totalPaidPaise / 100).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">
                        ₹{(st.amountOwedPaise / 100).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => {
                            setPayoutForm({
                              amountRupees: (st.amountOwedPaise / 100).toFixed(2),
                              referenceNumber: `UTR-${Date.now().toString().slice(-6)}`,
                              periodLabel: 'Weekly Consignment Settlement',
                              notes: '',
                            });
                            setPayoutTarget(st);
                          }}
                          className="px-3 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                        >
                          Record Payout
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 7: AI OPERATIONS INTELLIGENCE BRIEFING */}
      {section === 'intelligence' && (
        <div className="space-y-4">
          {intelReport ? (
            <>
              <div className="p-5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    <Sparkles className="w-4 h-4" /> Dark Store Operations Intelligence Briefing (
                    {intelReport.storeId})
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 uppercase">
                    {intelReport.generatedBy}
                  </span>
                </div>
                <p className="text-xs text-slate-800 dark:text-slate-100 leading-relaxed">
                  {intelReport.narrativeSummary}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400">7-Day Units Sold</div>
                  <div className="mt-1 text-xl font-black font-mono">
                    {intelReport.summary?.totalUnitsSold7d ?? 0}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400">Out / Low Stock</div>
                  <div className="mt-1 text-xl font-black font-mono text-rose-600">
                    {intelReport.summary?.outOfStockSkus ?? 0} /{' '}
                    {intelReport.summary?.lowStockSkus ?? 0}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400">Expiring Batches (&le;7d)</div>
                  <div className="mt-1 text-xl font-black font-mono text-amber-600">
                    {intelReport.summary?.batchesExpiringSoonCount ?? 0}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400">Value at Expiry Risk</div>
                  <div className="mt-1 text-xl font-black font-mono">
                    ₹{((intelReport.summary?.valueAtRiskPaise ?? 0) / 100).toFixed(0)}
                  </div>
                </div>
              </div>

              {intelReport.restockRecommendations?.length > 0 && (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                  <h4 className="font-bold">Deterministic Restock Recommendations</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="text-[11px] font-mono text-slate-400 border-b border-slate-100 dark:border-slate-800">
                          <th className="py-2">SKU</th>
                          <th className="py-2 text-right">Available</th>
                          <th className="py-2 text-right">7d Sold / Velocity</th>
                          <th className="py-2 text-right">Recommended Reorder</th>
                          <th className="py-2 text-right">Urgency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                        {intelReport.restockRecommendations.map((r: any) => (
                          <tr key={r.productId}>
                            <td className="py-2 font-semibold">{r.name}</td>
                            <td className="py-2 text-right font-mono">{r.available}</td>
                            <td className="py-2 text-right font-mono">
                              {r.soldLast7Days} ({r.dailyVelocity}/day)
                            </td>
                            <td className="py-2 text-right font-mono font-bold text-emerald-600">
                              +{r.recommendedReorderQty}
                            </td>
                            <td className="py-2 text-right font-mono font-bold">{r.urgency}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="p-10 text-center text-xs text-slate-400 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              Computing Dark Store telemetry...
            </div>
          )}
        </div>
      )}
    </div>
  );
};
