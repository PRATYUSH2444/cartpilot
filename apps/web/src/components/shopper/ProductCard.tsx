import React from 'react';
import { Plus, Minus, Heart } from 'lucide-react';
import { Product } from '../../types';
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
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  quantityInCart,
  isFavorite = false,
  onSelect,
  onAdd,
  onUpdateQuantity,
  onToggleFavorite,
}) => {
  const isOutOfStock = product.availableStock <= 0;
  const hasMrpDiscount =
    typeof product.mrpPaise === 'number' && product.mrpPaise > product.pricePaise;
  const weightLabel = `${product.packageSize} ${product.packageUnit}`;

  return (
    <div
      data-testid={`product-card-${product._id}`}
      className="group rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface)] overflow-hidden flex flex-col transition-colors hover:border-[var(--mut)]/40"
    >
      <div className="relative w-full aspect-square bg-[var(--surface-2)] overflow-hidden">
        <button
          type="button"
          onClick={() => onSelect(product)}
          className="w-full h-full block cursor-pointer focus-visible:outline-none"
          aria-label={`View ${product.name}`}
        >
          <ProductImage
            src={product.imageUrl}
            alt={product.name}
            category={product.category}
            className={`transition-transform duration-200 group-hover:scale-[1.03] ${
              isOutOfStock ? 'opacity-50 grayscale' : ''
            }`}
          />
        </button>

        {typeof product.isVegetarian === 'boolean' && (
          <span
            aria-label={product.isVegetarian ? 'Vegetarian' : 'Non-vegetarian'}
            title={product.isVegetarian ? 'Vegetarian' : 'Non-vegetarian'}
            className={`absolute top-2 left-2 w-4 h-4 rounded-[4px] bg-[var(--surface)] border flex items-center justify-center shadow-xs ${
              product.isVegetarian ? 'border-emerald-600' : 'border-red-600'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                product.isVegetarian ? 'bg-emerald-600' : 'bg-red-600'
              }`}
            />
          </span>
        )}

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
            className="absolute top-1.5 right-1.5 min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-[var(--surface)] border border-[var(--line)] shadow-sm flex items-center justify-center text-[var(--ink)] hover:border-[var(--danger)] cursor-pointer transition-transform active:scale-95"
          >
            <Heart
              className={`w-4 h-4 transition-colors ${
                isFavorite ? 'fill-[#EF4444] text-[#EF4444]' : 'text-[var(--ink)]'
              }`}
            />
          </button>
        )}

        {isOutOfStock && (
          <span className="absolute inset-x-2 bottom-2 py-1 rounded-[var(--r-sm)] bg-[var(--surface)]/95 border border-[var(--line)] text-[11px] font-medium text-[var(--mut)] text-center">
            Out of stock
          </span>
        )}
      </div>

      <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
        <button
          type="button"
          onClick={() => onSelect(product)}
          className="text-left cursor-pointer space-y-1 focus-visible:outline-none"
        >
          <h4 className="text-[13px] font-medium text-[var(--ink)] leading-snug line-clamp-2 min-h-[36px]">
            {product.name}
          </h4>
          <p className="text-xs text-[var(--mut)] leading-none">{weightLabel}</p>
        </button>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[var(--ink)] tabular-nums leading-none">
              {formatRupeesFromPaise(product.pricePaise)}
            </div>
            {hasMrpDiscount && (
              <div className="text-[11px] text-[var(--mut)] line-through tabular-nums mt-0.5 leading-none">
                {formatRupeesFromPaise(product.mrpPaise!)}
              </div>
            )}
          </div>

          {isOutOfStock ? (
            <span className="text-xs font-medium text-[var(--mut)]">Unavailable</span>
          ) : quantityInCart <= 0 ? (
            <button
              type="button"
              data-testid={`add-to-cart-${product._id}`}
              onClick={() => onAdd(product._id, 1)}
              className="min-h-[44px] min-w-[68px] px-3 rounded-[var(--r-md)] border border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)] hover:bg-[var(--brand-btn-bg)] hover:text-[var(--brand-btn-ink)] text-xs font-semibold tracking-wide transition-colors cursor-pointer active:scale-95"
            >
              ADD
            </button>
          ) : (
            <div
              className="min-h-[44px] inline-flex items-center rounded-[var(--r-md)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] overflow-hidden"
              role="group"
              aria-label={`Quantity controls for ${product.name}`}
            >
              <button
                type="button"
                aria-label={`Decrease quantity of ${product.name}`}
                onClick={() => onUpdateQuantity(product._id, quantityInCart - 1)}
                className="min-w-[36px] min-h-[44px] flex items-center justify-center hover:bg-black/15 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="min-w-[24px] text-center text-xs font-semibold tabular-nums">
                {quantityInCart}
              </span>
              <button
                type="button"
                aria-label={`Increase quantity of ${product.name}`}
                disabled={quantityInCart >= product.availableStock}
                onClick={() => onUpdateQuantity(product._id, quantityInCart + 1)}
                className="min-w-[36px] min-h-[44px] flex items-center justify-center hover:bg-black/15 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
