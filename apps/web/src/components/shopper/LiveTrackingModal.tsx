import React, { useState } from 'react';
import {
  X,
  Truck,
  CheckCircle2,
  Package,
  MapPin,
  Clock,
  ShieldCheck,
  Navigation,
  RefreshCw,
  Receipt,
  Ban,
  Star,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { OrderData } from '../../types';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { InvoiceModal } from './InvoiceModal';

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
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={onClose}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 p-6 text-center space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <Package className="w-10 h-10 text-stone-300 mx-auto" />
            <h3 className="text-base font-bold text-stone-900 dark:text-white">
              No Order Selected
            </h3>
            <p className="text-xs text-stone-500">
              Select an order from Your Orders to inspect live fulfillment.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
            >
              Close
            </button>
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
    street: 'Saved Delivery Address',
    city: 'Serviceable Zone',
    state: '',
    postalCode: '',
  };
  const itemsCount = (order.items || []).reduce((acc, i) => acc + (i.quantity || 1), 0);
  const totalRupees = ((order.pricingSnapshot?.totalPaise || 0) / 100).toFixed(2);
  const slotLabel =
    order.deliverySlot === 'EVENING'
      ? 'Evening Delivery Window (6:00 PM – 9:00 PM)'
      : 'Morning Delivery Window (6:00 AM – 10:00 AM)';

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
      title: 'Order Confirmed & Verified',
      desc: `Order #${order.orderNumber} (${itemsCount} ${itemsCount === 1 ? 'item' : 'items'}) locked with server-verified pricing.`,
      timestamp: formatTime(order.placedAt || order.createdAt) || 'Recorded',
    },
    {
      title: 'Store Accepted & Freshness Inspection',
      desc: '100% pure vegetarian freshness & package weight check at partner dispatch store.',
      timestamp: stageIdx >= 1 ? 'Completed / Active' : 'Queued',
    },
    {
      title: 'Sealed & Packed for Dispatch',
      desc: 'Produce sealed in insulated crates ready for scheduled runner pickup.',
      timestamp: formatTime(order.packedAt) || (stageIdx >= 2 ? 'Packed' : 'Pending'),
    },
    {
      title: 'Out for Delivery',
      desc: `En route to ${shipping.street}, ${shipping.city}${shipping.postalCode ? ` - ${shipping.postalCode}` : ''}.`,
      timestamp: formatTime(order.dispatchedAt) || (stageIdx >= 3 ? 'In Transit' : slotLabel),
    },
    {
      title: 'Delivered',
      desc: 'Handed over safely at your doorstep.',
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
        className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Live Delivery Tracking"
      >
        <div
          className="w-full max-w-2xl max-h-[90dvh] rounded-3xl bg-white dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-stone-900 dark:text-zinc-100 shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-stone-200 dark:border-zinc-800 bg-stone-50/80 dark:bg-zinc-900/70 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-2xs border ${
                  isCancelled
                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                    : isDelivered
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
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
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-white leading-none">
                    {isCancelled
                      ? 'Order Cancelled'
                      : isDelivered
                        ? 'Order Delivered'
                        : 'Live Fulfillment Tracking'}
                  </h2>
                  <span
                    className={`text-[10px] uppercase font-mono font-bold px-2 py-0.5 rounded-full border ${
                      isCancelled
                        ? 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                    }`}
                  >
                    {orderStatus}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-stone-500 dark:text-zinc-400 mt-1">
                  {order.tokenNumber ? `${order.tokenNumber} • ` : ''}#{order.orderNumber} &bull; ₹
                  {totalRupees}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {onRefresh && (
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  className="p-2 rounded-full text-stone-500 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  aria-label="Refresh status"
                  title="Refresh live status"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-emerald-600' : ''}`}
                  />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {/* Cancelled + Refund Banner */}
            {isCancelled ? (
              <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                    Fulfillment Stopped ({orderStatus})
                  </span>
                  {order.cancelledAt && (
                    <span className="text-[11px] font-mono text-rose-600 dark:text-rose-400">
                      {formatTime(order.cancelledAt)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-700 dark:text-zinc-300">
                  Reason:{' '}
                  <strong>{order.cancellationReason || 'Order cancelled prior to dispatch'}</strong>
                </p>
                {order.refundStatus === 'PROCESSED' && (order.refundedAmountPaise || 0) > 0 && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
                    <span className="font-semibold">Refund Initiated / Credited</span>
                    <span className="font-mono font-black">
                      ₹{((order.refundedAmountPaise || 0) / 100).toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              /* Live Route Progress Banner */
              <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/5 via-stone-50 to-stone-100/70 dark:from-emerald-950/30 dark:via-zinc-900 dark:to-zinc-900 p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-bold text-stone-900 dark:text-white">
                    <Navigation className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{slotLabel}</span>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2.5 py-0.5 rounded-full">
                    {progressPercent}% Complete
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                {/* Hub -> Doorstep Destination */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="p-3 rounded-xl bg-white/80 dark:bg-zinc-950/60 border border-stone-200/80 dark:border-zinc-800 flex items-start gap-2.5">
                    <Package className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] font-mono uppercase text-stone-400 block">
                        Dispatch Hub
                      </span>
                      <span className="font-semibold text-stone-900 dark:text-white">
                        {shipping.city
                          ? `${shipping.city} Dark-Store Hub`
                          : 'CartPilot Verified Hub'}
                      </span>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/80 dark:bg-zinc-950/60 border border-stone-200/80 dark:border-zinc-800 flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono uppercase text-stone-400 block">
                        Doorstep Destination
                      </span>
                      <span className="font-semibold text-stone-900 dark:text-white truncate block">
                        {shipping.street}
                      </span>
                      <span className="text-[11px] text-stone-500">
                        {shipping.city}
                        {shipping.state ? `, ${shipping.state}` : ''}
                        {shipping.postalCode ? ` - ${shipping.postalCode}` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Dynamic Step-by-Step Fulfillment Timeline */}
            {!isCancelled && (
              <div className="p-4 sm:p-5 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-stone-800 dark:text-zinc-200 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Fulfillment Milestones</span>
                  </span>
                  <span className="text-[10px] font-mono text-stone-400 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    Real-time DB state
                  </span>
                </div>

                <div className="space-y-4">
                  {timelineSteps.map((step, idx) => {
                    const isCompleted = idx < stageIdx || (idx === 4 && isDelivered);
                    const isActive = idx === stageIdx && !isDelivered;

                    return (
                      <div key={step.title} className="flex gap-3.5 relative">
                        <div className="flex flex-col items-center">
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center border shrink-0 ${
                              isCompleted
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : isActive
                                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-600 dark:text-emerald-400 ring-4 ring-emerald-500/15'
                                  : 'bg-stone-100 dark:bg-zinc-800 border-stone-300 dark:border-zinc-700 text-stone-400'
                            }`}
                          >
                            {isCompleted ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : isActive ? (
                              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                            ) : (
                              <span className="text-[10px] font-mono font-bold">{idx + 1}</span>
                            )}
                          </div>
                          {idx < timelineSteps.length - 1 && (
                            <div
                              className={`w-0.5 flex-1 my-1 min-h-[18px] ${
                                isCompleted ? 'bg-emerald-500/60' : 'bg-stone-200 dark:bg-zinc-800'
                              }`}
                            />
                          )}
                        </div>

                        <div className="flex-1 pb-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span
                              className={`text-xs font-bold ${
                                isCompleted || isActive
                                  ? 'text-stone-900 dark:text-white'
                                  : 'text-stone-400 dark:text-zinc-500'
                              }`}
                            >
                              {step.title}
                            </span>
                            <span
                              className={`text-[10px] font-mono ${
                                isActive
                                  ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                                  : 'text-stone-400'
                              }`}
                            >
                              {step.timestamp}
                            </span>
                          </div>
                          <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-0.5 leading-snug">
                            {step.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Post-Delivery Order Rating Card */}
            {isDelivered && onSubmitReview && (
              <div className="p-4 sm:p-5 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                    <span>{order.review ? 'Your Order Rating' : 'Rate Freshness & Delivery'}</span>
                  </h4>
                  {order.review && (
                    <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300 font-bold">
                      {order.review.rating}/5 Rated
                    </span>
                  )}
                </div>
                {order.review ? (
                  <p className="text-xs text-stone-700 dark:text-zinc-300">
                    {'★'.repeat(order.review.rating)}
                    {'☆'.repeat(5 - order.review.rating)}
                    {order.review.comment ? ` — "${order.review.comment}"` : ''}
                  </p>
                ) : (
                  <form onSubmit={handleReviewSubmit} className="space-y-2.5">
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          className="p-1 cursor-pointer transition-transform hover:scale-110"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              star <= rating
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-stone-300 dark:text-zinc-700'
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
                        placeholder="Quick note on produce quality or delivery (optional)"
                        className="flex-1 px-3 py-2 rounded-xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={isSubmittingReview}
                        className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {isSubmittingReview ? 'Saving...' : 'Submit'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Cancel Confirmation Box */}
            {confirmCancel && isCancellable && onCancelOrder && (
              <div className="p-4 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 space-y-3">
                <p className="text-xs font-bold text-rose-800 dark:text-rose-200">
                  Cancel Order #{order.orderNumber}? Prepaid wallet/Razorpay amounts are refunded
                  automatically.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-zinc-900 text-xs"
                  >
                    <option value="Changed my mind">Changed my mind</option>
                    <option value="Ordered by mistake">Ordered by mistake</option>
                    <option value="Need to change delivery address or slot">
                      Need to change delivery address or slot
                    </option>
                    <option value="Found items elsewhere">Found items elsewhere</option>
                  </select>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="px-3 py-2 rounded-xl border border-stone-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer"
                    >
                      Keep Order
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmCancel}
                      disabled={isCancelling}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                    >
                      {isCancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Confirm Cancel</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Action Bar */}
          <div className="p-4 sm:p-5 border-t border-stone-200 dark:border-zinc-800 bg-stone-50/80 dark:bg-zinc-900/70 flex items-center justify-between gap-2.5 flex-wrap flex-shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsInvoiceOpen(true)}
                className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-stone-100 dark:hover:bg-zinc-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-600" />
                <span>View Tax Invoice</span>
              </button>

              {isCancellable && onCancelOrder && !confirmCancel && (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Cancel Order</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-stone-950 font-bold text-xs cursor-pointer"
            >
              Done
            </button>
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
