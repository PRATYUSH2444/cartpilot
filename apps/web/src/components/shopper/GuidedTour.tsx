import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ArrowRight, ArrowLeft, X, Sparkles, Check } from 'lucide-react';

export interface TourStep {
  targetAttr: string;
  title: string;
  text: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    targetAttr: 'search',
    title: 'Smart Product Search',
    text: 'Find fresh 100% vegetarian produce, daily essentials, or pantry staples in seconds.',
  },
  {
    targetAttr: 'delivery-location',
    title: 'Morning Delivery Point',
    text: 'Set your delivery location for guaranteed 6–10 AM fresh morning farm deliveries.',
  },
  {
    targetAttr: 'wallet',
    title: 'Wallet & Budget Guard',
    text: 'Fast 1-tap checkout protected by autonomous daily spending caps and anomaly alerts.',
  },
  {
    targetAttr: 'ai-assistant',
    title: 'AI Cooking Assistant',
    text: 'Tap this signature button to turn any dish into an instant ingredient cart or ask culinary questions.',
  },
  {
    targetAttr: 'cart',
    title: 'Instant Optimistic Cart',
    text: 'Zero-latency cart with instant steppers, live policy validation, and 1-tap checkout.',
  },
  {
    targetAttr: 'account',
    title: 'Account & Orders',
    text: 'Track live dispatches, review past orders, manage addresses, or replay this tour anytime.',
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
      // Ignore
    }
    onComplete();
  }, [onComplete, userId]);

  // Position recalculation for active target
  const updateTargetPosition = useCallback(
    (stepIdx: number) => {
      if (stepIdx >= TOUR_STEPS.length) {
        finishTour();
        return;
      }

      const step = TOUR_STEPS[stepIdx];
      // Find all matching elements and pick the currently visible one (mobile vs desktop)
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

      // Check if element or any of its ancestors is fixed/sticky (e.g., bottom tab bar or top header)
      const isFixed = (() => {
        let node: HTMLElement | null = el;
        while (node && node !== document.body) {
          const pos = window.getComputedStyle(node).position;
          if (pos === 'fixed' || pos === 'sticky') return true;
          node = node.parentElement;
        }
        return false;
      })();

      // Only scroll normal document-flow elements into view; NEVER scroll fixed bars
      if (!isFixed) {
        const curRect = el.getBoundingClientRect();
        if (curRect.top < 70 || curRect.bottom > window.innerHeight - 90) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        }
      }

      // Measure bounding rect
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
      const timeout = setTimeout(updateRect, 300);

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
      if (e.key === 'Escape') {
        finishTour();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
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
    if (currentStepIdx > 0) {
      setCurrentStepIdx((c) => c - 1);
    }
  };

  const currentStep = TOUR_STEPS[currentStepIdx];
  const isLast = currentStepIdx === TOUR_STEPS.length - 1;

  // Viewport measurements
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 380;

  // Spotlight Box padding & bounds
  const pad = 6;
  const spotlightTop = targetRect ? Math.max(2, targetRect.top - pad) : 0;
  const spotlightLeft = targetRect ? Math.max(2, targetRect.left - pad) : 0;
  const spotlightWidth = targetRect ? targetRect.width + pad * 2 : 0;
  const spotlightHeight = targetRect ? targetRect.height + pad * 2 : 0;

  // Target center
  const targetCenterY = targetRect ? targetRect.top + targetRect.height / 2 : viewportHeight / 2;
  const targetCenterX = targetRect ? targetRect.left + targetRect.width / 2 : viewportWidth / 2;
  const isTargetInUpperHalf = targetCenterY < viewportHeight * 0.52;

  // Tooltip dimensions & bounds
  const tooltipWidth = Math.min(340, viewportWidth - 28);
  const estimatedTooltipHeight = 180;

  let tooltipTop = 100;
  if (targetRect) {
    if (isTargetInUpperHalf) {
      // Position below target
      tooltipTop = Math.min(
        targetRect.top + targetRect.height + 14,
        viewportHeight - estimatedTooltipHeight - 16
      );
    } else {
      // Position above target
      tooltipTop = Math.max(16, targetRect.top - estimatedTooltipHeight - 14);
    }
  }

  // Horizontal clamping to keep card within viewport
  const tooltipLeft = targetRect
    ? Math.max(14, Math.min(targetCenterX - tooltipWidth / 2, viewportWidth - tooltipWidth - 14))
    : 14;

  // Arrow horizontal offset relative to tooltip card
  const arrowLeft = Math.max(18, Math.min(targetCenterX - tooltipLeft - 8, tooltipWidth - 34));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Guided Tour"
      className="fixed inset-0 z-50 pointer-events-auto select-none overflow-hidden"
    >
      {/* ── Dim Backdrop click-to-dismiss ── */}
      <div className="fixed inset-0 pointer-events-auto" onClick={finishTour} aria-hidden="true" />

      {/* ── Spotlight Frame with Cutout Mask Shadow ── */}
      {targetRect && (
        <>
          <div
            style={{
              position: 'fixed',
              top: `${spotlightTop}px`,
              left: `${spotlightLeft}px`,
              width: `${spotlightWidth}px`,
              height: `${spotlightHeight}px`,
              borderRadius: '18px',
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.72)',
              transition: 'all 300ms cubic-bezier(0.16, 1, 0.3, 1)',
              pointerEvents: 'none',
            }}
            className="border-2 border-emerald-400 dark:border-emerald-400 ring-4 ring-emerald-500/30 shadow-[0_0_24px_rgba(16,185,129,0.35)]"
          />

          {/* Interactive target click area: tapping highlighted element advances tour */}
          <div
            style={{
              position: 'fixed',
              top: `${spotlightTop}px`,
              left: `${spotlightLeft}px`,
              width: `${spotlightWidth}px`,
              height: `${spotlightHeight}px`,
              borderRadius: '18px',
              cursor: 'pointer',
            }}
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            title="Click to proceed"
            className="z-50 pointer-events-auto"
          />
        </>
      )}

      {/* ── Guided Tour Tooltip Card ── */}
      <div
        ref={tooltipRef}
        style={{
          position: 'fixed',
          top: `${tooltipTop}px`,
          left: `${tooltipLeft}px`,
          width: `${tooltipWidth}px`,
          transition:
            'top 300ms cubic-bezier(0.16, 1, 0.3, 1), left 300ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto relative bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 rounded-2xl shadow-2xl p-4 sm:p-4.5 space-y-3 z-50 text-[#18231F] dark:text-[#EAF1EC] animate-in zoom-in-95 duration-200"
      >
        {/* Caret / Pointer Arrow */}
        {targetRect && (
          <div
            style={{ left: `${arrowLeft}px` }}
            className={`absolute w-3.5 h-3.5 bg-white dark:bg-stone-900 border-stone-200/90 dark:border-stone-800 transform rotate-45 pointer-events-none ${
              isTargetInUpperHalf ? '-top-2 border-t border-l' : '-bottom-2 border-b border-r'
            }`}
          />
        )}

        {/* Header: Step Badge, Progress Dots & Skip Button */}
        <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-2.5">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/70 dark:border-emerald-800/60 text-[11px] font-extrabold text-emerald-800 dark:text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                Step {currentStepIdx + 1} of {TOUR_STEPS.length}
              </span>
            </div>

            {/* Progress Dots */}
            <div className="flex items-center gap-1">
              {TOUR_STEPS.map((_, i) => (
                <div
                  key={i}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    i === currentStepIdx
                      ? 'w-4.5 bg-emerald-600 dark:bg-emerald-400'
                      : i < currentStepIdx
                        ? 'w-1.5 bg-emerald-300 dark:bg-emerald-700'
                        : 'w-1.5 bg-stone-200 dark:bg-stone-700'
                  }`}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={finishTour}
            className="flex items-center gap-1 text-[11px] font-semibold text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer transition-colors p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800"
            aria-label="Skip tour"
          >
            <span>Skip</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Content */}
        <div className="space-y-1">
          <h3 className="font-heading font-extrabold text-sm text-stone-900 dark:text-white leading-tight">
            {currentStep.title}
          </h3>
          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed font-medium">
            {currentStep.text}
          </p>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between pt-1 gap-2">
          {/* Back Button */}
          {currentStepIdx > 0 ? (
            <button
              type="button"
              onClick={handlePrev}
              className="py-1.5 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
              aria-label="Previous step"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          ) : (
            <div className="w-1" />
          )}

          {/* Next / Done Button */}
          <button
            type="button"
            onClick={handleNext}
            className="py-1.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-heading font-bold text-xs shadow-sm shadow-emerald-700/20 transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ml-auto"
          >
            <span>{isLast ? 'Finish Tour' : 'Next'}</span>
            {isLast ? <Check className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
