import React, { useState } from 'react';
import {
  X,
  Truck,
  CheckCircle2,
  Package,
  MapPin,
  Clock,
  Navigation,
  RefreshCw,
  Receipt,
  Ban,
  Star,
  AlertCircle,
} from 'lucide-react';
import { OrderData } from '../../types';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { InvoiceModal } from './InvoiceModal';
import { Button, EmptyState } from '../ui';
import { SmartCartButtonLoader } from '../loading';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface LiveTrackingModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: OrderData | null;
  onRefresh?: () => void;
  onCancelOrder?: (orderId: string, reason?: string) => Promise<void> | void;
  onSubmitReview?: (orderId: string, rating: number, comment?: string) => Promise<void> | void;
}

const CANCELLABLE_STATUSES = new Set([
  'PENDING_PAYMENT',
  'PAID',
  'CONFIRMED',
  'ACCEPTED',
  'PREPARING',
  'PACKING',
]);

function getStageIndex(status: string): number {
  switch (status) {
    case 'CONFIRMED':
    case 'PAID':
    case 'PENDING_PAYMENT':
      return 0;
    case 'ACCEPTED':
    case 'PREPARING':
    case 'PACKING':
      return 1;
    case 'PACKED':
    case 'READY_FOR_HANDOVER':
      return 2;
    case 'OUT_FOR_DELIVERY':
    case 'DISPATCHED':
      return 3;
    case 'DELIVERED':
      return 4;
    default:
      return 0;
  }
}

function getHumanStatus(status: string): string {
  switch (status) {
    case 'DELIVERED':
      return 'Delivered';
    case 'OUT_FOR_DELIVERY':
    case 'DISPATCHED':
      return 'Out for delivery';
    case 'PACKED':
    case 'READY_FOR_HANDOVER':
      return 'Packed & ready';
    case 'ACCEPTED':
    case 'PREPARING':
    case 'PACKING':
      return 'Being packed';
    case 'CONFIRMED':
    case 'PAID':
      return 'Order confirmed';
    case 'PENDING_PAYMENT':
      return 'Payment pending';
    case 'CANCELLED':
      return 'Cancelled';
    case 'REJECTED':
      return 'Unable to fulfill';
    case 'FAILED':
      return 'Failed';
    case 'REFUNDED':
      return 'Refunded';
    default:
      return status;
  }
}

