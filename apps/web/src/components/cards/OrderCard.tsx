import React, { useState } from 'react';
import {
  CheckCircle2,
  Package,
  Truck,
  Home,
  Receipt,
  FileText,
  MapPin,
  Copy,
  Check,
  Navigation,
} from 'lucide-react';
import { OrderData } from '../../types';
import { InvoiceModal } from '../shopper/InvoiceModal';
import { Button } from '../ui';
import { formatRupeesFromPaise, formatLocaleDateTime } from '../../utils/shopperDisplay';

interface OrderCardProps {
  order: OrderData;
  onAdvanceFulfillment?: (orderId: string) => void;
  onTrackOrder?: (order: OrderData) => void;
  isLoading?: boolean;
}

export const OrderCard: React.FC<OrderCardProps> = ({ order, onTrackOrder, isLoading = false }) => {
  const orderId = order?._id || (order as any)?.orderId || '';
  const orderNumber =
    order?.orderNumber ||
    (orderId ? `ORD-${String(orderId).slice(-6).toUpperCase()}` : 'ORD-PENDING');
  const status: string = order?.status || 'CONFIRMED';

  const pricing = order?.pricingSnapshot || {
    subtotalPaise: (order as any)?.subtotalPaise ?? (order as any)?.totalPaise ?? 0,
    deliveryFeePaise: (order as any)?.deliveryFeePaise ?? 0,
    platformFeePaise: (order as any)?.platformFeePaise ?? 0,
    taxPaise: (order as any)?.taxPaise ?? 0,
    discountPaise: (order as any)?.discountPaise ?? 0,
    totalPaise: (order as any)?.totalPaise ?? 0,
  };

  const totalPaise = pricing.totalPaise ?? (order as any)?.totalPaise ?? 0;
  const subtotalPaise = pricing.subtotalPaise ?? totalPaise;
  const deliveryFeePaise = pricing.deliveryFeePaise ?? 0;
  const platformFeePaise = pricing.platformFeePaise ?? 0;
  const taxPaise = pricing.taxPaise ?? 0;
  const discountPaise = pricing.discountPaise ?? 0;

  const items = order?.items ?? [];
  const shippingAddress = order?.shippingAddressSnapshot || (order as any)?.shippingAddress;
  const deliveryNote = order?.deliveryNote || (order as any)?.deliveryInstructions;
  const placedAt = order?.placedAt
    ? formatLocaleDateTime(order.placedAt, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Just now';

  const addressDisplay = shippingAddress?.street
    ? `${shippingAddress.street}, ${shippingAddress.city || ''}${
        shippingAddress.state ? `, ${shippingAddress.state}` : ''
      }${shippingAddress.postalCode ? ` — ${shippingAddress.postalCode}` : ''}`
    : 'Saved delivery address';

  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [copiedNumber, setCopiedNumber] = useState(false);

  const handleCopyOrderNumber = () => {
    if (!orderNumber) return;
    navigator.clipboard.writeText(orderNumber);
    setCopiedNumber(true);
    setTimeout(() => setCopiedNumber(false), 2000);
  };

  const steps = [
    { key: 'CONFIRMED', label: 'Confirmed', icon: CheckCircle2 },
    { key: 'PACKING', label: 'Packing', icon: Package },
    { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: Truck },
    { key: 'DELIVERED', label: 'Delivered', icon: Home },
  ];

  const getStepIndex = (st: string) => {
    switch (st) {
      case 'CONFIRMED':
        return 0;
      case 'PACKING':
      case 'PACKED':
        return 1;
      case 'OUT_FOR_DELIVERY':
        return 2;
      case 'DELIVERED':
        return 3;
      default:
        return 0;
    }
  };

  const currentStepIdx = getStepIndex(status);

  const getStatusBadge = () => {
    switch (status) {
      case 'DELIVERED':
        return { label: 'Delivered', classes: 'bg-[--brand-soft] text-[--brand]' };
      case 'OUT_FOR_DELIVERY':
        return { label: 'Out for delivery', classes: 'bg-[--brand-soft] text-[--brand]' };
      case 'PACKING':
      case 'PACKED':
        return { label: 'Packing', classes: 'bg-amber-500/10 text-[--warn]' };
      case 'CANCELLED':
      case 'FAILED':
        return { label: 'Cancelled', classes: 'bg-rose-500/10 text-[--danger]' };
      default:
        return { label: 'Order confirmed', classes: 'bg-[--brand-soft] text-[--brand]' };
    }
  };

  const badge = getStatusBadge();

  return (
    <div className="w-full rounded-[--r-lg] border border-[--line] bg-[--surface] p-4 sm:p-5 text-[--ink] space-y-4">
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-[--line]">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${badge.classes}`}>
              {badge.label}
            </span>
            <span className="text-xs text-[--mut] tabular-nums">{placedAt}</span>
          </div>

          <div className="flex items-center gap-1.5 pt-0.5">
            {order?.tokenNumber && (
              <span className="px-2 py-0.5 rounded-[--r-sm] bg-[--ink] text-[--surface] font-semibold text-xs tabular-nums">
                {order.tokenNumber}
              </span>
            )}
            <h3 className="text-base font-bold text-[--ink] tabular-nums">{orderNumber}</h3>
            <button
              type="button"
              onClick={handleCopyOrderNumber}
              aria-label="Copy order number"
              className="min-w-[32px] min-h-[32px] rounded-full text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] flex items-center justify-center cursor-pointer"
            >
              {copiedNumber ? (
                <Check className="w-3.5 h-3.5 text-[--brand]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="text-xs text-[--mut] block">Total</span>
          <div className="text-lg font-bold text-[--brand] tabular-nums">
            {formatRupeesFromPaise(totalPaise, 2)}
          </div>
        </div>
      </div>

      {/* 4-stage timeline */}
      <div className="p-4 rounded-[--r-md] border border-[--line] bg-[--bg]">
        <div className="flex items-center justify-between relative">
          <div className="absolute top-4 left-6 right-6 h-0.5 bg-[--line] -translate-y-1/2 z-0" />
          <div
            className="absolute top-4 left-6 h-0.5 bg-[--brand] -translate-y-1/2 z-0 transition-all duration-300"
            style={{ width: `${Math.min(100, (currentStepIdx / 3) * 100)}%` }}
          />

          {steps.map((st, idx) => {
            const Icon = st.icon;
            const isCompleted = idx <= currentStepIdx;
            const isCurrent = idx === currentStepIdx;

            return (
              <div key={st.key} className="relative z-10 flex flex-col items-center">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center ${
                    isCompleted
                      ? 'bg-[--brand] text-[--on-brand]'
                      : 'bg-[--surface] border border-[--line] text-[--mut]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span
                  className={`text-xs mt-1.5 text-center ${
                    isCurrent
                      ? 'text-[--brand] font-semibold'
                      : isCompleted
                        ? 'text-[--ink] font-medium'
                        : 'text-[--mut]'
                  }`}
                >
                  {st.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Items */}
      <div className="p-3.5 rounded-[--r-md] border border-[--line] bg-[--bg] space-y-2.5">
        <div className="flex items-center justify-between text-xs text-[--mut]">
          <span className="font-semibold text-[--ink]">Items</span>
          <span className="tabular-nums">
            {items.length} {items.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {items.length > 0 ? (
          <div className="space-y-1.5 divide-y divide-[--line]">
            {items.map((item, idx) => (
              <div
                key={idx}
                className="pt-1.5 first:pt-0 flex items-center justify-between text-xs gap-2"
              >
                <span className="text-[--ink] truncate font-medium">
                  {item.name}{' '}
                  <span className="text-[--mut] tabular-nums">
                    ({item.packageSize} {item.packageUnit}) × {item.quantity}
                  </span>
                </span>
                <span className="font-semibold text-[--ink] shrink-0 tabular-nums">
                  {formatRupeesFromPaise(item.subtotalPaise, 2)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[--mut]">No item details recorded</p>
        )}

        <div className="pt-2.5 border-t border-[--line] space-y-1 text-xs text-[--mut] tabular-nums">
          <div className="flex justify-between">
            <span>Items total</span>
            <span className="text-[--ink]">{formatRupeesFromPaise(subtotalPaise, 2)}</span>
          </div>
          <div className="flex justify-between">
            <span>Delivery</span>
            <span className="text-[--ink]">
              {deliveryFeePaise === 0 ? (
                <span className="text-[--brand] font-semibold">Free</span>
              ) : (
                formatRupeesFromPaise(deliveryFeePaise, 2)
              )}
            </span>
          </div>
          {platformFeePaise > 0 && (
            <div className="flex justify-between">
              <span>Handling fee</span>
              <span className="text-[--ink]">{formatRupeesFromPaise(platformFeePaise, 2)}</span>
            </div>
          )}
          {taxPaise > 0 && (
            <div className="flex justify-between">
              <span>Taxes</span>
              <span className="text-[--ink]">{formatRupeesFromPaise(taxPaise, 2)}</span>
            </div>
          )}
          {discountPaise > 0 && (
            <div className="flex justify-between text-[--brand]">
              <span>Discount</span>
              <span className="font-semibold">-{formatRupeesFromPaise(discountPaise, 2)}</span>
            </div>
          )}
          <div className="flex justify-between pt-1.5 border-t border-[--line] font-bold text-[--ink]">
            <span>Total paid</span>
            <span className="text-[--brand]">{formatRupeesFromPaise(totalPaise, 2)}</span>
          </div>
        </div>
      </div>

      {deliveryNote && (
        <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-[--ink]">
            <FileText className="w-3.5 h-3.5 text-[--brand]" />
            <span>Delivery note</span>
          </div>
          <p className="text-[--ink-2]">{deliveryNote}</p>
        </div>
      )}

      <div className="p-3.5 rounded-[--r-md] border border-[--line] bg-[--bg] text-xs space-y-1">
        <div className="flex items-center gap-1.5 text-[--mut] font-semibold">
          <MapPin className="w-3.5 h-3.5 text-[--brand]" />
          <span>Delivering to</span>
        </div>
        <p className="text-[--ink] pl-5">{addressDisplay}</p>
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        <Button
          variant="secondary"
          onClick={() => setIsInvoiceOpen(true)}
          disabled={!orderId}
          className="flex-1"
        >
          <Receipt className="w-4 h-4 text-[--brand]" />
          <span>View bill</span>
        </Button>

        <Button
          variant="primary"
          onClick={() => {
            if (onTrackOrder) {
              onTrackOrder(order);
            } else if (typeof window !== 'undefined' && orderId) {
              window.dispatchEvent(
                new CustomEvent('cartpilot:track-order', { detail: { orderId, order } })
              );
            }
          }}
          disabled={isLoading || !orderId}
          className="flex-1"
        >
          <Navigation className="w-4 h-4" />
          <span>{status === 'DELIVERED' ? 'Delivery details' : 'Track order'}</span>
        </Button>
      </div>

      <InvoiceModal
        isOpen={isInvoiceOpen}
        onClose={() => setIsInvoiceOpen(false)}
        order={order}
        viewerRole="CUSTOMER"
      />
    </div>
  );
};
