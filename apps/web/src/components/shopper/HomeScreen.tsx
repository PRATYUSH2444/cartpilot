import React from 'react';
import {
  MapPin,
  ChevronDown,
  Search,
  ArrowRight,
  Leaf,
  Sparkles,
  Heart,
  Wallet,
  Bell,
  Milk,
  Wheat,
  Flame,
  Utensils,
  Cookie,
  Soup,
  Clock,
} from 'lucide-react';
import { Product, CartData, OrderData, UserAddress } from '../../types';
import { TabKey } from './BottomTabBar';
import { ProductCard } from './ProductCard';
import { Button, Card, EmptyState, ErrorState, ProductGridSkeleton } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface HomeScreenProps {
  products: Product[];
  cart: CartData | null;
  orders: OrderData[];
  selectedAddress: UserAddress | null;
  onSelectTab: (tab: TabKey, categoryId?: string) => void;
  onOpenAddressModal: () => void;
  onOpenSearchModal: () => void;
  onOpenProfile: () => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (productId: string, quantity: number) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onOpenTracking: (order: OrderData) => void;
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

const CATEGORIES = [
  { id: 'VEGETABLES', title: 'Vegetables', icon: Leaf },
  { id: 'FRUITS', title: 'Fruits', icon: Sparkles },
  { id: 'DAIRY', title: 'Dairy & Breakfast', icon: Milk },
  { id: 'STAPLES', title: 'Atta, Rice & Dal', icon: Wheat },
  { id: 'MASALA', title: 'Oil & Masala', icon: Flame },
  { id: 'BAKERY', title: 'Bakery & Bread', icon: Utensils },
  { id: 'SNACKS', title: 'Snacks', icon: Cookie },
  { id: 'BEVERAGES', title: 'Drinks', icon: Soup },
];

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
  favorites = [],
  onToggleFavorite,
  userInitial = 'U',
  avatarUrl,
  walletBalance = 0,
  onOpenWallet,
  onOpenWishlist,
  onOpenNotifications,
  unreadNotificationsCount = 0,
  isLoadingProducts = false,
  productsError = null,
  onRetryProducts,
}) => {
  const getQtyInCart = (productId: string) =>
    cart?.items.find((item) => item.productId === productId)?.quantity || 0;

  const activeOrder = orders.find(
    (o) => !['DELIVERED', 'CANCELLED', 'FAILED'].includes(String(o.status).toUpperCase())
  );

  const areaLabel = selectedAddress
    ? [
        selectedAddress.areaLocality || selectedAddress.apartmentStreet,
        selectedAddress.pincode || selectedAddress.city,
      ]
        .filter(Boolean)
        .join(', ')
    : 'Select delivery area';

  const catalogItems = products.slice(0, 12);

  return (
    <div className="flex-1 w-full bg-[var(--bg)] text-[var(--ink)]">
      {/* Top Bar scrolls away cleanly on mobile (< 768px) */}
      <div className="block md:hidden bg-[var(--surface)] border-b border-[var(--line)]">
        <div className="px-4 pt-3 pb-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-[var(--r-sm)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] flex items-center justify-center shrink-0">
                <Leaf className="w-4 h-4" />
              </span>
              <span className="text-base font-bold tracking-tight">CartPilot</span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {onOpenWallet && (
                <button
                  type="button"
                  onClick={onOpenWallet}
                  aria-label="Wallet"
                  className="min-h-[44px] px-2.5 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold tabular-nums flex items-center gap-1 cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5 text-[var(--brand)]" />
                  <span>{formatRupeesFromPaise(Math.round(walletBalance * 100))}</span>
                </button>
              )}

              {onOpenWishlist && (
                <button
                  type="button"
                  onClick={onOpenWishlist}
                  aria-label="Wishlist"
                  className="relative min-w-[44px] min-h-[44px] rounded-[var(--r-md)] flex items-center justify-center text-[var(--mut)] hover:bg-[var(--surface-2)] cursor-pointer"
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
                  className="relative min-w-[44px] min-h-[44px] rounded-[var(--r-md)] flex items-center justify-center text-[var(--mut)] hover:bg-[var(--surface-2)] cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotificationsCount > 0 && (
                    <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[var(--brand)]" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onOpenProfile}
                aria-label="Account"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
              >
                <span className="w-8 h-8 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold flex items-center justify-center overflow-hidden">
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="Account" className="w-full h-full object-cover" />
                  ) : (
                    userInitial
                  )}
                </span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAddressModal}
            className="w-full min-h-[36px] flex items-center gap-1.5 text-xs text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
            <span className="truncate font-medium text-[var(--ink)]">{areaLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* Compact solid opaque sticky Search Bar (no translucency/bleed-through) */}
      <div className="block md:hidden sticky top-0 z-30 bg-[var(--surface)] border-b border-[var(--line)] px-4 py-2.5 pt-[max(10px,env(safe-area-inset-top,0px))]">
        <button
          type="button"
          onClick={onOpenSearchModal}
          className="w-full min-h-[44px] px-3.5 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] flex items-center gap-2.5 text-sm text-[var(--mut)] cursor-pointer"
        >
          <Search className="w-4 h-4 shrink-0" />
          <span className="truncate">Search atta, milk, vegetables, snacks...</span>
        </button>
      </div>

      <div className="max-w-[1400px] mx-auto px-4 lg:px-6 pt-4 pb-8 space-y-6">
        {/* Next-day delivery window banner */}
        <Card
          padding="md"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-3">
            <span className="w-10 h-10 rounded-[var(--r-md)] bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold">Next-day delivery slots</h2>
              <p className="text-xs text-[var(--mut)] mt-0.5">
                Choose morning 6–10 AM or evening 5–9 PM at checkout
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="md"
            onClick={() => onSelectTab('browse', 'ALL')}
            rightIcon={<ArrowRight className="w-4 h-4" />}
          >
            Browse store
          </Button>
        </Card>

        {/* Active Order Live Tracker */}
        {activeOrder && (
          <Card padding="md">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--brand)]">Active order</p>
                <p className="text-sm font-semibold truncate mt-0.5">
                  Order #{activeOrder.orderNumber} · {activeOrder.status}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => onOpenTracking(activeOrder)}>
                Track order
              </Button>
            </div>
          </Card>
        )}

        {/* Categories */}
        <section aria-labelledby="home-categories-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="home-categories-heading" className="text-base font-semibold">
              Shop by category
            </h2>
            <button
              type="button"
              onClick={() => onSelectTab('browse', 'ALL')}
              className="min-h-[44px] px-2 text-xs font-semibold text-[var(--brand)] hover:underline cursor-pointer"
            >
              See all
            </button>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 sm:gap-3">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectTab('browse', cat.id)}
                  className="p-2.5 rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--mut)]/40 flex flex-col items-center text-center gap-2 cursor-pointer transition-colors min-h-[88px]"
                >
                  <span className="w-10 h-10 rounded-[var(--r-md)] bg-[var(--surface-2)] text-[var(--brand)] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </span>
                  <span className="text-xs font-medium leading-tight line-clamp-2">
                    {cat.title}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Store Essentials Grid */}
        <section aria-labelledby="home-products-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="home-products-heading" className="text-base font-semibold">
              Fresh essentials
            </h2>
            <button
              type="button"
              onClick={() => onSelectTab('browse', 'ALL')}
              className="min-h-[44px] px-2 text-xs font-semibold text-[var(--brand)] hover:underline cursor-pointer"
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
          ) : catalogItems.length === 0 ? (
            <EmptyState
              title="No products in this store yet"
              description="Open Browse to explore other aisles or check your delivery location."
              actionLabel="Browse store"
              onAction={() => onSelectTab('browse', 'ALL')}
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
              {catalogItems.map((product) => (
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
      </div>
    </div>
  );
};