export const LiveTrackingModal: React.FC<LiveTrackingModalProps> = ({
  isOpen,
  onClose,
  order,
  onRefresh,
  onCancelOrder,
  onSubmitReview,
}) => {
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('Changed my mind');
  const [isCancelling, setIsCancelling] = useState(false);
  const [rating, setRating] = useState<number>(order?.review?.rating || 5);
  const [comment, setComment] = useState<string>(order?.review?.comment || '');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  useScrollLock(isOpen, {
    onEscape: () => {
      if (isInvoiceOpen) {
        setIsInvoiceOpen(false);
      } else {
        onClose();
      }
    },
  });

  if (!isOpen) return null;

  if (!order) {
    return (
      <ModalPortal>
        <div
          className="fixed inset-0 z-[100] bg-black/65 flex items-center justify-center p-4"
          onClick={onClose}
        >
          <div
            className="w-full max-w-md rounded-[--r-xl] bg-[--surface] border border-[--line] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <EmptyState
              icon={<Package className="w-6 h-6" />}
              title="No order selected"
              description="Select an order from Your orders to check live delivery progress."
              actionLabel="Close"
              onAction={onClose}
            />
          </div>
        </div>
      </ModalPortal>
    );
  }

  const orderStatus = order.status || 'CONFIRMED';
  const isCancelled =
    orderStatus === 'CANCELLED' ||
    orderStatus === 'REJECTED' ||
    orderStatus === 'FAILED' ||
    orderStatus === 'REFUNDED';
  const isDelivered = orderStatus === 'DELIVERED';
  const isCancellable = CANCELLABLE_STATUSES.has(orderStatus);
  const stageIdx = getStageIndex(orderStatus);
  const progressPercent = isCancelled ? 0 : Math.round(((stageIdx + 1) / 5) * 100);

  const shipping = order.shippingAddressSnapshot || {
    street: 'Saved delivery address',
    city: 'Your area',
    state: '',
    postalCode: '',
  };
  const itemsCount = (order.items || []).reduce((acc, i) => acc + (i.quantity || 1), 0);
  const totalRupees = formatRupeesFromPaise(order.pricingSnapshot?.totalPaise || 0, 2);
  const slotLabel =
    order.deliverySlot === 'EVENING'
      ? 'Next day, 5:00 PM – 9:00 PM'
      : 'Next day, 6:00 AM – 10:00 AM';

  const formatTime = (iso?: string) => {
    if (!iso) return null;
    try {
      return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return null;
    }
  };

  const timelineSteps = [
    {
      title: 'Order confirmed',
      desc: `Order #${order.orderNumber} (${itemsCount} ${itemsCount === 1 ? 'item' : 'items'}) placed.`,
      timestamp: formatTime(order.placedAt || order.createdAt) || 'Recorded',
    },
    {
      title: 'Store accepted',
      desc: 'Items verified for quality and weight.',
      timestamp: stageIdx >= 1 ? 'Active' : 'Queued',
    },
    {
      title: 'Packed for dispatch',
      desc: 'Sealed in insulated crates for delivery.',
      timestamp: formatTime(order.packedAt) || (stageIdx >= 2 ? 'Packed' : 'Pending'),
    },
    {
      title: 'Out for delivery',
      desc: `Heading to ${shipping.street}, ${shipping.city}${shipping.postalCode ? ` - ${shipping.postalCode}` : ''}.`,
      timestamp: formatTime(order.dispatchedAt) || (stageIdx >= 3 ? 'In transit' : slotLabel),
    },
    {
      title: 'Delivered',
      desc: 'Handed over at your doorstep.',
      timestamp: formatTime(order.deliveredAt) || (isDelivered ? 'Delivered' : 'Scheduled'),
    },
  ];

  const handleManualRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setTimeout(() => setIsRefreshing(false), 350);
    }
  };

  const handleConfirmCancel = async () => {
    if (!onCancelOrder || isCancelling) return;
    setIsCancelling(true);
    try {
      await onCancelOrder(order._id, cancelReason);
      setConfirmCancel(false);
    } finally {
      setIsCancelling(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitReview || isSubmittingReview) return;
    setIsSubmittingReview(true);
    try {
      await onSubmitReview(order._id, rating, comment.trim() || undefined);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] bg-black/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Live delivery tracking"
      >
        <div
          className="w-full max-w-xl max-h-[90dvh] rounded-t-[--r-xl] sm:rounded-[--r-xl] bg-[--surface] border border-[--line] text-[--ink] shadow-[--shadow-lg] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
            <span className="w-9 h-1 rounded-full bg-[--line]" />
          </div>

          {/* Header */}
          <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[--line] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-[--r-md] flex items-center justify-center shrink-0 ${
                  isCancelled
                    ? 'bg-rose-500/10 text-[--danger]'
                    : 'bg-[--brand-soft] text-[--brand]'
                }`}
              >
                {isCancelled ? (
                  <AlertCircle className="w-5 h-5" />
                ) : isDelivered ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Truck className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-semibold text-[--ink] leading-tight">
                    {isCancelled
                      ? 'Order cancelled'
                      : isDelivered
                        ? 'Order delivered'
                        : 'Delivery tracking'}
                  </h2>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      isCancelled
                        ? 'bg-rose-500/10 text-[--danger]'
                        : 'bg-[--brand-soft] text-[--brand]'
                    }`}
                  >
                    {getHumanStatus(orderStatus)}
                  </span>
                </div>
                <p className="text-xs text-[--mut] mt-0.5 tabular-nums truncate">
                  {order.tokenNumber ? `${order.tokenNumber} · ` : ''}#{order.orderNumber} ·{' '}
                  {totalRupees}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {onRefresh && (
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  className="min-h-[44px] min-w-[44px] rounded-full text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] transition-colors flex items-center justify-center cursor-pointer"
                  aria-label="Refresh status"
                  title="Refresh live status"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[var(--info)]' : ''}`}
                  />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] rounded-full text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] transition-colors flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
            {isCancelled ? (
              <div className="rounded-[--r-lg] border border-rose-500/30 bg-rose-500/5 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-[--danger]">
                    {getHumanStatus(orderStatus)}
                  </span>
                  {order.cancelledAt && (
                    <span className="text-xs text-[--mut] tabular-nums">
                      {formatTime(order.cancelledAt)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[--ink-2]">
                  Reason: <strong>{order.cancellationReason || 'Order cancelled'}</strong>
                </p>
                {order.refundStatus === 'PROCESSED' && (order.refundedAmountPaise || 0) > 0 && (
                  <div className="p-3 rounded-[--r-sm] bg-[var(--success-soft)] text-xs text-[var(--success)] flex items-center justify-between gap-2">
                    <span className="font-semibold">Refund credited</span>
                    <span className="font-bold tabular-nums">
                      {formatRupeesFromPaise(order.refundedAmountPaise || 0, 2)}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-[--r-lg] border border-[--line] bg-[--bg] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                    <Navigation className="w-4 h-4 text-[var(--info)]" />
                    <span>{slotLabel}</span>
                  </div>
                  <span className="text-xs font-semibold text-[var(--info)] bg-[var(--info-soft)] px-2.5 py-0.5 rounded-full tabular-nums">
                    {progressPercent}%
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-[--surface-2] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--info)] transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-[--r-md] bg-[--surface] border border-[--line] flex items-start gap-2.5">
                    <Package className="w-4 h-4 text-[var(--info)] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="text-xs text-[--mut] block">From</span>
                      <span className="font-semibold text-[--ink]">
                        {shipping.city ? `SMARTCART Store, ${shipping.city}` : 'SMARTCART Store'}
                      </span>
                    </div>
                  </div>
                  <div className="p-3 rounded-[--r-md] bg-[--surface] border border-[--line] flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[var(--info)] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="text-xs text-[--mut] block">Deliver to</span>
                      <span className="font-semibold text-[--ink] truncate block">
                        {shipping.street}
                      </span>
                      <span className="text-xs text-[--mut] tabular-nums">
                        {shipping.city}
                        {shipping.postalCode ? ` · ${shipping.postalCode}` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {!isCancelled && (
              <div className="p-4 rounded-[--r-lg] border border-[--line] bg-[--bg] space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                  <Clock className="w-4 h-4 text-[var(--info)]" />
                  <span>Delivery milestones</span>
                </div>

                <div className="space-y-4">
                  {timelineSteps.map((step, idx) => {
                    const isCompleted = idx < stageIdx || (idx === 4 && isDelivered);
                    const isActive = idx === stageIdx && !isDelivered;

                    return (
                      <div key={step.title} className="flex gap-3 relative">
                        <div className="flex flex-col items-center">
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center border shrink-0 ${
                              isCompleted
                                ? 'bg-[var(--info)] border-[var(--info)] text-[var(--on-info)]'
                                : isActive
                                  ? 'bg-[var(--info-soft)] border-[var(--info)] text-[var(--info)]'
                                  : 'bg-[--surface] border-[--line] text-[--mut]'
                            }`}
                          >
                            {isCompleted ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : isActive ? (
                              <span className="w-2 h-2 rounded-full bg-[var(--info)]" />
                            ) : (
                              <span className="text-[11px] font-semibold tabular-nums">
                                {idx + 1}
                              </span>
                            )}
                          </div>
                          {idx < timelineSteps.length - 1 && (
                            <div
                              className={`w-0.5 flex-1 my-1 min-h-[16px] ${
                                isCompleted ? 'bg-[var(--info)]' : 'bg-[--line]'
                              }`}
                            />
                          )}
                        </div>

                        <div className="flex-1 pb-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span
                              className={`text-xs font-semibold ${
                                isCompleted || isActive ? 'text-[--ink]' : 'text-[--mut]'
                              }`}
                            >
                              {step.title}
                            </span>
                            <span
                              className={`text-xs tabular-nums ${
                                isActive ? 'text-[var(--info)] font-semibold' : 'text-[--mut]'
                              }`}
                            >
                              {step.timestamp}
                            </span>
                          </div>
                          <p className="text-xs text-[--mut] mt-0.5 leading-snug">{step.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {isDelivered && onSubmitReview && (
              <div className="p-4 rounded-[--r-lg] border border-[--line] bg-[--bg] space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[--ink] flex items-center gap-1.5">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                    <span>{order.review ? 'Your rating' : 'Rate this delivery'}</span>
                  </h4>
                  {order.review && (
                    <span className="text-xs font-semibold text-[--ink] tabular-nums">
                      {order.review.rating}/5
                    </span>
                  )}
                </div>
                {order.review ? (
                  <p className="text-xs text-[--ink-2]">
                    {'★'.repeat(order.review.rating)}
                    {'☆'.repeat(5 - order.review.rating)}
                    {order.review.comment ? ` — "${order.review.comment}"` : ''}
                  </p>
                ) : (
                  <form onSubmit={handleReviewSubmit} className="space-y-2.5">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          aria-label={`Rate ${star} stars`}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              star <= rating ? 'fill-amber-400 text-amber-500' : 'text-[--line]'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Quick note on quality or delivery (optional)"
                        className="flex-1 min-h-[44px] px-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-xs text-[--ink]"
                      />
                      <Button type="submit" size="sm" loading={isSubmittingReview}>
                        Submit
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {confirmCancel && isCancellable && onCancelOrder && (
              <div className="p-4 rounded-[--r-lg] border border-rose-500/30 bg-rose-500/5 space-y-3">
                <p className="text-xs font-semibold text-[--danger]">
                  Cancel order #{order.orderNumber}? Prepaid amounts are refunded immediately.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    className="flex-1 min-h-[44px] px-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-xs text-[--ink]"
                  >
                    <option value="Changed my mind">Changed my mind</option>
                    <option value="Ordered by mistake">Ordered by mistake</option>
                    <option value="Need to change delivery address or slot">
                      Change delivery address or slot
                    </option>
                    <option value="Found items elsewhere">Found items elsewhere</option>
                  </select>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setConfirmCancel(false)}>
                      Keep order
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={handleConfirmCancel}
                      disabled={isCancelling}
                    >
                      {isCancelling ? (
                        <SmartCartButtonLoader label="Cancelling..." tone="onDark" />
                      ) : (
                        <span>Confirm cancel</span>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-3 sm:px-5 border-t border-[--line] bg-[--surface] flex items-center justify-between gap-2 flex-wrap shrink-0">
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setIsInvoiceOpen(true)}>
                <Receipt className="w-3.5 h-3.5 text-[--brand]" />
                <span>View bill</span>
              </Button>

              {isCancellable && onCancelOrder && !confirmCancel && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmCancel(true)}
                  className="text-[--danger]"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Cancel order</span>
                </Button>
              )}
            </div>

            <Button size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </div>

      <InvoiceModal
        isOpen={isInvoiceOpen}
        onClose={() => setIsInvoiceOpen(false)}
        order={order}
        viewerRole="CUSTOMER"
      />
    </ModalPortal>
  );
};
