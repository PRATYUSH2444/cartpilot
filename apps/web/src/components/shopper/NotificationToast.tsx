import React, { useEffect, useState } from 'react';
import { X, Truck, Wallet, ShieldCheck, Package, ArrowRight } from 'lucide-react';
import { NotificationItem } from './NotificationsModal';

export interface NotificationToastProps {
  notification: NotificationItem | null;
  onOpenNotifications: () => void;
  onDismiss: () => void;
}

export const NotificationToast: React.FC<NotificationToastProps> = ({
  notification,
  onOpenNotifications,
  onDismiss,
}) => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (notification) {
      setIsVisible(true);
      const timer = setTimeout(() => {
        setIsVisible(false);
        setTimeout(onDismiss, 250);
      }, 5000);

      return () => clearTimeout(timer);
    } else {
      setIsVisible(false);
    }
  }, [notification, onDismiss]);

  if (!notification || !isVisible) return null;

  const getCategoryConfig = (type: NotificationItem['type']) => {
    switch (type) {
      case 'order':
        return { icon: Truck, label: 'Order' };
      case 'wallet':
        return { icon: Wallet, label: 'Wallet' };
      case 'mandate':
        return { icon: ShieldCheck, label: 'Limit' };
      default:
        return { icon: Package, label: 'Update' };
    }
  };

  const config = getCategoryConfig(notification.type);
  const Icon = config.icon;

  return (
    <div
      role="alert"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 right-3 sm:right-6 left-3 sm:left-auto max-w-md z-50 select-none"
    >
      <div
        onClick={() => {
          setIsVisible(false);
          onOpenNotifications();
        }}
        className="relative group flex items-start gap-3 p-3.5 rounded-[--r-lg] bg-[--surface] border border-[--line] shadow-[--shadow-lg] cursor-pointer"
      >
        <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0 pr-6">
          <div className="flex items-center gap-2 mb-0.5">
            <span className="text-[11px] font-semibold text-[--brand]">{config.label}</span>
            <span className="text-[11px] text-[--mut]">Just now</span>
          </div>

          <h5 className="font-semibold text-xs text-[--ink] truncate">{notification.title}</h5>

          <p className="text-xs text-[--ink-2] line-clamp-1 mt-0.5 leading-snug">
            {notification.message}
          </p>

          <div className="flex items-center gap-1 mt-1.5 text-xs font-semibold text-[--brand] group-hover:underline">
            <span>View notifications</span>
            <ArrowRight className="w-3 h-3" />
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsVisible(false);
            setTimeout(onDismiss, 250);
          }}
          className="min-w-[36px] min-h-[36px] rounded-full text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] flex items-center justify-center shrink-0 cursor-pointer"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
