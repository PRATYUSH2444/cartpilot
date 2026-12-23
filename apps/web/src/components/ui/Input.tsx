import React, { useId } from 'react';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  label?: string;
  hint?: string;
  error?: string | null;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    { label, hint, error, prefix, suffix, containerClassName = '', className = '', id, ...rest },
    ref
  ) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const errorId = `${inputId}-error`;

    return (
      <div className={`w-full space-y-1.5 ${containerClassName}`}>
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium text-[var(--ink)]">
            {label}
          </label>
        )}

        <div
          className={[
            'flex items-center min-h-[48px] w-full rounded-[var(--r-md)] bg-[var(--surface)] border transition-colors',
            error
              ? 'border-[var(--danger)] focus-within:border-[var(--danger)]'
              : 'border-[var(--line)] focus-within:border-[var(--brand)]',
          ].join(' ')}
        >
          {prefix && (
            <div className="flex items-center pl-3.5 pr-2.5 text-[var(--ink)] font-medium text-[15px] select-none shrink-0 border-r border-[var(--line)]">
              {prefix}
            </div>
          )}

          <input
            ref={ref}
            id={inputId}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? errorId : undefined}
            className={[
              'flex-1 min-w-0 h-full min-h-[46px] px-3.5 bg-transparent text-[var(--ink)]',
              'placeholder:text-[var(--mut)] text-[16px] leading-snug',
              'border-0 outline-none focus:outline-none focus-visible:outline-none',
              className,
            ]
              .filter(Boolean)
              .join(' ')}
            {...rest}
          />

          {suffix && <div className="flex items-center pr-2.5 shrink-0">{suffix}</div>}
        </div>

        {error ? (
          <p id={errorId} role="alert" className="text-xs font-medium text-[var(--danger)]">
            {error}
          </p>
        ) : hint ? (
          <p className="text-xs text-[var(--mut)]">{hint}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';
