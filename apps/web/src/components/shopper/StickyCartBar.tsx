import React from 'react';
import { motion } from 'motion/react';
import { ShoppingBag, ArrowRight } from 'lucide-react';
import { CartData } from '../../types';

interface StickyCartBarProps {
  cart: CartData | null;
  onOpenCart: () => void;
}

export const StickyCartBar: React.FC<StickyCartBarProps> = ({ cart, onOpenCart }) => {
  if (!cart || cart.itemCount === 0) return null;

  return (
    <motion.div
      data-testid="sticky-cart-bar"
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.18 }}
      className="w-full max-w-md mx-auto px-3 sm:px-4 pointer-events-none"
    >
      <button
        type="button"
        onClick={onOpenCart}
        className="w-full min-h-[50px] px-4 py-2.5 rounded-[var(--r-lg)] bg-[var(--brand-btn-bg)] hover:bg-[var(--brand-hover)] text-[var(--brand-btn-ink)] flex items-center justify-between shadow-[var(--shadow-lg)] border border-white/15 transition-colors cursor-pointer active:scale-[0.99] pointer-events-auto"
        aria-label={`View cart with ${cart.itemCount} items, total ${cart.pricing.formatted.total}`}
      >
        <div className="flex items-center gap-2.5">
          <ShoppingBag className="w-4 h-4 shrink-0" />
          <motion.span
            key={cart.itemCount}
            initial={{ scale: 0.85 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 480, damping: 24 }}
            className="text-sm font-semibold tabular-nums"
          >
            {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'}
          </motion.span>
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
    </motion.div>
  );
};
