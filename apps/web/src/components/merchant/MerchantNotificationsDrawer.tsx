import React, { useState } from 'react';
import { X, Bell, AlertTriangle, Clock, CheckCheck } from 'lucide-react';
import { Product } from './types';
import { formatLocaleDate } from '../../utils/shopperDisplay';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';

export interface SupplierAlertsData {
  lowStock: Array<{
    productId: string;
    name: string;
    availableStock: number;
    threshold: number;
    recommendedReplenishQty: number;
  }>;
  nearExpiry: Array<{
    batchId: string;
    batchNumber: string;
    productName: string;
    storeId: string;
    binLocation: string;
    qtyRemaining: number;
    expiryDate: string;
  }>;
}

interface NotificationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  alerts?: SupplierAlertsData | null;
}

interface NotificationItem {
  id: string;
  type: 'inventory' | 'system';
  title: string;
  description: string;
  timeAgo: string;
  unread: boolean;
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
  products,
  alerts,
}) => {
  useScrollLock(isOpen, { onEscape: onClose });
  const [activeFilter, setActiveFilter] = useState<'all' | 'inventory' | 'system'>('all');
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

  // Generate dynamic contextual supplier alerts (from /api/v1/supply/alerts + local product delta)
  const notifications: NotificationItem[] = React.useMemo(() => {
    const list: NotificationItem[] = [];

    if (alerts?.lowStock) {
      alerts.lowStock.forEach((ls) => {
        const notifId = `notif-low-${ls.productId}`;
        if (dismissedIds.has(notifId)) return;
        list.push({
          id: notifId,
          type: 'inventory',
          title: ls.availableStock === 0 ? `Out of stock: ${ls.name}` : `Low stock: ${ls.name}`,
          description: `${ls.availableStock} left (threshold ${ls.threshold}). Recommended shipment: +${ls.recommendedReplenishQty} units`,
          timeAgo: 'Live',
          unread: !readIds.has(notifId),
        });
      });
    }

    if (alerts?.nearExpiry) {
      alerts.nearExpiry.forEach((ex) => {
        const notifId = `notif-exp-${ex.batchId}`;
        if (dismissedIds.has(notifId)) return;
        list.push({
          id: notifId,
          type: 'inventory',
          title: `Near expiry batch ${ex.batchNumber}: ${ex.productName}`,
          description: `${ex.qtyRemaining} units in ${ex.storeId} (${ex.binLocation}) expiring ${formatLocaleDate(ex.expiryDate)}`,
          timeAgo: 'Expiry Alert',
          unread: !readIds.has(notifId),
        });
      });
    }

    const rejectedOrPending = products.filter((p) => p.approvalStatus === 'REJECTED');
    rejectedOrPending.forEach((p) => {
      const notifId = `notif-rej-${p._id}`;
      if (dismissedIds.has(notifId)) return;
      list.push({
        id: notifId,
        type: 'system',
        title: `SKU Rejected: ${p.name}`,
        description:
          p.rejectionReason || 'Update proposal details and re-submit for catalog review',
        timeAgo: formatTimeAgo((p as any).updatedAt),
        unread: !readIds.has(notifId),
      });
    });

    return list;
  }, [products, alerts, readIds, dismissedIds]);

  const filtered = notifications.filter((n) => activeFilter === 'all' || n.type === activeFilter);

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
        localStorage.setItem(
          'cartpilot_merchant_dismissed_notifs',
          JSON.stringify(Array.from(next))
        );
      } catch {}
      return next;
    });
    markAllAsRead();
  };

  const handleDismiss = (id: string) => {
    setDismissedIds((prev) => {
      const next = new Set([...prev, id]);
      try {
        localStorage.setItem(
          'cartpilot_merchant_dismissed_notifs',
          JSON.stringify(Array.from(next))
        );
      } catch {}
      return next;
    });
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[100] flex justify-end">
        {/* Backdrop */}
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-md transition-opacity animate-in fade-in duration-200"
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
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Notifications</h3>
                <p className="text-[11px] text-slate-400">
                  Stock alerts, GRN updates &amp; supply notifications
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
            {(['all', 'inventory', 'system'] as const).map((tab) => (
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
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">All caught up!</h4>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  No active alerts. Supply, stock, and GRN alerts will appear here in real time.
                </p>
              </div>
            ) : (
              filtered.map((item) => {
                const Icon = AlertTriangle;
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-xl border transition-all relative group ${
                      item.unread
                        ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60 shadow-xs'
                        : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-lg flex-shrink-0 bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400">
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
