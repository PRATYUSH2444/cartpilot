import React, { useMemo } from 'react';
import { CheckCircle2, AlertCircle, ShoppingBag, ChevronRight, X, Wallet } from 'lucide-react';
import { CartData } from '../../types';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

export interface DynamicNotification {
  type: 'success' | 'error' | 'info';
  message: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

interface DynamicIslandProps {
  notification: DynamicNotification | null;
  onDismissNotification: () => void;
  cart: CartData | null;
  activeTab: string;
  isAnyModalOpen: boolean;
  onOpenCart: () => void;
  isDark?: boolean;
}

export const DynamicIsland: React.FC<DynamicIslandProps> = ({
  notification,
  onDismissNotification,
  cart,
  activeTab,
  isAnyModalOpen,
  onOpenCart,
}) => {
  const [isCartPillDismissed, setIsCartPillDismissed] = React.useState(false);

  React.useEffect(() => {
    setIsCartPillDismissed(false);
  }, [cart?.itemCount]);

  const latestCartItem = useMemo(() => {
    if (!cart || !cart.items || cart.items.length === 0) return null;
    return cart.items[cart.items.length - 1];
  }, [cart]);

  if (isAnyModalOpen) return null;

  const hasNotification = Boolean(notification);
  const cartItemCount = cart?.itemCount || 0;
  // StickyCartBar handles the cart pill on Home and Browse; AIShopScreen has a docked bar on Chat.
  const isCartPillVisible =
    !hasNotification &&
    !isCartPillDismissed &&
    cartItemCount > 0 &&
    activeTab !== 'cart' &&
    activeTab !== 'chat' &&
    activeTab !== 'shop' &&
    activeTab !== 'home' &&
    activeTab !== 'browse' &&
    activeTab !== 'account';

  if (!hasNotification && !isCartPillVisible) return null;

  const totalPaise = cart?.pricing?.totalPaise ?? 0;

  const renderNotificationIcon = () => {
    if (!notification) return null;
    if (notification.type === 'error') {
      return <AlertCircle className="w-4 h-4 text-[--warn] shrink-0" />;
    }
    if (notification.message.toLowerCase().includes('wallet')) {
      return <Wallet className="w-4 h-4 text-[--brand] shrink-0" />;
    }
    return <CheckCircle2 className="w-4 h-4 text-[--brand] shrink-0" />;
  };

  const positionClass =
    activeTab === 'chat'
      ? 'fixed top-16 md:top-20 left-1/2 -translate-x-1/2'
      : (activeTab === 'home' || activeTab === 'browse') && cartItemCount > 0
        ? 'fixed bottom-[136px] md:bottom-20 left-1/2 -translate-x-1/2'
        : 'fixed bottom-[76px] md:bottom-5 left-1/2 -translate-x-1/2';

  return (
    <div
      role="region"
      aria-label="Action notification"
      className={`${positionClass} z-40 w-auto max-w-[calc(100%-2rem)] sm:max-w-sm pointer-events-none select-none flex justify-center`}
    >
      {hasNotification && notification ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto rounded-full py-1.5 pl-3 pr-1.5 flex items-center justify-between gap-2 bg-[--surface] text-[--ink] border border-[--line] shadow-[--shadow-lg]"
        >
          <div className="flex items-center gap-2 min-w-0">
            {renderNotificationIcon()}
            <span className="text-xs font-semibold leading-tight truncate max-w-[200px] sm:max-w-[260px]">
              {notification.message}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {notification.action && (
              <button
                type="button"
                onClick={() => {
                  notification.action?.onClick();
                  onDismissNotification();
                }}
                className="min-h-[32px] px-2.5 rounded-full text-xs font-semibold cursor-pointer bg-[--brand] text-[--on-brand]"
              >
                {notification.action.label}
              </button>
            )}

            <button
              type="button"
              onClick={onDismissNotification}
              className="min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center cursor-pointer text-[--mut] hover:text-[--ink] hover:bg-[--surface-2]"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : isCartPillVisible ? (
        <div
          data-testid="dynamic-island-cart"
          className="pointer-events-auto rounded-full py-1.5 pl-2.5 pr-1.5 flex items-center justify-between gap-2 bg-[--brand] text-[--on-brand] shadow-[--shadow-lg]"
        >
          <button
            type="button"
            onClick={onOpenCart}
            className="flex items-center gap-2 min-w-0 cursor-pointer"
            aria-label={`View cart with ${cartItemCount} items`}
          >
            {latestCartItem?.imageUrl ? (
              <img
                src={latestCartItem.imageUrl}
                alt={latestCartItem.name}
                className="w-6 h-6 rounded-full object-cover shrink-0 bg-white/15"
                loading="lazy"
              />
            ) : (
              <ShoppingBag className="w-4 h-4 shrink-0" />
            )}

            <span className="font-semibold text-xs whitespace-nowrap tabular-nums">
              {cartItemCount} {cartItemCount === 1 ? 'item' : 'items'} ·{' '}
              {formatRupeesFromPaise(totalPaise)}
            </span>

            <span className="flex items-center gap-0.5 text-xs font-bold shrink-0">
              View
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsCartPillDismissed(true);
            }}
            className="min-w-[28px] min-h-[28px] rounded-full flex items-center justify-center cursor-pointer hover:bg-white/15"
            aria-label="Dismiss cart pill"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
};
