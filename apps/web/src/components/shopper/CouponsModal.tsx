import React, { useState, useEffect } from 'react';
import { Ticket, Check, Copy, AlertCircle } from 'lucide-react';
import { OFFICIAL_COUPONS, validateAndComputeCoupon } from '../../config/couponConfig';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { BottomSheet, Button, EmptyState, ListRowsSkeleton } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface LiveCouponItem {
  id?: string;
  code: string;
  title?: string;
  description: string;
  discountType: 'FLAT' | 'PERCENT';
  discountValue: number;
  minOrderPaise: number;
  maxDiscountPaise: number;
  firstOrderOnly: boolean;
  badge?: string;
  isEligible: boolean;
  reason?: string;
}

interface CouponsModalProps {
  isOpen: boolean;
  onClose: () => void;
  showApply?: boolean;
  onApplyCoupon?: (code: string) => void;
  itemsTotalRupees?: number;
  isFirstOrder?: boolean;
}

export const CouponsModal: React.FC<CouponsModalProps> = ({
  isOpen,
  onClose,
  showApply = false,
  onApplyCoupon,
  itemsTotalRupees = 0,
  isFirstOrder = true,
}) => {
  const { token, authFetch } = useAuth();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [coupons, setCoupons] = useState<LiveCouponItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    const buildFallbackList = (): LiveCouponItem[] =>
      OFFICIAL_COUPONS.map((c) => {
        const validation = validateAndComputeCoupon(c.code, itemsTotalRupees, isFirstOrder);
        return {
          code: c.code,
          title: c.title,
          description: c.description,
          discountType: c.discountType,
          discountValue: c.discountAmount,
          minOrderPaise: c.minCartValue * 100,
          maxDiscountPaise: c.discountAmount * 100,
          firstOrderOnly: c.firstOrderOnly,
          badge: c.badge,
          isEligible: validation.isValid,
          reason: validation.reason,
        };
      });

    const loadCoupons = async () => {
      if (!token) {
        if (active) setCoupons(buildFallbackList());
        return;
      }
      setIsLoading(true);
      try {
        const totalPaise = Math.round(itemsTotalRupees * 100);
        const res = await authFetch(`${API_BASE}/coupons?itemsTotalPaise=${totalPaise}`);
        if (res.ok) {
          const data = await res.json();
          const list = data?.data?.coupons;
          if (active && Array.isArray(list)) {
            setCoupons(
              list.map((c: any) => ({
                id: c.id,
                code: c.code,
                title: c.title,
                description: c.description,
                discountType: c.discountType || 'FLAT',
                discountValue: Number(c.discountValue ?? c.discountAmount ?? 0),
                minOrderPaise: Number(c.minOrderPaise || 0),
                maxDiscountPaise: Number(c.maxDiscountPaise || 0),
                firstOrderOnly: Boolean(c.firstOrderOnly),
                badge: c.badge,
                isEligible: c.isEligible !== false,
                reason: c.reason,
              }))
            );
            return;
          }
        }
        if (active) setCoupons(buildFallbackList());
      } catch {
        if (active) setCoupons(buildFallbackList());
      } finally {
        if (active) setIsLoading(false);
      }
    };

    loadCoupons();
    return () => {
      active = false;
    };
  }, [isOpen, token, authFetch, itemsTotalRupees, isFirstOrder]);

  const handleCopy = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code);
    }
    setCopiedCode(code);
    setTimeout(() => {
      setCopiedCode(null);
    }, 1600);
  };

  const handleApply = (code: string) => {
    if (onApplyCoupon) {
      onApplyCoupon(code);
    }
    handleCopy(code);
    setTimeout(() => {
      onClose();
    }, 350);
  };

  return (
    <BottomSheet
      open={isOpen}
      onClose={onClose}
      title="Coupons & Offers"
      subtitle={
        showApply ? 'Tap Apply to use a coupon on your cart' : 'Each coupon can be used once'
      }
      maxWidthClass="sm:max-w-md"
    >
      <div className="space-y-3">
        {isLoading ? (
          <ListRowsSkeleton count={3} />
        ) : coupons.length === 0 ? (
          <EmptyState
            icon={<Ticket className="w-6 h-6" />}
            title="No offers available"
            description="Check back soon for new CartPilot savings."
          />
        ) : (
          coupons.map((coupon) => {
            const isEligible = coupon.isEligible;
            const discountLabel =
              coupon.discountType === 'PERCENT'
                ? `${coupon.discountValue}% off${
                    coupon.maxDiscountPaise
                      ? ` (up to ${formatRupeesFromPaise(coupon.maxDiscountPaise)})`
                      : ''
                  }`
                : `Flat ₹${coupon.discountValue} off`;

            return (
              <div
                key={coupon.id || coupon.code}
                className={`rounded-[--r-md] border p-4 space-y-3 transition-colors ${
                  isEligible
                    ? 'border-[--line] bg-[--surface-2]'
                    : 'border-[--line] bg-[--bg] opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-xs tracking-wide text-[--ink] bg-[--surface] px-2.5 py-1 rounded-[--r-sm] border border-[--line]">
                        {coupon.code}
                      </span>
                      <span className="font-semibold text-xs text-[--brand] tabular-nums">
                        {discountLabel}
                      </span>
                      {coupon.badge && (
                        <span className="text-[11px] font-semibold bg-[--brand-soft] text-[--brand] px-2 py-0.5 rounded-full">
                          {coupon.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[--ink-2] leading-snug">{coupon.description}</p>
                  </div>

                  {showApply ? (
                    <Button
                      size="sm"
                      variant={isEligible ? 'primary' : 'secondary'}
                      disabled={!isEligible}
                      onClick={() => handleApply(coupon.code)}
                      className="shrink-0"
                    >
                      {copiedCode === coupon.code ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Applied</span>
                        </>
                      ) : (
                        <span>Apply</span>
                      )}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant={copiedCode === coupon.code ? 'primary' : 'secondary'}
                      onClick={() => handleCopy(coupon.code)}
                      className="shrink-0"
                    >
                      {copiedCode === coupon.code ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </Button>
                  )}
                </div>

                {!isEligible && coupon.reason && (
                  <div className="flex items-center gap-1.5 text-xs text-[--warn] font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{coupon.reason}</span>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-[--mut] pt-2 border-t border-[--line] tabular-nums">
                  <span>Min order: {formatRupeesFromPaise(coupon.minOrderPaise || 0)}</span>
                  <span>{coupon.firstOrderOnly ? 'First order only' : 'Valid on all orders'}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </BottomSheet>
  );
};
