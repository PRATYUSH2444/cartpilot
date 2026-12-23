import React from 'react';
import { ArrowLeft } from 'lucide-react';

export interface AppBarProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
  leftSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
  className?: string;
}

export const AppBar: React.FC<AppBarProps> = ({
  title,
  subtitle,
  onBack,
  backLabel = 'Back',
  leftSlot,
  rightSlot,
  className = '',
}) => {
  return (
    <header
      className={[
        'sticky top-0 z-30 bg-[var(--surface)]/95 backdrop-blur-md border-b border-[var(--line)]',
        'px-4 min-h-[56px] flex items-center justify-between gap-3',
        className,
      ].join(' ')}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-full text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        {leftSlot}
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold text-[var(--ink)] leading-tight truncate">
            {title}
          </div>
          {subtitle && (
            <div className="text-xs text-[var(--mut)] leading-tight truncate mt-0.5">
              {subtitle}
            </div>
          )}
        </div>
      </div>

      {rightSlot && <div className="flex items-center gap-1.5 shrink-0">{rightSlot}</div>}
    </header>
  );
};
