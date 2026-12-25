import React, { useState, useEffect, useMemo, useCallback } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  MapPin,
  ChevronDown,
  Search,
  Mic,
  ArrowRight,
  Leaf,
  Heart,
  Wallet,
  Bell,
  Clock,
  Tag,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Carrot,
  Apple,
  Milk,
  Wheat,
  Flame,
  Croissant,
  Cookie,
  Sparkles,
} from 'lucide-react';
import { Product, CartData, OrderData, UserAddress } from '../../types';
import { TabKey } from './BottomTabBar';
import { ProductCard } from './ProductCard';
import { ProductRail } from './ProductRail';
import { ProductImage, Button, Card, EmptyState, ErrorState, ProductGridSkeleton } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';
import { getActiveCampaigns, CampaignHeroConfig } from '../../config/campaigns';
import { OFFICIAL_COUPONS, validateAndComputeCoupon } from '../../config/couponConfig';
import { productMatchesCategory } from './BrowseScreen';

interface HomeScreenProps {
  products: Product[];
  cart: CartData | null;
  orders: OrderData[];
  selectedAddress: UserAddress | null;
  onSelectTab: (tab: TabKey, categoryId?: string) => void;
  onOpenAddressModal: () => void;
  onOpenSearchModal: (autoVoice?: boolean) => void;
  onOpenProfile: () => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (productId: string, quantity: number) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onOpenTracking: (order: OrderData) => void;
  onApplyCoupon?: (code: string) => Promise<{ ok: boolean; error?: string }> | boolean;
  appliedCoupon?: { code: string; discountPaise: number } | null;
  onTriggerAIPrompt?: (prompt: string) => void;
  favorites?: string[];
  onToggleFavorite?: (productId: string) => void;
  userInitial?: string;
  avatarUrl?: string;
  walletBalance?: number;
  onOpenWallet?: () => void;
  onOpenCoupons?: () => void;
  onOpenWishlist?: () => void;
  onOpenNotifications?: () => void;
  unreadNotificationsCount?: number;
  primaryNotificationType?: 'order' | 'wallet' | 'mandate' | 'catalog' | 'general';
  onOpenRules?: () => void;
  isLoadingProducts?: boolean;
  productsError?: string | null;
  onRetryProducts?: () => void;
}

interface HomeCategoryTab {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColorClass: string;
  tileBgVar: string;
  previewImage: string;
}

const HOME_TABS: HomeCategoryTab[] = [
  {
    id: 'ALL',
    label: 'All',
    icon: LayoutGrid,
    iconColorClass: 'text-[var(--brand)]',
    tileBgVar: 'var(--surface-2)',
    previewImage: '/products/shimla-fresh-royal-apples-1kg.jpg',
  },
  {
    id: 'VEGETABLES',
    label: 'Vegetables',
    icon: Carrot,
    iconColorClass: 'text-emerald-600 dark:text-emerald-400',
    tileBgVar: 'var(--tile-produce)',
    previewImage: '/products/baby-spinach-palak-250g.jpg',
  },
  {
    id: 'FRUITS',
    label: 'Fruits',
    icon: Apple,
    iconColorClass: 'text-rose-600 dark:text-rose-400',
    tileBgVar: 'var(--tile-fruits)',
    previewImage: '/products/shimla-fresh-royal-apples-1kg.jpg',
  },
  {
    id: 'DAIRY',
    label: 'Dairy & Eggs',
    icon: Milk,
    iconColorClass: 'text-blue-600 dark:text-blue-400',
    tileBgVar: 'var(--tile-dairy)',
    previewImage: '/products/farm-fresh-cow-milk-1l.jpg',
  },
  {
    id: 'STAPLES',
    label: 'Atta & Dal',
    icon: Wheat,
    iconColorClass: 'text-amber-700 dark:text-amber-400',
    tileBgVar: 'var(--tile-staples)',
    previewImage: '/products/chakki-whole-wheat-atta-5kg.jpg',
  },
  {
    id: 'MASALA',
    label: 'Oil & Spices',
    icon: Flame,
    iconColorClass: 'text-orange-600 dark:text-orange-400',
    tileBgVar: 'var(--tile-spices)',
    previewImage: '/products/pure-desi-cow-ghee-500ml.jpg',
  },
  {
    id: 'BAKERY',
    label: 'Bakery',
    icon: Croissant,
    iconColorClass: 'text-yellow-700 dark:text-yellow-400',
    tileBgVar: 'var(--tile-bakery)',
    previewImage: '/products/whole-wheat-brown-bread-400g.jpg',
  },
  {
    id: 'SNACKS',
    label: 'Snacks',
    icon: Cookie,
    iconColorClass: 'text-violet-600 dark:text-violet-400',
    tileBgVar: 'var(--tile-snacks)',
    previewImage: '/products/california-almonds-badam-250g.jpg',
  },
  {
    id: 'BEVERAGES',
    label: 'Drinks',
    icon: Sparkles,
    iconColorClass: 'text-cyan-600 dark:text-cyan-400',
    tileBgVar: 'var(--tile-care)',
    previewImage: '/products/tender-coconut-water-200ml.jpg',
  },
];

