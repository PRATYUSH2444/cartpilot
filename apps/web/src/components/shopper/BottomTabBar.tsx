import React from 'react';
import { useTranslation } from 'react-i18next';
import { Home, LayoutGrid, Sparkles, ShoppingBag, User } from 'lucide-react';
import { CartData } from '../../types';
import { BottomNav, BottomNavItem } from '../ui';

export type TabKey = 'home' | 'browse' | 'chat' | 'cart' | 'account';

interface BottomTabBarProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  cart: CartData | null;
  hasUnreadNotifications?: boolean;
}

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  activeTab,
  onSelectTab,
  cart,
  hasUnreadNotifications = false,
}) => {
  const { t } = useTranslation('common');
  const cartCount =
    cart?.items?.reduce((sum, item) => sum + item.quantity, 0) ?? (cart?.itemCount || 0);

  const items: BottomNavItem[] = [
    {
      id: 'home',
      label: t('nav.home'),
      icon: <Home className="w-5 h-5" />,
      testId: 'tab-home',
      dataTour: 'home',
    },
    {
      id: 'browse',
      label: t('nav.browse'),
      icon: <LayoutGrid className="w-5 h-5" />,
      testId: 'tab-browse',
      dataTour: 'browse',
    },
    {
      id: 'chat',
      label: t('nav.aiAssistant'),
      icon: <Sparkles className="w-5 h-5" />,
      testId: 'tab-chat',
      dataTour: 'ai-assistant',
    },
    {
      id: 'cart',
      label: t('nav.cart'),
      icon: <ShoppingBag className="w-5 h-5" />,
      badgeCount: cartCount,
      testId: 'tab-cart',
      dataTour: 'cart',
      ariaLabel:
        cartCount > 0
          ? `${t('nav.cart')} (${t('itemsCount', { count: cartCount })})`
          : t('nav.cart'),
    },
    {
      id: 'account',
      label: t('nav.account'),
      icon: <User className="w-5 h-5" />,
      showDot: hasUnreadNotifications,
      testId: 'tab-account',
      dataTour: 'account',
    },
  ];

  return (
    <BottomNav
      items={items}
      activeId={activeTab}
      onSelect={(id) => onSelectTab(id as TabKey)}
      ariaLabel="Bottom Navigation"
    />
  );
};
