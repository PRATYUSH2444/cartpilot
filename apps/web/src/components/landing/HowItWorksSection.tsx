import React, { useState } from 'react';
import { Check, Clock, MessageSquare, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { DELIVERY_SLOTS } from '../../config/deliverySlots';

interface StepSpec {
  id: number;
  title: string;
  summary: string;
}

const STEPS: StepSpec[] = [
  {
    id: 1,
    title: 'Say what you are cooking',
    summary:
      'Type any dish or grocery list in English or Hinglish—for example "Dal makhani for 4"—and pick your household servings.',
  },
  {
    id: 2,
    title: 'Review packs and skip pantry staples',
    summary:
      'See matched pack sizes, live hub stock, "Check your kitchen" checkboxes for staples you already own, and anything to pick up locally.',
  },
  {
    id: 3,
    title: 'Pick tomorrow’s slot and confirm',
    summary:
      'Choose Morning or Evening delivery, apply a coupon if eligible, and pay with UPI, card, Wallet, or Cash on Delivery. Nothing orders without your tap.',
  },
];

export const HowItWorksSection: React.FC = () => {
  const [activeStep, setActiveStep] = useState<number>(1);
  const morningSlot = DELIVERY_SLOTS[0]?.timeRange ?? '6:00 AM – 10:00 AM';
  const eveningSlot = DELIVERY_SLOTS[1]?.timeRange ?? '5:00 PM – 9:00 PM';

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="py-12 sm:py-16 border-t border-lp-line"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left Column — Sequential Steps */}
        <div className="lg:col-span-5 space-y-5">
          <div className="space-y-2">
            <h2
              id="how-it-works-heading"
              className="font-lp-heading font-bold tracking-[-0.02em] text-2xl sm:text-3xl text-lp-text"
            >
              From dish to doorstep in three steps
            </h2>
            <p className="text-sm sm:text-base text-lp-muted leading-relaxed">
              No searching item by item down twenty aisles unless you want to.
            </p>
          </div>

          <ol className="space-y-2.5" aria-label="Ordering workflow steps">
            {STEPS.map((step) => {
              const selected = activeStep === step.id;
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    onClick={() => setActiveStep(step.id)}
                    aria-pressed={selected}
                    className={`w-full text-left p-4 rounded-2xl border transition-colors flex items-start gap-3.5 min-h-[60px] ${
                      selected
                        ? 'border-lp-primary bg-lp-surface shadow-lp-card'
                        : 'border-lp-line bg-lp-bg hover:bg-lp-surface'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 tabular-nums mt-0.5 ${
                        selected
                          ? 'bg-lp-primary text-lp-on-primary'
                          : 'bg-lp-surface-alt text-lp-text'
                      }`}
                    >
                      {step.id}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <p className="font-lp-heading font-semibold text-base text-lp-text">
                        {step.title}
                      </p>
                      <p className="text-xs sm:text-sm text-lp-muted leading-relaxed">
                        {step.summary}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Right Column — Calm UI Preview of Selected App Step */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-lp-line bg-lp-surface shadow-lp-card p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-lp-line pb-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-lp-primary">
                {activeStep === 1 && <MessageSquare className="w-4 h-4" aria-hidden="true" />}
                {activeStep === 2 && <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}
                {activeStep === 3 && <ShieldCheck className="w-4 h-4" aria-hidden="true" />}
                <span>Step {activeStep} in CartPilot</span>
              </div>
              <span className="text-xs text-lp-muted">Shopper app preview</span>
            </div>

            {activeStep === 1 && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-lp-surface-alt border border-lp-line text-sm text-lp-text max-w-sm ml-auto">
                  “Dal makhani aur jeera rice for 4 people”
                </div>
                <div className="p-4 rounded-xl bg-lp-bg border border-lp-line space-y-2">
                  <p className="text-xs font-semibold text-lp-primary">CartPilot Planner</p>
                  <p className="text-sm text-lp-text">
                    Resolving whole black urad dal, rajma, salted butter, basmati rice, and checking
                    your selected hub inventory for 4 servings…
                  </p>
                </div>
              </div>
            )}

            {activeStep === 2 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 py-2 border-b border-lp-line text-sm">
                  <div>
                    <p className="font-medium text-lp-text">Whole Black Urad Dal (500 g)</p>
                    <p className="text-xs text-lp-muted tabular-nums">Need 200 g · 500 g × 1</p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-lp-success-soft text-lp-success text-xs font-medium">
                    <Check className="w-3 h-3" aria-hidden="true" />
                    <span>In stock</span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2 border-b border-lp-line text-sm">
                  <div>
                    <p className="font-medium text-lp-text">Basmati Rice · Swap pack option</p>
                    <p className="text-xs text-lp-muted tabular-nums">1 kg × 1 or swap to 5 kg</p>
                  </div>
                  <span className="text-xs font-semibold text-lp-primary">Change pack</span>
                </div>
                <div className="flex items-center justify-between gap-3 py-1 text-sm">
                  <p className="text-lp-muted">Turmeric &amp; cumin (Check your kitchen)</p>
                  <span className="text-xs text-lp-muted">Unticked · already home</span>
                </div>
              </div>
            )}

            {activeStep === 3 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl border border-lp-primary bg-lp-bg space-y-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-lp-primary">
                      <span>Tomorrow morning</span>
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-medium text-lp-text tabular-nums">{morningSlot}</p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-lp-line bg-lp-bg space-y-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-lp-muted">
                      <span>Tomorrow evening</span>
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-medium text-lp-text tabular-nums">{eveningSlot}</p>
                  </div>
                </div>
                <p className="text-xs text-lp-muted border-t border-lp-line pt-3">
                  Checkout shows live item totals, handling &amp; delivery fees, and lets you
                  confirm with Razorpay UPI/Card, Wallet, or Cash on Delivery.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default HowItWorksSection;
