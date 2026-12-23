import React from 'react';

export interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '' }) => {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-[var(--r-md)] bg-[var(--surface-2)] ${className}`}
    />
  );
};

export const ProductGridSkeleton: React.FC<{ count?: number }> = ({ count = 8 }) => {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5"
        >
          <Skeleton className="w-full aspect-square rounded-[var(--r-md)]" />
          <Skeleton className="h-3.5 w-3/4" />
          <Skeleton className="h-3 w-1/3" />
          <div className="flex items-center justify-between pt-1">
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-9 w-16 rounded-[var(--r-md)]" />
          </div>
        </div>
      ))}
    </div>
  );
};

export const ListRowsSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => {
  return (
    <div className="space-y-2.5">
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
