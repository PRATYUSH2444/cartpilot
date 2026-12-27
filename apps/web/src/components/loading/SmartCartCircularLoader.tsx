import React from 'react';

export type CircularLoaderSize = 'sm' | 'md' | 'lg';
export type CircularLoaderTone = 'default' | 'onYellow' | 'onDark';

export interface SmartCartCircularLoaderProps {
  size?: CircularLoaderSize;
  tone?: CircularLoaderTone;
  label?: string;
  className?: string;
}

const SIZE_MAP: Record<CircularLoaderSize, { px: number; stroke: number; text: string }> = {
  sm: { px: 18, stroke: 2.5, text: 'text-xs' },
  md: { px: 32, stroke: 3, text: 'text-sm' },
  lg: { px: 48, stroke: 3.5, text: 'text-sm' },
};

const TONE_MAP: Record<CircularLoaderTone, { track: string; arc: string }> = {
  default: { track: 'rgba(255, 213, 0, 0.35)', arc: '#111111' },
  onYellow: { track: 'rgba(0, 0, 0, 0.16)', arc: '#000000' },
  onDark: { track: 'rgba(255, 255, 255, 0.18)', arc: '#FFD500' },
};

/**
 * Clean SMARTCART circular segment loader (black + brand-yellow ring).
 */
export const SmartCartCircularLoader: React.FC<SmartCartCircularLoaderProps> = ({
  size = 'md',
  tone = 'default',
  label,
  className = '',
}) => {
  const { px, stroke, text } = SIZE_MAP[size];
  const colors = TONE_MAP[tone];
  const r = (px - stroke * 2) / 2;
  const c = 2 * Math.PI * r;

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
      className={`inline-flex items-center justify-center gap-2.5 ${className}`}
    >
      <svg
        width={px}
        height={px}
        viewBox={`0 0 ${px} ${px}`}
        className="smartcart-spin shrink-0 dark:text-[#FFD500]"
        aria-hidden="true"
      >
        <circle
          cx={px / 2}
          cy={px / 2}
          r={r}
          fill="none"
          stroke={colors.track}
          strokeWidth={stroke}
        />
        <circle
          cx={px / 2}
          cy={px / 2}
          r={r}
          fill="none"
          stroke={tone === 'onYellow' ? '#000000' : 'currentColor'}
          strokeWidth={stroke}
          strokeDasharray={`${c * 0.34} ${c * 0.66}`}
          strokeLinecap="round"
        />
      </svg>
      {label && <span className={`font-medium ${text}`}>{label}</span>}
    </span>
  );
};
