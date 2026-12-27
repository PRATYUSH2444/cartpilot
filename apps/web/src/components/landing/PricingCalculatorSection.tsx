import React, { useMemo, useState } from 'react';
import { Tag } from 'lucide-react';
import { computePricing, PRICING_CONFIG } from '../../config/pricingConfig';
import { OFFICIAL_COUPONS, validateAndComputeCoupon } from '../../config/couponConfig';

export const PricingCalculatorSection: React.FC = () => {
  const [cartItemsValue, setCartItemsValue] = useState<number>(360);
  const [selectedCouponCode, setSelectedCouponCode] = useState<string>('WELCOME');
  const [isFirstOrder, setIsFirstOrder] = useState<boolean>(true);

  const couponValidation = useMemo(() => {
    if (!selectedCouponCode) {
      return { isValid: false, discountAmount: 0, reason: undefined };
    }
    return validateAndComputeCoupon(selectedCouponCode, cartItemsValue, isFirstOrder);
  }, [selectedCouponCode, cartItemsValue, isFirstOrder]);

  const pricing = useMemo(() => {
    return computePricing({
      items: [
        {
          productId: 'calculator-sample',
          name: 'Estimated grocery basket',
          unitLabel: '1 basket',
          price: cartItemsValue,
          qty: 1,
          image: '',
        },
      ],
      couponDiscount: couponValidation.isValid ? couponValidation.discountAmount : 0,
      config: PRICING_CONFIG,
    });
  }, [cartItemsValue, couponValidation]);

  const sliderPercent = Math.round(((cartItemsValue - 100) / (1200 - 100)) * 100);

  return (
    <section
      id="pricing"
      aria-labelledby="clear-pricing-heading"
      className="py-12 sm:py-16 border-t border-lp-line"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left — Explanation */}
        <div className="lg:col-span-5 space-y-3">
          <h2
            id="clear-pricing-heading"
            className="font-lp-heading font-bold tracking-[-0.02em] text-2xl sm:text-3xl text-lp-text"
          >
            Clear pricing, before checkout
          </h2>
          <p className="text-sm sm:text-base text-lp-muted leading-relaxed">
            Every CartPilot bill follows one rule: items plus a ₹{PRICING_CONFIG.platformFee}{' '}
            handling fee, and a ₹{PRICING_CONFIG.deliveryFee} delivery fee until your basket passes
            ₹{PRICING_CONFIG.freeDeliveryThreshold}.
          </p>
          <p className="text-xs text-lp-muted leading-relaxed">
            Two official single-use coupons exist—no hidden surge pricing or surprise packaging
            charges.
          </p>
        </div>

        {/* Right — Interactive Calculator (Reusing checkout computePricing & validateAndComputeCoupon) */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-lp-line bg-lp-surface shadow-lp-card p-5 sm:p-6 space-y-5">
            {/* Cart value slider */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="pricing-basket-slider"
                  className="text-sm font-semibold text-lp-text"
                >
                  Basket item total
                </label>
                <span className="font-lp-heading font-bold text-lg text-lp-text tabular-nums">
                  ₹{cartItemsValue}
                </span>
              </div>

              <input
                id="pricing-basket-slider"
                type="range"
                min={100}
                max={1200}
                step={10}
                value={cartItemsValue}
                onChange={(e) => setCartItemsValue(Number(e.target.value))}
                style={{
                  background: `linear-gradient(to right, var(--lp-primary) ${sliderPercent}%, var(--lp-line) ${sliderPercent}%)`,
                }}
                className="w-full h-2 rounded-full appearance-none cursor-pointer accent-lp-primary"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-lp-muted tabular-nums">
                <span>₹100</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[250, 350, 550].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCartItemsValue(preset)}
                      className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-medium transition-colors tabular-nums ${
                        cartItemsValue === preset
                          ? 'border-lp-primary bg-lp-primary text-lp-on-primary font-semibold'
                          : 'border-lp-line bg-lp-bg text-lp-text hover:bg-lp-surface-alt'
                      }`}
                    >
                      ₹{preset}
                    </button>
                  ))}
                </div>
                <span>₹1,200</span>
              </div>
            </div>

            {/* Coupon & First Order Selector (Offer accent strictly scoped here) */}
            <div className="space-y-2.5 pt-2 border-t border-lp-line">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-lp-text">
                  <Tag className="w-3.5 h-3.5 text-lp-accent" aria-hidden="true" />
                  <span>Try an official coupon</span>
                </span>

                <label className="inline-flex items-center gap-2 text-xs text-lp-muted cursor-pointer min-h-[32px]">
                  <input
                    type="checkbox"
                    checked={isFirstOrder}
                    onChange={(e) => setIsFirstOrder(e.target.checked)}
                    className="w-4 h-4 rounded accent-lp-primary cursor-pointer"
                  />
                  <span>First CartPilot order</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2" role="group" aria-label="Coupon options">
                <button
                  type="button"
                  onClick={() => setSelectedCouponCode('')}
                  aria-pressed={selectedCouponCode === ''}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium transition-colors ${
                    selectedCouponCode === ''
                      ? 'border-lp-primary bg-lp-primary text-lp-on-primary font-semibold'
                      : 'border-lp-line bg-lp-bg text-lp-text hover:bg-lp-surface-alt'
                  }`}
                >
                  No coupon
                </button>
                {OFFICIAL_COUPONS.map((coupon) => {
                  const selected = selectedCouponCode === coupon.code;
                  return (
                    <button
                      key={coupon.code}
                      type="button"
                      onClick={() => setSelectedCouponCode(coupon.code)}
                      aria-pressed={selected}
                      className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium transition-colors tabular-nums ${
                        selected
                          ? 'border-lp-accent bg-lp-accent text-lp-on-accent font-semibold'
                          : 'border-lp-line bg-lp-bg text-lp-text hover:bg-lp-surface-alt'
                      }`}
                    >
                      {coupon.code} · ₹{coupon.discountAmount} off on ₹{coupon.minCartValue}+
                    </button>
                  );
                })}
              </div>

              {selectedCouponCode && !couponValidation.isValid && couponValidation.reason && (
                <p className="text-xs text-lp-accent font-medium">{couponValidation.reason}</p>
              )}
            </div>

            {/* Live Bill Breakdown */}
            <dl
              className="pt-3 border-t border-lp-line space-y-2 text-sm tabular-nums"
              aria-live="polite"
            >
              <div className="flex items-center justify-between gap-3">
                <dt className="text-lp-muted">Items total</dt>
                <dd className="font-medium text-lp-text">₹{pricing.itemsTotal}</dd>
              </div>

              {pricing.couponDiscount > 0 && (
                <div className="flex items-center justify-between gap-3 text-lp-accent">
                  <dt className="font-medium">Coupon ({selectedCouponCode})</dt>
                  <dd className="font-semibold">−₹{pricing.couponDiscount}</dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <dt className="text-lp-muted">Handling fee</dt>
                <dd className="font-medium text-lp-text">₹{pricing.platformFee}</dd>
              </div>

              <div className="flex items-center justify-between gap-3">
                <dt className="text-lp-muted">
                  Delivery fee{' '}
                  <span className="text-xs">
                    {pricing.remainingForFree === 0
                      ? `(Free past ₹${PRICING_CONFIG.freeDeliveryThreshold})`
                      : `(Add ₹${pricing.remainingForFree} more after coupon for free delivery)`}
                  </span>
                </dt>
                <dd className="font-medium text-lp-text">
                  {pricing.deliveryFee === 0 ? 'Free' : `₹${pricing.deliveryFee}`}
                </dd>
              </div>

              <div className="pt-2.5 border-t border-lp-line flex items-baseline justify-between gap-3">
                <dt className="font-lp-heading font-bold text-base text-lp-text">Final total</dt>
                <dd className="font-lp-heading font-bold text-xl text-lp-text">₹{pricing.total}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
};
