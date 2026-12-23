import React from 'react';
import {
  Check,
  X,
  ShieldAlert,
  KeyRound,
  CheckCircle2,
  AlertOctagon,
  CreditCard,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { Button } from '../ui';

interface ApprovalItem {
  name: string;
  quantity: number;
  unitPricePaise?: number;
  pricePaise?: number;
  subtotalPaise?: number;
  itemTotalPaise?: number;
  packageSize?: number;
  packageUnit?: string;
}

interface ApprovalCardProps {
  cartTotal: string;
  reason: string;
  cartVersion: number;
  approvalHash?: string;
  status?: string;
  merchantName?: string;
  items?: ApprovalItem[];
  paymentMethod?: string;
  onApprove: () => void;
  onReject: () => void;
  isLoading?: boolean;
}

export const ApprovalCard: React.FC<ApprovalCardProps> = ({
  cartTotal,
  reason,
  cartVersion,
  approvalHash,
  status = 'PENDING',
  merchantName = 'CartPilot Store',
  items,
  paymentMethod = 'UPI / Wallet / Card',
  onApprove,
  onReject,
  isLoading = false,
}) => {
  const isApproved = status === 'APPROVED';
  const isInvalidated = status === 'INVALIDATED';
  const isRejected = status === 'REJECTED';

  return (
    <div
      className={`w-full rounded-[--r-lg] border p-4 sm:p-5 bg-[--surface] space-y-4 ${
        isApproved
          ? 'border-[--brand]/40'
          : isInvalidated || isRejected
            ? 'border-rose-500/40'
            : 'border-amber-500/40'
      }`}
    >
      <div className="flex items-center justify-between pb-3 border-b border-[--line]">
        <div className="flex items-center gap-2">
          <div
            className={`w-8 h-8 rounded-[--r-sm] flex items-center justify-center ${
              isApproved
                ? 'bg-[--brand-soft] text-[--brand]'
                : isInvalidated || isRejected
                  ? 'bg-rose-500/10 text-[--danger]'
                  : 'bg-amber-500/10 text-[--warn]'
            }`}
          >
            {isApproved ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : isInvalidated || isRejected ? (
              <AlertOctagon className="w-4 h-4" />
            ) : (
              <ShieldAlert className="w-4 h-4" />
            )}
          </div>
          <span
            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
              isApproved
                ? 'text-[--brand] bg-[--brand-soft]'
                : isInvalidated || isRejected
                  ? 'text-[--danger] bg-rose-500/10'
                  : 'text-[--warn] bg-amber-500/10'
            }`}
          >
            {isApproved
              ? 'Approved'
              : isInvalidated
                ? 'Cart updated'
                : isRejected
                  ? 'Declined'
                  : 'Confirmation needed'}
          </span>
        </div>
        <div className="text-right">
          <span className="text-xs text-[--mut] block">Estimated total</span>
          <span className="text-sm font-bold text-[--ink] tabular-nums">{cartTotal}</span>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-[--ink] leading-snug">
          {isApproved
            ? `Order confirmed with ${merchantName}`
            : `Confirm order details before placing`}
        </h3>
        <p className="text-xs text-[--ink-2] mt-1 leading-relaxed">
          {isInvalidated
            ? 'Your cart changed after this request was created. Review and confirm again.'
            : isRejected
              ? 'You declined this purchase. Your cart items are still saved.'
              : reason}
        </p>
      </div>

      {items && items.length > 0 && (
        <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] space-y-2 text-xs">
          <div className="flex items-center justify-between font-semibold text-[--ink] pb-1.5 border-b border-[--line]">
            <span className="flex items-center gap-1.5">
              <ShoppingBag className="w-3.5 h-3.5 text-[--brand]" />
              <span>Items ({items.length})</span>
            </span>
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {items.map((it, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2">
                <span className="text-[--ink] truncate">
                  {it.name} <span className="text-[--mut] tabular-nums">× {it.quantity}</span>
                </span>
                <span className="font-medium text-[--ink] shrink-0 tabular-nums">
                  ₹
                  {(
                    (it.subtotalPaise ||
                      it.itemTotalPaise ||
                      (it.unitPricePaise || it.pricePaise || 0) * it.quantity) / 100
                  ).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] text-xs space-y-1.5">
        <div className="flex items-center justify-between text-[--mut]">
          <span className="flex items-center gap-1.5">
            <CreditCard className="w-3.5 h-3.5 text-[--brand]" /> Payment
          </span>
          <span className="font-medium text-[--ink]">{paymentMethod}</span>
        </div>
        <div className="flex items-center justify-between text-[--mut]">
          <span className="flex items-center gap-1.5">
            <Store className="w-3.5 h-3.5 text-[--brand]" /> Store
          </span>
          <span className="font-medium text-[--ink]">{merchantName}</span>
        </div>
        <div className="flex items-center justify-between text-[--mut] tabular-nums">
          <span>Cart version</span>
          <span className="font-medium text-[--ink]">v{cartVersion}</span>
        </div>
        {approvalHash && (
          <div className="flex items-center justify-between text-[--mut]">
            <span className="flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5 text-[--brand]" /> Verification ref
            </span>
            <span
              className="font-medium text-[--ink] truncate max-w-[160px] tabular-nums"
              title={approvalHash}
            >
              {approvalHash.substring(0, 12)}
            </span>
          </div>
        )}
      </div>

      {!isApproved && !isRejected && !isInvalidated && (
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={onReject} disabled={isLoading} className="flex-1">
            <X className="w-4 h-4 text-[--danger]" />
            <span>Decline</span>
          </Button>
          <Button variant="primary" onClick={onApprove} disabled={isLoading} className="flex-1">
            <Check className="w-4 h-4" />
            <span>Allow &amp; proceed</span>
          </Button>
        </div>
      )}
    </div>
  );
};
