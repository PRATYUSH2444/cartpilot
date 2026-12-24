import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Search, Heart, ArrowLeft, RotateCcw, MapPin, ArrowUpDown } from 'lucide-react';
import { Product, CartData, UserAddress } from '../../types';
import { ProductCard } from './ProductCard';
import { EmptyState, ErrorState, ProductGridSkeleton } from '../ui';

interface BrowseScreenProps {
  products: Product[];
  cart: CartData | null;
  onAddToCart: (productId: string, quantity: number) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onSelectProduct: (product: Product) => void;
  initialCategory?: string;
  favorites?: string[];
  onToggleFavorite?: (productId: string) => void;
  selectedAddress?: UserAddress | null;
  onOpenAddresses?: () => void;
  selectedDeliverySlot?: 'morning' | 'evening';
  onOpenWishlist?: () => void;
  onOpenCart?: () => void;
  onOpenSearchModal?: () => void;
  onBack?: () => void;
  isLoadingProducts?: boolean;
  productsError?: string | null;
  onRetryProducts?: () => void;
}

export interface CategoryDef {
  id: string;
  name: string;
  shortName: string;
  subtitle: string;
  iconUrl?: string;
  aliases: string[];
  subCategories: string[];
}

export const BROWSE_CATEGORIES: CategoryDef[] = [
  {
    id: 'ALL',
    name: 'All Items',
    shortName: 'All',
    subtitle: 'Full store catalog',
    iconUrl: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=160',
    aliases: ['ALL'],
    subCategories: ['All'],
  },
  {
    id: 'VEGETABLES',
    name: 'Vegetables',
    shortName: 'Vegetables',
    subtitle: 'Daily fresh vegetables',
    iconUrl: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=160',
    aliases: ['VEGETABLES', 'FRUITS_VEGETABLES', 'fresh-vegetables'],
    subCategories: ['All'],
  },
  {
    id: 'FRUITS',
    name: 'Fruits',
    shortName: 'Fruits',
    subtitle: 'Fresh seasonal fruits',
    iconUrl: 'https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=160',
    aliases: ['FRUITS', 'FRUITS_VEGETABLES', 'fresh-fruits'],
    subCategories: ['All'],
  },
  {
    id: 'DAIRY',
    name: 'Dairy & Curd',
    shortName: 'Dairy',
    subtitle: 'Milk, paneer, curd & butter',
    iconUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=160',
    aliases: ['DAIRY', 'DAIRY_BREAKFAST', 'dairy-breakfast'],
    subCategories: ['All'],
  },
  {
    id: 'STAPLES',
    name: 'Atta, Rice & Dal',
    shortName: 'Atta & Dal',
    subtitle: 'Flours, rice & dals',
    iconUrl: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=160',
    aliases: ['GRAINS', 'PULSES', 'ATTA_RICE_DAL', 'staples-atta'],
    subCategories: ['All'],
  },
  {
    id: 'MASALA',
    name: 'Oil, Ghee & Masala',
    shortName: 'Oil & Spices',
    subtitle: 'Ghee, cooking oils & spices',
    iconUrl: 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=160',
    aliases: ['OILS', 'SPICES', 'MASALA_DRY_FRUITS', 'masala-oil'],
    subCategories: ['All'],
  },
  {
    id: 'BAKERY',
    name: 'Bakery & Bread',
    shortName: 'Bakery',
    subtitle: 'Bread, pav & buns',
    iconUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=160',
    aliases: ['BAKERY', 'bakery'],
    subCategories: ['All'],
  },
  {
    id: 'SNACKS',
    name: 'Snacks & Dry Fruits',
    shortName: 'Snacks',
    subtitle: 'Makhana, nuts & snacks',
    iconUrl: 'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?w=160',
    aliases: ['SNACKS_MUNCHIES', 'snacks-munchies'],
    subCategories: ['All'],
  },
  {
    id: 'BEVERAGES',
    name: 'Drinks & Juices',
    shortName: 'Drinks',
    subtitle: 'Juices & coconut water',
    iconUrl: 'https://images.unsplash.com/photo-1613478223719-2ab802602423?w=160',
    aliases: ['COLD_DRINKS_JUICES', 'drinks-juices'],
    subCategories: ['All'],
  },
  {
    id: 'INSTANT',
    name: 'Instant Food',
    shortName: 'Instant',
    subtitle: 'Batter & frozen essentials',
    iconUrl: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=160',
    aliases: ['INSTANT_FROZEN_FOOD', 'instant-food'],
    subCategories: ['All'],
  },
];

