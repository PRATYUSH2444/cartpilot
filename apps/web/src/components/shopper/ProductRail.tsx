import React, { useCallback, useEffect, useState } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import { Product, CartData } from '../../types';
import { ProductCard } from './ProductCard';

export interface ProductRailProps {
  title: string;
  subtitle?: string;
  products: Product[];
  cart: CartData | null;
  favorites: string[];
  accentBadge?: string;
  accentTone?: 'brand' | 'offer' | 'savings' | 'info';
  onSelectProduct: (product: Product) => void;
  onAddToCart: (productId: string, quantity: number) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onToggleFavorite?: (productId: string) => void;
  onSeeAll?: () => void;
}

const BADGE_CLASSES = {
  brand: 'bg-[var(--brand-soft)] text-[var(--brand)]',
  offer: 'bg-[var(--offer-soft)] text-[var(--offer)]',
  savings: 'bg-[var(--savings-soft)] text-[var(--savings)]',
  info: 'bg-[var(--info-soft)] text-[var(--info)]',
};

export const ProductRail: React.FC<ProductRailProps> = ({
  title,
  subtitle,
  products,
  cart,
  favorites,
  accentBadge,
  accentTone = 'brand',
  onSelectProduct,
  onAddToCart,
  onUpdateQuantity,
  onToggleFavorite,
  onSeeAll,
}) => {
  const [emblaRef, emblaApi] = useEmblaCarousel({
    align: 'start',
    containScroll: 'trimSnaps',
    dragFree: true,
  });
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setCanPrev(emblaApi.canScrollPrev());
    setCanNext(emblaApi.canScrollNext());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    onSelect();
    emblaApi.on('select', onSelect);
    emblaApi.on('reInit', onSelect);
    return () => {
      emblaApi.off('select', onSelect);
      emblaApi.off('reInit', onSelect);
    };
  }, [emblaApi, onSelect]);

  if (!products || products.length === 0) return null;

  const getQtyInCart = (productId: string) =>
    cart?.items.find((item) => item.productId === productId)?.quantity || 0;

  return (
    <section aria-label={title} className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold tracking-tight text-[var(--ink)]">{title}</h2>
            {accentBadge && (
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${BADGE_CLASSES[accentTone]}`}
              >
                {accentBadge}
              </span>
            )}
          </div>
          {subtitle && <p className="text-xs text-[var(--mut)] mt-0.5 truncate">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(canPrev || canNext) && (
            <div className="hidden md:flex items-center gap-1 mr-1">
              <button
                type="button"
                onClick={() => emblaApi?.scrollPrev()}
                disabled={!canPrev}
                aria-label={`Scroll ${title} left`}
                className="w-8 h-8 rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] flex items-center justify-center disabled:opacity-35 hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => emblaApi?.scrollNext()}
                disabled={!canNext}
                aria-label={`Scroll ${title} right`}
                className="w-8 h-8 rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] flex items-center justify-center disabled:opacity-35 hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="min-h-[36px] px-2 text-xs font-semibold text-[var(--brand)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>See all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div ref={emblaRef} className="overflow-hidden -mx-1 px-1">
        <div className="flex gap-2.5 sm:gap-3">
          {products.map((product) => (
            <div
              key={product._id}
              className="flex-none w-[43%] xs:w-[41%] sm:w-[29%] md:w-[23%] lg:w-[19%] xl:w-[16%]"
            >
              <ProductCard
                product={product}
                quantityInCart={getQtyInCart(product._id)}
                isFavorite={favorites.includes(product._id)}
                onSelect={onSelectProduct}
                onAdd={onAddToCart}
                onUpdateQuantity={onUpdateQuantity}
                onToggleFavorite={onToggleFavorite}
                compact
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
