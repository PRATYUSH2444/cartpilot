import React from 'react';
import { ShoppingBag } from 'lucide-react';

export interface SmartCartCheckoutLoaderProps {
  title?: string;
  subtitle?: string;
  onCancel?: () => void;
  cancelLabel?: string;
}

/**
 * Dedicated Checkout / Order Processing indicator matching the SMARTCART design system:
 * Black & #FFD500 circular progress ring surrounding a crisp shopping bag icon + clear status copy.
 */
export const SmartCartCheckoutLoader: React.FC<SmartCartCheckoutLoaderProps> = ({
  title = 'Processing your order...',
  subtitle = 'Please wait while we confirm payment and inventory.',
  onCancel,
  cancelLabel = 'Cancel',
}) => {
  const size = 58;
  const stroke = 3.5;
  const r = (size - stroke * 2) / 2;
  const c = 2 * Math.PI * r;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={title}
      className="flex flex-col items-center justify-center text-center space-y-4 max-w-xs mx-auto"
    >
      <div className="relative w-[58px] h-[58px] flex items-center justify-center">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="smartcart-spin absolute inset-0"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(255, 213, 0, 0.35)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeDasharray={`${c * 0.38} ${c * 0.62}`}
            strokeLinecap="round"
            className="text-black dark:text-[#FFD500]"
          />
        </svg>

        <ShoppingBag
          className="w-5 h-5 text-[var(--ink)] relative z-10"
          strokeWidth={2}
          aria-hidden="true"
        />
      </div>

      <div className="space-y-1">
        <h3 className="text-base font-semibold text-[var(--ink)]">{title}</h3>
        {subtitle && <p className="text-xs text-[var(--mut)]">{subtitle}</p>}
      </div>

      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] px-4 text-xs font-medium text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer transition-colors"
        >
          {cancelLabel}
        </button>
      )}
    </div>
  );
};