interface CategoryGroupTile {
  id: string;
  label: string;
  tileBgVar: string;
  imageUrl: string;
  browseCategoryId: string;
}

const GROCERY_KITCHEN_TILES: CategoryGroupTile[] = [
  {
    id: 'VEGETABLES',
    label: 'Vegetables',
    tileBgVar: 'var(--tile-produce)',
    imageUrl: '/products/country-tomatoes-1kg.jpg',
    browseCategoryId: 'VEGETABLES',
  },
  {
    id: 'FRUITS',
    label: 'Fresh Fruits',
    tileBgVar: 'var(--tile-fruits)',
    imageUrl: '/products/shimla-fresh-royal-apples-1kg.jpg',
    browseCategoryId: 'FRUITS',
  },
  {
    id: 'DAIRY',
    label: 'Dairy & Breakfast',
    tileBgVar: 'var(--tile-dairy)',
    imageUrl: '/products/farm-fresh-cow-milk-1l.jpg',
    browseCategoryId: 'DAIRY',
  },
  {
    id: 'STAPLES',
    label: 'Atta, Rice & Dal',
    tileBgVar: 'var(--tile-staples)',
    imageUrl: '/products/chakki-whole-wheat-atta-5kg.jpg',
    browseCategoryId: 'STAPLES',
  },
  {
    id: 'MASALA',
    label: 'Oil, Ghee & Masala',
    tileBgVar: 'var(--tile-spices)',
    imageUrl: '/products/pure-desi-cow-ghee-500ml.jpg',
    browseCategoryId: 'MASALA',
  },
  {
    id: 'BAKERY',
    label: 'Bakery & Bread',
    tileBgVar: 'var(--tile-bakery)',
    imageUrl: '/products/whole-wheat-brown-bread-400g.jpg',
    browseCategoryId: 'BAKERY',
  },
  {
    id: 'SNACKS',
    label: 'Snacks & Dry Fruits',
    tileBgVar: 'var(--tile-snacks)',
    imageUrl: '/products/california-almonds-badam-250g.jpg',
    browseCategoryId: 'SNACKS',
  },
  {
    id: 'BEVERAGES',
    label: 'Drinks & Juices',
    tileBgVar: 'var(--tile-care)',
    imageUrl: '/products/valencia-orange-juice-300ml.jpg',
    browseCategoryId: 'BEVERAGES',
  },
];

const EVERYDAY_CARE_TILES: CategoryGroupTile[] = [
  {
    id: 'INSTANT',
    label: 'Instant & Batter',
    tileBgVar: 'var(--tile-spices)',
    imageUrl: '/products/fresh-idli-dosa-batter-1kg.jpg',
    browseCategoryId: 'INSTANT',
  },
  {
    id: 'PERSONAL_CARE',
    label: 'Bath & Care',
    tileBgVar: 'var(--tile-care)',
    imageUrl: '/products/pure-neem-aloe-soap-125g.jpg',
    browseCategoryId: 'CARE',
  },
  {
    id: 'HOUSEHOLD_ESSENTIALS',
    label: 'Cleaners & Home',
    tileBgVar: 'var(--tile-dairy)',
    imageUrl: '/products/natural-citrus-floor-cleaner-1l.jpg',
    browseCategoryId: 'CARE',
  },
  {
    id: 'PET_BABY',
    label: 'Baby & Pet Care',
    tileBgVar: 'var(--tile-fruits)',
    imageUrl: '/products/peanut-butter-dog-biscuits-300g.jpg',
    browseCategoryId: 'CARE',
  },
];

