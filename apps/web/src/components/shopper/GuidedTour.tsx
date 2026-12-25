import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ArrowRight, ArrowLeft, X, Check } from 'lucide-react';
import { Button } from '../ui';

export interface TourStep {
  targetAttr: string;
  title: string;
  text: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    targetAttr: 'search',
    title: 'Search groceries',
    text: 'Find fresh produce, dairy, and daily essentials in seconds.',
  },
  {
    targetAttr: 'delivery-location',
    title: 'Delivery address',
    text: 'Pick your address or PIN code for next-day morning or evening slots.',
  },
  {
    targetAttr: 'wallet',
    title: 'CartPilot Wallet',
    text: 'Pay in one tap with instant checkout and live spending limits.',
  },
  {
    targetAttr: 'ai-assistant',
    title: 'AI shopping assistant',
    text: 'Ask for any recipe or meal and add all ingredients to your cart together.',
  },
  {
    targetAttr: 'cart',
    title: 'Your cart',
    text: 'Review items, apply coupons, pick your slot, and check out.',
  },
  {
    targetAttr: 'account',
    title: 'Account & orders',
    text: 'Track deliveries, download bills, manage addresses, and view limits.',
  },
];

interface GuidedTourProps {
  isOpen: boolean;
  onComplete: () => void;
  userId?: string;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const GuidedTour: React.FC<GuidedTourProps> = ({ isOpen, onComplete, userId }) => {
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setCurrentStepIdx(0);
    }
  }, [isOpen]);

  const finishTour = useCallback(() => {
    try {
      const key = userId ? `cartpilot_tour_${userId}` : 'cartpilot_tour_guest';
      localStorage.setItem(key, 'true');
    } catch {
      // Ignore storage errors
    }
    onComplete();
  }, [onComplete, userId]);

  const updateTargetPosition = useCallback(
    (stepIdx: number) => {
      if (stepIdx >= TOUR_STEPS.length) {
        finishTour();
        return;
      }

      const step = TOUR_STEPS[stepIdx];
      const elements = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-tour="${step.targetAttr}"]`)
      );
      const el =
        elements.find((e) => {
          const r = e.getBoundingClientRect();
          const style = window.getComputedStyle(e);
          return (
            r.width > 0 &&
            r.height > 0 &&
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            style.opacity !== '0'
          );
        }) || elements[0];

      if (!el) {
        if (stepIdx < TOUR_STEPS.length - 1) {
          setCurrentStepIdx(stepIdx + 1);
        } else {
          finishTour();
        }
        return;
      }

      const isFixed = (() => {
        let node: HTMLElement | null = el;
        while (node && node !== document.body) {
          const pos = window.getComputedStyle(node).position;
          if (pos === 'fixed' || pos === 'sticky') return true;
          node = node.parentElement;
        }
        return false;
      })();

      if (!isFixed) {
        const curRect = el.getBoundingClientRect();
        if (curRect.top < 70 || curRect.bottom > window.innerHeight - 90) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        }
      }

      const updateRect = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setTargetRect({
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          });
        } else if (stepIdx < TOUR_STEPS.length - 1) {
          setCurrentStepIdx(stepIdx + 1);
        } else {
          finishTour();
        }
      };

      updateRect();
      const timeout = setTimeout(updateRect, 250);
      return () => clearTimeout(timeout);
    },
    [finishTour]
  );

  useEffect(() => {
    if (!isOpen) return;

    const cleanupTimeout = updateTargetPosition(currentStepIdx);

    const handleScrollOrResize = () => {
      const step = TOUR_STEPS[currentStepIdx];
      const elements = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-tour="${step.targetAttr}"]`)
      );
      const el =
        elements.find((e) => {
          const r = e.getBoundingClientRect();
          const style = window.getComputedStyle(e);
          return (
            r.width > 0 &&
            r.height > 0 &&
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            style.opacity !== '0'
          );
        }) || elements[0];

      if (el) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setTargetRect({
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          });
        }
      }
    };

    window.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finishTour();
      else if (e.key === 'ArrowRight') {
        setCurrentStepIdx((c) => (c < TOUR_STEPS.length - 1 ? c + 1 : c));
      } else if (e.key === 'ArrowLeft') {
        setCurrentStepIdx((c) => (c > 0 ? c - 1 : 0));
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      if (cleanupTimeout) cleanupTimeout();
      window.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, currentStepIdx, updateTargetPosition, finishTour]);

  if (!isOpen) return null;

  const handleNext = () => {
    if (currentStepIdx < TOUR_STEPS.length - 1) {
      setCurrentStepIdx((c) => c + 1);
    } else {
      finishTour();
    }
  };

  const handlePrev = () => {
    if (currentStepIdx > 0) setCurrentStepIdx((c) => c - 1);
  };

  const currentStep = TOUR_STEPS[currentStepIdx];
  const isLast = currentStepIdx === TOUR_STEPS.length - 1;

  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 380;

  const pad = 6;
  const spotlightTop = targetRect ? Math.max(2, targetRect.top - pad) : 0;
  const spotlightLeft = targetRect ? Math.max(2, targetRect.left - pad) : 0;
  const spotlightWidth = targetRect ? targetRect.width + pad * 2 : 0;
  const spotlightHeight = targetRect ? targetRect.height + pad * 2 : 0;

  const targetCenterY = targetRect ? targetRect.top + targetRect.height / 2 : viewportHeight / 2;
  const targetCenterX = targetRect ? targetRect.left + targetRect.width / 2 : viewportWidth / 2;
  const isTargetInUpperHalf = targetCenterY < viewportHeight * 0.52;

  const tooltipWidth = Math.min(340, viewportWidth - 28);
  const estimatedTooltipHeight = 180;

  let tooltipTop = 100;
  if (targetRect) {
    tooltipTop = isTargetInUpperHalf
      ? Math.min(
          targetRect.top + targetRect.height + 14,
          viewportHeight - estimatedTooltipHeight - 16
        )
      : Math.max(16, targetRect.top - estimatedTooltipHeight - 14);
  }

  const tooltipLeft = targetRect
    ? Math.max(14, Math.min(targetCenterX - tooltipWidth / 2, viewportWidth - tooltipWidth - 14))
    : 14;

  const arrowLeft = Math.max(18, Math.min(targetCenterX - tooltipLeft - 8, tooltipWidth - 34));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="App walkthrough"
      className="fixed inset-0 z-[90] pointer-events-auto select-none overflow-hidden"
    >
      <div className="fixed inset-0 pointer-events-auto" onClick={finishTour} aria-hidden="true" />

      {targetRect && (
        <>
          <div
            style={{
              position: 'fixed',
              top: `${spotlightTop}px`,
              left: `${spotlightLeft}px`,
              width: `${spotlightWidth}px`,
              height: `${spotlightHeight}px`,
              borderRadius: 'var(--r-md)',
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.72)',
              transition: 'all 250ms ease',
              pointerEvents: 'none',
            }}
            className="border-2 border-[--brand]"
          />
          <div
            style={{
              position: 'fixed',
              top: `${spotlightTop}px`,
              left: `${spotlightLeft}px`,
              width: `${spotlightWidth}px`,
              height: `${spotlightHeight}px`,
              borderRadius: 'var(--r-md)',
              cursor: 'pointer',
            }}
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            className="z-[90] pointer-events-auto"
          />
        </>
      )}

      <div
        ref={tooltipRef}
        style={{
          position: 'fixed',
          top: `${tooltipTop}px`,
          left: `${tooltipLeft}px`,
          width: `${tooltipWidth}px`,
          transition: 'top 250ms ease, left 250ms ease',
        }}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto relative bg-[--surface] border border-[--line] rounded-[--r-lg] shadow-[--shadow-lg] p-4 space-y-3 z-[90] text-[--ink]"
      >
        {targetRect && (
          <div
            style={{ left: `${arrowLeft}px` }}
            className={`absolute w-3.5 h-3.5 bg-[--surface] border-[--line] transform rotate-45 pointer-events-none ${
              isTargetInUpperHalf ? '-top-2 border-t border-l' : '-bottom-2 border-b border-r'
            }`}
          />
        )}

        <div className="flex items-center justify-between border-b border-[--line] pb-2.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[--brand] tabular-nums">
              {currentStepIdx + 1} / {TOUR_STEPS.length}
            </span>
            <div className="flex items-center gap-1">
              {TOUR_STEPS.map((_, i) => (
                <div
                  key={i}
                  className={`h-1.5 rounded-full transition-all ${
                    i === currentStepIdx
                      ? 'w-4 bg-[--brand]'
                      : i < currentStepIdx
                        ? 'w-1.5 bg-[--brand]/50'
                        : 'w-1.5 bg-[--line]'
                  }`}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={finishTour}
            className="min-h-[36px] px-2 flex items-center gap-1 text-xs font-semibold text-[--mut] hover:text-[--ink] cursor-pointer"
            aria-label="Skip tour"
          >
            <span>Skip</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-1">
          <h3 className="font-semibold text-sm text-[--ink]">{currentStep.title}</h3>
          <p className="text-xs text-[--ink-2] leading-relaxed">{currentStep.text}</p>
        </div>

        <div className="flex items-center justify-between pt-1 gap-2">
          {currentStepIdx > 0 ? (
            <Button size="sm" variant="secondary" onClick={handlePrev}>
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </Button>
          ) : (
            <span />
          )}

          <Button size="sm" onClick={handleNext} className="ml-auto">
            <span>{isLast ? 'Done' : 'Next'}</span>
            {isLast ? <Check className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
          </Button>
        </div>
      </div>
    </div>
  );
};
