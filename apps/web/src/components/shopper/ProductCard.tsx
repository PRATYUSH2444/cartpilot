import React from 'react';
import { motion } from 'motion/react';
import { Plus, Minus, Heart } from 'lucide-react';
import { resolveProductLocalizedCopy } from '@cartpilot/shared/catalog';
import { Product } from '../../types';
import { useOptionalLanguage } from '../../context/LanguageContext';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';
import { ProductImage } from '../ui';

export interface ProductCardProps {
  product: Product;
  quantityInCart: number;
  isFavorite?: boolean;
  onSelect: (product: Product) => void;
  onAdd: (productId: string, quantity: number) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onToggleFavorite?: (productId: string) => void;
  compact?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  quantityInCart,
  isFavorite = false,
  onSelect,
  onAdd,
  onUpdateQuantity,
  onToggleFavorite,
  compact = false,
}) => {
  const langCtx = useOptionalLanguage();
  const localized = resolveProductLocalizedCopy(product, langCtx?.language);
  const displayName = localized.name || product.name;
  const isOutOfStock = product.availableStock <= 0;
  const hasMrpDiscount =
    typeof product.mrpPaise === 'number' && product.mrpPaise > product.pricePaise;
  const discountPct = hasMrpDiscount
    ? Math.round(((product.mrpPaise! - product.pricePaise) / product.mrpPaise!) * 100)
    : 0;
  const weightLabel = `${product.packageSize} ${localized.unit || product.packageUnit}`;

  return (
    <div
      data-testid={`product-card-${product._id}`}
      className="group rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--surface)] overflow-hidden flex flex-col transition-colors hover:border-[var(--mut)]/50"
    >
      <div className="relative w-full aspect-square bg-[var(--surface-2)] overflow-hidden">
        <button
          type="button"
          onClick={() => onSelect(product)}
          className="w-full h-full block cursor-pointer focus-visible:outline-none"
          aria-label={`View ${displayName}`}
        >
          <ProductImage
            src={product.imageUrl}
            alt={displayName}
            category={product.category}
            className={`transition-transform duration-200 group-hover:scale-[1.03] ${
              isOutOfStock ? 'opacity-50 grayscale' : ''
            }`}
          />
        </button>

        {/* Real MRP % Discount Badge (Tomato offer role — only when genuine mrpPaise > pricePaise) */}
        {discountPct > 0 && !isOutOfStock && (
          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-[var(--r-control)] bg-[var(--offer)] text-[var(--on-offer)] text-xs font-bold tracking-tight tabular-nums">
            {discountPct}% OFF
          </span>
        )}

        {/* FSSAI Veg/Non-Veg product marker (placed neatly bottom-left when available) */}
        {typeof product.isVegetarian === 'boolean' && (
          <span
            role="img"
            aria-label={product.isVegetarian ? 'Vegetarian' : 'Non-vegetarian'}
            title={product.isVegetarian ? 'Vegetarian' : 'Non-vegetarian'}
            className={`absolute bottom-1.5 left-1.5 w-4 h-4 rounded-[4px] bg-[var(--surface)] border flex items-center justify-center ${
              product.isVegetarian ? 'border-[var(--success)]' : 'border-[var(--error)]'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                product.isVegetarian ? 'bg-[var(--success)]' : 'bg-[var(--error)]'
              }`}
            />
          </span>
        )}

        {/* High-contrast solid opaque wishlist heart button (44x44px tap area) */}
        {onToggleFavorite && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(product._id);
            }}
            aria-label={
              isFavorite
                ? `Remove ${product.name} from wishlist`
                : `Save ${product.name} to wishlist`
            }
            aria-pressed={isFavorite}
            className="absolute top-1 right-1 min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-[var(--surface)] border border-[var(--line)] shadow-[var(--shadow-float)] flex items-center justify-center text-[var(--ink)] hover:border-[var(--offer)] cursor-pointer transition-transform active:scale-90"
          >
            <Heart
              className={`w-4 h-4 transition-colors ${
                isFavorite ? 'fill-[var(--offer)] text-[var(--offer)]' : 'text-[var(--ink)]'
              }`}
            />
          </button>
        )}

        {isOutOfStock && (
          <span className="absolute inset-x-2 bottom-2 py-1 rounded-[var(--r-sm)] bg-[var(--surface)] border border-[var(--line)] text-[11px] font-semibold text-[var(--mut)] text-center shadow-xs">
            Out of stock
          </span>
        )}
      </div>

      <div
        className={`${compact ? 'p-2.5 gap-2' : 'p-2.5 sm:p-3 gap-2'} flex-1 flex flex-col justify-between`}
      >
        <button
          type="button"
          onClick={() => onSelect(product)}
          className="text-left cursor-pointer space-y-1 focus-visible:outline-none"
        >
          <span className="inline-block px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[11px] font-medium text-[var(--mut)] leading-none tabular-nums">
            {weightLabel}
          </span>
          <h4 className="text-[13px] font-semibold text-[var(--ink)] leading-snug line-clamp-2 min-h-[36px]">
            {displayName}
          </h4>
        </button>

        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[var(--ink)] tabular-nums leading-none">
              {formatRupeesFromPaise(product.pricePaise)}
            </div>
            {hasMrpDiscount && (
              <div className="text-[11px] text-[var(--mut)] line-through tabular-nums mt-0.5 leading-none">
                {formatRupeesFromPaise(product.mrpPaise!)}
              </div>
            )}
          </div>

          {isOutOfStock ? (
            <span className="text-[11px] font-medium text-[var(--mut)]">Unavailable</span>
          ) : quantityInCart <= 0 ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              data-testid={`add-to-cart-${product._id}`}
              onClick={() => onAdd(product._id, 1)}
              className="min-h-[44px] min-w-[68px] px-3 rounded-[var(--r-control)] border border-[var(--primary)] bg-[var(--surface)] text-[var(--primary-text)] hover:bg-[var(--primary)] hover:text-[var(--on-primary)] text-xs font-bold tracking-wide transition-colors cursor-pointer"
            >
              ADD
            </motion.button>
          ) : (
            <motion.div
              initial={{ scale: 0.94 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.15 }}
              className="min-h-[44px] inline-flex items-center rounded-[var(--r-control)] bg-[var(--primary)] text-[var(--on-primary)] overflow-hidden"
              role="group"
              aria-label={`Quantity controls for ${product.name}`}
            >
              <button
                type="button"
                aria-label={`Decrease quantity of ${product.name}`}
                onClick={() => onUpdateQuantity(product._id, quantityInCart - 1)}
                className="min-w-[34px] min-h-[44px] flex items-center justify-center hover:bg-black/15 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="min-w-[22px] text-center text-xs font-bold tabular-nums">
                {quantityInCart}
              </span>
              <button
                type="button"
                aria-label={`Increase quantity of ${product.name}`}
                disabled={quantityInCart >= product.availableStock}
                onClick={() => onUpdateQuantity(product._id, quantityInCart + 1)}
                className="min-w-[34px] min-h-[44px] flex items-center justify-center hover:bg-black/15 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
};
