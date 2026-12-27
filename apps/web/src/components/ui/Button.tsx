import React from 'react';
import { SmartCartCircularLoader } from '../loading/SmartCartCircularLoader';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] hover:bg-[var(--brand-hover)] border border-transparent',
  secondary:
    'bg-[var(--surface-2)] text-[var(--ink)] hover:bg-[var(--line)] border border-[var(--line)]',
  ghost: 'bg-transparent text-[var(--ink)] hover:bg-[var(--surface-2)] border border-transparent',
  danger: 'bg-[var(--danger-soft)] text-[var(--danger)] hover:opacity-90 border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-3.5 text-sm rounded-[var(--r-md)]',
  md: 'min-h-[44px] px-4 text-sm rounded-[var(--r-md)]',
  lg: 'min-h-[48px] px-5 text-[15px] rounded-[var(--r-md)]',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      fullWidth = false,
      leftIcon,
      rightIcon,
      disabled,
      className = '',
      children,
      type = 'button',
      ...rest
    },
    ref
  ) => {
    const isDisabled = Boolean(disabled || loading);
    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={[
          'inline-flex items-center justify-center gap-2 font-semibold select-none',
          'transition-colors duration-150 cursor-pointer active:scale-[0.99]',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100',
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          fullWidth ? 'w-full' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      >
        {loading ? (
          <SmartCartCircularLoader
            size="sm"
            tone={variant === 'primary' ? 'onDark' : 'default'}
          />
        ) : (
          leftIcon
        )}
        {children}
        {!loading && rightIcon}
      </button>
    );
  }
);

Button.displayName = 'Button';
