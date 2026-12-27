import React, { useState } from 'react';
import { X, Package, RotateCcw, FileText, Receipt, Truck, Ban, Star } from 'lucide-react';
import { OrderData } from '../../types';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { InvoiceModal } from './InvoiceModal';
import { Button, EmptyState } from '../ui';
import { SmartCartButtonLoader } from '../loading';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface OrdersSheetProps {
  isOpen: boolean;
  onClose: () => void;
  orders: OrderData[];
  onReorder: (order: OrderData) => void;
  onTrackOrder?: (order: OrderData) => void;
  onCancelOrder?: (orderId: string, reason?: string) => Promise<void> | void;
  onRateOrder?: (orderId: string, rating: number, comment?: string) => Promise<void> | void;
  isSlideOver?: boolean;
}

const CANCELLABLE_STATUSES = new Set([
  'PENDING_PAYMENT',
  'PAID',
  'CONFIRMED',
  'ACCEPTED',
  'PREPARING',
  'PACKING',
]);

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

function getStatusPillClass(status: string): string {
  if (status === 'DELIVERED') {
    return 'bg-[var(--success-soft)] text-[var(--success)]';
  }
  if (
    status === 'CANCELLED' ||
    status === 'REJECTED' ||
    status === 'FAILED' ||
    status === 'REFUNDED'
  ) {
    return 'bg-[var(--error-soft)] text-[var(--error)]';
  }
  if (status === 'PENDING_PAYMENT') {
    return 'bg-[var(--warn-soft)] text-[var(--warn)]';
  }
  return 'bg-[var(--info-soft)] text-[var(--info)]';
}

