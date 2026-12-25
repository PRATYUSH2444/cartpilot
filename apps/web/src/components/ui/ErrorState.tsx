import React from 'react';
import { AlertCircle, RotateCw } from 'lucide-react';
import { toFriendlyError } from '../../utils/friendlyError';
import { Button } from './Button';

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Just a quick hiccup',
  message,
  onRetry,
  retryLabel = 'Try again',
  className = '',
}) => {
  const friendlyMessage = toFriendlyError(message, 'Please try again in a moment.');
  return (
    <div
      role="alert"
      className={`rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface)] p-6 flex flex-col items-center justify-center text-center ${className}`}
    >
      <div className="w-11 h-11 rounded-full bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center mb-3">
        <AlertCircle className="w-5 h-5" />
      </div>
      <h3 className="text-base font-semibold text-[var(--ink)]">{title}</h3>
      <p className="text-sm text-[var(--mut)] mt-1 max-w-sm leading-relaxed">{friendlyMessage}</p>
      {onRetry && (
        <div className="mt-4">
          <Button
            variant="secondary"
            size="md"
            onClick={onRetry}
            leftIcon={<RotateCw className="w-4 h-4" />}
          >
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  );
};
