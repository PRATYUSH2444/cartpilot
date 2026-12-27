import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import {
  Package,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Phone,
  RefreshCw,
  Store,
  Check,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { Button } from '../../components/ui';
import { SmartCartIcon } from '../../components/BrandMark';

export const FieldRunnerPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [lot, setLot] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fetchRun = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/orders/public/field-run/${token}`);
      if (res.ok) {
        const d = await res.json();
        setLot(d.data);
      } else {
        const d = await res.json();
        setError(d.error?.message || 'Invalid or expired collection sheet link');
      }
    } catch {
      setError('Cannot connect to server');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchRun();
  }, [fetchRun]);

  const toggleCheckItem = (id: string) => {
    const next = new Set(checkedItems);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCheckedItems(next);
  };

  const handleMarkCollected = async () => {
    if (!token) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/orders/public/field-run/${token}/collect`, {
        method: 'POST',
      });
      if (res.ok) {
        setSuccessMessage('Pickup confirmed. Items logged for hub transfer.');
        fetchRun();
      } else {
        const d = await res.json();
        setError(d.error?.message || 'Failed to confirm pickup');
      }
    } catch {
      setError('Network error confirming pickup');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-dvh bg-[--bg] text-[--ink] flex items-center justify-center p-4">
        <div className="flex items-center gap-3">
          <RefreshCw className="w-5 h-5 animate-spin text-[--brand]" />
          <span className="text-sm font-semibold">Loading collection sheet...</span>
        </div>
      </div>
    );
  }

  if (error || !lot) {
    return (
      <div className="min-h-dvh bg-[--bg] text-[--ink] flex items-center justify-center p-4">
        <div className="max-w-md w-full p-6 rounded-[--r-lg] bg-[--surface] border border-[--line] text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-[--danger] mx-auto" />
          <h2 className="text-lg font-bold">Run sheet unavailable</h2>
          <p className="text-xs text-[--mut]">
            {error || 'This link may have expired or already been completed.'}
          </p>
          <Button variant="secondary" onClick={fetchRun}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const isCollected = lot.status === 'COLLECTED';
  const merchant = lot.merchantId || {};

  return (
    <div className="min-h-dvh bg-[--bg] text-[--ink] p-4 pb-20 select-none">
      <div className="max-w-lg mx-auto space-y-4">
        <div className="p-4 rounded-[--r-lg] bg-[--surface] border border-[--line] space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SmartCartIcon className="w-6 h-6 rounded-md" />
              <span className="font-bold text-sm">SMARTCART Field Collection</span>
            </div>
            <span
              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                isCollected ? 'bg-[--brand-soft] text-[--brand]' : 'bg-amber-500/10 text-[--warn]'
              }`}
            >
              {lot.status}
            </span>
          </div>

          <div className="text-xs text-[--mut] tabular-nums">Lot #{lot.lotNumber}</div>
        </div>

        <div className="p-4 rounded-[--r-lg] bg-[--surface] border border-[--line] space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[--brand]">
            <Store className="w-4 h-4" />
            <span>Pickup from</span>
          </div>
          <div className="text-sm font-bold text-[--ink]">
            {merchant.businessName || 'Partner Merchant'}
          </div>
          {merchant.contactPhone && (
            <div className="text-xs text-[--mut] flex items-center gap-1.5 tabular-nums">
              <Phone className="w-3.5 h-3.5" />
              <span>{merchant.contactPhone}</span>
            </div>
          )}
          {merchant.address && (
            <div className="text-xs text-[--mut] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>
                {merchant.address.street}, {merchant.address.city} - {merchant.address.postalCode}
              </span>
            </div>
          )}
        </div>

        {successMessage && (
          <div className="p-3.5 rounded-[--r-md] bg-[--brand-soft] text-[--brand] text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        <div className="p-4 rounded-[--r-lg] bg-[--surface] border border-[--line] space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-[--ink-2] tabular-nums">
            <span>Crate items ({lot.items?.length || 0})</span>
            <span className="text-[--brand]">{lot.totalUnits} units</span>
          </div>

          <div className="space-y-2">
            {lot.items?.map((item: any, idx: number) => {
              const isChecked = checkedItems.has(item.productId || String(idx)) || isCollected;
              return (
                <div
                  key={idx}
                  onClick={() => !isCollected && toggleCheckItem(item.productId || String(idx))}
                  className={`p-3 rounded-[--r-md] border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                    isChecked
                      ? 'bg-[--brand-soft] border-[--brand]/40'
                      : 'bg-[--bg] border-[--line]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                        isChecked
                          ? 'bg-[--brand] border-[--brand] text-[--on-brand]'
                          : 'border-[--mut]'
                      }`}
                    >
                      {isChecked && <Check className="w-3.5 h-3.5" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[--ink] truncate">{item.name}</div>
                      <div className="text-xs text-[--mut] tabular-nums">
                        {item.packageSize} {item.packageUnit}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-xs font-bold text-[--ink]">Qty: {item.totalQuantity}</div>
                    <div className="text-xs text-[--mut]">{item.orderCount} orders</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {!isCollected ? (
          <Button fullWidth onClick={handleMarkCollected} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Confirming pickup...</span>
              </>
            ) : (
              <>
                <Package className="w-4 h-4" />
                <span>Confirm crate pickup</span>
              </>
            )}
          </Button>
        ) : (
          <div className="p-4 rounded-[--r-lg] bg-[--brand-soft] text-center space-y-1">
            <CheckCircle2 className="w-8 h-8 text-[--brand] mx-auto" />
            <div className="text-xs font-bold text-[--brand]">Pickup completed</div>
            <p className="text-xs text-[--ink-2]">Return crate to the dispatch hub for sorting.</p>
          </div>
        )}
      </div>
    </div>
  );
};
