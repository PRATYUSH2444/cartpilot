import React from 'react';
import { Banknote, FileText, KeyRound, MapPinned, Smartphone, Wallet } from 'lucide-react';

const PAYMENT_OPTIONS = [
  {
    title: 'UPI, cards & NetBanking via Razorpay',
    detail: 'Pay cleanly with GPay, PhonePe, UPI apps, cards, or NetBanking at checkout.',
    Icon: Smartphone,
  },
  {
    title: 'CartPilot Wallet',
    detail: 'Use pre-added wallet balance or refunds returned straight to your CartPilot ledger.',
    Icon: Wallet,
  },
  {
    title: 'Cash on Delivery',
    detail: 'Pay at the doorstep after verifying your order handover.',
    Icon: Banknote,
  },
];

const CONTROL_ITEMS = [
  {
    title: 'Live order tracking',
    detail: 'Follow packing, dispatch, and hub runner status directly in the app.',
    Icon: MapPinned,
  },
  {
    title: '4-digit delivery OTP',
    detail: 'Orders hand over at the doorstep only with your delivery verification code.',
    Icon: KeyRound,
  },
  {
    title: 'GST invoice',
    detail: 'Downloadable itemized GST invoice attached to every completed order.',
    Icon: FileText,
  },
];

export const PayAndControlSection: React.FC = () => {
  return (
    <section
      id="payment"
      aria-labelledby="pay-control-heading"
      className="py-12 sm:py-16 border-t border-lp-line"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <div className="lg:col-span-5 space-y-3">
          <h2
            id="pay-control-heading"
            className="font-lp-heading font-bold tracking-[-0.02em] text-2xl sm:text-3xl text-lp-text"
          >
            Pay your way, stay in control.
          </h2>
          <p className="text-sm sm:text-base text-lp-muted leading-relaxed">
            Nothing is ordered until you say so. Review your exact items, slot, and bill total
            before picking any payment method.
          </p>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-lp-line bg-lp-surface shadow-lp-card divide-y divide-lp-line">
          <div className="p-5 sm:p-6 space-y-3.5">
            <p className="text-xs font-semibold text-lp-primary">Accepted at checkout</p>
            <ul className="space-y-3">
              {PAYMENT_OPTIONS.map(({ title, detail, Icon }) => (
                <li key={title} className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-lg bg-lp-surface-alt text-lp-primary flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-lp-text">{title}</p>
                    <p className="text-xs sm:text-sm text-lp-muted">{detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-5 sm:p-6 bg-lp-bg/50 space-y-3.5">
            <p className="text-xs font-semibold text-lp-muted">After you confirm</p>
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {CONTROL_ITEMS.map(({ title, detail, Icon }) => (
                <li key={title} className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-lp-text">
                    <Icon className="w-4 h-4 text-lp-primary shrink-0" aria-hidden="true" />
                    <span>{title}</span>
                  </div>
                  <p className="text-xs text-lp-muted leading-relaxed">{detail}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
};

export default PayAndControlSection;
