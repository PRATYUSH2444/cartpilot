import React from 'react';
import { CreditCard, ShieldCheck, ShieldAlert, Lock, ShoppingBag, FileText } from 'lucide-react';
import { OrderLine } from '../../types';
import { Button } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface PaymentCardProps {
  orderId: string;
  orderNumber: string;
  razorpayOrderId: string;
  amountPaise: number;
  items?: OrderLine[];
  pricing?: {
    subtotalPaise: number;
    deliveryFeePaise: number;
    platformFeePaise?: number;
    taxPaise: number;
    discountPaise: number;
    totalPaise: number;
  };
  deliveryNote?: string;
  onVerifySuccess: () => void;
  onVerifyFail: () => void;
  isLoading?: boolean;
}

export const PaymentCard: React.FC<PaymentCardProps> = ({
  orderId: _orderId,
  orderNumber,
  razorpayOrderId,
  amountPaise,
  items,
  pricing,
  deliveryNote,
  onVerifySuccess,
  onVerifyFail,
  isLoading = false,
}) => {
  const rupees = formatRupeesFromPaise(amountPaise, 2);

  return (
    <div className="w-full rounded-[--r-lg] border border-[--line] bg-[--surface] p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-[--line]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-[--r-sm] bg-[--brand-soft] text-[--brand] flex items-center justify-center">
            <CreditCard className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[--ink]">Confirm payment</h3>
            <p className="text-xs text-[--mut] tabular-nums">Ref: {razorpayOrderId}</p>
          </div>
        </div>
        <div className="text-right">
          <span className="text-xs text-[--mut] block">Amount due</span>
          <div className="text-base font-bold text-[--brand] tabular-nums">{rupees}</div>
        </div>
      </div>

      <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] text-xs space-y-1">
        <div className="flex items-center gap-1.5 font-semibold text-[--brand]">
          <ShieldCheck className="w-4 h-4" />
          <span>Your confirmation required</span>
        </div>
        <p className="text-[--ink-2] leading-relaxed">
          Only you can authorize this payment. Review items and tap Pay below to complete your
          order.
        </p>
      </div>

      {items && items.length > 0 && (
        <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[--ink] pb-1.5 border-b border-[--line]">
            <span className="flex items-center gap-1.5">
              <ShoppingBag className="w-3.5 h-3.5 text-[--brand]" />
              <span>Items ({items.length})</span>
            </span>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between text-xs py-0.5 gap-2">
                <div className="flex-1 min-w-0">
                  <span className="font-medium text-[--ink] truncate block">{item.name}</span>
                  <span className="text-xs text-[--mut] tabular-nums">
                    {item.packageSize} {item.packageUnit} ·{' '}
                    {formatRupeesFromPaise(item.unitPricePaise, 2)}
                  </span>
                </div>
                <span className="font-semibold text-[--ink] shrink-0 tabular-nums">
                  ×{item.quantity} · {formatRupeesFromPaise(item.subtotalPaise, 2)}
                </span>
              </div>
            ))}
          </div>

          {pricing && (
            <div className="pt-2 border-t border-[--line] space-y-1 text-xs text-[--mut] tabular-nums">
              <div className="flex justify-between">
                <span>Items total</span>
                <span>{formatRupeesFromPaise(pricing.subtotalPaise, 2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery fee</span>
                <span>
                  {pricing.deliveryFeePaise === 0
                    ? 'Free'
                    : formatRupeesFromPaise(pricing.deliveryFeePaise, 2)}
                </span>
              </div>
              {(pricing.platformFeePaise ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span>Handling fee</span>
                  <span>{formatRupeesFromPaise(pricing.platformFeePaise ?? 0, 2)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Taxes</span>
                <span>{formatRupeesFromPaise(pricing.taxPaise, 2)}</span>
              </div>
              {(pricing.discountPaise ?? 0) > 0 && (
                <div className="flex justify-between text-[--brand]">
                  <span>Discount</span>
                  <span>-{formatRupeesFromPaise(pricing.discountPaise, 2)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 border-t border-[--line] font-bold text-[--ink]">
                <span>Total</span>
                <span className="text-[--brand]">
                  {formatRupeesFromPaise(pricing.totalPaise, 2)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {deliveryNote && (
        <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-[--ink]">
            <FileText className="w-3.5 h-3.5 text-[--brand]" />
            <span>Delivery instructions</span>
          </div>
          <p className="text-[--ink-2]">{deliveryNote}</p>
        </div>
      )}

      <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] text-xs space-y-1.5 tabular-nums">
        <div className="flex items-center justify-between text-[--mut]">
          <span>Order number</span>
          <span className="font-semibold text-[--ink]">{orderNumber}</span>
        </div>
      </div>

      <div className="space-y-2">
        <Button fullWidth onClick={onVerifySuccess} disabled={isLoading} className="w-full">
          <Lock className="w-4 h-4" />
          <span>Pay {rupees}</span>
        </Button>

        <Button
          fullWidth
          variant="ghost"
          size="sm"
          onClick={onVerifyFail}
          disabled={isLoading}
          className="w-full text-[--danger]"
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Cancel / Test failed verification</span>
        </Button>
      </div>
    </div>
  );
};
