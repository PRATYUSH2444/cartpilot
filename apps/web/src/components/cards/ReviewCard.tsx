import React, { useState } from 'react';
import {
  MapPin,
  Clock,
  ShoppingBag,
  Tag,
  Wallet,
  Zap,
  Banknote,
  AlertTriangle,
  Info,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Lock,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { Button } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';
import { OFFICIAL_COUPONS } from '../../config/couponConfig';

export interface ReviewStockIssue {
  productId: string;
  name: string;
  requestedQty: number;
  availableStock: number;
  status: 'UNAVAILABLE' | 'OUT_OF_STOCK' | 'LOW_STOCK';
}

export interface ReviewPriceChange {
  productId: string;
  name: string;
  previousPricePaise: number;
  currentPricePaise: number;
  deltaPaise: number;
}

export interface ReviewCardData {
  stage?: string;
  cartVersion?: number;
  items: Array<{
    productId: string;
    name: string;
    imageUrl?: string;
    packageSize: number;
    packageUnit: string;
    quantity: number;
    unitPricePaise: number;
    subtotalPaise: number;
    availableStock: number;
    stockOk: boolean;
  }>;
  pricing: {
    subtotalPaise: number;
    deliveryFeePaise: number;
    platformFeePaise?: number;
    taxPaise: number;
    discountPaise: number;
    totalPaise: number;
    freeDeliveryRemainingPaise?: number;
    formatted?: {
      subtotal?: string;
      deliveryFee?: string;
      platformFee?: string;
      tax?: string;
      discount?: string;
      total?: string;
    };
  };
  address?: {
    _id?: string;
    fullName?: string;
    phone?: string;
    houseFlat?: string;
    apartmentStreet?: string;
    areaLocality?: string;
    city?: string;
    state?: string;
    pincode?: string;
    addressType?: 'HOME' | 'WORK' | 'OTHER';
    isServiceable?: boolean;
  };
  deliverySlot: string;
  deliveryNote?: string;
  darkStoreName?: string;
  couponCode?: string;
  couponValid?: boolean;
  couponReason?: string;
  walletBalancePaise: number;
  walletSufficient: boolean;
  priceChanges?: ReviewPriceChange[];
  stockIssues?: ReviewStockIssue[];
  totalDeltaPaise?: number;
  hasPriceDiff?: boolean;
  hasStockIssue?: boolean;
  blockingReasons?: string[];
  policy?: {
    outcome: 'ALLOW' | 'NEEDS_APPROVAL' | 'DENY';
    reasonCode?: string;
    explanation?: string;
    requiresApproval?: boolean;
    autoApproveUpToPaise?: number;
  };
  canPlaceOrder: boolean;
  confirmedOrderId?: string;
  selectedPaymentMethod?: 'RAZORPAY' | 'WALLET' | 'COD';
}

interface ReviewCardProps {
  messageId?: string;
  cardData: ReviewCardData;
  onChangeAddress?: () => void;
  onRefreshReview?: (opts: { couponCode?: string; messageId?: string }) => Promise<void> | void;
  onAdjustStock?: (stockIssues: ReviewStockIssue[], messageId?: string) => Promise<void> | void;
  onOpenRules?: () => void;
  onConfirmAndPay: (payload: {
    paymentMethod: 'RAZORPAY' | 'WALLET' | 'COD';
    couponCode?: string;
    deliveryNote?: string;
    expectedTotalPaise: number;
    confirmMandateOverride?: boolean;
    messageId?: string;
  }) => Promise<void>;
  isLoading?: boolean;
}

export const ReviewCard: React.FC<ReviewCardProps> = ({
  messageId,
  cardData,
  onChangeAddress,
  onRefreshReview,
  onAdjustStock,
  onOpenRules,
  onConfirmAndPay,
  isLoading = false,
}) => {
  const [selectedMethod, setSelectedMethod] = useState<'RAZORPAY' | 'WALLET' | 'COD'>(() => {
    if (cardData.selectedPaymentMethod) return cardData.selectedPaymentMethod;
    return cardData.walletSufficient ? 'WALLET' : 'RAZORPAY';
  });
  const [couponInput, setCouponInput] = useState(cardData.couponCode || '');
  const [deliveryNote, setDeliveryNote] = useState(cardData.deliveryNote || '');
  const [showItems, setShowItems] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAdjusting, setIsAdjusting] = useState(false);

  const pricing = cardData.pricing;
  const totalLabel = pricing.formatted?.total || formatRupeesFromPaise(pricing.totalPaise, 2);
  const walletLabel = formatRupeesFromPaise(cardData.walletBalancePaise, 2);
  const isCompleted = Boolean(cardData.confirmedOrderId);
  const isWalletDisabled = !cardData.walletSufficient;
  const effectiveMethod =
    selectedMethod === 'WALLET' && isWalletDisabled ? 'RAZORPAY' : selectedMethod;

  const addr = cardData.address;
  const addressSummary = addr
    ? [addr.houseFlat, addr.apartmentStreet, addr.areaLocality, addr.city, addr.pincode]
        .filter(Boolean)
        .join(', ')
    : 'Delivery address';

  const handlePay = async () => {
    if (!cardData.canPlaceOrder || isSubmitting || isCompleted) return;
    setIsSubmitting(true);
    try {
      await onConfirmAndPay({
        paymentMethod: effectiveMethod,
        couponCode: cardData.couponValid ? cardData.couponCode : undefined,
        deliveryNote: deliveryNote.trim() || undefined,
        expectedTotalPaise: pricing.totalPaise,
        confirmMandateOverride: Boolean(cardData.policy?.requiresApproval),
        messageId,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApplyCoupon = async (code: string) => {
    if (!onRefreshReview) return;
    const clean = code.trim().toUpperCase();
    setCouponInput(clean);
    await onRefreshReview({ couponCode: clean, messageId });
  };

  const handleSyncStock = async () => {
    if (!onAdjustStock || !cardData.stockIssues?.length) return;
    setIsAdjusting(true);
    try {
      await onAdjustStock(cardData.stockIssues, messageId);
    } finally {
      setIsAdjusting(false);
    }
  };

  return (
    <div
      data-testid="chat-review-card"
      className="w-full rounded-[--r-lg] border border-[--line] bg-[--surface] p-4 sm:p-5 space-y-4 text-[--ink]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-[--line]">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[--brand]">
              Review &amp; Pay
            </span>
            {cardData.darkStoreName && (
              <span className="text-[11px] text-[--mut] truncate">· {cardData.darkStoreName}</span>
            )}
          </div>
          <p className="text-xs text-[--mut]">
            Live prices and store stock verified for {cardData.items.length}{' '}
            {cardData.items.length === 1 ? 'item' : 'items'}
          </p>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[11px] text-[--mut] block">To pay</span>
          <span className="text-base font-bold text-[--brand] tabular-nums">{totalLabel}</span>
        </div>
      </div>

      {/* Stock Issues Notice */}
      {cardData.hasStockIssue && cardData.stockIssues && cardData.stockIssues.length > 0 && (
        <div
          role="alert"
          className="p-3 rounded-[--r-md] bg-[var(--warn-soft)] border border-[var(--line)] space-y-2 text-xs"
        >
          <div className="flex items-center gap-1.5 font-semibold text-[var(--warn)]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Stock changed in the hub</span>
          </div>
          <ul className="space-y-1 text-[var(--ink)]">
            {cardData.stockIssues.map((s) => (
              <li key={s.productId}>
                <strong>{s.name}</strong>:{' '}
                {s.status === 'LOW_STOCK'
                  ? `you asked for ${s.requestedQty}, only ${s.availableStock} left`
                  : 'currently out of stock'}
              </li>
            ))}
          </ul>
          {onAdjustStock && !isCompleted && (
            <Button
              size="sm"
              variant="secondary"
              loading={isAdjusting}
              onClick={handleSyncStock}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Adjust cart to available stock
            </Button>
          )}
        </div>
      )}

      {/* Live Price Diff Notice */}
      {cardData.hasPriceDiff && !cardData.hasStockIssue && (
        <div
          role="status"
          className="p-3 rounded-[--r-md] bg-[var(--info-soft)] border border-[var(--info)]/20 text-xs space-y-1"
        >
          <div className="flex items-center gap-1.5 font-semibold text-[var(--info)]">
            <Info className="w-4 h-4 shrink-0" />
            <span>Live price check updated your total</span>
          </div>
          {cardData.priceChanges && cardData.priceChanges.length > 0 ? (
            <ul className="space-y-0.5 text-[var(--ink-2)] tabular-nums">
              {cardData.priceChanges.map((p) => (
                <li key={p.productId}>
                  {p.name}: {formatRupeesFromPaise(p.previousPricePaise, 2)} &rarr;{' '}
                  <strong>{formatRupeesFromPaise(p.currentPricePaise, 2)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[var(--ink-2)]">
              Updated to live store pricing &amp; delivery fees ({totalLabel}).
            </p>
          )}
        </div>
      )}

      {/* Address & Next-Day Delivery Slot Summary */}
      <div className="p-3 rounded-[--r-md] bg-[--bg] border border-[--line] space-y-2 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-[--brand] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="font-semibold text-[--ink] block">
                {addr?.addressType || 'HOME'}
                {addr?.fullName ? ` · ${addr.fullName}` : ''}
              </span>
              <span className="text-[--mut] line-clamp-2">{addressSummary}</span>
            </div>
          </div>
          {onChangeAddress && !isCompleted && (
            <button
              type="button"
              onClick={onChangeAddress}
              className="text-xs font-semibold text-[--brand] hover:underline shrink-0 cursor-pointer"
            >
              Change
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 pt-1.5 border-t border-[--line] text-[--ink-2]">
          <Clock className="w-3.5 h-3.5 text-[--info] shrink-0" />
          <span>Next-day delivery · {cardData.deliverySlot}</span>
        </div>
      </div>

      {/* Expandable Item & Price Breakdown */}
      <div className="p-3 rounded-[--r-md] bg-[--bg] border border-[--line] space-y-2 text-xs">
        <button
          type="button"
          onClick={() => setShowItems((v) => !v)}
          className="w-full flex items-center justify-between font-semibold cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <ShoppingBag className="w-3.5 h-3.5 text-[--brand]" />
            <span>
              {cardData.items.length} {cardData.items.length === 1 ? 'item' : 'items'} in order
            </span>
          </span>
          {showItems ? (
            <ChevronUp className="w-4 h-4 text-[--mut]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[--mut]" />
          )}
        </button>

        {showItems && (
          <div className="space-y-1.5 pt-2 border-t border-[--line] max-h-44 overflow-y-auto pr-1">
            {cardData.items.map((item) => (
              <div key={item.productId} className="flex items-center justify-between gap-2">
                <span className="truncate text-[--ink-2]">
                  {item.name} ({item.packageSize} {item.packageUnit}) ×{item.quantity}
                </span>
                <span className="font-semibold tabular-nums shrink-0">
                  {formatRupeesFromPaise(item.subtotalPaise, 2)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-1 pt-2 border-t border-[--line] text-[--mut] tabular-nums">
          <div className="flex justify-between">
            <span>Items total</span>
            <span className="text-[--ink]">
              {pricing.formatted?.subtotal || formatRupeesFromPaise(pricing.subtotalPaise, 2)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Delivery fee</span>
            <span className={pricing.deliveryFeePaise === 0 ? 'text-[--brand] font-medium' : ''}>
              {pricing.deliveryFeePaise === 0
                ? 'Free'
                : formatRupeesFromPaise(pricing.deliveryFeePaise, 2)}
            </span>
          </div>
          {(pricing.platformFeePaise ?? 0) > 0 && (
            <div className="flex justify-between">
              <span>Handling fee</span>
              <span>{formatRupeesFromPaise(pricing.platformFeePaise ?? 0, 2)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span>Taxes</span>
            <span>{formatRupeesFromPaise(pricing.taxPaise, 2)}</span>
          </div>
          {pricing.discountPaise > 0 && (
            <div className="flex justify-between text-[--brand] font-medium">
              <span>Coupon ({cardData.couponCode})</span>
              <span>-{formatRupeesFromPaise(pricing.discountPaise, 2)}</span>
            </div>
          )}
          <div className="flex justify-between pt-1.5 border-t border-[--line] font-bold text-sm text-[--ink]">
            <span>Total</span>
            <span className="text-[--brand]">{totalLabel}</span>
          </div>
        </div>
      </div>

      {/* Inline Coupon & Delivery Note */}
      {!isCompleted && onRefreshReview && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Tag className="w-3.5 h-3.5 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Coupon code (WELCOME / FRESH50)"
                className="w-full min-h-[40px] pl-8 pr-3 rounded-[--r-md] bg-[--bg] border border-[--line] text-xs uppercase focus:border-[--brand] focus:outline-none"
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void handleApplyCoupon(couponInput)}
              disabled={isLoading || isSubmitting}
            >
              {couponInput.trim() ? 'Apply' : 'Clear'}
            </Button>
          </div>
          {cardData.couponCode && cardData.couponValid === false && cardData.couponReason && (
            <p className="text-[11px] text-[var(--warn)]">{cardData.couponReason}</p>
          )}
          {!cardData.couponValid && (
            <div className="flex flex-wrap gap-1.5">
              {OFFICIAL_COUPONS.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => void handleApplyCoupon(c.code)}
                  className="px-2 py-1 rounded-full bg-[--surface-2] border border-[--line] text-[11px] font-semibold text-[--ink-2] hover:border-[--brand] cursor-pointer"
                >
                  Apply {c.code}
                </button>
              ))}
            </div>
          )}
          <input
            type="text"
            value={deliveryNote}
            maxLength={200}
            onChange={(e) => setDeliveryNote(e.target.value)}
            placeholder="Optional delivery note (e.g., Leave at gate)"
            className="w-full min-h-[40px] px-3 rounded-[--r-md] bg-[--bg] border border-[--line] text-xs focus:border-[--brand] focus:outline-none"
          />
        </div>
      )}

      {/* Payment Method Picker */}
      {!isCompleted && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[--ink]">Choose payment method</p>

          <label
            onClick={() => setSelectedMethod('RAZORPAY')}
            className={`min-h-[48px] flex items-center justify-between p-2.5 rounded-[--r-md] border cursor-pointer transition-colors ${
              effectiveMethod === 'RAZORPAY'
                ? 'border-[--brand] bg-[--brand-soft]'
                : 'border-[--line] bg-[--bg]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Zap className="w-4 h-4 text-[--brand] shrink-0" />
              <div>
                <span className="text-xs font-semibold block">UPI / Card / NetBanking</span>
                <span className="text-[11px] text-[--mut]">Razorpay secure checkout</span>
              </div>
            </div>
            <input
              type="radio"
              name={`chat-pay-${messageId || 'review'}`}
              checked={effectiveMethod === 'RAZORPAY'}
              onChange={() => setSelectedMethod('RAZORPAY')}
              className="accent-[--brand] w-4 h-4 cursor-pointer"
            />
          </label>

          <label
            onClick={() => {
              if (!isWalletDisabled) setSelectedMethod('WALLET');
            }}
            className={`min-h-[48px] flex items-center justify-between p-2.5 rounded-[--r-md] border transition-colors ${
              isWalletDisabled
                ? 'opacity-50 cursor-not-allowed border-[--line] bg-[--bg]'
                : effectiveMethod === 'WALLET'
                  ? 'border-[--brand] bg-[--brand-soft] cursor-pointer'
                  : 'border-[--line] bg-[--bg] cursor-pointer'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Wallet className="w-4 h-4 text-[--savings] shrink-0" />
              <div>
                <span className="text-xs font-semibold block">CartPilot Wallet</span>
                <span className="text-[11px] text-[--mut] tabular-nums">
                  Balance: {walletLabel}
                  {isWalletDisabled ? ' (insufficient)' : ''}
                </span>
              </div>
            </div>
            <input
              type="radio"
              name={`chat-pay-${messageId || 'review'}`}
              checked={effectiveMethod === 'WALLET'}
              disabled={isWalletDisabled}
              onChange={() => !isWalletDisabled && setSelectedMethod('WALLET')}
              className="accent-[--brand] w-4 h-4 cursor-pointer"
            />
          </label>

          <label
            onClick={() => setSelectedMethod('COD')}
            className={`min-h-[48px] flex items-center justify-between p-2.5 rounded-[--r-md] border cursor-pointer transition-colors ${
              effectiveMethod === 'COD'
                ? 'border-[--brand] bg-[--brand-soft]'
                : 'border-[--line] bg-[--bg]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Banknote className="w-4 h-4 text-[--info] shrink-0" />
              <div>
                <span className="text-xs font-semibold block">Cash on Delivery</span>
                <span className="text-[11px] text-[--mut]">Pay when your order arrives</span>
              </div>
            </div>
            <input
              type="radio"
              name={`chat-pay-${messageId || 'review'}`}
              checked={effectiveMethod === 'COD'}
              onChange={() => setSelectedMethod('COD')}
              className="accent-[--brand] w-4 h-4 cursor-pointer"
            />
          </label>
        </div>
      )}

      {/* Policy / Spending Mandate Status */}
      {!isCompleted && cardData.policy?.outcome === 'DENY' && (
        <div className="p-3 rounded-[--r-md] bg-[var(--warn-soft)] border border-[var(--line)] text-xs space-y-2">
          <p className="font-medium text-[var(--ink)]">{cardData.policy.explanation}</p>
          {onOpenRules && (
            <Button size="sm" variant="secondary" onClick={onOpenRules}>
              Update spending limits
            </Button>
          )}
        </div>
      )}

      {!isCompleted && cardData.policy?.outcome !== 'DENY' && cardData.policy?.requiresApproval && (
        <div className="p-3 rounded-[--r-md] bg-[var(--surface-2)] border border-[var(--line)] text-xs flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[--brand] shrink-0 mt-0.5" />
          <span className="text-[--ink-2]">
            This order exceeds your quick-approve limit (
            {formatRupeesFromPaise(cardData.policy.autoApproveUpToPaise || 30000)}). Tapping below
            confirms and places it.
          </span>
        </div>
      )}

      {/* Primary Action */}
      {isCompleted ? (
        <div className="p-3 rounded-[--r-md] bg-[--brand-soft] text-[--brand] text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Checkout initiated — see payment / order update below.</span>
        </div>
      ) : (
        <Button
          fullWidth
          variant="primary"
          loading={isSubmitting || isLoading}
          disabled={!cardData.canPlaceOrder || isSubmitting}
          onClick={handlePay}
          data-testid="review-confirm-pay-btn"
        >
          <Lock className="w-4 h-4" />
          <span>
            {cardData.policy?.requiresApproval
              ? `Approve & Pay · ${totalLabel}`
              : effectiveMethod === 'COD'
                ? `Place COD order · ${totalLabel}`
                : `Pay ${totalLabel}`}
          </span>
          <ArrowRight className="w-4 h-4" />
        </Button>
      )}
    </div>
  );
};
