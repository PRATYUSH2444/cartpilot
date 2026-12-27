import React from 'react';

export interface SmartCartProductSkeletonProps {
  count?: number;
  className?: string;
}

/**
 * Product card skeleton matching ProductCard exact proportions & image aspect-square box,
 * with a clean image silhouette and subtle reduced-motion-safe shimmer.
 */
export const SmartCartProductSkeleton: React.FC<SmartCartProductSkeletonProps> = ({
  count = 8,
  className = '',
}) => {
  return (
    <div
      aria-hidden="true"
      className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 ${className}`}
    >
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface)] overflow-hidden flex flex-col"
        >
          {/* Image Box Placeholder matching ProductCard aspect-square */}
          <div className="w-full aspect-square smartcart-shimmer flex items-center justify-center text-[var(--mut)]/30">
            <svg viewBox="0 0 24 24" className="w-8 h-8" fill="none">
              <path
                d="M4 17l4.5-5.5a1.5 1.5 0 0 1 2.3 0l3.2 3.8 2.2-2.6a1.5 1.5 0 0 1 2.3 0L20 15v2H4z"
                fill="currentColor"
              />
              <circle cx="9" cy="8.5" r="1.5" fill="currentColor" />
            </svg>
          </div>

          <div className="p-3 space-y-2.5">
            <div className="h-3.5 w-3/4 rounded-[var(--r-sm)] smartcart-shimmer" />
            <div className="h-3 w-2/5 rounded-[var(--r-sm)] smartcart-shimmer" />
            <div className="flex items-center justify-between pt-1">
              <div className="h-4 w-12 rounded-[var(--r-sm)] smartcart-shimmer" />
              <div className="h-9 w-16 rounded-[var(--r-md)] smartcart-shimmer" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
