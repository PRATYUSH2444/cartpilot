import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useScrollLock } from '../../hooks/useScrollLock';
import { cn } from '../../lib/cn';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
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
  zIndexClass,
  testId,
}) => {
  useScrollLock(open);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay
          className={cn(
            'fixed inset-0 bg-black/65 transition-opacity duration-200',
            zIndexClass || 'z-[1000]'
          )}
        />
        <Dialog.Content
          data-testid={testId}
          aria-describedby={undefined}
          className={cn(
            'fixed left-1/2 bottom-0 sm:bottom-auto sm:top-1/2 -translate-x-1/2 sm:-translate-y-1/2',
            zIndexClass || 'z-[1001]',
            'w-full bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]',
            'rounded-t-[var(--r-sheet)] sm:rounded-[var(--r-sheet)] shadow-[var(--shadow-float)]',
            'flex flex-col max-h-[88dvh] overflow-hidden focus:outline-none',
            maxWidthClass
          )}
        >
          <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
            <span className="w-9 h-1 rounded-full bg-[var(--line)]" />
          </div>

          {title || subtitle ? (
            <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-[var(--line)] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                {title ? (
                  <Dialog.Title className="text-base font-semibold leading-snug font-heading">
                    {title}
                  </Dialog.Title>
                ) : (
                  <Dialog.Title className="sr-only">Dialog</Dialog.Title>
                )}
                {subtitle && <p className="text-xs text-[var(--mut)] mt-0.5">{subtitle}</p>}
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close"
                  className="min-w-[44px] min-h-[44px] -mr-2 -my-2 flex items-center justify-center rounded-full text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer transition-colors duration-150 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </Dialog.Close>
            </div>
          ) : (
            <Dialog.Title className="sr-only">Dialog</Dialog.Title>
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
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