function isFruitProduct(p: Product): boolean {
  const query = `${p.name} ${p.subCategory || ''} ${p.aliases?.join(' ') || ''}`.toLowerCase();
  return (
    query.includes('apple') ||
    query.includes('banana') ||
    query.includes('orange') ||
    query.includes('grapes') ||
    query.includes('guava') ||
    query.includes('papaya') ||
    query.includes('pomegranate') ||
    query.includes('coconut') ||
    query.includes('kela') ||
    query.includes('seb') ||
    query.includes('santra') ||
    query.includes('anar') ||
    query.includes('singhara') ||
    query.includes('water chestnut')
  );
}

function isDryFruitProduct(p: Product): boolean {
  const query = `${p.name} ${p.subCategory || ''} ${p.aliases?.join(' ') || ''}`.toLowerCase();
  return (
    query.includes('almond') ||
    query.includes('badam') ||
    query.includes('cashew') ||
    query.includes('kaju') ||
    query.includes('raisin') ||
    query.includes('kishmish') ||
    query.includes('walnut') ||
    query.includes('dry fruit')
  );
}

export function productMatchesCategory(p: Product, catId: string): boolean {
  if (catId === 'ALL') return true;
  if (catId === 'VEGETABLES') {
    return (
      p.category === 'VEGETABLES' || (p.category === 'FRUITS_VEGETABLES' && !isFruitProduct(p))
    );
  }
  if (catId === 'FRUITS') {
    return p.category === 'FRUITS' || (p.category === 'FRUITS_VEGETABLES' && isFruitProduct(p));
  }
  if (catId === 'DAIRY') return p.category === 'DAIRY' || p.category === 'DAIRY_BREAKFAST';
  if (catId === 'STAPLES') {
    return p.category === 'GRAINS' || p.category === 'PULSES' || p.category === 'ATTA_RICE_DAL';
  }
  if (catId === 'MASALA') {
    return (
      p.category === 'OILS' ||
      p.category === 'SPICES' ||
      (p.category === 'MASALA_DRY_FRUITS' && !isDryFruitProduct(p))
    );
  }
  if (catId === 'BAKERY') return p.category === 'BAKERY';
  if (catId === 'SNACKS') {
    return (
      p.category === 'SNACKS_MUNCHIES' ||
      (p.category === 'MASALA_DRY_FRUITS' && isDryFruitProduct(p))
    );
  }
  if (catId === 'BEVERAGES') return p.category === 'COLD_DRINKS_JUICES';
  if (catId === 'INSTANT') return p.category === 'INSTANT_FROZEN_FOOD';
  return false;
}

export type SortOption = 'relevance' | 'price_asc' | 'price_desc' | 'discount' | 'rating';
export type PriceBucket = 'all' | 'under50' | '50to100' | '100to200' | 'above200';

