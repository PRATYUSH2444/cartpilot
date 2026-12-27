import React from 'react';
import { Sparkles, Leaf, Zap } from 'lucide-react';
import { SmartCartWordmarkAnimation } from './SmartCartWordmarkAnimation';

export interface SmartCartSplashProps {
  /**
   * Real measurable progress 0-100. When omitted, renders an honest
   * indeterminate yellow/black sliding progress track without fake numbers.
   */
  progress?: number;
  statusText?: string;
  isExiting?: boolean;
  onWordmarkComplete?: () => void;
}

const DEFAULT_HIGHLIGHTS = [
  { icon: Sparkles, label: 'AI-Powered\nShopping' },
  { icon: Leaf, label: 'Fresh\nGroceries' },
  { icon: Zap, label: 'Quick\nDelivery' },
] as const;

/**
 * Full-screen SMARTCART #FFD500 yellow splash with vector stroke-drawn wordmark,
 * real progress / indeterminate track, contextual message, and bottom brand pillars.
 */
export const SmartCartSplash: React.FC<SmartCartSplashProps> = ({
  progress,
  statusText = 'Preparing your experience...',
  isExiting = false,
  onWordmarkComplete,
}) => {
  const hasMeasuredProgress = typeof progress === 'number' && Number.isFinite(progress);
  const clamped = hasMeasuredProgress ? Math.min(100, Math.max(0, Math.round(progress))) : null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={statusText}
      className={`fixed inset-0 z-[2000] min-h-dvh w-full bg-[#FFD500] text-black flex flex-col justify-between px-6 py-8 sm:py-12 safe-area-inset-top safe-area-inset-bottom transition-opacity duration-300 ${
        isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Top breathing spacer */}
      <div className="h-6 shrink-0" aria-hidden="true" />

      {/* Center: Exact animated SMARTCART wordmark + progress + contextual copy */}
      <div className="flex flex-col items-center justify-center text-center space-y-6 my-auto">
        <SmartCartWordmarkAnimation
          onSequenceComplete={onWordmarkComplete}
          className="w-[min(80vw,310px)] sm:w-[370px]"
        />

        <div className="w-full max-w-[260px] sm:max-w-[300px] space-y-2.5">
          {clamped !== null && (
            <p className="text-xl sm:text-2xl font-bold tracking-tight text-black tabular-nums">
              {clamped}%
            </p>
          )}

          {/* Slim black bar over slightly darker yellow track */}
          <div
            className="w-full h-1.5 rounded-full bg-black/15 overflow-hidden"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clamped ?? undefined}
          >
            {clamped !== null ? (
              <div
                className="h-full rounded-full bg-black transition-[width] duration-300 ease-out"
                style={{ width: `${clamped}%` }}
              />
            ) : (
              <div className="h-full w-2/5 rounded-full bg-black smartcart-indeterminate" />
            )}
          </div>

          <p className="text-xs sm:text-sm font-medium text-black/80 min-h-[20px]">
            {statusText}
          </p>
        </div>
      </div>

      {/* Bottom brand highlights matching reference layout */}
      <div className="w-full max-w-sm mx-auto pt-4 shrink-0">
        <div className="grid grid-cols-3 divide-x divide-black/15 text-center">
          {DEFAULT_HIGHLIGHTS.map(({ icon: Icon, label }) => (
            <div key={label} className="px-2 flex flex-col items-center gap-1.5">
              <Icon className="w-4 h-4 text-black shrink-0" strokeWidth={2} aria-hidden="true" />
              <span className="text-[11px] sm:text-xs font-medium text-black/85 whitespace-pre-line leading-tight">
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
