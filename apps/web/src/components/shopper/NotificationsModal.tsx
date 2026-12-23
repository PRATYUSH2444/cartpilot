import React, { useState } from 'react';
import {
  X,
  Truck,
  Package,
  Wallet,
  ShieldCheck,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Sun,
  Moon,
  Trash2,
} from 'lucide-react';
import { BottomSheet, Button, EmptyState } from '../ui';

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

  const activeItems = notifications.filter((n) => !n.read);
  const historyItems = notifications.filter((n) => n.read);

  const getIcon = (type: NotificationItem['type']) => {
    switch (type) {
      case 'order':
        return <Truck className="w-4 h-4 text-[--brand]" />;
      case 'catalog':
        return <Package className="w-4 h-4 text-[--brand]" />;
      case 'wallet':
        return <Wallet className="w-4 h-4 text-[--brand]" />;
      case 'mandate':
        return <ShieldCheck className="w-4 h-4 text-[--warn]" />;
    }
  };

  const getTagLabel = (type: NotificationItem['type']) => {
    switch (type) {
      case 'order':
        return 'Order';
      case 'wallet':
        return 'Wallet';
      case 'mandate':
        return 'Limit';
      case 'catalog':
        return 'Store';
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
    <BottomSheet
      open={isOpen}
      onClose={onClose}
      title="Notifications"
      subtitle="Order updates, wallet alerts, and limits"
      maxWidthClass="sm:max-w-md"
      footer={
        (activeItems.length > 0 || onToggleTheme) && (
          <div className="flex items-center justify-between gap-2">
            {onToggleTheme ? (
              <Button size="sm" variant="secondary" onClick={onToggleTheme}>
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{isDark ? 'Light mode' : 'Dark mode'}</span>
              </Button>
            ) : (
              <span />
            )}
            {activeItems.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (onClearAll) onClearAll();
                  else if (onMarkAllRead) onMarkAllRead();
                }}
              >
                Clear all
              </Button>
            )}
          </div>
        )
      }
    >
      <div className="space-y-4">
        {activeItems.length === 0 ? (
          <EmptyState
            icon={<CheckCheck className="w-6 h-6" />}
            title="All caught up"
            description="Order updates, delivery alerts, and wallet notices will appear here."
          />
        ) : (
          <div className="space-y-2.5">
            {activeItems.map((item) => (
              <div
                key={item.id}
                onClick={() => handleCardClick(item)}
                className="rounded-[--r-md] border border-[--line] bg-[--bg] hover:border-[--mut] p-3.5 transition-colors flex items-start gap-3 relative cursor-pointer"
              >
                <div className="w-9 h-9 rounded-[--r-sm] bg-[--brand-soft] flex items-center justify-center shrink-0 mt-0.5">
                  {getIcon(item.type)}
                </div>

                <div className="flex-1 min-w-0 pr-8 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[--surface] border border-[--line] text-[--ink-2]">
                      {getTagLabel(item.type)}
                    </span>
                    <h4 className="font-semibold text-xs text-[--ink] truncate">{item.title}</h4>
                  </div>
                  <p className="text-xs text-[--ink-2] leading-relaxed">{item.message}</p>
                  <div className="text-xs text-[--mut]">{item.time}</div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onDismissItem) onDismissItem(item.id);
                  }}
                  className="absolute top-2 right-2 min-h-[36px] min-w-[36px] rounded-full text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] flex items-center justify-center cursor-pointer"
                  aria-label="Dismiss notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {historyItems.length > 0 && (
          <div className="pt-2 border-t border-[--line]">
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              className="w-full min-h-[40px] px-2 flex items-center justify-between text-xs font-semibold text-[--mut] hover:text-[--ink] transition-colors cursor-pointer tabular-nums"
            >
              <span>Earlier ({historyItems.length})</span>
              {showHistory ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showHistory && (
              <div className="space-y-2 pt-2">
                {historyItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-[--r-md] border border-[--line] bg-[--bg] p-3 opacity-80 flex items-start gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-[--r-sm] bg-[--surface] flex items-center justify-center shrink-0 mt-0.5">
                      {getIcon(item.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[--mut]">
                          {getTagLabel(item.type)}
                        </span>
                        <h5 className="font-semibold text-xs text-[--ink] truncate">
                          {item.title}
                        </h5>
                      </div>
                      <p className="text-xs text-[--mut] leading-snug mt-0.5">{item.message}</p>
                    </div>
                    {onDismissItem && (
                      <button
                        type="button"
                        onClick={() => onDismissItem(item.id)}
                        className="min-h-[36px] min-w-[36px] rounded-full text-[--mut] hover:text-[--ink] flex items-center justify-center cursor-pointer"
                        aria-label="Remove notification"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
