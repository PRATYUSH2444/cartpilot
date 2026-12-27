import React from 'react';
import { Sparkles } from 'lucide-react';

export interface SmartCartAILoaderProps {
  message?: string;
  className?: string;
}

/**
 * Signature SMARTCART AI Assistant thinking indicator:
 * Rounded #FFD500 square sparkle icon + soft pale-yellow message bubble + 3 sequential yellow dots.
 */
export const SmartCartAILoader: React.FC<SmartCartAILoaderProps> = ({
  message = 'Finding fresh products for you...',
  className = '',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={message}
      className={`flex items-center gap-2.5 max-w-md ${className}`}
    >
      <div
        className="w-10 h-10 rounded-xl bg-[#FFD500] text-black flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <Sparkles className="w-5 h-5" strokeWidth={2} />
      </div>

      <div className="flex-1 min-w-0 rounded-2xl bg-[#FFF9DC] dark:bg-[#2A230D] border border-[#FFD500]/45 px-4 py-2.5 flex items-center justify-between gap-4">
        <span className="text-[13px] sm:text-[14px] font-medium text-[#1C1917] dark:text-[#F7F3F0] leading-snug">
          {message}
        </span>

        <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
          <span
            className="w-2 h-2 rounded-full bg-[#E5B800] smartcart-dot"
            style={{ animationDelay: '0ms' }}
          />
          <span
            className="w-2 h-2 rounded-full bg-[#E5B800] smartcart-dot"
            style={{ animationDelay: '180ms' }}
          />
          <span
            className="w-2 h-2 rounded-full bg-[#E5B800] smartcart-dot"
            style={{ animationDelay: '360ms' }}
          />
        </span>
      </div>
    </div>
  );
};
