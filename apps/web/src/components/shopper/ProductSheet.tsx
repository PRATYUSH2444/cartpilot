import React, { useState, useMemo } from 'react';
import { Plus, Minus, Heart, Sparkles, Clock } from 'lucide-react';
import { resolveProductLocalizedCopy } from '@cartpilot/shared/catalog';
import { Product, PopulatedCartItem } from '../../types';
import { useOptionalLanguage } from '../../context/LanguageContext';
import { BottomSheet, Button, ProductImage } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';
import { findProductVariants, findSimilarProducts } from '../../utils/fuzzySearch';

interface ProductSheetProps {
  product: Product | null;
  allProducts?: Product[];
  isOpen: boolean;
  onClose: () => void;
  cartItems?: PopulatedCartItem[];
  onAddToCart: (productId: string, quantity: number) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onViewInChat: (product: Product) => void;
  onSelectProduct?: (product: Product) => void;
  isWishlisted?: boolean;
  favoriteIds?: string[];
  onToggleFavorite?: (productId: string) => void;
}

export const ProductSheet: React.FC<ProductSheetProps> = ({
  product,
  allProducts = [],
  isOpen,
  onClose,
  cartItems,
  onAddToCart,
  onUpdateQuantity,
  onViewInChat,
  onSelectProduct,
  isWishlisted: controlledWishlisted,
  favoriteIds = [],
  onToggleFavorite,
}) => {
  const [localWishlisted, setLocalWishlisted] = useState(false);

  const variants = useMemo(() => {
    if (!product) return [];
    return findProductVariants(product, allProducts);
  }, [product, allProducts]);

  const similarItems = useMemo(() => {
    if (!product) return [];
    return findSimilarProducts(product, allProducts, 6);
  }, [product, allProducts]);

  const langCtx = useOptionalLanguage();
  if (!product) return null;

  const localized = resolveProductLocalizedCopy(product, langCtx?.language);
  const displayName = localized.name || product.name;
  const isWishlisted = controlledWishlisted ?? favoriteIds.includes(product._id) ?? localWishlisted;
  const cartItem = cartItems?.find((i) => i.productId === product._id);
  const currentInCart = cartItem?.quantity ?? 0;
  const isOutOfStock = product.availableStock <= 0;
  const priceText = formatRupeesFromPaise(product.pricePaise);
  const hasMrpDiscount =
    typeof product.mrpPaise === 'number' && product.mrpPaise > product.pricePaise;
  const discountPct = hasMrpDiscount
    ? Math.round(((product.mrpPaise! - product.pricePaise) / product.mrpPaise!) * 100)
    : 0;
  const weightLabel = `${product.packageSize} ${localized.unit || product.packageUnit}`;

  const getCartQty = (id: string) => cartItems?.find((i) => i.productId === id)?.quantity || 0;

  return (
    <BottomSheet
      open={isOpen}
      onClose={onClose}
      title={displayName}
      subtitle={`${product.brand ? `${product.brand} · ` : ''}${weightLabel}`}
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
        {/* Main Image Preview */}
        <div className="relative w-full aspect-square max-h-64 rounded-[var(--r-lg)] bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden flex items-center justify-center">
          <ProductImage
            src={product.imageUrl}
            alt={product.name}
            category={product.category}
            priority
            className={isOutOfStock ? 'opacity-50 grayscale' : ''}
          />

          {discountPct > 0 && !isOutOfStock && (
            <span className="absolute top-2.5 left-2.5 px-2 py-1 rounded-[var(--r-sm)] bg-[var(--offer)] text-[var(--offer-ink)] text-xs font-bold tabular-nums shadow-xs">
              {discountPct}% OFF
            </span>
          )}

          {typeof product.isVegetarian === 'boolean' && (
            <span
              role="img"
              aria-label={product.isVegetarian ? 'Vegetarian' : 'Non-vegetarian'}
              className={`absolute bottom-2.5 left-2.5 w-5 h-5 rounded-[4px] bg-[var(--surface)] border flex items-center justify-center ${
                product.isVegetarian ? 'border-[var(--success)]' : 'border-[var(--error)]'
              }`}
            >
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  product.isVegetarian ? 'bg-[var(--success)]' : 'bg-[var(--error)]'
                }`}
              />
            </span>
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
            aria-pressed={isWishlisted}
            className="absolute top-2.5 right-2.5 min-w-[44px] min-h-[44px] rounded-full bg-[var(--surface)] border border-[var(--line)] shadow-[var(--shadow-float)] flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          >
            <Heart
              className={`w-5 h-5 ${isWishlisted ? 'fill-[var(--offer)] text-[var(--offer)]' : 'text-[var(--ink)]'}`}
            />
          </button>
        </div>

        {/* Price, Stock & Next-Day Window */}
        <div className="space-y-1.5">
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
              className={`text-xs font-semibold px-2.5 py-1 rounded-[var(--r-control)] ${
                isOutOfStock
                  ? 'bg-[var(--error-soft)] text-[var(--error)]'
                  : 'bg-[var(--success-soft)] text-[var(--success)]'
              }`}
            >
              {isOutOfStock ? 'Out of stock' : `${product.availableStock} available`}
            </span>
          </div>

          <p className="text-xs text-[var(--info)] flex items-center gap-1.5 font-medium">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Eligible for next-day delivery (6–10 AM or 5–9 PM)</span>
          </p>
        </div>

        {/* Pack Size / Variant Selector */}
        {variants.length > 1 && onSelectProduct && (
          <div className="space-y-2 pt-1">
            <h3 className="text-xs font-semibold text-[var(--mut)] uppercase tracking-wider">
              Select pack size
            </h3>
            <div className="flex flex-wrap gap-2">
              {variants.map((v) => {
                const isSelected = v._id === product._id;
                return (
                  <button
                    key={v._id}
                    type="button"
                    onClick={() => onSelectProduct(v)}
                    className={`min-h-[44px] px-3 py-2 rounded-[var(--r-md)] border text-left cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                        : 'border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink)] hover:border-[var(--mut)]'
                    }`}
                  >
                    <div className="text-xs font-bold tabular-nums">
                      {v.packageSize} {v.packageUnit}
                    </div>
                    <div className="text-[11px] tabular-nums">
                      {formatRupeesFromPaise(v.pricePaise)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Description */}
        {(localized.description || product.description) && (
          <div className="space-y-1 pt-1">
            <h3 className="text-xs font-semibold text-[var(--mut)] uppercase tracking-wider">
              Product details
            </h3>
            <p className="text-sm text-[var(--mut)] leading-relaxed">
              {localized.description || product.description}
            </p>
          </div>
        )}

        {/* Similar Items */}
        {similarItems.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-[var(--line)]">
            <h3 className="text-xs font-semibold text-[var(--mut)] uppercase tracking-wider">
              Similar items
            </h3>
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {similarItems.map((sim) => {
                const qty = getCartQty(sim._id);
                return (
                  <div
                    key={sim._id}
                    className="w-32 shrink-0 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] p-2 flex flex-col justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProduct?.(sim)}
                      className="text-left space-y-1.5 cursor-pointer"
                    >
                      <div className="w-full aspect-square rounded-[var(--r-sm)] overflow-hidden bg-[var(--surface)]">
                        <ProductImage src={sim.imageUrl} alt={sim.name} category={sim.category} />
                      </div>
                      <p className="text-xs font-semibold leading-tight line-clamp-2 min-h-[30px]">
                        {sim.name}
                      </p>
                      <p className="text-[11px] text-[var(--mut)] tabular-nums">
                        {sim.packageSize} {sim.packageUnit} ·{' '}
                        {formatRupeesFromPaise(sim.pricePaise)}
                      </p>
                    </button>

                    {qty > 0 ? (
                      <div className="min-h-[34px] rounded-[var(--r-sm)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] flex items-center justify-between px-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(sim._id, qty - 1)}
                          aria-label={`Decrease ${sim.name}`}
                          className="w-7 h-8 flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold tabular-nums">{qty}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(sim._id, qty + 1)}
                          aria-label={`Increase ${sim.name}`}
                          className="w-7 h-8 flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddToCart(sim._id, 1)}
                        className="min-h-[34px] w-full rounded-[var(--r-sm)] border border-[var(--brand)] bg-[var(--surface)] text-[var(--brand)] hover:bg-[var(--brand-btn-bg)] hover:text-[var(--brand-btn-ink)] text-xs font-bold cursor-pointer transition-colors"
                      >
                        ADD
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
