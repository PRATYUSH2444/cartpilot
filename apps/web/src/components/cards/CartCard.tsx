import React from 'react';
import { ShoppingCart, Plus, Minus, Trash2, ArrowRight, Truck, FileText } from 'lucide-react';
import { CartData, LampStatus } from '../../types';
import { DecisionLamp } from '../DecisionLamp';
import { Button } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface CartCardProps {
  cart: CartData;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onInitiateCheckout: () => void;
  checkoutLabel?: string;
  onUpdateDeliveryNote?: (note: string) => void;
  lampStatus: LampStatus;
  lampReasonCode?: string;
  lampReasonText?: string;
  isLoading?: boolean;
}

export const CartCard: React.FC<CartCardProps> = ({
  cart,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onInitiateCheckout,
  checkoutLabel = 'Proceed to checkout',
  onUpdateDeliveryNote,
  lampStatus,
  lampReasonCode,
  lampReasonText,
  isLoading = false,
}) => {
  const { items, pricing } = cart;
  const thresholdPaise = pricing.freeDeliveryThresholdPaise || 50000;
  const isFreeDelivery = pricing.deliveryFeePaise === 0 && pricing.subtotalPaise > 0;
  const neededForFreeDeliveryPaise = Math.max(0, thresholdPaise - pricing.subtotalPaise);
  const freeDeliveryPercent = Math.min(
    100,
    Math.round((pricing.subtotalPaise / thresholdPaise) * 100)
  );

  return (
    <div className="w-full rounded-[--r-lg] border border-[--line] bg-[--surface] p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-[--line]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center">
            <ShoppingCart className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[--ink]">Your cart</h3>
            <p className="text-xs text-[--mut] tabular-nums">
              {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'}
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            disabled={isLoading}
            className="min-h-[36px] px-2 text-xs text-[--mut] hover:text-[--danger] transition-colors flex items-center gap-1 font-medium cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="py-6 text-center space-y-1">
          <p className="text-sm font-medium text-[--ink]">Your cart is empty</p>
          <p className="text-xs text-[--mut]">Ask the assistant or tap items below to add.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div
              key={item.productId}
              className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] flex items-center justify-between gap-3"
            >
              <div className="flex-1 min-w-0">
                <h4 className="text-xs font-semibold text-[--ink] truncate">{item.name}</h4>
                <div className="text-xs text-[--mut] mt-0.5 tabular-nums">
                  {formatRupeesFromPaise(item.pricePaise, 2)} · {item.packageSize}{' '}
                  {item.packageUnit}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center border border-[--line] rounded-[--r-sm] bg-[--surface] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(item.productId, item.quantity - 1)}
                    disabled={isLoading}
                    className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-7 text-center text-xs font-semibold text-[--ink] tabular-nums">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(item.productId, item.quantity + 1)}
                    disabled={isLoading || item.quantity >= item.availableStock}
                    className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[--mut] hover:text-[--ink] disabled:opacity-40 cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="w-16 text-right font-semibold text-xs text-[--ink] tabular-nums">
                  {item.formattedItemTotal}
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveItem(item.productId)}
                  disabled={isLoading}
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[--mut] hover:text-[--danger] cursor-pointer"
                  aria-label="Remove item"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg]">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-[--ink-2] flex items-center gap-1.5 font-medium">
              <Truck className="w-3.5 h-3.5 text-[--brand]" />
              {isFreeDelivery
                ? 'Free delivery unlocked'
                : `Add ${formatRupeesFromPaise(neededForFreeDeliveryPaise)} more for free delivery`}
            </span>
            <span className="text-[--ink] text-xs font-semibold tabular-nums">
              {freeDeliveryPercent}%
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[--line] overflow-hidden">
            <div
              className="h-full bg-[--brand] rounded-full transition-all duration-300"
              style={{ width: `${freeDeliveryPercent}%` }}
            />
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="p-3.5 rounded-[--r-md] border border-[--line] bg-[--bg] space-y-1.5 text-xs">
          <div className="flex justify-between text-[--mut]">
            <span>Items total</span>
            <span className="font-medium text-[--ink] tabular-nums">
              {pricing.formatted.subtotal}
            </span>
          </div>
          <div className="flex justify-between text-[--mut]">
            <span>Delivery fee</span>
            <span className="font-medium text-[--ink] tabular-nums">
              {isFreeDelivery ? (
                <span className="text-[--brand] font-semibold">Free</span>
              ) : (
                pricing.formatted.deliveryFee
              )}
            </span>
          </div>
          <div className="flex justify-between text-[--mut]">
            <span>Taxes &amp; charges</span>
            <span className="font-medium text-[--ink] tabular-nums">{pricing.formatted.tax}</span>
          </div>
          {pricing.discountPaise > 0 && (
            <div className="flex justify-between text-[--brand]">
              <span>Coupon savings</span>
              <span className="font-medium tabular-nums">-{pricing.formatted.discount}</span>
            </div>
          )}
          <div className="pt-2 border-t border-[--line] flex justify-between items-baseline font-bold text-sm text-[--ink]">
            <span>Total</span>
            <span className="text-base text-[--brand] tabular-nums">{pricing.formatted.total}</span>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] space-y-1.5">
          <label className="text-xs font-semibold text-[--ink] flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-[--brand]" />
            <span>Delivery note (optional)</span>
          </label>
          <input
            type="text"
            value={cart.deliveryNote || ''}
            onChange={(e) => onUpdateDeliveryNote?.(e.target.value)}
            placeholder="e.g. Leave with security, ring bell once"
            className="w-full min-h-[40px] px-3 rounded-[--r-sm] bg-[--surface] border border-[--line] text-xs text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
            maxLength={500}
          />
        </div>
      )}

      {items.length > 0 && (
        <DecisionLamp status={lampStatus} reasonCode={lampReasonCode} reasonText={lampReasonText} />
      )}

      {items.length > 0 && (
        <Button
          fullWidth
          onClick={onInitiateCheckout}
          disabled={isLoading || lampStatus === 'stop'}
          variant={lampStatus === 'stop' ? 'danger' : 'primary'}
          className="w-full"
        >
          <span>{checkoutLabel}</span>
          <ArrowRight className="w-4 h-4" />
        </Button>
      )}
    </div>
  );
};
