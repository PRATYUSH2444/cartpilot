import React, { useState, useEffect } from 'react';
import {
  X,
  Shield,
  Zap,
  Users,
  Check,
  ShieldCheck,
  AlertCircle,
  Lock,
  Plus,
  Minus,
} from 'lucide-react';
import { MandateData, CartData } from '../../types';
import { useScrollLock } from '../../hooks/useScrollLock';
import { ModalPortal } from '../common/ModalPortal';
import { Button } from '../ui';
import { SmartCartButtonLoader } from '../loading';
import { formatRupeesAmount, formatRupeesFromPaise } from '../../utils/shopperDisplay';
import { toFriendlyError } from '../../utils/friendlyError';

interface RulesSheetProps {
  isOpen: boolean;
  onClose: () => void;
  mandate: MandateData | null;
  cart: CartData | null;
  onSelectPreset: (presetKey: string) => Promise<void>;
  onUpdateCustomLimits: (
    autoApprovePaise: number,
    perOrderPaise: number,
    dailyPaise: number
  ) => Promise<void>;
  isSlideOver?: boolean;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

const PRESETS = [
  {
    key: 'careful',
    name: 'Careful',
    icon: Shield,
    tagline: '₹300 / ₹1,000 / ₹1,500',
    desc: 'Asks before placing almost every basket.',
    autoApproveUpToPaise: 30000,
    perOrderCapPaise: 100000,
    dailyCapPaise: 150000,
  },
  {
    key: 'everyday',
    name: 'Everyday',
    icon: Zap,
    tagline: '₹800 / ₹2,000 / ₹3,000',
    desc: 'Handles daily milk, fruit, and essentials smoothly.',
    autoApproveUpToPaise: 80000,
    perOrderCapPaise: 200000,
    dailyCapPaise: 300000,
  },
  {
    key: 'family',
    name: 'Family',
    icon: Users,
    tagline: '₹1,500 / ₹4,000 / ₹5,000',
    desc: 'Higher headroom for weekly family orders.',
    autoApproveUpToPaise: 150000,
    perOrderCapPaise: 400000,
    dailyCapPaise: 500000,
  },
];

export const RulesSheet: React.FC<RulesSheetProps> = ({
  isOpen,
  onClose,
  mandate,
  cart,
  onSelectPreset,
  onUpdateCustomLimits,
}) => {
  useScrollLock(isOpen, { onEscape: onClose });

  const currentAuto = mandate?.autoApproveUpToPaise || 30000;
  const currentOrder = mandate?.perOrderCapPaise || mandate?.maxOrderAmountPaise || 100000;
  const currentDaily = mandate?.dailyCapPaise || mandate?.dailyBudgetPaise || 150000;

  const [autoApproveRupees, setAutoApproveRupees] = useState<number>(Math.round(currentAuto / 100));
  const [perOrderRupees, setPerOrderRupees] = useState<number>(Math.round(currentOrder / 100));
  const [dailyRupees, setDailyRupees] = useState<number>(Math.round(currentDaily / 100));
  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setAutoApproveRupees(Math.round((mandate?.autoApproveUpToPaise || 30000) / 100));
    setPerOrderRupees(
      Math.round((mandate?.perOrderCapPaise || mandate?.maxOrderAmountPaise || 100000) / 100)
    );
    setDailyRupees(
      Math.round((mandate?.dailyCapPaise || mandate?.dailyBudgetPaise || 150000) / 100)
    );
  }, [mandate]);

  if (!isOpen) return null;

  const handlePresetClick = async (presetKey: string) => {
    const selected = PRESETS.find((p) => p.key === presetKey);
    if (selected) {
      setAutoApproveRupees(Math.round(selected.autoApproveUpToPaise / 100));
      setPerOrderRupees(Math.round(selected.perOrderCapPaise / 100));
      setDailyRupees(Math.round(selected.dailyCapPaise / 100));
    }
    try {
      setIsSaving(true);
      await onSelectPreset(presetKey);
      setSuccessMsg(true);
      setTimeout(() => setSuccessMsg(false), 2200);
    } catch (err: any) {
      setErrorMessage(
        toFriendlyError(err, "Couldn't apply this preset right now. Please try again.")
      );
      setTimeout(() => setErrorMessage(null), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveCustom = async () => {
    if (autoApproveRupees > perOrderRupees) {
      setErrorMessage('Auto-approve limit cannot exceed per-order cap.');
      setTimeout(() => setErrorMessage(null), 3500);
      return;
    }
    if (perOrderRupees > dailyRupees) {
      setErrorMessage('Per-order cap cannot exceed daily budget.');
      setTimeout(() => setErrorMessage(null), 3500);
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    try {
      await onUpdateCustomLimits(
        Math.round(autoApproveRupees * 100),
        Math.round(perOrderRupees * 100),
        Math.round(dailyRupees * 100)
      );
      setSuccessMsg(true);
      setTimeout(() => setSuccessMsg(false), 2500);
    } catch (err: any) {
      setErrorMessage(
        toFriendlyError(err, "Couldn't update your limits right now. Please try again.")
      );
      setTimeout(() => setErrorMessage(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const currentTotalPaise = cart
    ? (cart.pricing?.totalPaise ??
      cart.items.reduce((s, i) => s + (i.pricePaise || 0) * i.quantity, 0))
    : 0;
  const isAutoApprovable = currentTotalPaise <= autoApproveRupees * 100;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="spending-rules-title"
      >
        <div
          data-testid="rules-sheet"
          className="relative w-full max-w-xl bg-[--surface] text-[--ink] rounded-t-[--r-xl] sm:rounded-[--r-xl] shadow-[--shadow-lg] border border-[--line] overflow-hidden flex flex-col max-h-[90dvh]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
            <span className="w-9 h-1 rounded-full bg-[--line]" />
          </div>

          {/* Header */}
          <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[--line] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 id="spending-rules-title" className="text-base font-semibold text-[--ink]">
                  Spending limits
                </h2>
                <p className="text-xs text-[--mut]">
                  Control how much your AI assistant can spend automatically
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-full text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] flex items-center justify-center cursor-pointer"
              aria-label="Close rules sheet"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
            {cart && (cart.itemCount || cart.items?.length || 0) > 0 && (
              <div className="p-3.5 rounded-[--r-md] bg-[--bg] border border-[--line] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-[--r-sm] flex items-center justify-center ${
                      isAutoApprovable
                        ? 'bg-[var(--success-soft)] text-[var(--success)]'
                        : 'bg-[var(--warn-soft)] text-[var(--warn)]'
                    }`}
                  >
                    {isAutoApprovable ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Lock className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <span className="text-xs text-[--mut] block">Current cart total</span>
                    <span className="font-bold text-sm text-[--ink] tabular-nums">
                      {formatRupeesFromPaise(currentTotalPaise, 2)}
                    </span>
                  </div>
                </div>
                <span
                  className={`text-xs px-2.5 py-1 rounded-full font-semibold ${
                    isAutoApprovable
                      ? 'bg-[--brand-soft] text-[--brand]'
                      : 'bg-amber-500/10 text-[--warn]'
                  }`}
                >
                  {isAutoApprovable ? 'Within limit' : 'Needs approval'}
                </span>
              </div>
            )}

            {/* 1. Presets */}
            <div className="space-y-2.5">
              <label className="text-xs font-semibold text-[--ink-2] block">Quick presets</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {PRESETS.map((p) => {
                  const Icon = p.icon;
                  const isSelected =
                    currentAuto === p.autoApproveUpToPaise &&
                    currentOrder === p.perOrderCapPaise &&
                    currentDaily === p.dailyCapPaise;

                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => handlePresetClick(p.key)}
                      className={`p-3.5 rounded-[--r-md] border text-left transition-colors cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? 'border-[--brand] bg-[--brand-soft]'
                          : 'border-[--line] bg-[--bg] hover:border-[--mut]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <Icon className="w-4 h-4 text-[--brand]" />
                            <span className="font-semibold text-sm text-[--ink]">{p.name}</span>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-[--brand]" />}
                        </div>
                        <span className="text-xs text-[--brand] font-semibold block mb-1 tabular-nums">
                          {p.tagline}
                        </span>
                      </div>
                      <span className="text-xs text-[--mut] leading-snug">{p.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Custom Caps */}
            <div className="space-y-3">
              <label className="text-xs font-semibold text-[--ink-2] block">Custom limits</label>

              {/* Auto-Approve */}
              <LimitCard
                title="Auto-approve up to"
                description="Orders up to this amount go through without extra confirmation."
                value={autoApproveRupees}
                onChange={setAutoApproveRupees}
                step={50}
                min={100}
                presets={[300, 500, 800, 1000, 1500]}
                inputAriaLabel="Auto-approve threshold in rupees"
                decAriaLabel="Decrease auto-approve limit"
                incAriaLabel="Increase auto-approve limit"
              />

              {/* Per-Order */}
              <LimitCard
                title="Max per order"
                description="Maximum total allowed in a single order."
                value={perOrderRupees}
                onChange={setPerOrderRupees}
                step={100}
                min={500}
                presets={[1000, 2000, 3000, 4000, 6000]}
                inputAriaLabel="Per-order limit in rupees"
                decAriaLabel="Decrease per-order limit"
                incAriaLabel="Increase per-order limit"
              />

              {/* Daily */}
              <LimitCard
                title="Daily spending limit"
                description="Maximum total spent within 24 hours."
                value={dailyRupees}
                onChange={setDailyRupees}
                step={250}
                min={1000}
                presets={[1500, 3000, 5000, 8000, 10000]}
                inputAriaLabel="Daily spending budget in rupees"
                decAriaLabel="Decrease daily budget"
                incAriaLabel="Increase daily budget"
              />
            </div>

            {errorMessage && (
              <div className="p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3 rounded-[--r-md] bg-[--brand-soft] text-[--brand] text-xs flex items-center gap-2 font-semibold">
                <Check className="w-4 h-4 shrink-0" />
                <span>Spending limits updated.</span>
              </div>
            )}

            <div className="p-3 rounded-[--r-md] bg-[--bg] border border-[--line] flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-[--mut] mt-0.5 shrink-0" />
              <p className="text-xs text-[--mut] leading-relaxed">
                Limits are enforced on the server for every order. Any order above your auto-approve
                limit always asks for your confirmation first.
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 py-3 sm:px-5 border-t border-[--line] bg-[--surface] flex items-center gap-3 shrink-0">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleSaveCustom}
              disabled={isSaving}
              className="flex-1"
            >
              {isSaving ? (
                <SmartCartButtonLoader label="Saving..." tone="onDark" />
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Save limits</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};

interface LimitCardProps {
  title: string;
  description: string;
  value: number;
  onChange: (val: number) => void;
  step: number;
  min: number;
  presets: number[];
  inputAriaLabel: string;
  decAriaLabel: string;
  incAriaLabel: string;
}

const LimitCard: React.FC<LimitCardProps> = ({
  title,
  description,
  value,
  onChange,
  step,
  min,
  presets,
  inputAriaLabel,
  decAriaLabel,
  incAriaLabel,
}) => (
  <div className="p-3.5 rounded-[--r-md] border border-[--line] bg-[--bg] space-y-3">
    <div className="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
      <div className="min-w-0">
        <span className="text-sm font-semibold text-[--ink] block">{title}</span>
        <p className="text-xs text-[--mut] mt-0.5">{description}</p>
      </div>
      <div className="flex items-center gap-1 bg-[--surface] border border-[--line] rounded-[--r-sm] p-1 shrink-0">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - step))}
          className="min-w-[36px] min-h-[36px] rounded-[--r-sm] bg-[--surface-2] hover:bg-[--line] text-[--ink] flex items-center justify-center cursor-pointer"
          aria-label={decAriaLabel}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <div className="flex items-center font-bold text-[--brand] text-sm px-1.5 tabular-nums">
          <span>₹</span>
          <input
            type="number"
            aria-label={inputAriaLabel}
            value={value}
            onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
            className="w-16 bg-transparent text-center text-[--brand] font-bold focus:outline-none tabular-nums"
          />
        </div>
        <button
          type="button"
          onClick={() => onChange(value + step)}
          className="min-w-[36px] min-h-[36px] rounded-[--r-sm] bg-[--surface-2] hover:bg-[--line] text-[--ink] flex items-center justify-center cursor-pointer"
          aria-label={incAriaLabel}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
    <div className="flex flex-wrap gap-1.5">
      {presets.map((amt) => (
        <button
          key={amt}
          type="button"
          onClick={() => onChange(amt)}
          className={`min-h-[34px] px-2.5 rounded-[--r-sm] text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
            value === amt
              ? 'bg-[--brand] text-[--on-brand]'
              : 'bg-[--surface] hover:bg-[--surface-2] text-[--ink-2] border border-[--line]'
          }`}
        >
          {formatRupeesAmount(amt)}
        </button>
      ))}
    </div>
  </div>
);
