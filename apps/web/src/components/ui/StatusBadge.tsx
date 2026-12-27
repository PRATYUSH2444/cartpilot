import React from 'react';
import { CheckCircle2, Info, AlertTriangle, AlertCircle, Tag, CircleDot } from 'lucide-react';

export type StatusBadgeTone = 'success' | 'info' | 'offer' | 'warning' | 'error' | 'neutral';

export interface StatusBadgeProps {
  tone?: StatusBadgeTone;
  label: React.ReactNode;
  icon?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

const TONE_STYLES: Record<StatusBadgeTone, { box: string; defaultIcon: React.ReactNode }> = {
  success: {
    box: 'bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/25',
    defaultIcon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
  },
  info: {
    box: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/25',
    defaultIcon: <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
  },
  offer: {
    box: 'bg-[var(--offer)] text-[var(--on-offer)] border-transparent',
    defaultIcon: <Tag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
  },
  warning: {
    box: 'bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/25',
    defaultIcon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
  },
  error: {
    box: 'bg-[var(--error-soft)] text-[var(--error)] border-[var(--error)]/25',
    defaultIcon: <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
  },
  neutral: {
    box: 'bg-[var(--surface-2)] text-[var(--ink-2)] border-[var(--line)]',
    defaultIcon: <CircleDot className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
  },
};

/**
 * Semantic status indicator: always pairs an outline icon with clear text (never color alone).
 */
export const StatusBadge: React.FC<StatusBadgeProps> = ({
  tone = 'neutral',
  label,
  icon,
  compact = false,
  className = '',
}) => {
  const style = TONE_STYLES[tone];
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-[var(--r-control)] border font-semibold whitespace-nowrap select-none',
        compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs',
        style.box,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {icon ?? style.defaultIcon}
      <span>{label}</span>
    </span>
  );
};
