import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  testId?: string;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = 'sm:max-w-md',
  testId,
}) => {
  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || 'Dialog'}
        className="fixed inset-0 z-[1000] bg-black/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          data-testid={testId}
          className={[
            'w-full bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]',
            'rounded-t-[var(--r-xl)] sm:rounded-[var(--r-xl)] shadow-[var(--shadow-lg)]',
            'flex flex-col max-h-[88dvh] overflow-hidden',
            maxWidthClass,
          ].join(' ')}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
            <span className="w-9 h-1 rounded-full bg-[var(--line)]" />
          </div>

          {(title || subtitle) && (
            <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-[var(--line)] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                {title && <h2 className="text-base font-semibold leading-snug">{title}</h2>}
                {subtitle && <p className="text-xs text-[var(--mut)] mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="min-w-[44px] min-h-[44px] -mr-2 -my-2 flex items-center justify-center rounded-full text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          )}

          <div
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5"
            style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }}
          >
            {children}
          </div>

          {footer && (
            <div
              className="px-4 py-3 sm:px-5 border-t border-[var(--line)] bg-[var(--surface)] shrink-0"
              style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))' }}
            >
              {footer}
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
};
