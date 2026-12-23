import React from 'react';
import { ShoppingBag, ArrowRight } from 'lucide-react';
import { CartData } from '../../types';

interface StickyCartBarProps {
  cart: CartData | null;
  onOpenCart: () => void;
}

export const StickyCartBar: React.FC<StickyCartBarProps> = ({ cart, onOpenCart }) => {
  if (!cart || cart.itemCount === 0) return null;

  return (
    <div
      data-testid="sticky-cart-bar"
      className="w-full max-w-2xl mx-auto px-4 py-2 pointer-events-auto"
    >
      <button
        type="button"
        onClick={onOpenCart}
        className="w-full min-h-[52px] px-4 py-2.5 rounded-[var(--r-lg)] bg-[var(--brand-btn-bg)] hover:bg-[var(--brand-hover)] text-[var(--brand-btn-ink)] flex items-center justify-between shadow-[var(--shadow-md)] transition-colors cursor-pointer active:scale-[0.99]"
        aria-label={`View cart with ${cart.itemCount} items, total ${cart.pricing.formatted.total}`}
      >
        <div className="flex items-center gap-2.5">
          <ShoppingBag className="w-4 h-4 shrink-0" />
          <span className="text-sm font-semibold tabular-nums">
            {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'}
          </span>
          <span aria-hidden="true" className="opacity-60">
            ·
          </span>
          <span className="text-sm font-bold tabular-nums">{cart.pricing.formatted.total}</span>
        </div>

        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <span>View cart</span>
          <ArrowRight className="w-4 h-4" />
        </div>
      </button>
    </div>
  );
};
