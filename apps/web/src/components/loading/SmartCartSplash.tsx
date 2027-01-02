import React from 'react';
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

/**
 * Full-screen SMARTCART #FFD500 yellow splash with vector stroke-drawn wordmark,
 * real progress / indeterminate track, contextual message, soft bottom wave, and pillars.
 * Uses minimal inline SVGs (zero icon-library dependency) so startup & lazy suspense stay instant.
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
      className={`fixed inset-0 z-[2000] min-h-dvh w-full bg-[#FFD500] text-black flex flex-col justify-between overflow-hidden px-6 py-8 sm:py-12 transition-opacity duration-300 ${
        isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle light-yellow bottom wave matching reference depth */}
      <svg
        viewBox="0 0 1440 200"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-0 inset-x-0 w-full h-[135px] sm:h-[175px]"
        aria-hidden="true"
      >
        <path
          d="M0,115 C320,45 580,155 960,110 C1180,82 1320,62 1440,86 L1440,200 L0,200 Z"
          fill="rgba(255, 255, 255, 0.18)"
        />
        <path
          d="M0,148 C360,96 720,175 1120,132 C1280,114 1370,116 1440,128 L1440,200 L0,200 Z"
          fill="rgba(255, 255, 255, 0.14)"
        />
      </svg>

      {/* Top breathing spacer */}
      <div className="h-4 sm:h-8 shrink-0 relative z-10" aria-hidden="true" />

      {/* Center: Exact animated SMARTCART wordmark + progress + contextual copy */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center space-y-6 my-auto">
        <SmartCartWordmarkAnimation
          onSequenceComplete={onWordmarkComplete}
          className="w-[min(82vw,340px)] sm:w-[440px]"
        />

        <div className="w-full max-w-[260px] sm:max-w-[320px] space-y-2.5">
          {clamped !== null && (
            <p className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-black tabular-nums leading-none">
              {clamped}%
            </p>
          )}

          {/* Slim black bar over slightly darker yellow track */}
          <div
            className="w-full h-[5px] rounded-full bg-black/15 overflow-hidden"
            role="progressbar"
            aria-label={statusText || 'Loading progress'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clamped ?? undefined}
          >
            {clamped !== null ? (
              <div
                className="h-full rounded-full bg-black transition-[width] duration-150 ease-out"
                style={{ width: `${clamped}%` }}
              />
            ) : (
              <div className="h-full w-2/5 rounded-full bg-black smartcart-indeterminate" />
            )}
          </div>

          <p className="text-[13px] sm:text-sm font-normal text-black/80 min-h-[20px]">
            {statusText}
          </p>
        </div>
      </div>

      {/* Bottom brand highlights over subtle wave */}
      <div
        className="relative z-10 w-full max-w-sm mx-auto pt-4 shrink-0"
        style={{ paddingBottom: 'max(4px, env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="grid grid-cols-3 divide-x divide-black/15 text-center">
          <div className="px-2 flex flex-col items-center gap-1.5">
            <svg
              viewBox="0 0 24 24"
              className="w-[18px] h-[18px] text-black shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" />
              <path d="M19 3v3M20.5 4.5h-3" />
            </svg>
            <span className="text-[11px] sm:text-xs font-medium text-black/85 leading-tight">
              AI-Powered
              <br />
              Shopping
            </span>
          </div>

          <div className="px-2 flex flex-col items-center gap-1.5">
            <svg
              viewBox="0 0 24 24"
              className="w-[18px] h-[18px] text-black shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z" />
              <path d="M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12" />
            </svg>
            <span className="text-[11px] sm:text-xs font-medium text-black/85 leading-tight">
              Fresh
              <br />
              Groceries
            </span>
          </div>

          <div className="px-2 flex flex-col items-center gap-1.5">
            <svg
              viewBox="0 0 24 24"
              className="w-[18px] h-[18px] text-black shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8Z" />
            </svg>
            <span className="text-[11px] sm:text-xs font-medium text-black/85 leading-tight">
              Quick
              <br />
              Delivery
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