const TONE_BANNER_CLASSES: Record<CampaignHeroConfig['tone'], string> = {
  offer:
    'bg-gradient-to-r from-rose-600 to-orange-500 dark:from-rose-900 dark:to-orange-900 text-white border-transparent',
  savings:
    'bg-gradient-to-r from-amber-600 to-orange-600 dark:from-amber-900 dark:to-orange-900 text-white border-transparent',
  info: 'bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-900 dark:to-indigo-900 text-white border-transparent',
  brand:
    'bg-gradient-to-r from-emerald-700 to-teal-600 dark:from-emerald-900 dark:to-teal-900 text-white border-transparent',
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  products,
  cart,
  orders,
  selectedAddress,
  onSelectTab,
  onOpenAddressModal,
  onOpenSearchModal,
  onOpenProfile,
  onSelectProduct,
  onAddToCart,
  onUpdateQuantity,
  onOpenTracking,
  onApplyCoupon,
  appliedCoupon,
  favorites = [],
  onToggleFavorite,
  userInitial = 'U',
  avatarUrl,
  walletBalance = 0,
  onOpenWallet,
  onOpenCoupons,
  onOpenWishlist,
  onOpenNotifications,
  unreadNotificationsCount = 0,
  isLoadingProducts = false,
  productsError = null,
  onRetryProducts,
}) => {
  const [activeCategoryTab, setActiveCategoryTab] = useState<string>('ALL');
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);
  const [tickerIndex, setTickerIndex] = useState(0);

  const isVoiceSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .webkitSpeechRecognition
    );

  // Rotating search suggestions built dynamically from real loaded catalog items
  const searchSuggestions = useMemo(() => {
    const names = products
      .filter((p) => p.availableStock > 0)
      .slice(0, 8)
      .map((p) => {
        const short = p.name.split('(')[0].trim();
        return `Search "${short}"`;
      });
    return names.length > 0 ? names : ['Search groceries, dairy, spices, snacks...'];
  }, [products]);

  useEffect(() => {
    if (searchSuggestions.length <= 1) return;
    const id = setInterval(() => {
      setTickerIndex((i) => (i + 1) % searchSuggestions.length);
    }, 3200);
    return () => clearInterval(id);
  }, [searchSuggestions.length]);

  const activeCampaigns = useMemo(() => getActiveCampaigns(), []);
  const [heroEmblaRef, heroEmblaApi] = useEmblaCarousel({ loop: activeCampaigns.length > 1 });
  const [heroSlide, setHeroSlide] = useState(0);

  const onHeroSelect = useCallback(() => {
    if (!heroEmblaApi) return;
    setHeroSlide(heroEmblaApi.selectedScrollSnap());
  }, [heroEmblaApi]);

  useEffect(() => {
    if (!heroEmblaApi) return;
    onHeroSelect();
    heroEmblaApi.on('select', onHeroSelect);
    return () => {
      heroEmblaApi.off('select', onHeroSelect);
    };
  }, [heroEmblaApi, onHeroSelect]);

  const getQtyInCart = (productId: string) =>
    cart?.items.find((item) => item.productId === productId)?.quantity || 0;

  const activeOrder = orders.find(
    (o) =>
      !['DELIVERED', 'CANCELLED', 'FAILED', 'REJECTED'].includes(String(o.status).toUpperCase())
  );

  const areaLabel = selectedAddress
    ? [
        selectedAddress.areaLocality || selectedAddress.apartmentStreet,
        selectedAddress.pincode || selectedAddress.city,
      ]
        .filter(Boolean)
        .join(', ')
    : 'Select delivery area';

  // Real data-backed horizontal product rails (hidden completely when empty)
  const orderAgainProducts = useMemo(() => {
    if (!orders.length || !products.length) return [];
    const seen = new Set<string>();
    const list: Product[] = [];
    for (const ord of orders) {
      for (const item of ord.items || []) {
        if (seen.has(item.productId)) continue;
        const match = products.find((p) => p._id === item.productId && p.availableStock > 0);
        if (match) {
          seen.add(match._id);
          list.push(match);
        }
      }
      if (list.length >= 10) break;
    }
    return list;
  }, [orders, products]);

  const wishlistProducts = useMemo(() => {
    if (!favorites.length || !products.length) return [];
    return products.filter((p) => favorites.includes(p._id)).slice(0, 10);
  }, [favorites, products]);

  const freshTodayProducts = useMemo(() => {
    return products
      .filter(
        (p) =>
          p.availableStock > 0 &&
          ['VEGETABLES', 'FRUITS_VEGETABLES', 'DAIRY', 'DAIRY_BREAKFAST', 'BAKERY'].includes(
            p.category
          )
      )
      .slice(0, 10);
  }, [products]);

  const frequentlyBoughtProducts = useMemo(() => {
    return [...products]
      .filter((p) => p.availableStock > 0)
      .sort((a, b) => (b.reviewCount || 0) - (a.reviewCount || 0))
      .slice(0, 10);
  }, [products]);

  const hasCareOrInstant = useMemo(() => {
    return products.some((p) =>
      [
        'INSTANT_FROZEN_FOOD',
        'PERSONAL_CARE',
        'HOUSEHOLD_ESSENTIALS',
        'BABY_CARE',
        'PET_CARE',
      ].includes(p.category)
    );
  }, [products]);

  const visibleCatalogGrid = useMemo(() => {
    if (activeCategoryTab === 'ALL') {
      return products.slice(0, 12);
    }
    return products.filter((p) => productMatchesCategory(p, activeCategoryTab)).slice(0, 16);
  }, [products, activeCategoryTab]);

  const itemsTotalRupees = (cart?.pricing?.subtotalPaise || 0) / 100;
  const isFirstOrder =
    orders.filter((o) => !['CANCELLED', 'REJECTED', 'FAILED'].includes(String(o.status))).length ===
    0;

  const handleHeroAction = async (campaign: CampaignHeroConfig) => {
    if (campaign.couponCode) {
      if (cart && cart.items.length > 0 && onApplyCoupon) {
        await onApplyCoupon(campaign.couponCode);
      } else if (onOpenCoupons) {
        onOpenCoupons();
      }
      return;
    }
    if (campaign.targetCategory) {
      onSelectTab('browse', campaign.targetCategory);
    } else {
      onSelectTab('browse', 'ALL');
    }
  };

  return (
    <div className="flex-1 w-full bg-[var(--bg)] text-[var(--ink)]">
      {/* 1. Mobile Top Utility Row — scrolls away naturally on scroll */}
      <div className="block md:hidden bg-[var(--surface)] px-4 pt-3 pb-1.5 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-[var(--r-sm)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] flex items-center justify-center shrink-0">
              <Leaf className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--brand)] truncate">
              CartPilot
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onOpenWallet && (
              <button
                type="button"
                onClick={onOpenWallet}
                aria-label="Wallet"
                className="min-h-[40px] px-2.5 rounded-full bg-[var(--savings-soft)] text-[var(--savings)] text-xs font-bold tabular-nums flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>{formatRupeesFromPaise(Math.round(walletBalance * 100))}</span>
              </button>
            )}

            {onOpenWishlist && (
              <button
                type="button"
                onClick={onOpenWishlist}
                aria-label="Wishlist"
                className="relative min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <Heart
                  className={`w-4 h-4 ${favorites.length > 0 ? 'fill-[#EF4444] text-[#EF4444]' : ''}`}
                />
              </button>
            )}

            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="Notifications"
                className="relative min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[var(--offer)]" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenProfile}
              aria-label="Account"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
            >
              <span className="w-8 h-8 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold flex items-center justify-center overflow-hidden">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Account" className="w-full h-full object-cover" />
                ) : (
                  userInitial
                )}
              </span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenAddressModal}
            className="min-h-[32px] flex items-center gap-1 text-left min-w-0 flex-1 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
            <span className="text-xs font-semibold text-[var(--ink)] truncate">{areaLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--mut)] shrink-0" />
          </button>
          <span className="px-2 py-0.5 rounded bg-[var(--info-soft)] text-[var(--info)] text-[10px] font-bold whitespace-nowrap shrink-0">
            Delivery tomorrow
          </span>
        </div>
      </div>

      {/* 2 & 3. Compact Solid Opaque Sticky Search + Category Tabs Bar (Mobile sticky, flows cleanly under DesktopHeader) */}
      <div
        data-testid="home-sticky-bar"
        className="sticky top-0 md:static z-30 md:z-10 w-full bg-[var(--surface)] border-b border-[var(--line)] pt-[env(safe-area-inset-top,0px)] md:pt-0 shadow-xs"
      >
        <div className="max-w-[1400px] mx-auto px-3 sm:px-4 lg:px-6 pt-2 md:pt-1 pb-0 space-y-2 md:space-y-0">
          {/* Search Trigger Row on Mobile (Desktop uses DesktopHeader search bar above) */}
          <div className="flex md:hidden items-center gap-2">
            <div className="flex-1 min-w-0 flex items-center min-h-[44px] rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--mut)]/50 transition-colors overflow-hidden">
              <button
                type="button"
                onClick={() => onOpenSearchModal(false)}
                className="flex-1 min-h-[44px] px-3.5 flex items-center gap-2.5 text-sm text-[var(--mut)] cursor-pointer text-left min-w-0"
              >
                <Search className="w-4 h-4 shrink-0 text-[var(--ink)]" aria-hidden="true" />
                <div className="relative h-5 flex-1 overflow-hidden">
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={searchSuggestions[tickerIndex]}
                      initial={{ y: 18 }}
                      animate={{ y: 0 }}
                      exit={{ y: -18 }}
                      transition={{ duration: 0.18 }}
                      className="block truncate leading-5"
                    >
                      {searchSuggestions[tickerIndex]}
                    </motion.span>
                  </AnimatePresence>
                </div>
                <span className="sr-only">Search store</span>
              </button>

              {isVoiceSupported && (
                <button
                  type="button"
                  onClick={() => onOpenSearchModal(true)}
                  aria-label="Voice search"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--mut)] hover:text-[var(--brand)] border-l border-[var(--line)] cursor-pointer shrink-0"
                >
                  <Mic className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Horizontal Category Tabs with Colored Icons & Animated Active Indicator */}
          <div
            role="tablist"
            aria-label="Quick category filter"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1"
          >
            {HOME_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeCategoryTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveCategoryTab(tab.id)}
                  className={`relative shrink-0 px-2.5 py-2 min-h-[44px] flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                    isActive ? 'text-[var(--ink)]' : 'text-[var(--mut)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span
                    className="w-7 h-7 rounded-[var(--r-sm)] flex items-center justify-center"
                    style={{ backgroundColor: tab.tileBgVar }}
                  >
                    <Icon className={`w-4 h-4 ${tab.iconColorClass}`} />
                  </span>
                  <span
                    className={`text-[11px] whitespace-nowrap leading-none ${
                      isActive ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    {tab.label}
                  </span>

                  {isActive && (
                    <motion.span
                      layoutId="home-sticky-cat-indicator"
                      transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                      className="absolute bottom-0 inset-x-2 h-[2.5px] rounded-t-full bg-[var(--ink)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-[1400px] mx-auto px-3 sm:px-4 lg:px-6 pt-3.5 pb-8 space-y-6">
        {/* Slim 1-Line Delivery Notice Strip (replaces old bulky card) */}
        <div className="px-3 py-2 rounded-[var(--r-md)] bg-[var(--info-soft)] border border-[var(--info)]/20 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-[var(--info)] font-medium">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              Next-day delivery · Choose 6–10 AM or 5–9 PM at checkout
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('browse', 'ALL')}
            className="shrink-0 font-bold text-[var(--info)] hover:underline cursor-pointer"
          >
            Browse store
          </button>
        </div>

        {/* Active Order Live Tracker Card */}
        {activeOrder && (
          <Card padding="sm" className="border-[var(--info)]/30 bg-[var(--info-soft)]/50">
            <div className="flex items-center justify-between gap-3 px-1">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--info)]">
                  Live order status
                </p>
                <p className="text-sm font-semibold truncate mt-0.5 text-[var(--ink)]">
                  Order #{activeOrder.orderNumber} · {activeOrder.status.replace(/_/g, ' ')}
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={() => onOpenTracking(activeOrder)}>
                Track
              </Button>
            </div>
          </Card>
        )}

        {/* If a specific category tab is chosen on Home, focus that category cleanly + offer Browse link */}
        {activeCategoryTab !== 'ALL' ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">
                  {HOME_TABS.find((t) => t.id === activeCategoryTab)?.label || 'Selected aisle'}
                </h2>
                <p className="text-xs text-[var(--mut)]">
                  {visibleCatalogGrid.length} available items
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setActiveCategoryTab('ALL')}>
                  All categories
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onSelectTab('browse', activeCategoryTab)}
                  rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                >
                  Full aisle
                </Button>
              </div>
            </div>

            {isLoadingProducts ? (
              <ProductGridSkeleton count={8} />
            ) : productsError ? (
              <ErrorState
                title="Unable to load store catalog"
                message={productsError}
                onRetry={onRetryProducts}
                retryLabel="Retry"
              />
            ) : visibleCatalogGrid.length === 0 ? (
              <EmptyState
                title="No items in this category yet"
                description="Explore all categories or browse the full catalog."
                actionLabel="View all categories"
                onAction={() => setActiveCategoryTab('ALL')}
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3">
                {visibleCatalogGrid.map((product) => (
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
            )}
          </section>
        ) : (
          <>
            {/* 4. Config-Driven Campaign Hero Carousel (Embla) */}
            {activeCampaigns.length > 0 && (
              <section aria-label="Featured campaigns" className="relative space-y-2">
                <div ref={heroEmblaRef} className="overflow-hidden rounded-[var(--r-xl)]">
                  <div className="flex">
                    {activeCampaigns.map((camp) => (
                      <div key={camp.id} className="flex-none w-full">
                        <div
                          className={`rounded-[var(--r-xl)] p-4 sm:p-5 flex items-center justify-between gap-4 min-h-[144px] sm:min-h-[164px] border ${TONE_BANNER_CLASSES[camp.tone]}`}
                        >
                          <div className="space-y-2 min-w-0 flex-1 max-w-md">
                            <span className="inline-block px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-bold tracking-wider uppercase">
                              {camp.badge}
                            </span>
                            <h2 className="text-lg sm:text-xl font-bold leading-snug">
                              {camp.title}
                            </h2>
                            <p className="text-xs text-white/90 leading-relaxed line-clamp-2">
                              {camp.subtitle}
                            </p>
                            <button
                              type="button"
                              onClick={() => void handleHeroAction(camp)}
                              className="min-h-[38px] px-3.5 rounded-[var(--r-md)] bg-white text-zinc-900 hover:bg-zinc-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 transition-transform"
                            >
                              <span>{camp.ctaLabel}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-[var(--r-lg)] overflow-hidden bg-white/15 border border-white/25 shadow-sm">
                              <ProductImage src={camp.imageUrl} alt={camp.title} priority />
                            </div>
                            {camp.secondaryImageUrl && (
                              <div className="hidden sm:block w-24 h-24 rounded-[var(--r-lg)] overflow-hidden bg-white/15 border border-white/25 shadow-sm">
                                <ProductImage src={camp.secondaryImageUrl} alt={camp.badge} />
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {activeCampaigns.length > 1 && (
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-1.5">
                      {activeCampaigns.map((c, idx) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => heroEmblaApi?.scrollTo(idx)}
                          aria-label={`View campaign ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            heroSlide === idx ? 'w-5 bg-[var(--ink)]' : 'w-1.5 bg-[var(--line)]'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="hidden sm:flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => heroEmblaApi?.scrollPrev()}
                        aria-label="Previous campaign"
                        className="w-8 h-8 rounded-full border border-[var(--line)] bg-[var(--surface)] flex items-center justify-center hover:bg-[var(--surface-2)] cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => heroEmblaApi?.scrollNext()}
                        aria-label="Next campaign"
                        className="w-8 h-8 rounded-full border border-[var(--line)] bg-[var(--surface)] flex items-center justify-center hover:bg-[var(--surface-2)] cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* 5. Grouped Category Grids with Real Product Photography (4 cols mobile) */}
            <section aria-labelledby="home-grocery-heading" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 id="home-grocery-heading" className="text-base font-bold tracking-tight">
                  Grocery &amp; Kitchen
                </h2>
                <button
                  type="button"
                  onClick={() => onSelectTab('browse', 'ALL')}
                  className="min-h-[36px] px-2 text-xs font-semibold text-[var(--brand)] hover:underline cursor-pointer"
                >
                  See all
                </button>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-4 lg:grid-cols-8 gap-2 sm:gap-3">
                {GROCERY_KITCHEN_TILES.map((tile) => (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => onSelectTab('browse', tile.browseCategoryId)}
                    className="group flex flex-col items-center text-center gap-1.5 cursor-pointer"
                  >
                    <div
                      className="w-full aspect-square rounded-[var(--r-lg)] p-2 border border-[var(--line)]/60 overflow-hidden transition-transform group-hover:scale-[1.03] group-active:scale-95"
                      style={{ backgroundColor: tile.tileBgVar }}
                    >
                      <ProductImage
                        src={tile.imageUrl}
                        alt={tile.label}
                        className="rounded-[var(--r-md)]"
                      />
                    </div>
                    <span className="text-[11px] sm:text-xs font-semibold text-[var(--ink)] leading-tight line-clamp-2 px-0.5">
                      {tile.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Secondary Grouped Category Row when Lifestyle/Care/Instant items exist */}
            {hasCareOrInstant && (
              <section aria-labelledby="home-everyday-heading" className="space-y-3">
                <h2 id="home-everyday-heading" className="text-base font-bold tracking-tight">
                  Household, Instant &amp; Everyday Care
                </h2>
                <div className="grid grid-cols-4 sm:grid-cols-4 lg:grid-cols-8 gap-2 sm:gap-3">
                  {EVERYDAY_CARE_TILES.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => onSelectTab('browse', tile.browseCategoryId)}
                      className="group flex flex-col items-center text-center gap-1.5 cursor-pointer"
                    >
                      <div
                        className="w-full aspect-square rounded-[var(--r-lg)] p-2 border border-[var(--line)]/60 overflow-hidden transition-transform group-hover:scale-[1.03] group-active:scale-95"
                        style={{ backgroundColor: tile.tileBgVar }}
                      >
                        <ProductImage
                          src={tile.imageUrl}
                          alt={tile.label}
                          className="rounded-[var(--r-md)]"
                        />
                      </div>
                      <span className="text-[11px] sm:text-xs font-semibold text-[var(--ink)] leading-tight line-clamp-2 px-0.5">
                        {tile.label}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* 6. Real-Data Horizontal Product Rails (hidden when empty) */}
            <ProductRail
              title="Order again"
              subtitle="Items from your previous baskets"
              products={orderAgainProducts}
              cart={cart}
              favorites={favorites}
              accentBadge="Quick reorder"
              accentTone="info"
              onSelectProduct={onSelectProduct}
              onAddToCart={onAddToCart}
              onUpdateQuantity={onUpdateQuantity}
              onToggleFavorite={onToggleFavorite}
              onSeeAll={() => onSelectTab('browse', 'ALL')}
            />

            <ProductRail
              title="Your wishlist"
              subtitle="Saved items ready to add"
              products={wishlistProducts}
              cart={cart}
              favorites={favorites}
              accentBadge="Saved"
              accentTone="offer"
              onSelectProduct={onSelectProduct}
              onAddToCart={onAddToCart}
              onUpdateQuantity={onUpdateQuantity}
              onToggleFavorite={onToggleFavorite}
              onSeeAll={onOpenWishlist}
            />

            <ProductRail
              title="Fresh today"
              subtitle="Produce, dairy & bakery ready for tomorrow"
              products={freshTodayProducts}
              cart={cart}
              favorites={favorites}
              accentBadge="Daily harvest"
              accentTone="brand"
              onSelectProduct={onSelectProduct}
              onAddToCart={onAddToCart}
              onUpdateQuantity={onUpdateQuantity}
              onToggleFavorite={onToggleFavorite}
              onSeeAll={() => onSelectTab('browse', 'VEGETABLES')}
            />

            <ProductRail
              title="Frequently bought"
              subtitle="Customer favourites across the store"
              products={frequentlyBoughtProducts}
              cart={cart}
              favorites={favorites}
              onSelectProduct={onSelectProduct}
              onAddToCart={onAddToCart}
              onUpdateQuantity={onUpdateQuantity}
              onToggleFavorite={onToggleFavorite}
              onSeeAll={() => onSelectTab('browse', 'ALL')}
            />

            {/* 7. Live Offer Cards for Coupons That Actually Apply */}
            <section aria-labelledby="home-offers-heading" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 id="home-offers-heading" className="text-base font-bold tracking-tight">
                  Offers for you
                </h2>
                {onOpenCoupons && (
                  <button
                    type="button"
                    onClick={onOpenCoupons}
                    className="min-h-[36px] px-2 text-xs font-semibold text-[var(--offer)] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {OFFICIAL_COUPONS.map((coupon) => {
                  const validation = validateAndComputeCoupon(
                    coupon.code,
                    itemsTotalRupees,
                    isFirstOrder
                  );
                  const isApplied = appliedCoupon?.code === coupon.code;
                  const canApply = validation.isValid && !isApplied && (cart?.itemCount ?? 0) > 0;
                  const isCopied = copiedCoupon === coupon.code;

                  return (
                    <div
                      key={coupon.code}
                      className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface)] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="w-10 h-10 rounded-[var(--r-md)] bg-[var(--offer-soft)] text-[var(--offer)] flex items-center justify-center shrink-0">
                          <Tag className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold tracking-wider px-2 py-0.5 rounded bg-[var(--offer-soft)] text-[var(--offer)]">
                              {coupon.code}
                            </span>
                            {coupon.badge && (
                              <span className="text-[10px] font-semibold text-[var(--mut)] uppercase">
                                {coupon.badge}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-semibold text-[var(--ink)] mt-1">
                            {coupon.title}
                          </p>
                          <p className="text-[11px] text-[var(--mut)] mt-0.5 leading-snug">
                            {isApplied
                              ? `Applied · Saving ₹${Math.round((appliedCoupon?.discountPaise || 0) / 100)}`
                              : validation.reason || coupon.description}
                          </p>
                        </div>
                      </div>

                      {canApply && onApplyCoupon ? (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void onApplyCoupon(coupon.code)}
                        >
                          Apply
                        </Button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(coupon.code);
                            setCopiedCoupon(coupon.code);
                            setTimeout(() => setCopiedCoupon(null), 1500);
                          }}
                          className="min-h-[40px] px-3 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--ink)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 hover:bg-[var(--line)]"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[var(--ok)]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>{isApplied ? 'Applied' : 'Copy'}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* All Store Essentials Grid */}
            <section aria-labelledby="home-products-heading" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 id="home-products-heading" className="text-base font-bold tracking-tight">
                  Everyday store picks
                </h2>
                <button
                  type="button"
                  onClick={() => onSelectTab('browse', 'ALL')}
                  className="min-h-[36px] px-2 text-xs font-semibold text-[var(--brand)] hover:underline cursor-pointer"
                >
                  View catalog
                </button>
              </div>

              {isLoadingProducts ? (
                <ProductGridSkeleton count={8} />
              ) : productsError ? (
                <ErrorState
                  title="Unable to load store catalog"
                  message={productsError}
                  onRetry={onRetryProducts}
                  retryLabel="Retry"
                />
              ) : visibleCatalogGrid.length === 0 ? (
                <EmptyState
                  title="No products in this store yet"
                  description="Open Browse to explore aisles or check your delivery location."
                  actionLabel="Browse store"
                  onAction={() => onSelectTab('browse', 'ALL')}
                />
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3">
                  {visibleCatalogGrid.map((product) => (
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
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
