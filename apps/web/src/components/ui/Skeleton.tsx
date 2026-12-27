import React from 'react';
import { SmartCartProductSkeleton } from '../loading/SmartCartProductSkeleton';

export interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '' }) => {
  return (
    <div aria-hidden="true" className={`smartcart-shimmer rounded-[var(--r-md)] ${className}`} />
  );
};

export const ProductGridSkeleton: React.FC<{ count?: number; className?: string }> = ({
  count = 8,
  className = '',
}) => {
  return <SmartCartProductSkeleton count={count} className={className} />;
};

export const ListRowsSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface)] p-4 flex items-center gap-3"
        >
          <Skeleton className="w-10 h-10 rounded-[var(--r-md)] shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
};
