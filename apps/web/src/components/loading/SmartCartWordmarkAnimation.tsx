import React, { useEffect, useRef, useState } from 'react';
import { SMARTCART_WORDMARK_PATHS } from './smartcartWordmarkPaths';

export interface SmartCartWordmarkAnimationProps {
  className?: string;
  /** Optional static stage preview (1 = Stroke Draw, 2 = Progressive Reveal, 3 = Near Complete, 4 = Complete). */
  stage?: 1 | 2 | 3 | 4;
  /** Optional callback fired once Stage 4 (complete original wordmark) is settled. */
  onSequenceComplete?: () => void;
}

const STAGE_PROGRESS_CUTOFF: Record<1 | 2 | 3 | 4, number> = {
  1: 3, // S M black/white draw, rest hidden
  2: 5, // S M A R black, T drawing
  3: 8, // S M A R T C A black, R T glowing
  4: 9, // Complete black SMARTCART
};

/**
 * 4-stage animated SMARTCART wordmark driven by the exact vector contours
 * from `/assets/smartcart-wordmark.svg` (`viewBox="0 0 598 82"`).
 * Draws each glyph cleanly left-to-right from crisp white stroke (#FFFFFF)
 * into pure black ink (#000000), settling identically onto the supplied SVG asset.
 */
export const SmartCartWordmarkAnimation: React.FC<SmartCartWordmarkAnimationProps> = ({
  className = 'w-[min(82vw,340px)] sm:w-[440px]',
  stage,
  onSequenceComplete,
}) => {
  const [revealFinal, setRevealFinal] = useState(stage === 4);
  const onSequenceCompleteRef = useRef(onSequenceComplete);
  onSequenceCompleteRef.current = onSequenceComplete;

  useEffect(() => {
    if (stage !== undefined) {
      setRevealFinal(stage === 4);
      return;
    }

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      setRevealFinal(true);
      onSequenceCompleteRef.current?.();
      return;
    }

    const revealTimer = window.setTimeout(() => {
      setRevealFinal(true);
    }, 1160);

    const completeTimer = window.setTimeout(() => {
      onSequenceCompleteRef.current?.();
    }, 1340);

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(completeTimer);
    };
  }, [stage]);

  const staticCutoff = stage !== undefined ? STAGE_PROGRESS_CUTOFF[stage] : null;

  return (
    <div
      className={`relative aspect-[598/82] select-none ${className}`}
      role="img"
      aria-label="SMARTCART"
    >
      {/* Stages 1–3: Left-to-right vector stroke draw using exact official glyph contours */}
      <svg
        viewBox="0 0 598 82"
        className={`w-full h-full transition-opacity duration-200 ${
          revealFinal ? 'opacity-0' : 'opacity-100'
        }`}
        aria-hidden="true"
      >
        {SMARTCART_WORDMARK_PATHS.map((glyph, idx) => {
          if (staticCutoff !== null) {
            if (idx > staticCutoff) return null;
            const isLeading = stage !== 4 && idx >= staticCutoff - 1;
            return (
              <path
                key={`${glyph.letter}-${idx}`}
                d={glyph.d}
                fillRule="evenodd"
                fill={isLeading ? '#FFFFFF' : '#000000'}
                stroke={isLeading ? '#FFFFFF' : 'none'}
                strokeWidth={isLeading ? 1.2 : 0}
              />
            );
          }

          return (
            <path
              key={`${glyph.letter}-${idx}`}
              d={glyph.d}
              pathLength={100}
              fillRule="evenodd"
              strokeWidth={1.35}
              strokeLinejoin="round"
              strokeLinecap="round"
              className="smartcart-glyph-path"
              style={{ animationDelay: `${idx * 68}ms` }}
            />
          );
        })}
      </svg>

      {/* Stage 4: Exact official SMARTCART vector wordmark lockup */}
      <img
        src="/assets/smartcart-wordmark.svg"
        alt="SMARTCART"
        className={`absolute inset-0 w-full h-full object-contain pointer-events-none transition-opacity duration-200 ${
          revealFinal ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
