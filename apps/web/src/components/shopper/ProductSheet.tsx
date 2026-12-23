import React, { useState } from 'react';
import { Plus, Minus, Heart, Sparkles } from 'lucide-react';
import { Product, PopulatedCartItem } from '../../types';
import { BottomSheet, Button } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface ProductSheetProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  cartItems?: PopulatedCartItem[];
  onAddToCart: (productId: string, quantity: number) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onViewInChat: (product: Product) => void;
  isWishlisted?: boolean;
  onToggleFavorite?: (productId: string) => void;
}

export const ProductSheet: React.FC<ProductSheetProps> = ({
  product,
  isOpen,
  onClose,
  cartItems,
  onAddToCart,
  onUpdateQuantity,
  onViewInChat,
  isWishlisted: controlledWishlisted,
  onToggleFavorite,
}) => {
  const [localWishlisted, setLocalWishlisted] = useState(false);
  const isWishlisted = controlledWishlisted ?? localWishlisted;

  if (!product) return null;

  const cartItem = cartItems?.find((i) => i.productId === product._id);
  const currentInCart = cartItem?.quantity ?? 0;
  const isOutOfStock = product.availableStock <= 0;
  const priceText = formatRupeesFromPaise(product.pricePaise);
  const hasMrpDiscount =
    typeof product.mrpPaise === 'number' && product.mrpPaise > product.pricePaise;
  const weightLabel = `${product.packageSize} ${product.packageUnit}`;

  return (
    <BottomSheet
      open={isOpen}
      onClose={onClose}
      title={product.name}
      subtitle={weightLabel}
      maxWidthClass="sm:max-w-lg"
      testId="product-sheet"
      footer={
        <div className="flex items-center gap-2.5">
          {isOutOfStock ? (
            <Button variant="secondary" size="lg" fullWidth disabled>
              Out of stock
            </Button>
          ) : currentInCart > 0 ? (
            <div className="flex-1 min-h-[48px] rounded-[var(--r-md)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] flex items-center justify-between px-1.5">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => onUpdateQuantity(product._id, currentInCart - 1)}
                className="min-w-[44px] min-h-[44px] rounded-[var(--r-sm)] flex items-center justify-center hover:bg-black/15 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold tabular-nums">
                {currentInCart} in cart ·{' '}
                {formatRupeesFromPaise(product.pricePaise * currentInCart)}
              </span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={currentInCart >= product.availableStock}
                onClick={() => onUpdateQuantity(product._id, currentInCart + 1)}
                className="min-w-[44px] min-h-[44px] rounded-[var(--r-sm)] flex items-center justify-center hover:bg-black/15 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <Button
              variant="primary"
              size="lg"
              className="flex-1"
              onClick={() => onAddToCart(product._id, 1)}
            >
              Add · {priceText}
            </Button>
          )}

          <Button
            variant="secondary"
            size="lg"
            onClick={() => {
              onClose();
              onViewInChat(product);
            }}
            leftIcon={<Sparkles className="w-4 h-4" />}
            aria-label="Ask AI Assistant about this item"
          >
            Ask AI
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="relative w-full aspect-square max-h-64 rounded-[var(--r-lg)] bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden flex items-center justify-center">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.name}
              className={`w-full h-full object-cover ${isOutOfStock ? 'opacity-50 grayscale' : ''}`}
            />
          ) : (
            <span className="text-sm font-medium text-[var(--mut)]">{product.name}</span>
          )}

          <button
            type="button"
            onClick={() => {
              if (onToggleFavorite) {
                onToggleFavorite(product._id);
              } else {
                setLocalWishlisted((p) => !p);
              }
            }}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
            className="absolute top-2.5 right-2.5 min-w-[44px] min-h-[44px] rounded-full bg-[var(--surface)]/95 border border-[var(--line)] flex items-center justify-center cursor-pointer"
          >
            <Heart
              className={`w-5 h-5 ${isWishlisted ? 'fill-[var(--danger)] text-[var(--danger)]' : 'text-[var(--mut)]'}`}
            />
          </button>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums">{priceText}</span>
            {hasMrpDiscount && (
              <span className="text-sm text-[var(--mut)] line-through tabular-nums">
                {formatRupeesFromPaise(product.mrpPaise!)}
              </span>
            )}
          </div>
          <span
            className={`text-xs font-medium ${
              isOutOfStock ? 'text-[var(--danger)]' : 'text-[var(--brand)]'
            }`}
          >
            {isOutOfStock ? 'Out of stock' : `${product.availableStock} in stock`}
          </span>
        </div>

        {product.description && (
          <div className="space-y-1">
            <h3 className="text-xs font-semibold text-[var(--mut)] uppercase tracking-wider">
              Details
            </h3>
            <p className="text-sm text-[var(--mut)] leading-relaxed">{product.description}</p>
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