export const OrdersSheet: React.FC<OrdersSheetProps> = ({
  isOpen,
  onClose,
  orders,
  onReorder,
  onTrackOrder,
  onCancelOrder,
  onRateOrder,
  isSlideOver = false,
}) => {
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<OrderData | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('Changed my mind');
  const [ratingOrderId, setRatingOrderId] = useState<string | null>(null);
  const [draftRating, setDraftRating] = useState<number>(5);
  const [draftComment, setDraftComment] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);

  useScrollLock(isOpen, {
    onEscape: () => {
      if (selectedInvoiceOrder) {
        setSelectedInvoiceOrder(null);
      } else {
        onClose();
      }
    },
  });

  if (!isOpen) return null;

  const handleConfirmCancel = async (orderId: string) => {
    if (!onCancelOrder || cancellingId) return;
    setCancellingId(orderId);
    try {
      await onCancelOrder(orderId, cancelReason);
      setConfirmCancelId(null);
    } finally {
      setCancellingId(null);
    }
  };

  const handleReviewSubmit = async (orderId: string) => {
    if (!onRateOrder || submittingReview) return;
    setSubmittingReview(true);
    try {
      await onRateOrder(orderId, draftRating, draftComment.trim() || undefined);
      setRatingOrderId(null);
      setDraftComment('');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className={`fixed inset-0 z-[100] bg-black/65 flex ${
          isSlideOver ? 'justify-end' : 'items-end sm:items-center justify-center p-0 sm:p-4'
        }`}
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="orders-sheet-title"
      >
        <div
          data-testid="orders-sheet"
          className={`w-full ${
            isSlideOver
              ? 'max-w-xl h-full'
              : 'max-w-2xl max-h-[88dvh] rounded-t-[--r-xl] sm:rounded-[--r-xl]'
          } bg-[--surface] border border-[--line] text-[--ink] shadow-[--shadow-lg] flex flex-col overflow-hidden`}
          onClick={(e) => e.stopPropagation()}
        >
          {!isSlideOver && (
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-9 h-1 rounded-full bg-[--line]" />
            </div>
          )}

          {/* Header */}
          <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[--line] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center shrink-0">
                <Package className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 id="orders-sheet-title" className="text-base font-semibold text-[--ink]">
                  Your orders
                </h2>
                <p className="text-xs text-[--mut] tabular-nums">
                  {orders.length} {orders.length === 1 ? 'order' : 'orders'} placed
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-full text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] transition-colors flex items-center justify-center cursor-pointer"
              aria-label="Close orders sheet"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Orders list */}
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
            {orders.length === 0 ? (
              <EmptyState
                icon={<Package className="w-6 h-6" />}
                title="No orders yet"
                description="Your placed orders, delivery updates, and bills will appear here."
              />
            ) : (
              orders.map((order) => {
                const totalRupees = formatRupeesFromPaise(
                  order.pricingSnapshot?.totalPaise || 0,
                  2
                );
                const invoiceNum =
                  (order as any).invoiceNumber ||
                  `INV-${String(order.orderNumber || '').replace(/^CP-/, '')}`;
                const isCancellable = CANCELLABLE_STATUSES.has(order.status);
                const isDelivered = order.status === 'DELIVERED';
                const isRefunded =
                  order.refundStatus === 'PROCESSED' && (order.refundedAmountPaise || 0) > 0;

                return (
                  <div
                    key={order._id}
                    className="p-4 rounded-[--r-lg] border border-[--line] bg-[--bg] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-[--ink] tabular-nums">
                            {order.orderNumber}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${getStatusPillClass(
                              order.status
                            )}`}
                          >
                            {getHumanStatus(order.status)}
                          </span>
                          {isRefunded && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--success-soft)] text-[var(--success)] tabular-nums">
                              Refunded {formatRupeesFromPaise(order.refundedAmountPaise || 0)}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-[--mut] mt-0.5 block tabular-nums">
                          {order.placedAt || (order as any).createdAt
                            ? new Date(order.placedAt || (order as any).createdAt).toLocaleString(
                                'en-IN',
                                {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                }
                              )
                            : 'Recent'}
                        </span>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-bold text-sm text-[--ink] tabular-nums block">
                          {totalRupees}
                        </span>
                        <span className="text-xs text-[--mut] tabular-nums">
                          {order.items?.length || 0} {order.items?.length === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                    </div>

                    {/* Items summary */}
                    <div className="p-3 rounded-[--r-md] bg-[--surface] border border-[--line] space-y-1.5">
                      {order.items?.map((it, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-[--ink] truncate">
                            {it.name}{' '}
                            <span className="text-[--mut] tabular-nums">
                              ({it.packageSize} {it.packageUnit}) × {it.quantity}
                            </span>
                          </span>
                          <span className="font-medium text-[--ink] tabular-nums shrink-0">
                            {formatRupeesFromPaise(it.subtotalPaise || 0, 2)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {order.deliveryNote && (
                      <div className="p-2.5 rounded-[--r-sm] bg-[--surface-2] border border-[--line] text-xs text-[--ink-2] flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-[--mut] shrink-0" />
                        <span className="truncate">{order.deliveryNote}</span>
                      </div>
                    )}

                    {/* Cancel confirmation */}
                    {confirmCancelId === order._id && isCancellable && onCancelOrder && (
                      <div className="p-3 rounded-[--r-md] border border-rose-500/30 bg-rose-500/5 space-y-2.5 text-xs">
                        <p className="font-semibold text-[--danger]">
                          Cancel this order? Prepaid amounts are refunded immediately.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <select
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            className="flex-1 min-h-[40px] px-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-xs text-[--ink]"
                          >
                            <option value="Changed my mind">Changed my mind</option>
                            <option value="Ordered by mistake">Ordered by mistake</option>
                            <option value="Update delivery slot or address">
                              Update delivery slot or address
                            </option>
                          </select>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setConfirmCancelId(null)}
                            >
                              Keep
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => handleConfirmCancel(order._id)}
                              disabled={cancellingId === order._id}
                            >
                              {cancellingId === order._id ? (
                                <SmartCartButtonLoader label="Cancelling..." tone="onDark" />
                              ) : (
                                <span>Confirm cancel</span>
                              )}
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Rating panel */}
                    {ratingOrderId === order._id && isDelivered && onRateOrder && (
                      <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--surface] space-y-2.5 text-xs">
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setDraftRating(star)}
                              aria-label={`Rate ${star} stars`}
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer"
                            >
                              <Star
                                className={`w-5 h-5 ${
                                  star <= draftRating
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-[--line]'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={draftComment}
                            onChange={(e) => setDraftComment(e.target.value)}
                            placeholder="Share feedback on quality or delivery"
                            className="flex-1 min-h-[40px] px-3 rounded-[--r-sm] border border-[--line] bg-[--bg] text-xs text-[--ink]"
                          />
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => handleReviewSubmit(order._id)}
                            disabled={submittingReview}
                          >
                            {submittingReview ? 'Saving' : 'Save'}
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      {onTrackOrder && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            onClose();
                            onTrackOrder(order);
                          }}
                        >
                          <Truck className="w-3.5 h-3.5 text-[var(--info)]" />
                          <span>Track</span>
                        </Button>
                      )}

                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => onReorder(order)}
                        className="flex-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Buy again</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="secondary"
                        data-testid={`view-bill-${order._id}`}
                        onClick={() => setSelectedInvoiceOrder(order)}
                        title={`View Bill (${invoiceNum})`}
                      >
                        <Receipt className="w-3.5 h-3.5 text-[var(--ink-2)]" />
                        <span>View bill</span>
                      </Button>

                      {isCancellable && onCancelOrder && confirmCancelId !== order._id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmCancelId(order._id)}
                          className="text-[--danger]"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </Button>
                      )}

                      {isDelivered &&
                        !order.review &&
                        onRateOrder &&
                        ratingOrderId !== order._id && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setRatingOrderId(order._id);
                              setDraftRating(5);
                              setDraftComment('');
                            }}
                          >
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                            <span>Rate</span>
                          </Button>
                        )}

                      {order.review && (
                        <span className="text-xs font-semibold text-[--ink] px-2 tabular-nums">
                          ★ {order.review.rating}/5
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <InvoiceModal
        isOpen={Boolean(selectedInvoiceOrder)}
        onClose={() => setSelectedInvoiceOrder(null)}
        order={selectedInvoiceOrder}
        viewerRole="CUSTOMER"
      />
    </ModalPortal>
  );
};
