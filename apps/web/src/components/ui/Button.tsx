import React from 'react';
import { SmartCartCircularLoader } from '../loading/SmartCartCircularLoader';

export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'ghost' | 'danger';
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
    'bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-hover)] border border-transparent',
  secondary:
    'bg-[var(--surface-2)] text-[var(--ink)] hover:bg-[var(--line)] border border-[var(--line)]',
  text: 'bg-transparent text-[var(--primary-text)] hover:bg-[var(--surface-2)] border border-transparent',
  ghost: 'bg-transparent text-[var(--ink)] hover:bg-[var(--surface-2)] border border-transparent',
  danger:
    'bg-[var(--error-soft)] text-[var(--error)] hover:bg-[var(--error)] hover:text-[var(--on-offer)] border border-[var(--error)]/25',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-3.5 text-sm rounded-[var(--r-control)]',
  md: 'min-h-[44px] px-4 text-sm rounded-[var(--r-control)]',
  lg: 'min-h-[48px] px-5 text-base rounded-[var(--r-control)]',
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
          'transition-all duration-150 cursor-pointer active:scale-[0.98]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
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
            tone={variant === 'primary' ? 'onYellow' : 'default'}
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
