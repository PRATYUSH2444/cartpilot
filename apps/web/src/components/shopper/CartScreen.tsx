import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ShoppingBag, Trash2, Plus, Minus, ArrowRight, Tag, Ticket, Clock } from 'lucide-react';
import { CartData, PopulatedCartItem, Product } from '../../types';
import { PRICING_CONFIG, computePricing, CartItemData } from '../../config/pricingConfig';
import { AppBar, Button, Card, EmptyState, Input, ListRowsSkeleton, ProductImage } from '../ui';
import { formatRupeesAmount } from '../../utils/shopperDisplay';

export interface CartScreenProps {
  cart: CartData | null;
  products?: Product[];
  onAddToCart?: (productId: string, quantity?: number) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onProceedToCheckout: () => void;
  onUpdateDeliveryNote?: (note: string) => void;
  onExploreProducts: () => void;
  onOpenCoupons?: () => void;
  appliedCoupon?: { code: string; discountPaise: number } | null;
  onApplyCoupon?: (code: string) => boolean | Promise<boolean | { ok: boolean; error?: string }>;
  onRemoveCoupon?: () => void;
  selectedDeliverySlot?: 'morning' | 'evening';
  onSelectDeliverySlot?: (slot: 'morning' | 'evening') => void;
  onBack?: () => void;
  isLoading?: boolean;
}

