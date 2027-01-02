import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeCategory } from '@cartpilot/shared';
import { useLanguage } from '../../context/LanguageContext';
import {
  Search,
  Heart,
  ArrowLeft,
  RotateCcw,
  MapPin,
  SlidersHorizontal,
  Check,
} from 'lucide-react';
import { Product, CartData, UserAddress } from '../../types';
import { ProductCard } from './ProductCard';
import { BottomSheet, Button, EmptyState, ErrorState, ProductGridSkeleton } from '../ui';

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
  iconUrl: string;
  tileBgVar: string;
  aliases: string[];
}

export const BROWSE_CATEGORIES: CategoryDef[] = [
  {
    id: 'ALL',
    name: 'All Items',
    shortName: 'All',
    subtitle: 'Full store catalog',
    iconUrl: '/products/shimla-fresh-royal-apples-1kg.jpg',
    tileBgVar: 'var(--surface-2)',
    aliases: ['ALL'],
  },
  {
    id: 'VEGETABLES',
    name: 'Vegetables',
    shortName: 'Vegetables',
    subtitle: 'Daily fresh vegetables',
    iconUrl: '/products/country-tomatoes-1kg.jpg',
    tileBgVar: 'var(--tile-produce)',
    aliases: ['VEGETABLES', 'FRUITS_VEGETABLES', 'fresh-vegetables'],
  },
  {
    id: 'FRUITS',
    name: 'Fruits',
    shortName: 'Fruits',
    subtitle: 'Fresh seasonal fruits',
    iconUrl: '/products/shimla-fresh-royal-apples-1kg.jpg',
    tileBgVar: 'var(--tile-fruits)',
    aliases: ['FRUITS', 'FRUITS_VEGETABLES', 'fresh-fruits'],
  },
  {
    id: 'DAIRY',
    name: 'Dairy & Breakfast',
    shortName: 'Dairy',
    subtitle: 'Milk, paneer, curd, oats & butter',
    iconUrl: '/products/farm-fresh-cow-milk-1l.jpg',
    tileBgVar: 'var(--tile-dairy)',
    aliases: ['DAIRY', 'DAIRY_BREAKFAST', 'dairy-breakfast'],
  },
  {
    id: 'STAPLES',
    name: 'Atta, Rice & Dal',
    shortName: 'Atta & Dal',
    subtitle: 'Flours, rice & dals',
    iconUrl: '/products/chakki-whole-wheat-atta-5kg.jpg',
    tileBgVar: 'var(--tile-staples)',
    aliases: ['GRAINS', 'PULSES', 'ATTA_RICE_DAL', 'staples-atta'],
  },
  {
    id: 'MASALA',
    name: 'Oil, Ghee & Masala',
    shortName: 'Oil & Spices',
    subtitle: 'Ghee, cooking oils & spices',
    iconUrl: '/products/pure-desi-cow-ghee-500ml.jpg',
    tileBgVar: 'var(--tile-spices)',
    aliases: ['OILS', 'SPICES', 'MASALA_DRY_FRUITS', 'masala-oil'],
  },
  {
    id: 'BAKERY',
    name: 'Bakery & Bread',
    shortName: 'Bakery',
    subtitle: 'Bread, pav & buns',
    iconUrl: '/products/whole-wheat-brown-bread-400g.jpg',
    tileBgVar: 'var(--tile-bakery)',
    aliases: ['BAKERY', 'bakery'],
  },
  {
    id: 'SNACKS',
    name: 'Snacks & Dry Fruits',
    shortName: 'Snacks',
    subtitle: 'Makhana, nuts & snacks',
    iconUrl: '/products/california-almonds-badam-250g.jpg',
    tileBgVar: 'var(--tile-snacks)',
    aliases: ['SNACKS_MUNCHIES', 'snacks-munchies'],
  },
  {
    id: 'BEVERAGES',
    name: 'Drinks & Juices',
    shortName: 'Drinks',
    subtitle: 'Juices & coconut water',
    iconUrl: '/products/valencia-orange-juice-300ml.jpg',
    tileBgVar: 'var(--tile-care)',
    aliases: ['COLD_DRINKS_JUICES', 'drinks-juices'],
  },
  {
    id: 'INSTANT',
    name: 'Instant Food',
    shortName: 'Instant',
    subtitle: 'Batter & frozen essentials',
    iconUrl: '/products/fresh-idli-dosa-batter-1kg.jpg',
    tileBgVar: 'var(--tile-spices)',
    aliases: ['INSTANT_FROZEN_FOOD', 'instant-food'],
  },
  {
    id: 'CARE',
    name: 'Personal & Home Care',
    shortName: 'Care & Home',
    subtitle: 'Soaps, cleaners, baby & pet',
    iconUrl: '/products/pure-neem-aloe-soap-125g.jpg',
    tileBgVar: 'var(--tile-care)',
    aliases: ['PERSONAL_CARE', 'HOUSEHOLD_ESSENTIALS', 'BABY_CARE', 'PET_CARE'],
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
  if (catId === 'CARE') {
    return (
      p.category === 'PERSONAL_CARE' ||
      p.category === 'HOUSEHOLD_ESSENTIALS' ||
      p.category === 'BABY_CARE' ||
      p.category === 'PET_CARE'
    );
  }
  return false;
}

export type SortOption = 'relevance' | 'price_asc' | 'price_desc' | 'discount';
export type PriceBucket = 'all' | 'under50' | '50to100' | '100to200' | 'above200';

const SORT_LABELS: Record<SortOption, string> = {
  relevance: 'Relevance',
  price_asc: 'Price: Low to High',
  price_desc: 'Price: High to Low',
  discount: 'Highest Discount',
};

function readInitialParam(key: string): string {
  try {
    return new URLSearchParams(window.location.search).get(key) || '';
  } catch {
    return '';
  }
}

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
  const { t } = useTranslation(['shopper', 'common']);
  const { language } = useLanguage();
  const resolveBrowseCategoryName = (cat: CategoryDef) => {
    if (cat.id === 'ALL') return t('shopper:browse.allItems');
    if (cat.id === 'VEGETABLES') return localizeCategory('VEGETABLES', language);
    if (cat.id === 'DAIRY') return localizeCategory('DAIRY_BREAKFAST', language);
    if (cat.id === 'STAPLES') return localizeCategory('ATTA_RICE_DAL', language);
    if (cat.id === 'MASALA') return localizeCategory('MASALA_DRY_FRUITS', language);
    if (cat.id === 'BAKERY') return localizeCategory('BAKERY', language);
    if (cat.id === 'SNACKS') return localizeCategory('SNACKS_MUNCHIES', language);
    if (cat.id === 'BEVERAGES') return localizeCategory('COLD_DRINKS_JUICES', language);
    if (cat.id === 'INSTANT') return localizeCategory('INSTANT_FROZEN_FOOD', language);
    if (cat.id === 'CARE') return localizeCategory('HOUSEHOLD_ESSENTIALS', language);
    return cat.name;
  };
  const [activeCategory, setActiveCategory] = useState<string>(() => {
    if (initialCategory && initialCategory !== 'ALL') return initialCategory;
    return readInitialParam('cat') || 'ALL';
  });
  const [activeSubCategory, setActiveSubCategory] = useState<string>(
    () => readInitialParam('sub') || 'ALL'
  );
  const [searchQuery, setSearchQuery] = useState<string>(() => readInitialParam('q') || '');
  const [priceBucket, setPriceBucket] = useState<PriceBucket>(() => {
    const val = readInitialParam('price');
    return ['all', 'under50', '50to100', '100to200', 'above200'].includes(val)
      ? (val as PriceBucket)
      : 'all';
  });
  const [inStockOnly, setInStockOnly] = useState<boolean>(() => readInitialParam('stock') === '1');
  const [sortBy, setSortBy] = useState<SortOption>(() => {
    const val = readInitialParam('sort');
    return ['relevance', 'price_asc', 'price_desc', 'discount'].includes(val)
      ? (val as SortOption)
      : 'relevance';
  });
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const railBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const isJumpingRef = useRef(false);

  // Sync browse filters cleanly to URL search params
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('tab') !== 'browse') return;

      const setOrDelete = (k: string, v: string, def = '') => {
        if (v && v !== def) url.searchParams.set(k, v);
        else url.searchParams.delete(k);
      };

      setOrDelete('cat', activeCategory, 'ALL');
      setOrDelete('sub', activeSubCategory, 'ALL');
      setOrDelete('sort', sortBy, 'relevance');
      setOrDelete('price', priceBucket, 'all');
      setOrDelete('stock', inStockOnly ? '1' : '', '');
      setOrDelete('q', searchQuery.trim(), '');

      window.history.replaceState(window.history.state, '', url.toString());
    } catch {
      // Ignore history errors in restricted frames
    }
  }, [activeCategory, activeSubCategory, sortBy, priceBucket, inStockOnly, searchQuery]);

  const getQtyInCart = (productId: string) =>
    cart?.items.find((item) => item.productId === productId)?.quantity || 0;

  // Subcategories dynamically extracted from products matching active category
  const availableSubCategories = useMemo(() => {
    const subs = new Set<string>();
    for (const p of products) {
      if (activeCategory !== 'ALL' && !productMatchesCategory(p, activeCategory)) continue;
      if (p.subCategory && p.subCategory.trim()) {
        subs.add(p.subCategory.trim());
      }
    }
    return ['ALL', ...Array.from(subs).sort((a, b) => a.localeCompare(b))];
  }, [products, activeCategory]);

  // Reset subcategory when changing category if invalid
  useEffect(() => {
    if (activeSubCategory !== 'ALL' && !availableSubCategories.includes(activeSubCategory)) {
      setActiveSubCategory('ALL');
    }
  }, [availableSubCategories, activeSubCategory]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (inStockOnly && p.availableStock <= 0) return false;
      if (activeSubCategory !== 'ALL' && (p.subCategory || '').trim() !== activeSubCategory) {
        return false;
      }
      const rupees = p.pricePaise / 100;
      if (priceBucket === 'under50' && rupees >= 50) return false;
      if (priceBucket === '50to100' && (rupees < 50 || rupees > 100)) return false;
      if (priceBucket === '100to200' && (rupees <= 100 || rupees > 200)) return false;
      if (priceBucket === 'above200' && rupees <= 200) return false;
      if (q) {
        const hay = `${p.name} ${p.brand || ''} ${p.subCategory || ''} ${
          p.aliases?.join(' ') || ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.pricePaise - b.pricePaise);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.pricePaise - a.pricePaise);
    if (sortBy === 'discount') {
      return [...list].sort((a, b) => {
        const discA =
          a.mrpPaise && a.mrpPaise > a.pricePaise ? (a.mrpPaise - a.pricePaise) / a.mrpPaise : 0;
        const discB =
          b.mrpPaise && b.mrpPaise > b.pricePaise ? (b.mrpPaise - b.pricePaise) / b.mrpPaise : 0;
        return discB - discA;
      });
    }
    return list;
  }, [products, inStockOnly, activeSubCategory, priceBucket, searchQuery, sortBy]);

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
    setActiveSubCategory('ALL');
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

  const activeFilterCount =
    (priceBucket !== 'all' ? 1 : 0) +
    (inStockOnly ? 1 : 0) +
    (sortBy !== 'relevance' ? 1 : 0) +
    (activeSubCategory !== 'ALL' ? 1 : 0);

  const hasActiveFilters = Boolean(searchQuery.trim() || activeFilterCount > 0);

  const resetFilters = () => {
    setSearchQuery('');
    setPriceBucket('all');
    setInStockOnly(false);
    setSortBy('relevance');
    setActiveSubCategory('ALL');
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
      {/* Top Bar + Sticky Subcategory & Filter Bar (solid opaque) */}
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
              <h1 className="text-base font-bold leading-tight">{t('common:nav.browse')}</h1>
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
                className="w-full min-h-[40px] pl-9 pr-3 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--mut)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            {onOpenWishlist && (
              <button
                type="button"
                onClick={onOpenWishlist}
                aria-label="Wishlist"
                className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[var(--r-md)] text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <Heart
                  className={`w-4 h-4 ${favorites.length > 0 ? 'fill-[var(--offer)] text-[var(--offer)]' : ''}`}
                />
              </button>
            )}
          </div>
        </div>

        {/* Subcategory Chips when category has multiple */}
        {availableSubCategories.length > 2 && (
          <div className="max-w-[1400px] mx-auto px-3 sm:px-4 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {availableSubCategories.map((sub) => {
              const active = activeSubCategory === sub;
              return (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setActiveSubCategory(sub)}
                  className={`min-h-[32px] px-3 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--ink)] text-[var(--surface)] font-semibold'
                      : 'bg-[var(--surface-2)] text-[var(--mut)] hover:text-[var(--ink)]'
                  }`}
                >
                  {sub === 'ALL' ? 'All types' : sub}
                </button>
              );
            })}
          </div>
        )}

        {/* Filter & Sort Controls Row */}
        <div className="max-w-[1400px] mx-auto px-3 sm:px-4 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setIsFilterSheetOpen(true)}
            className={`min-h-[36px] px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeFilterCount > 0
                ? 'border-[var(--header)] bg-[var(--header)] text-[var(--header-ink)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filter &amp; Sort</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-[10px]">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setInStockOnly((v) => !v)}
            className={`min-h-[36px] px-3 rounded-full border text-xs font-medium whitespace-nowrap cursor-pointer ${
              inStockOnly
                ? 'border-[var(--header)] bg-[var(--header)] text-[var(--header-ink)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
          >
            {t('shopper:browse.inStockOnly')}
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
          className="w-[78px] sm:w-[96px] md:w-[208px] shrink-0 h-full overflow-y-auto overscroll-contain border-r border-[var(--line)] bg-[var(--surface)] py-2 pb-24"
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
                className={`w-full min-h-[62px] px-1.5 md:px-3 py-2 flex flex-col md:flex-row items-center gap-1.5 md:gap-3 text-center md:text-left relative cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[var(--primary-soft)] text-[var(--primary-text)] font-semibold'
                    : 'text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] font-medium'
                }`}
              >
                {isSelected && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3.5px] rounded-r-full bg-[var(--primary)]"
                    aria-hidden="true"
                  />
                )}
                <div
                  className="w-10 h-10 md:w-9 md:h-9 rounded-[var(--r-md)] p-1 shrink-0 overflow-hidden border border-[var(--line)]/40"
                  style={{ backgroundColor: cat.tileBgVar }}
                >
                  <img
                    src={cat.iconUrl}
                    alt=""
                    loading="lazy"
                    className="w-full h-full object-cover rounded-[var(--r-sm)]"
                  />
                </div>
                <span className="text-[11px] md:text-xs leading-tight line-clamp-2">
                  <span className="md:hidden">
                    {cat.id === 'ALL'
                      ? t('shopper:browse.allItems')
                      : resolveBrowseCategoryName(cat)}
                  </span>
                  <span className="hidden md:inline">{resolveBrowseCategoryName(cat)}</span>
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
          className="flex-1 min-w-0 h-full overflow-y-auto overscroll-contain p-3 sm:p-4 lg:p-6 space-y-6 pb-28 md:pb-24"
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
              title={t('shopper:browse.emptyTitle')}
              description={t('shopper:browse.emptySubtitle')}
              actionLabel={hasActiveFilters ? t('common:clear') : undefined}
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
                  <div>
                    <h2
                      id={`browse-sec-${category.id}`}
                      className="text-sm sm:text-base font-bold tracking-tight"
                    >
                      {resolveBrowseCategoryName(category)}
                    </h2>
                    <p className="text-[11px] text-[var(--mut)]">{category.subtitle}</p>
                  </div>
                  <span className="text-xs text-[var(--mut)] tabular-nums shrink-0">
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

      {/* Filter & Sort Sheet */}
      <BottomSheet
        open={isFilterSheetOpen}
        onClose={() => setIsFilterSheetOpen(false)}
        title="Filter & Sort"
        subtitle={`${filteredProducts.length} matching products`}
        footer={
          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="md"
              className="flex-1"
              onClick={() => {
                resetFilters();
                setIsFilterSheetOpen(false);
              }}
            >
              Reset all
            </Button>
            <Button
              variant="primary"
              size="md"
              className="flex-1"
              onClick={() => setIsFilterSheetOpen(false)}
            >
              Show results
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--mut)]">
              Sort by
            </h3>
            <div className="grid grid-cols-1 gap-1.5">
              {(Object.keys(SORT_LABELS) as SortOption[]).map((opt) => {
                const selected = sortBy === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSortBy(opt)}
                    className={`min-h-[44px] px-3.5 rounded-[var(--r-md)] border flex items-center justify-between text-sm cursor-pointer ${
                      selected
                        ? 'border-[var(--header)] bg-[var(--header)] text-[var(--header-ink)] font-semibold'
                        : 'border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink)]'
                    }`}
                  >
                    <span>{SORT_LABELS[opt]}</span>
                    {selected && <Check className="w-4 h-4" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--mut)]">
              Price bracket
            </h3>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: 'Any price' },
                  { id: 'under50', label: 'Under ₹50' },
                  { id: '50to100', label: '₹50–₹100' },
                  { id: '100to200', label: '₹100–₹200' },
                  { id: 'above200', label: 'Above ₹200' },
                ] as const
              ).map((b) => {
                const active = priceBucket === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setPriceBucket(b.id)}
                    className={`min-h-[38px] px-3.5 rounded-full border text-xs font-medium cursor-pointer ${
                      active
                        ? 'border-[var(--header)] bg-[var(--header)] text-[var(--header-ink)] font-semibold'
                        : 'border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink)]'
                    }`}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between py-2 border-t border-[var(--line)]">
            <div>
              <p className="text-sm font-medium">Available items only</p>
              <p className="text-xs text-[var(--mut)]">Hide out-of-stock products</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={inStockOnly}
              onClick={() => setInStockOnly((v) => !v)}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center cursor-pointer ${
                inStockOnly ? 'bg-[var(--primary)] justify-end' : 'bg-[var(--line)] justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
