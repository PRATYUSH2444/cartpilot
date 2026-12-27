import React from 'react';
import { Button } from './Button';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  className = '',
}) => {
  return (
    <div
      className={`rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8 flex flex-col items-center justify-center text-center ${className}`}
    >
      {icon && (
        <div className="w-12 h-12 rounded-[var(--r-control)] bg-[var(--surface-2)] text-[var(--mut)] flex items-center justify-center mb-3">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-[var(--ink)] font-heading">{title}</h3>
      {description && (
        <p className="text-sm text-[var(--mut)] mt-1 max-w-sm leading-relaxed">{description}</p>
      )}
      {actionLabel && onAction && (
        <div className="mt-4">
          <Button variant="primary" size="md" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
};
