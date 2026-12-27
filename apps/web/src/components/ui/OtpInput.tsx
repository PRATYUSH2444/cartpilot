import React, { useRef, useState } from 'react';

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  length?: number;
  disabled?: boolean;
  error?: boolean;
  autoFocus?: boolean;
  inputId?: string;
}

/**
 * Single real numeric input positioned behind N visual digit boxes.
 * Preserves native iOS/Android autocomplete="one-time-code", WebOTP autofill,
 * full-code paste, and backspace without cursor-jumping bugs.
 */
export const OtpInput: React.FC<OtpInputProps> = ({
  value,
  onChange,
  onComplete,
  length = 6,
  disabled = false,
  error = false,
  autoFocus = true,
  inputId = 'cartpilot-otp-input',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);

  const sanitized = value.replace(/\D/g, '').slice(0, length);
  const activeIdx = Math.min(sanitized.length, length - 1);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    const next = e.target.value.replace(/\D/g, '').slice(0, length);
    onChange(next);
    if (next.length === length && onComplete) {
      onComplete(next);
    }
  };

  return (
    <div
      className="relative w-full select-none"
      onClick={() => {
        if (!disabled) inputRef.current?.focus();
      }}
    >
      <input
        ref={inputRef}
        id={inputId}
        data-testid="otp-single-input"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={length}
        value={sanitized}
        onChange={handleChange}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={`Enter ${length}-digit verification code`}
        className="absolute inset-0 w-full h-full opacity-0 z-10 cursor-text text-[16px]"
      />

      <div
        aria-hidden="true"
        className="grid gap-2 sm:gap-2.5"
        style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}
      >
        {Array.from({ length }, (_, idx) => {
          const digit = sanitized[idx] || '';
          const isCurrent = isFocused && idx === activeIdx;
          return (
            <div
              key={idx}
              className={[
                'min-h-[52px] sm:min-h-[56px] rounded-[var(--r-control)] border flex items-center justify-center',
                'text-lg font-semibold tabular-nums bg-[var(--surface)] transition-colors duration-150',
                error
                  ? 'border-[var(--error)] text-[var(--error)]'
                  : isCurrent
                    ? 'border-[var(--primary)] ring-2 ring-[var(--primary-soft)] text-[var(--ink)]'
                    : digit
                      ? 'border-[var(--ink)]/35 text-[var(--ink)]'
                      : 'border-[var(--line)] text-[var(--ink)]',
                disabled ? 'opacity-50 bg-[var(--surface-2)]' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {digit ||
                (isCurrent ? (
                  <span className="w-[2px] h-5 bg-[var(--primary)] animate-pulse rounded-full" />
                ) : (
                  ''
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
};
