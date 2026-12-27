import React, { useId } from 'react';
import { AlertCircle } from 'lucide-react';
import { SmartCartCircularLoader } from '../loading/SmartCartCircularLoader';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  label?: string;
  hint?: string;
  error?: string | null;
  loading?: boolean;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      hint,
      error,
      loading = false,
      prefix,
      suffix,
      disabled,
      containerClassName = '',
      className = '',
      id,
      ...rest
    },
    ref
  ) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const errorId = `${inputId}-error`;
    const isDisabled = Boolean(disabled);

    return (
      <div className={`w-full space-y-1.5 ${containerClassName}`}>
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium text-[var(--ink)]">
            {label}
          </label>
        )}

        <div
          className={[
            'flex items-center min-h-[48px] w-full rounded-[var(--r-control)] border transition-colors duration-150',
            isDisabled
              ? 'bg-[var(--surface-2)] border-[var(--line)] opacity-60 cursor-not-allowed'
              : error
                ? 'bg-[var(--surface)] border-[var(--error)] focus-within:border-[var(--error)] focus-within:ring-2 focus-within:ring-[var(--error-soft)]'
                : 'bg-[var(--surface)] border-[var(--line)] hover:border-[var(--mut)]/60 focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary-soft)]',
          ].join(' ')}
        >
          {prefix && (
            <div className="flex items-center pl-3.5 pr-2.5 text-[var(--ink)] font-medium text-sm select-none shrink-0 border-r border-[var(--line)]">
              {prefix}
            </div>
          )}

          <input
            ref={ref}
            id={inputId}
            disabled={isDisabled}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? errorId : undefined}
            aria-busy={loading || undefined}
            className={[
              'flex-1 min-w-0 h-full min-h-[46px] px-3.5 bg-transparent text-[var(--ink)]',
              'placeholder:text-[var(--mut)] text-base leading-snug',
              'border-0 outline-none focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed',
              className,
            ]
              .filter(Boolean)
              .join(' ')}
            {...rest}
          />

          {(loading || suffix) && (
            <div className="flex items-center pr-3 shrink-0">
              {loading ? <SmartCartCircularLoader size="sm" /> : suffix}
            </div>
          )}
        </div>

        {error ? (
          <p
            id={errorId}
            role="alert"
            className="text-xs font-medium text-[var(--error)] flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        ) : hint ? (
          <p className="text-xs text-[var(--mut)]">{hint}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';
