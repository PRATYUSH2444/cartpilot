import React, { useState, useRef, useEffect } from 'react';
import {
  Leaf,
  MapPin,
  ChevronDown,
  Search,
  Sparkles,
  Heart,
  Wallet,
  ShoppingBag,
  Bell,
  User,
  Shield,
  LogOut,
  Package,
} from 'lucide-react';
import { TabKey } from './BottomTabBar';
import { CartData, UserAddress } from '../../types';
import { formatRupeesFromPaise, getShopperDisplayName } from '../../utils/shopperDisplay';

export type NotificationType = 'order' | 'wallet' | 'mandate' | 'catalog' | 'general';

interface DesktopHeaderProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey, categoryId?: string) => void;
  cart: CartData | null;
  selectedAddress: UserAddress | null;
  onOpenAddressModal: () => void;
  onOpenSearchModal: () => void;
  onOpenWishlist: () => void;
  onOpenWallet: () => void;
  onOpenNotifications: () => void;
  unreadNotificationsCount?: number;
  primaryNotificationType?: NotificationType;
  onOpenRules: () => void;
  onOpenOrders: () => void;
  onOpenProfile: () => void;
  onOpenLogin?: () => void;
  onLogout: () => void;
  userInitial?: string;
  userName?: string;
  avatarUrl?: string;
  isAuthenticated?: boolean;
  walletBalance?: number;
  favoritesCount?: number;
  isDark?: boolean;
  onToggleTheme?: () => void;
  sticky?: boolean;
}