export const BrowseScreen: React.FC<BrowseScreenProps> = ({
  products,
  cart,
  onAddToCart,
  onUpdateQuantity,
  onSelectProduct,
  initialCategory = 'ALL',
  favorites = [],
  onToggleFavorite,
  selectedAddress,
  onOpenAddresses,
  onOpenWishlist,
  onOpenSearchModal,
  onBack,
  isLoadingProducts = false,
  productsError = null,
  onRetryProducts,
}) => {
  const [activeCategory, setActiveCategory] = useState(initialCategory || 'ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [priceBucket, setPriceBucket] = useState<PriceBucket>('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('relevance');

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const railBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const isJumpingRef = useRef(false);

  const getQtyInCart = (productId: string) =>
    cart?.items.find((item) => item.productId === productId)?.quantity || 0;

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (inStockOnly && p.availableStock <= 0) return false;
      const rupees = p.pricePaise / 100;
      if (priceBucket === 'under50' && rupees >= 50) return false;
      if (priceBucket === '50to100' && (rupees < 50 || rupees > 100)) return false;
      if (priceBucket === '100to200' && (rupees <= 100 || rupees > 200)) return false;
      if (priceBucket === 'above200' && rupees <= 200) return false;
      if (q) {
        const hay = `${p.name} ${p.brand || ''} ${p.aliases?.join(' ') || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.pricePaise - b.pricePaise);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.pricePaise - a.pricePaise);
    return list;
  }, [products, inStockOnly, priceBucket, searchQuery, sortBy]);

  const categorySections = useMemo(() => {
    return BROWSE_CATEGORIES.filter((c) => c.id !== 'ALL')
      .map((cat) => ({
        category: cat,
        items: filteredProducts.filter((p) => productMatchesCategory(p, cat.id)),
      }))
      .filter((s) => s.items.length > 0);
  }, [filteredProducts]);

  const scrollToCategory = useCallback((catId: string) => {
    setActiveCategory(catId);
    const container = scrollContainerRef.current;
    if (!container) return;

    isJumpingRef.current = true;
    if (catId === 'ALL') {
      container.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      const target = sectionRefs.current[catId];
      if (target) {
        const top = target.offsetTop - 8;
        container.scrollTo({ top, behavior: 'smooth' });
      }
    }
    setTimeout(() => {
      isJumpingRef.current = false;
    }, 450);
  }, []);

  useEffect(() => {
    if (initialCategory && initialCategory !== 'ALL') {
      setTimeout(() => scrollToCategory(initialCategory), 60);
    }
  }, [initialCategory, scrollToCategory]);

  // Scroll-synced left category rail highlight
  const handleCatalogScroll = useCallback(() => {
    if (isJumpingRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const scrollTop = container.scrollTop;
    if (scrollTop < 24) {
      setActiveCategory('ALL');
      return;
    }

    let currentId = 'ALL';
    for (const section of categorySections) {
      const el = sectionRefs.current[section.category.id];
      if (el && el.offsetTop - 40 <= scrollTop) {
        currentId = section.category.id;
      }
    }
    setActiveCategory((prev) => {
      if (prev !== currentId) {
        railBtnRefs.current[currentId]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      return currentId;
    });
  }, [categorySections]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || priceBucket !== 'all' || inStockOnly || sortBy !== 'relevance'
  );

  const resetFilters = () => {
    setSearchQuery('');
    setPriceBucket('all');
    setInStockOnly(false);
    setSortBy('relevance');
  };

  const areaLabel = selectedAddress
    ? [selectedAddress.areaLocality || selectedAddress.city, selectedAddress.pincode]
        .filter(Boolean)
        .join(', ')
    : 'Select delivery area';

  return (
    <div
      data-testid="browse-screen"
      className="flex-1 flex flex-col min-h-0 h-full bg-[var(--bg)] text-[var(--ink)]"
    >
      {/* Top Bar + Sticky Filter Bar */}
      <div className="shrink-0 bg-[var(--surface)] border-b border-[var(--line)] z-20">
        <div className="max-w-[1400px] mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="md:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-full hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-base font-bold leading-tight">Browse</h1>
              {onOpenAddresses && (
                <button
                  type="button"
                  onClick={onOpenAddresses}
                  className="md:hidden flex items-center gap-1 text-xs text-[var(--mut)] truncate max-w-[180px] cursor-pointer"
                >
                  <MapPin className="w-3 h-3 text-[var(--brand)] shrink-0" />
                  <span className="truncate">{areaLabel}</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-1 max-w-sm justify-end">
            <div className="relative flex-1 max-w-[240px]">
              <Search className="w-4 h-4 text-[var(--mut)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                data-testid="browse-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => {
                  if (onOpenSearchModal && window.innerWidth < 768) {
                    onOpenSearchModal();
                  }
                }}
                placeholder="Filter items..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--mut)] focus:border-[var(--brand)] focus:outline-none"
              />
            </div>

            {onOpenWishlist && (
              <button
                type="button"
                onClick={onOpenWishlist}
                aria-label="Wishlist"
                className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[var(--r-md)] text-[var(--mut)] hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <Heart
                  className={`w-4 h-4 ${favorites.length > 0 ? 'fill-[var(--danger)] text-[var(--danger)]' : ''}`}
                />
              </button>
            )}
          </div>
        </div>

        {/* Sticky Filter Chips */}
        <div className="max-w-[1400px] mx-auto px-3 sm:px-4 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() =>
              setSortBy((s) =>
                s === 'relevance' ? 'price_asc' : s === 'price_asc' ? 'price_desc' : 'relevance'
              )
            }
            className={`min-h-[36px] px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              sortBy !== 'relevance'
                ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>
              {sortBy === 'price_asc'
                ? 'Price: Low to high'
                : sortBy === 'price_desc'
                  ? 'Price: High to low'
                  : 'Sort'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setInStockOnly((v) => !v)}
            className={`min-h-[36px] px-3 rounded-full border text-xs font-medium whitespace-nowrap cursor-pointer ${
              inStockOnly
                ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
          >
            In stock
          </button>

          {(
            [
              { id: 'under50', label: 'Under ₹50' },
              { id: '50to100', label: '₹50–₹100' },
              { id: '100to200', label: '₹100–₹200' },
            ] as const
          ).map((bucket) => {
            const active = priceBucket === bucket.id;
            return (
              <button
                key={bucket.id}
                type="button"
                onClick={() => setPriceBucket((prev) => (prev === bucket.id ? 'all' : bucket.id))}
                className={`min-h-[36px] px-3 rounded-full border text-xs font-medium whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                    : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
                }`}
              >
                {bucket.label}
              </button>
            );
          })}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[36px] px-2.5 text-xs font-medium text-[var(--danger)] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Split View: Left Category Rail + Scroll-Synced Product Sections */}
      <div className="flex-1 min-h-0 flex max-w-[1400px] w-full mx-auto overflow-hidden">
        {/* Left Category Rail */}
        <aside
          aria-label="Product categories"
          className="w-[76px] sm:w-[96px] md:w-[200px] shrink-0 h-full overflow-y-auto overscroll-contain border-r border-[var(--line)] bg-[var(--surface)] py-2"
        >
          {BROWSE_CATEGORIES.map((cat) => {
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                ref={(el) => {
                  railBtnRefs.current[cat.id] = el;
                }}
                type="button"
                onClick={() => scrollToCategory(cat.id)}
                className={`w-full min-h-[60px] px-1.5 md:px-3 py-2 flex flex-col md:flex-row items-center gap-1.5 md:gap-3 text-center md:text-left relative cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[var(--brand-soft)] text-[var(--brand)] font-semibold'
                    : 'text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] font-medium'
                }`}
              >
                {isSelected && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--brand)]"
                    aria-hidden="true"
                  />
                )}
                {cat.iconUrl && (
                  <img
                    src={cat.iconUrl}
                    alt=""
                    className="w-9 h-9 md:w-8 md:h-8 rounded-[var(--r-sm)] object-cover bg-[var(--surface-2)] shrink-0"
                  />
                )}
                <span className="text-[11px] md:text-xs leading-tight line-clamp-2">
                  <span className="md:hidden">{cat.shortName}</span>
                  <span className="hidden md:inline">{cat.name}</span>
                </span>
              </button>
            );
          })}
        </aside>

        {/* Scroll-Synced Catalog Region */}
        <div
          ref={scrollContainerRef}
          onScroll={handleCatalogScroll}
          role="region"
          aria-label="Products"
          className="flex-1 min-w-0 h-full overflow-y-auto overscroll-contain p-3 sm:p-4 lg:p-6 space-y-6 pb-36 md:pb-24"
        >
          {isLoadingProducts ? (
            <ProductGridSkeleton count={8} />
          ) : productsError ? (
            <ErrorState
              title="Unable to load catalog"
              message={productsError}
              onRetry={onRetryProducts}
              retryLabel="Retry"
            />
          ) : categorySections.length === 0 ? (
            <EmptyState
              title="No matching items"
              description="Try clearing your search or price filters."
              actionLabel={hasActiveFilters ? 'Reset filters' : undefined}
              onAction={hasActiveFilters ? resetFilters : undefined}
            />
          ) : (
            categorySections.map(({ category, items }) => (
              <section
                key={category.id}
                ref={(el) => {
                  sectionRefs.current[category.id] = el;
                }}
                aria-labelledby={`browse-sec-${category.id}`}
                className="space-y-3 scroll-mt-2"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2
                    id={`browse-sec-${category.id}`}
                    className="text-sm sm:text-base font-semibold"
                  >
                    {category.name}
                  </h2>
                  <span className="text-xs text-[var(--mut)] tabular-nums">
                    {items.length} {items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3">
                  {items.map((product) => (
                    <ProductCard
                      key={product._id}
                      product={product}
                      quantityInCart={getQtyInCart(product._id)}
                      isFavorite={favorites.includes(product._id)}
                      onSelect={onSelectProduct}
                      onAdd={onAddToCart}
                      onUpdateQuantity={onUpdateQuantity}
                      onToggleFavorite={onToggleFavorite}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
