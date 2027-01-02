import React from 'react';
import { SmartCartCircularLoader } from '../loading/SmartCartCircularLoader';

export type ChipTone = 'neutral' | 'primary' | 'info' | 'offer';

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  loading?: boolean;
  tone?: ChipTone;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const SELECTED_CLASSES: Record<ChipTone, string> = {
  neutral: 'bg-[var(--header)] text-[var(--header-ink)] border-transparent',
  primary: 'bg-[var(--primary)] text-[var(--on-primary)] border-transparent',
  info: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/35',
  offer: 'bg-[var(--offer)] text-[var(--on-offer)] border-transparent',
};

/**
 * Pill-shaped interactive chip (`rounded-full` reserved strictly for chips).
 * Includes 44px minimum touch target, hover, pressed, focus, disabled, and loading states.
 */
export const Chip = React.forwardRef<HTMLButtonElement, ChipProps>(
  (
    {
      selected = false,
      loading = false,
      tone = 'neutral',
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
        aria-pressed={selected}
        aria-busy={loading || undefined}
        className={[
          'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-full',
          'text-sm font-medium whitespace-nowrap select-none border',
          'transition-all duration-150 cursor-pointer active:scale-[0.97]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100',
          selected
            ? SELECTED_CLASSES[tone]
            : 'bg-[var(--surface)] text-[var(--ink)] border-[var(--line)] hover:bg-[var(--surface-2)] hover:border-[var(--mut)]/50',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      >
        {loading ? (
          <SmartCartCircularLoader
            size="sm"
            tone={
              selected && tone === 'neutral'
                ? 'onDark'
                : selected && tone === 'primary'
                  ? 'onYellow'
                  : 'default'
            }
          />
        ) : (
          leftIcon
        )}
        <span>{children}</span>
        {!loading && rightIcon}
      </button>
    );
  }
);

Chip.displayName = 'Chip';