export const CartScreen: React.FC<CartScreenProps> = ({
  cart,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onProceedToCheckout,
  onExploreProducts,
  onOpenCoupons,
  appliedCoupon,
  onApplyCoupon,
  onRemoveCoupon,
  onBack,
  isLoading = false,
}) => {
  const { t } = useTranslation(['shopper', 'common']);
  const [localCouponCode, setLocalCouponCode] = useState('');
  const [localCouponError, setLocalCouponError] = useState<string | null>(null);

  const items = useMemo(() => {
    const map = new Map<string, PopulatedCartItem>();
    for (const item of cart?.items || []) {
      if (!item.productId) continue;
      if (map.has(item.productId)) {
        const existing = map.get(item.productId)!;
        existing.quantity += item.quantity;
        existing.itemTotalPaise =
          (existing.itemTotalPaise || 0) + (item.itemTotalPaise || item.pricePaise * item.quantity);
      } else {
        map.set(item.productId, { ...item });
      }
    }
    return Array.from(map.values()).filter((it) => it.quantity > 0);
  }, [cart?.items]);

  const pricingItems: CartItemData[] = items.map((item) => ({
    productId: item.productId,
    name: item.name,
    unitLabel: `${item.packageSize} ${item.packageUnit}`,
    price: (item.pricePaise || 0) / 100,
    qty: item.quantity,
    image: item.imageUrl || '',
  }));

  const couponDiscountRupees = appliedCoupon ? appliedCoupon.discountPaise / 100 : 0;

  const livePricingConfig = useMemo(
    () => ({
      ...PRICING_CONFIG,
      freeDeliveryThreshold:
        cart?.pricing?.freeDeliveryThresholdPaise !== undefined
          ? Math.round(cart.pricing.freeDeliveryThresholdPaise / 100)
          : PRICING_CONFIG.freeDeliveryThreshold,
      platformFee:
        cart?.pricing?.platformFeePaise !== undefined
          ? Math.round(cart.pricing.platformFeePaise / 100)
          : PRICING_CONFIG.platformFee,
    }),
    [cart?.pricing?.freeDeliveryThresholdPaise, cart?.pricing?.platformFeePaise]
  );

  const pricing = computePricing({
    items: pricingItems,
    couponDiscount: couponDiscountRupees,
    config: livePricingConfig,
  });

  const handleFormApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = localCouponCode.trim().toUpperCase();
    if (!clean) return;

    if (appliedCoupon && appliedCoupon.code === clean) {
      setLocalCouponError(`Coupon '${clean}' is already applied.`);
      return;
    }

    if (onApplyCoupon) {
      const result = await onApplyCoupon(clean);
      const isSuccess = typeof result === 'boolean' ? result : result?.ok;
      if (isSuccess) {
        setLocalCouponCode('');
        setLocalCouponError(null);
      } else {
        const msg =
          typeof result === 'object' && result?.error
            ? result.error
            : `Invalid or ineligible coupon: ${clean}`;
        setLocalCouponError(msg);
      }
    } else {
      setLocalCouponError('Coupons unavailable right now.');
    }
  };

  return (
    <div className="flex-1 w-full bg-[var(--bg)] text-[var(--ink)] md:overflow-y-auto pb-24 md:pb-10">
      <AppBar
        className="md:static"
        title={t('shopper:cart.title')}
        subtitle={
          pricing.itemCount > 0 ? t('common:itemsCount', { count: pricing.itemCount }) : undefined
        }
        onBack={onBack || onExploreProducts}
        rightSlot={
          pricing.itemCount > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearCart}
              disabled={isLoading}
              className="text-[var(--danger)]"
            >
              {t('shopper:cart.clearCart')}
            </Button>
          ) : undefined
        }
      />

      <div className="max-w-5xl mx-auto px-4 py-4 sm:py-6">
        {isLoading && pricing.itemCount === 0 ? (
          <ListRowsSkeleton count={4} />
        ) : pricing.itemCount === 0 ? (
          <div className="max-w-md mx-auto py-8">
            <EmptyState
              icon={<ShoppingBag className="w-6 h-6" />}
              title={t('shopper:cart.emptyTitle')}
              description={t('shopper:cart.emptySubtitle')}
              actionLabel={t('shopper:cart.exploreStore')}
              onAction={onExploreProducts}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Items */}
            <div className="lg:col-span-7 space-y-3">
              {/* Free Delivery Progress */}
              {(() => {
                const freeDeliveryRemaining = Math.max(
                  0,
                  livePricingConfig.freeDeliveryThreshold - pricing.itemsTotal
                );
                const freeDeliveryProgressPct = Math.min(
                  100,
                  Math.round((pricing.itemsTotal / livePricingConfig.freeDeliveryThreshold) * 100)
                );
                return (
                  <Card padding="md">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium mb-2">
                      <span>
                        {freeDeliveryRemaining > 0
                          ? t('shopper:cart.addMoreForFreeDelivery', {
                              amount: formatRupeesAmount(freeDeliveryRemaining, 0),
                            })
                          : t('shopper:cart.freeDeliveryUnlocked')}
                      </span>
                      <span className="tabular-nums text-[var(--mut)]">
                        ₹{pricing.itemsTotal} / ₹{livePricingConfig.freeDeliveryThreshold}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                        style={{ width: `${freeDeliveryProgressPct}%` }}
                      />
                    </div>
                  </Card>
                );
              })()}

              {/* Item Rows */}
              <Card padding="none" className="divide-y divide-[var(--line)] overflow-hidden">
                {items.map((item) => {
                  const unitRupees = Math.round((item.pricePaise || 0) / 100);
                  const lineRupees = unitRupees * item.quantity;

                  return (
                    <div
                      key={item.productId}
                      className="p-3.5 sm:p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-14 h-14 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden shrink-0">
                          <ProductImage
                            src={item.imageUrl}
                            alt={item.name}
                            category={item.category}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium leading-snug truncate">{item.name}</p>
                          <p className="text-xs text-[var(--mut)] mt-0.5">
                            {item.packageSize} {item.packageUnit} ·{' '}
                            <span className="tabular-nums">₹{unitRupees}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="inline-flex items-center rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)]">
                          <button
                            type="button"
                            aria-label={`Decrease quantity of ${item.name}`}
                            onClick={() => onUpdateQuantity(item.productId, item.quantity - 1)}
                            disabled={isLoading}
                            className="min-w-[36px] min-h-[44px] flex items-center justify-center text-[var(--ink)] hover:bg-[var(--line)] cursor-pointer rounded-l-[var(--r-md)]"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="min-w-[26px] text-center text-xs font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase quantity of ${item.name}`}
                            onClick={() => onUpdateQuantity(item.productId, item.quantity + 1)}
                            disabled={isLoading || item.quantity >= item.availableStock}
                            className="min-w-[36px] min-h-[44px] flex items-center justify-center text-[var(--ink)] hover:bg-[var(--line)] cursor-pointer rounded-r-[var(--r-md)] disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <span className="min-w-[52px] text-right text-sm font-semibold tabular-nums">
                          ₹{lineRupees}
                        </span>

                        <button
                          type="button"
                          aria-label={`Remove ${item.name}`}
                          onClick={() => onRemoveItem(item.productId)}
                          disabled={isLoading}
                          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[var(--mut)] hover:text-[var(--danger)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </Card>
            </div>

            {/* Right Column: Coupon & Bill Summary */}
            <div className="lg:col-span-5 space-y-4">
              {/* Coupons */}
              <Card padding="md" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Tag className="w-4 h-4 text-[var(--offer)]" />
                    <span>Coupons</span>
                  </div>
                  {onOpenCoupons && (
                    <button
                      type="button"
                      onClick={onOpenCoupons}
                      className="min-h-[36px] text-xs font-semibold text-[var(--offer)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Ticket className="w-3.5 h-3.5" />
                      {t('shopper:cart.viewCoupons')}
                    </button>
                  )}
                </div>

                {appliedCoupon ? (
                  <div className="p-3 rounded-[var(--r-md)] bg-[var(--offer-soft)] flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[var(--offer)]">
                        {appliedCoupon.code} applied
                      </p>
                      <p className="text-xs text-[var(--ink)] tabular-nums">
                        Saving ₹{pricing.couponDiscount} on this order
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onRemoveCoupon?.()}
                      className="text-[var(--danger)]"
                    >
                      Remove
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleFormApplyCoupon} className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <Input
                        value={localCouponCode}
                        onChange={(e) => {
                          setLocalCouponCode(e.target.value.toUpperCase());
                          if (localCouponError) setLocalCouponError(null);
                        }}
                        placeholder={t('shopper:cart.couponPlaceholder')}
                        error={localCouponError}
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="secondary"
                      size="lg"
                      disabled={!localCouponCode.trim() || isLoading}
                    >
                      {t('common:apply')}
                    </Button>
                  </form>
                )}
              </Card>

              {/* Bill Summary */}
              <Card padding="md" className="space-y-3">
                <h2 className="text-sm font-semibold">{t('shopper:cart.billDetails')}</h2>

                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-[var(--mut)]">
                    <span>{t('shopper:cart.itemsTotal')}</span>
                    <span className="font-medium text-[var(--ink)] tabular-nums">
                      {formatRupeesAmount(pricing.itemsTotal, 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--mut)]">
                    <span>{t('shopper:cart.deliveryFee')}</span>
                    <span className="font-medium text-[var(--ink)] tabular-nums">
                      {pricing.deliveryFee === 0 ? (
                        <span className="text-[var(--success)] font-semibold">
                          {t('common:free')}
                        </span>
                      ) : (
                        formatRupeesAmount(pricing.deliveryFee, 0)
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--mut)]">
                    <span>{t('shopper:cart.handlingFee')}</span>
                    <span className="font-medium text-[var(--ink)] tabular-nums">
                      {formatRupeesAmount(pricing.platformFee, 0)}
                    </span>
                  </div>
                  {pricing.couponDiscount > 0 && (
                    <div className="flex justify-between text-[var(--offer)] font-medium">
                      <span>
                        {t('shopper:cart.couponDiscount')} ({appliedCoupon?.code})
                      </span>
                      <span className="tabular-nums">
                        -{formatRupeesAmount(pricing.couponDiscount, 0)}
                      </span>
                    </div>
                  )}

                  <div className="pt-3 border-t border-[var(--line)] flex items-baseline justify-between">
                    <span className="text-base font-semibold">{t('shopper:cart.toPay')}</span>
                    <span className="text-xl font-bold tabular-nums">
                      {formatRupeesAmount(pricing.total, 0)}
                    </span>
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={onProceedToCheckout}
                  disabled={pricing.itemCount === 0 || isLoading}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                  data-testid="cart-proceed-checkout-btn"
                >
                  {t('shopper:cart.proceedToCheckout')}
                </Button>

                <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--info)] font-medium pt-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{t('common:delivery.tomorrowBanner')}</span>
                </p>
              </Card>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