export const DesktopHeader: React.FC<DesktopHeaderProps> = ({
  activeTab,
  onSelectTab,
  cart,
  selectedAddress,
  onOpenAddressModal,
  onOpenSearchModal,
  onOpenWishlist,
  onOpenWallet,
  onOpenNotifications,
  unreadNotificationsCount = 0,
  onOpenRules,
  onOpenOrders,
  onOpenProfile,
  onOpenLogin,
  onLogout,
  userInitial = 'U',
  userName,
  avatarUrl = '',
  isAuthenticated = false,
  walletBalance = 0,
  favoritesCount = 0,
  sticky = true,
}) => {
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsProfileMenuOpen(false);
    };
    if (isProfileMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProfileMenuOpen]);

  const cartCount =
    cart?.items?.reduce((sum, item) => sum + item.quantity, 0) ?? (cart?.itemCount || 0);

  const areaLabel = selectedAddress
    ? [
        selectedAddress.areaLocality || selectedAddress.apartmentStreet,
        selectedAddress.pincode || selectedAddress.city,
      ]
        .filter(Boolean)
        .join(', ')
    : 'Select delivery area';

  const cleanUserName = getShopperDisplayName(userName);
  const formattedWallet = formatRupeesFromPaise(Math.round(walletBalance * 100));

  return (
    <header
      className={`hidden md:block w-full bg-[var(--surface)] border-b border-[var(--line)] shrink-0 ${
        sticky ? 'sticky top-0 z-[60]' : 'relative z-[60]'
      }`}
    >
      <div className="max-w-[1400px] mx-auto px-4 xl:px-6 py-2 xl:py-0 xl:h-16 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2 xl:gap-3">
        {/* Brand + Location */}
        <div className="order-1 flex items-center gap-2 xl:gap-3 min-w-0 flex-1 xl:flex-initial">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            aria-label="CartPilot Home"
            className="flex items-center gap-2 shrink-0 cursor-pointer min-h-[44px]"
          >
            <span className="w-8 h-8 rounded-[var(--r-sm)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] flex items-center justify-center shrink-0">
              <Leaf className="w-4 h-4" />
            </span>
            <span className="text-lg font-bold tracking-tight text-[var(--ink)]">CartPilot</span>
          </button>

          <button
            type="button"
            data-testid="header-location-btn"
            onClick={onOpenAddressModal}
            className="flex items-center gap-1.5 min-h-[44px] px-2.5 xl:px-3 rounded-[var(--r-md)] hover:bg-[var(--surface-2)] text-left min-w-0 max-w-[170px] lg:max-w-[230px] xl:max-w-[250px] cursor-pointer transition-colors"
          >
            <MapPin className="w-4 h-4 text-[var(--brand)] shrink-0" />
            <span className="text-xs font-medium text-[var(--ink)] truncate">{areaLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--mut)] shrink-0" />
          </button>
        </div>

        {/* Search + Calm AI trigger */}
        <div className="order-3 basis-full xl:order-2 xl:basis-auto xl:flex-1 xl:max-w-lg flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenSearchModal}
            role="search"
            aria-label="Search groceries"
            className="flex-1 min-h-[44px] px-3.5 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--mut)]/50 flex items-center gap-2.5 text-sm text-[var(--mut)] cursor-pointer transition-colors min-w-0"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span className="truncate">Search vegetables, fruits, dairy...</span>
          </button>

          <button
            type="button"
            data-testid="header-chat-btn"
            onClick={() => onSelectTab('chat')}
            className={`min-h-[44px] px-3 xl:px-3.5 rounded-[var(--r-md)] border text-xs xl:text-sm font-medium flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
              activeTab === 'chat'
                ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-2)]'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">AI Assistant</span>
          </button>
        </div>

        {/* Right Nav + Utilities */}
        <div className="order-2 xl:order-3 flex items-center gap-1 xl:gap-1.5 shrink-0">
          <div
            role="tablist"
            aria-label="Store navigation"
            className="flex items-center bg-[var(--surface-2)] p-1 rounded-[var(--r-md)] border border-[var(--line)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'home'}
              onClick={() => onSelectTab('home')}
              className={`min-h-[36px] px-2.5 lg:px-3 rounded-[var(--r-sm)] text-xs font-semibold cursor-pointer transition-colors ${
                activeTab === 'home'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--mut)] hover:text-[var(--ink)]'
              }`}
            >
              Home
            </button>
            <button
              type="button"
              role="tab"
              data-testid="header-browse-btn"
              aria-selected={activeTab === 'browse'}
              onClick={() => onSelectTab('browse')}
              className={`min-h-[36px] px-2.5 lg:px-3 rounded-[var(--r-sm)] text-xs font-semibold cursor-pointer transition-colors ${
                activeTab === 'browse'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--mut)] hover:text-[var(--ink)]'
              }`}
            >
              Browse
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenWishlist}
            aria-label="Wishlist"
            className="relative w-10 h-10 min-w-[40px] min-h-[40px] rounded-[var(--r-md)] hover:bg-[var(--surface-2)] text-[var(--mut)] hover:text-[var(--ink)] flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <Heart className="w-4 h-4" />
            {favoritesCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--danger)]" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="Notifications"
            className="relative w-10 h-10 min-w-[40px] min-h-[40px] rounded-[var(--r-md)] hover:bg-[var(--surface-2)] text-[var(--mut)] hover:text-[var(--ink)] flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <Bell className="w-4 h-4" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--brand)]" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenWallet}
            className="min-h-[40px] px-2.5 lg:px-3 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--line)] text-xs font-semibold tabular-nums flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
          >
            <Wallet className="w-4 h-4 text-[var(--brand)] shrink-0" />
            <span>{formattedWallet}</span>
          </button>

          <button
            type="button"
            data-testid="header-cart-btn"
            onClick={() => onSelectTab('cart')}
            className="min-h-[40px] px-3 rounded-[var(--r-md)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] hover:bg-[var(--brand-hover)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>Cart</span>
            {cartCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[11px] font-semibold tabular-nums">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </button>

          {!isAuthenticated && onOpenLogin ? (
            <button
              type="button"
              onClick={onOpenLogin}
              className="min-h-[40px] px-3.5 rounded-[var(--r-md)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] text-xs font-semibold hover:opacity-90 cursor-pointer shrink-0"
            >
              Sign in
            </button>
          ) : (
            <div className="relative shrink-0" ref={profileMenuRef}>
              <button
                type="button"
                data-testid="header-profile-btn"
                onClick={() => setIsProfileMenuOpen((v) => !v)}
                aria-label="Open account menu"
                aria-expanded={isProfileMenuOpen}
                className="w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink)] text-xs font-semibold flex items-center justify-center overflow-hidden cursor-pointer hover:border-[var(--mut)] transition-colors"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={cleanUserName || 'Account'}
                    className="w-11 h-11 rounded-full object-cover block"
                  />
                ) : (
                  userInitial
                )}
              </button>

              {isProfileMenuOpen && (
                <div className="absolute right-0 top-12 w-60 max-w-[calc(100vw-1rem)] rounded-[var(--r-lg)] bg-[var(--surface)] border border-[var(--line)] shadow-[var(--shadow-lg)] py-1.5 z-[70]">
                  <div className="px-3.5 py-2.5 border-b border-[var(--line)]">
                    <p className="text-sm font-semibold text-[var(--ink)] truncate">
                      {cleanUserName || 'My Account'}
                    </p>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onSelectTab('account');
                      }}
                      className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-sm text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
                    >
                      <User className="w-4 h-4 text-[var(--mut)]" />
                      <span>Account &amp; Appearance</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenProfile();
                      }}
                      className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-sm text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
                    >
                      <User className="w-4 h-4 text-[var(--mut)]" />
                      <span>Edit Profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenOrders();
                      }}
                      className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-sm text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
                    >
                      <Package className="w-4 h-4 text-[var(--mut)]" />
                      <span>Orders</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenRules();
                      }}
                      className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-sm text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
                    >
                      <Shield className="w-4 h-4 text-[var(--mut)]" />
                      <span>Spending limits</span>
                    </button>
                  </div>

                  <div className="pt-1 border-t border-[var(--line)]">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-sm font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Log out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
