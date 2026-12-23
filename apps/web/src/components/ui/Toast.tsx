import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastProps {
  title?: string;
  message: string;
  tone?: ToastTone;
  onDismiss?: () => void;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

const TONE_ICON: Record<ToastTone, React.ReactNode> = {
  info: <Info className="w-4 h-4 text-[var(--info)] shrink-0" />,
  success: <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0" />,
  warning: <AlertCircle className="w-4 h-4 text-[var(--warn)] shrink-0" />,
  error: <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0" />,
};

export const Toast: React.FC<ToastProps> = ({
  title,
  message,
  tone = 'info',
  onDismiss,
  actionLabel,
  onAction,
  className = '',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className={[
        'w-full max-w-sm rounded-[var(--r-lg)] bg-[var(--surface)] text-[var(--ink)]',
        'border border-[var(--line)] shadow-[var(--shadow-lg)] px-3.5 py-3 flex items-start gap-3',
        className,
      ].join(' ')}
    >
      <div className="pt-0.5">{TONE_ICON[tone]}</div>
      <div className="min-w-0 flex-1">
        {title && <p className="text-sm font-semibold leading-snug">{title}</p>}
        <p className="text-xs text-[var(--mut)] leading-relaxed mt-0.5">{message}</p>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="mt-1.5 min-h-[36px] inline-flex items-center text-xs font-semibold text-[var(--brand)] hover:underline cursor-pointer"
          >
            {actionLabel}
          </button>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="min-w-[44px] min-h-[44px] -mr-2 -my-2 flex items-center justify-center rounded-full text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
