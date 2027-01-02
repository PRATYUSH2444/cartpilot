import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, X, ToggleLeft, ToggleRight, Sparkles, RefreshCw } from 'lucide-react';
import { CouponRecord } from './types';
import { SmartCartCircularLoader } from '../loading';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { useAuth } from '../../context/AuthContext';
import { API_BASE } from '../../config/api';
import {
  formatLocaleDate,
  formatLocaleNumber,
  formatRupeesFromPaise,
} from '../../utils/shopperDisplay';

interface MarketingStats {
  totalRedemptions: number;
  totalDiscountGivenPaise: number;
  incrementalSalesPaise: number;
  roiMultiplier: number;
}

export const MerchantMarketingView: React.FC = () => {
  const { authFetch, token } = useAuth();
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [stats, setStats] = useState<MarketingStats>({
    totalRedemptions: 0,
    totalDiscountGivenPaise: 0,
    incrementalSalesPaise: 0,
    roiMultiplier: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDiscountType, setNewDiscountType] = useState<'PERCENT' | 'FLAT'>('PERCENT');
  const [newDiscount, setNewDiscount] = useState('15');
  const [newMinOrder, setNewMinOrder] = useState('400');
  const [newMaxCap, setNewMaxCap] = useState('150');
  const [newValidUntil, setNewValidUntil] = useState('2027-12-31');
  const [newFirstOrderOnly, setNewFirstOrderOnly] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useScrollLock(isAddModalOpen, {
    onEscape: () => setIsAddModalOpen(false),
  });

  const loadMarketing = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await authFetch(`${API_BASE}/coupons/merchant`);
      const json = await res.json();
      if (res.ok && json.success) {
        setCoupons(json.data.coupons || []);
        setStats(
          json.data.stats || {
            totalRedemptions: 0,
            totalDiscountGivenPaise: 0,
            incrementalSalesPaise: 0,
            roiMultiplier: 0,
          }
        );
      } else {
        setError(json.error?.message || 'Could not load promotional campaigns');
      }
    } catch {
      setError('Failed to connect to promotions API');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch, token]);

  useEffect(() => {
    loadMarketing();
  }, [loadMarketing]);

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await authFetch(`${API_BASE}/coupons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: newCode.trim().toUpperCase(),
          title: newTitle.trim() || undefined,
          discountType: newDiscountType,
          discountValue: parseFloat(newDiscount) || 10,
          minOrderPaise: Math.round(parseFloat(newMinOrder || '0') * 100),
          maxDiscountPaise:
            newDiscountType === 'PERCENT'
              ? Math.round(parseFloat(newMaxCap || '150') * 100)
              : Math.round(parseFloat(newDiscount || '0') * 100),
          firstOrderOnly: newFirstOrderOnly,
          validUntil: newValidUntil
            ? new Date(`${newValidUntil}T23:59:59.000Z`).toISOString()
            : null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || 'Failed to publish coupon');
        return;
      }
      setIsAddModalOpen(false);
      setNewCode('');
      setNewTitle('');
      await loadMarketing();
    } catch {
      setError('Network error while publishing coupon');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (coupon: CouponRecord) => {
    try {
      const res = await authFetch(`${API_BASE}/coupons/${coupon.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !coupon.isActive }),
      });
      if (res.ok) {
        await loadMarketing();
      } else {
        const json = await res.json().catch(() => null);
        setError(json?.error?.message || 'Cannot modify platform-wide coupon');
      }
    } catch {
      setError('Failed to update coupon status');
    }
  };

  const handleDelete = async (coupon: CouponRecord) => {
    try {
      const res = await authFetch(`${API_BASE}/coupons/${coupon.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await loadMarketing();
      } else {
        const json = await res.json().catch(() => null);
        setError(json?.error?.message || 'Cannot delete platform-wide coupon');
      }
    } catch {
      setError('Failed to delete coupon');
    }
  };

  const avgSavingsRupees =
    stats.totalRedemptions > 0
      ? Math.round(stats.totalDiscountGivenPaise / 100 / stats.totalRedemptions)
      : 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            Marketing &amp; Offers
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Create verified store promo codes synced live with shopper checkout &amp; invoices
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadMarketing}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Coupon</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-500 hover:text-rose-700"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Promotional Campaign Cards (100% Live Database Metrics) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">
            Total Redemptions
          </span>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            {formatLocaleNumber(stats.totalRedemptions)}
          </div>
          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1 inline-block">
            Verified checkout applications
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">
            Discount Given
          </span>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            {formatRupeesFromPaise(stats.totalDiscountGivenPaise, 0)}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 inline-block">
            Avg. ₹{avgSavingsRupees} savings / order
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">
            Attributed Sales
          </span>
          <div className="mt-2 text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
            {formatRupeesFromPaise(stats.incrementalSalesPaise, 0)}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 inline-block">
            {stats.roiMultiplier}x promo ROI
          </span>
        </div>
      </div>

      {/* Active Coupons Grid */}
      {isLoading ? (
        <div className="py-12 flex items-center justify-center text-slate-500">
          <SmartCartCircularLoader size="md" label="Loading live campaigns..." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {coupons.map((c) => {
            const isPercent = c.discountType === 'PERCENT';
            const valueNum = c.discountValue ?? c.discountPercent ?? 0;
            const expiryText = c.validUntil
              ? formatLocaleDate(c.validUntil, {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : 'No Expiry';
            const isPlatform = c.scope === 'PLATFORM';

            return (
              <div
                key={c.id}
                className={`p-5 rounded-2xl bg-white dark:bg-slate-900 border shadow-2xs space-y-4 transition-all flex flex-col justify-between ${
                  c.isActive
                    ? 'border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700'
                    : 'border-slate-200/70 dark:border-slate-800/60 opacity-70'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-sm tracking-wider">
                      {c.code}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isPlatform && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 flex items-center gap-0.5">
                          <Sparkles className="w-2.5 h-2.5" />
                          Platform
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          c.isActive
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {c.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <p className="font-semibold text-slate-900 dark:text-white text-sm">
                      {isPercent ? `${valueNum}% OFF` : `Flat ₹${valueNum} OFF`}
                      {c.firstOrderOnly ? ' (First Order)' : ''}
                    </p>
                    <p className="text-slate-400">
                      Min order ₹{Math.round((c.minOrderPaise || 0) / 100)}
                      {isPercent && c.maxDiscountPaise > 0
                        ? ` • Max discount ₹${Math.round(c.maxDiscountPaise / 100)}`
                        : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">Valid until: {expiryText}</p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 font-mono">
                  <span>{c.usageCount} times redeemed</span>
                  {!isPlatform && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(c)}
                        className="text-slate-500 hover:text-emerald-600 transition-colors cursor-pointer"
                        title={c.isActive ? 'Pause coupon' : 'Activate coupon'}
                      >
                        {c.isActive ? (
                          <ToggleRight className="w-5 h-5 text-emerald-600" />
                        ) : (
                          <ToggleLeft className="w-5 h-5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c)}
                        className="text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                        title="Delete coupon"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Coupon Modal */}
      {isAddModalOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsAddModalOpen(false);
            }}
          >
            <div
              className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Create Promotional Coupon
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateCoupon} className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Coupon Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={newCode}
                      onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                      placeholder="e.g. FESTIVE25"
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Discount Type *
                    </label>
                    <select
                      value={newDiscountType}
                      onChange={(e) => setNewDiscountType(e.target.value as 'PERCENT' | 'FLAT')}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                    >
                      <option value="PERCENT">Percentage (%)</option>
                      <option value="FLAT">Flat Amount (₹)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Offer Title
                  </label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Weekend Harvest Special"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {newDiscountType === 'PERCENT' ? 'Discount (%) *' : 'Flat Discount (₹) *'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={newDiscountType === 'PERCENT' ? 90 : 5000}
                      required
                      value={newDiscount}
                      onChange={(e) => setNewDiscount(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  {newDiscountType === 'PERCENT' ? (
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Max Discount Cap (₹)
                      </label>
                      <input
                        type="number"
                        value={newMaxCap}
                        onChange={(e) => setNewMaxCap(e.target.value)}
                        placeholder="150"
                        className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Valid Until
                      </label>
                      <input
                        type="date"
                        value={newValidUntil}
                        onChange={(e) => setNewValidUntil(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Min Order Amount (₹)
                    </label>
                    <input
                      type="number"
                      value={newMinOrder}
                      onChange={(e) => setNewMinOrder(e.target.value)}
                      placeholder="400"
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  {newDiscountType === 'PERCENT' && (
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Valid Until
                      </label>
                      <input
                        type="date"
                        value={newValidUntil}
                        onChange={(e) => setNewValidUntil(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                  )}
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                  <input
                    type="checkbox"
                    checked={newFirstOrderOnly}
                    onChange={(e) => setNewFirstOrderOnly(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Restrict to customer's first order only</span>
                </label>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-500 font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isSubmitting && <SmartCartCircularLoader size="sm" tone="onDark" />}
                    <span>Publish Coupon</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
