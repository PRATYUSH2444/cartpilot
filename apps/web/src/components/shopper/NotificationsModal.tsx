import React, { useState } from 'react';
import {
  X,
  Bell,
  Truck,
  Sparkles,
  Wallet,
  ShieldCheck,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Sun,
  Moon,
  Trash2,
} from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  type: 'order' | 'wallet' | 'catalog' | 'mandate';
  read: boolean;
}

export interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications?: NotificationItem[];
  onMarkAllRead?: () => void;
  onDismissItem?: (id: string) => void;
  onClearAll?: () => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
  onOpenOrders?: () => void;
  onOpenWallet?: () => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  notifications = [],
  onMarkAllRead,
  onDismissItem,
  onClearAll,
  isDark,
  onToggleTheme,
  onOpenOrders,
  onOpenWallet,
}) => {
  const [showHistory, setShowHistory] = useState(false);

  useScrollLock(isOpen, { onEscape: onClose });

  if (!isOpen) return null;

  // Active unread alerts vs past/read updates
  const activeItems = notifications.filter((n) => !n.read);
  const historyItems = notifications.filter((n) => n.read);

  const getIcon = (type: NotificationItem['type']) => {
    switch (type) {
      case 'order':
        return <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'catalog':
        return <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400" />;
      case 'wallet':
        return <Wallet className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
      case 'mandate':
        return <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
    }
  };

  const handleCardClick = (item: NotificationItem) => {
    if (item.type === 'order' && onOpenOrders) {
      onClose();
      onOpenOrders();
    } else if (item.type === 'wallet' && onOpenWallet) {
      onClose();
      onOpenWallet();
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-md bg-white dark:bg-stone-900 rounded-3xl shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden text-stone-900 dark:text-stone-100 animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* ── Top Header ──────────────────────────────────────────────────────── */}
          <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/80 dark:bg-stone-900/60 backdrop-blur-xs flex-shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 flex items-center justify-center shadow-2xs">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm sm:text-base text-stone-900 dark:text-white leading-none">
                  Notifications
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                  Real-time updates on orders &amp; wallet
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {activeItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (onClearAll) onClearAll();
                    else if (onMarkAllRead) onMarkAllRead();
                  }}
                  className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                  title="Dismiss all active notifications"
                >
                  Clear All
                </button>
              )}

              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 flex items-center justify-center transition-colors cursor-pointer"
                  title={isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                  aria-label="Toggle theme"
                >
                  {isDark ? (
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-stone-600" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* ── Scrollable Body ─────────────────────────────────────────────────── */}
          <div className="p-4 sm:p-5 space-y-3 overflow-y-auto overscroll-contain">
            {/* Active Notifications (Vanishing View) */}
            {activeItems.length === 0 ? (
              <div className="py-10 text-center space-y-2.5 animate-in fade-in duration-200">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-xs">
                  <CheckCheck className="w-6 h-6 stroke-[2]" />
                </div>
                <div>
                  <h4 className="font-heading font-extrabold text-sm text-stone-900 dark:text-white">
                    All caught up!
                  </h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 max-w-xs mx-auto leading-relaxed mt-0.5">
                    No active alerts. Real-time updates about orders, deliveries, and your wallet
                    will appear here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 animate-in fade-in duration-150">
                {activeItems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleCardClick(item)}
                    className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 p-3.5 transition-all flex items-start gap-3 shadow-2xs group relative cursor-pointer"
                  >
                    {/* Category Icon */}
                    <div className="w-8 h-8 rounded-xl bg-white dark:bg-stone-800 flex items-center justify-center shadow-2xs flex-shrink-0 mt-0.5 border border-stone-200/70 dark:border-stone-700">
                      {getIcon(item.type)}
                    </div>

                    {/* Body */}
                    <div className="flex-1 min-w-0 pr-6 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider font-mono border ${
                            item.type === 'order'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                              : item.type === 'wallet'
                                ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border-sky-300 dark:border-sky-800'
                                : item.type === 'mandate'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                                  : 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border-purple-300 dark:border-purple-800'
                          }`}
                        >
                          {item.type === 'mandate'
                            ? 'Security'
                            : item.type === 'catalog'
                              ? 'Store'
                              : item.type}
                        </span>
                        <h4 className="font-bold text-xs text-stone-900 dark:text-white truncate">
                          {item.title}
                        </h4>
                      </div>

                      <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                        {item.message}
                      </p>

                      <div className="text-[10px] text-stone-400 font-medium">{item.time}</div>
                    </div>

                    {/* Individual Card Dismiss Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onDismissItem) onDismissItem(item.id);
                      }}
                      className="absolute top-3 right-3 p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-700/60 transition-colors cursor-pointer"
                      title="Dismiss this notification"
                      aria-label="Dismiss notification"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* ── Collapsible History of Past Updates ─────────────────────────── */}
            {historyItems.length > 0 && (
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800/80">
                <button
                  type="button"
                  onClick={() => setShowHistory(!showHistory)}
                  className="w-full py-1.5 px-2 flex items-center justify-between text-[11px] font-semibold text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 transition-colors cursor-pointer"
                >
                  <span>Past Updates ({historyItems.length})</span>
                  {showHistory ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                {showHistory && (
                  <div className="space-y-2 pt-2 animate-in fade-in duration-150">
                    {historyItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-stone-100 dark:border-stone-800/60 bg-stone-50/40 dark:bg-stone-900/40 p-3 opacity-75 hover:opacity-100 transition-all flex items-start gap-2.5 relative group"
                      >
                        <div className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 flex items-center justify-center flex-shrink-0 mt-0.5">
                          {getIcon(item.type)}
                        </div>
                        <div className="flex-1 min-w-0 pr-6">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] uppercase font-mono font-bold text-stone-400">
                              {item.type}
                            </span>
                            <h5 className="font-semibold text-xs text-stone-700 dark:text-stone-300 truncate">
                              {item.title}
                            </h5>
                          </div>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug mt-0.5">
                            {item.message}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (onDismissItem) onDismissItem(item.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                          title="Remove from history"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
