import React from 'react';
import { ChevronRight } from 'lucide-react';

export interface ListRowProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  value?: React.ReactNode;
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  showChevron?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  testId?: string;
}

export const ListRow: React.FC<ListRowProps> = ({
  title,
  subtitle,
  value,
  leftIcon,
  rightSlot,
  showChevron,
  danger = false,
  disabled = false,
  onClick,
  className = '',
  testId,
}) => {
  const shouldShowChevron = showChevron ?? Boolean(onClick);
  const Component = onClick ? 'button' : 'div';

  return (
    <Component
      type={onClick ? 'button' : undefined}
      onClick={disabled ? undefined : onClick}
      disabled={onClick ? disabled : undefined}
      data-testid={testId}
      className={[
        'w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors duration-150',
        onClick && !disabled
          ? 'cursor-pointer hover:bg-[var(--surface-2)] active:bg-[var(--line)]/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--primary)]'
          : '',
        disabled ? 'opacity-50 cursor-not-allowed' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {leftIcon && (
          <span
            className={[
              'w-9 h-9 rounded-[var(--r-control)] flex items-center justify-center shrink-0',
              danger
                ? 'bg-[var(--error-soft)] text-[var(--error)]'
                : 'bg-[var(--surface-2)] text-[var(--ink)]',
            ].join(' ')}
          >
            {leftIcon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div
            className={[
              'text-sm font-medium leading-snug truncate',
              danger ? 'text-[var(--error)]' : 'text-[var(--ink)]',
            ].join(' ')}
          >
            {title}
          </div>
          {subtitle && (
            <div className="text-xs text-[var(--mut)] leading-snug truncate mt-0.5">{subtitle}</div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {value && (
          <span className="text-sm font-medium text-[var(--mut)] tabular-nums">{value}</span>
        )}
        {rightSlot}
        {shouldShowChevron && <ChevronRight className="w-4 h-4 text-[var(--mut)] shrink-0" />}
      </div>
    </Component>
  );
};
