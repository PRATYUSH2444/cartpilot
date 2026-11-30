import React, { useState } from 'react';
import {
  X,
  Bell,
  ShoppingBag,
  AlertTriangle,
  Clock,
  CheckCheck,
} from 'lucide-react';
import { OrderData, Product } from './types';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';

interface NotificationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  orders: OrderData[];
  products: Product[];
  onSelectOrder?: (orderId: string) => void;
}

interface NotificationItem {
  id: string;
  type: 'order' | 'inventory' | 'system';
  title: string;
  description: string;
  timeAgo: string;
  unread: boolean;
  actionPayload?: string;
}

function formatTimeAgo(dateInput?: string | Date): string {
  if (!dateInput) return 'Just now';
  const diffMs = Date.now() - new Date(dateInput).getTime();
  const diffMins = Math.max(Math.floor(diffMs / 60000), 0);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export const MerchantNotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  isOpen,
  onClose,
  orders,
  products,
  onSelectOrder,
}) => {
  useScrollLock(isOpen, { onEscape: onClose });
  const [activeFilter, setActiveFilter] = useState<'all' | 'order' | 'inventory' | 'system'>('all');
  const [readIds, setReadIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('cartpilot_merchant_read_notifs');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('cartpilot_merchant_dismissed_notifs');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Generate dynamic contextual notifications from last 24 hours only
  const notifications: NotificationItem[] = React.useMemo(() => {
    const list: NotificationItem[] = [];
    const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;

    // Order notifications (strictly last 24 hours)
    orders.slice(0, 12).forEach((order) => {
      const orderTime = order.createdAt ? new Date(order.createdAt).getTime() : Date.now();
      if (orderTime < cutoffMs) return;

      const notifId = `notif-order-${order._id}`;
      if (dismissedIds.has(notifId)) return;

      const isNew = order.status === 'CONFIRMED' || order.status === 'PENDING_PAYMENT' || order.status === 'PAID';
      list.push({
        id: notifId,
        type: 'order',
        title: isNew
          ? `New Order #${order.orderNumber || (order._id ? String(order._id).slice(-4).toUpperCase() : 'NEW')}`
          : `Order #${order.orderNumber || (order._id ? String(order._id).slice(-4).toUpperCase() : 'NEW')} (${order.status})`,
        description: `${order.items?.length || 1} items • ₹${((order.pricingSnapshot?.totalPaise || 0) / 100).toFixed(2)}`,
        timeAgo: formatTimeAgo(order.createdAt),
        unread: !readIds.has(notifId),
        actionPayload: order._id,
      });
    });

    // Inventory notifications (only true low stock items updated within last 24 hours)
    const lowStock = products.filter((p) => {
      if (p.availableStock > 10 || !p.isActive) return false;
      const updated = (p as any).updatedAt ? new Date((p as any).updatedAt).getTime() : Date.now();
      return updated >= cutoffMs;
    });
    lowStock.slice(0, 5).forEach((p) => {
      const notifId = `notif-stock-${p._id}`;
      if (dismissedIds.has(notifId)) return;

      list.push({
        id: notifId,
        type: 'inventory',
        title: p.availableStock === 0 ? `Out of stock: ${p.name}` : `Low stock alert: ${p.name}`,
        description: `Only ${p.availableStock} ${p.packageUnit || 'units'} remaining in inventory`,
        timeAgo: formatTimeAgo((p as any).updatedAt),
        unread: !readIds.has(notifId),
      });
    });

    return list;
  }, [orders, products, readIds, dismissedIds]);

  const filtered = notifications.filter(
    (n) => activeFilter === 'all' || n.type === activeFilter
  );

  const markAllAsRead = () => {
    const allIds = new Set(notifications.map((n) => n.id));
    setReadIds((prev) => {
      const next = new Set([...prev, ...allIds]);
      try {
        localStorage.setItem('cartpilot_merchant_read_notifs', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  const handleClearAll = () => {
    const allIds = new Set(notifications.map((n) => n.id));
    setDismissedIds((prev) => {
      const next = new Set([...prev, ...allIds]);
      try {
        localStorage.setItem('cartpilot_merchant_dismissed_notifs', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
    markAllAsRead();
  };

  const handleDismiss = (id: string) => {
    setDismissedIds((prev) => {
      const next = new Set([...prev, id]);
      try {
        localStorage.setItem('cartpilot_merchant_dismissed_notifs', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex justify-end">
        {/* Backdrop */}
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
          onClick={onClose}
        />

        {/* Drawer */}
        <div className="relative w-full max-w-md h-full bg-white dark:bg-[#0B0B0E] shadow-2xl border-l border-slate-200 dark:border-zinc-800/80 z-10 flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
          {/* Header */}
          <div className="flex-shrink-0 p-4 border-b border-slate-200 dark:border-zinc-800/80 flex items-center justify-between bg-white dark:bg-[#0B0B0E]">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Notifications
                </h3>
                <p className="text-[11px] text-slate-400">
                  Live orders, stock alerts &amp; system updates
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {filtered.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                >
                  Clear All
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flex-shrink-0 px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 flex items-center gap-1 text-xs bg-slate-50/50 dark:bg-slate-800/20">
            {(['all', 'order', 'inventory'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveFilter(tab)}
                className={`px-3 py-1.5 rounded-lg capitalize font-medium transition-colors cursor-pointer ${
                  activeFilter === tab
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {tab === 'all' ? 'All' : tab}
              </button>
            ))}
          </div>

          {/* Scrollable Notifications List (Vanishing Lifecycle) */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2.5">
            {filtered.length === 0 ? (
              <div className="py-20 text-center space-y-2.5 animate-in fade-in duration-200">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-xs">
                  <CheckCheck className="w-6 h-6 stroke-[2]" />
                </div>
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                  All caught up!
                </h4>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  No active notifications. New orders and inventory alerts will appear here in real time.
                </p>
              </div>
            ) : (
              filtered.map((item) => {
                const Icon =
                  item.type === 'order'
                    ? ShoppingBag
                    : AlertTriangle;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (item.actionPayload && onSelectOrder) {
                        onSelectOrder(item.actionPayload);
                        onClose();
                      }
                    }}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer relative group ${
                      item.unread
                        ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60 shadow-xs'
                        : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`p-2 rounded-lg flex-shrink-0 ${
                          item.type === 'order'
                            ? 'bg-sky-100 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400'
                            : 'bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>

                      <div className="flex-1 min-w-0 pr-6">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {item.title}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          {item.description}
                        </p>
                        <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
                          <Clock className="w-3 h-3" />
                          <span>{item.timeAgo}</span>
                        </div>
                      </div>
                    </div>

                    {/* Individual Dismiss X button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDismiss(item.id);
                      }}
                      className="absolute top-3 right-3 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                      title="Dismiss notification"
                      aria-label="Dismiss"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
