import React, { useEffect, useState } from 'react';

interface WordmarkGlyph {
  d: string;
  dash: number;
  delayMs: number;
}

/**
 * Exact coordinate-matched single-stroke paths tracing `/assets/smartcart-wordmark.svg`
 * (`viewBox="0 0 598 82"`), drawing smoothly left-to-right from Stage 1 -> Stage 4.
 */
const SMARTCART_GLYPHS: WordmarkGlyph[] = [
  // S
  {
    d: 'M 51 14 C 44 9, 25 8, 17 14 C 9 20, 10 33, 21 37 L 43 43 C 54 47, 55 61, 46 67 C 37 73, 17 72, 10 64',
    dash: 170,
    delayMs: 0,
  },
  // M
  {
    d: 'M 73.5 73 L 73.5 14 C 73.5 10, 75 10, 77 14 L 104.5 62 L 132 14 C 134 10, 135.5 10, 135.5 14 L 135.5 73',
    dash: 250,
    delayMs: 65,
  },
  // A
  {
    d: 'M 152.5 73 L 182.5 11 L 212.5 73',
    dash: 145,
    delayMs: 130,
  },
  // R
  {
    d: 'M 229.5 73 L 229.5 10 L 254 10 C 268 10, 275 18, 275 29.5 C 275 41, 268 49.5, 254 49.5 L 229.5 49.5 M 258 50 L 275.5 73',
    dash: 205,
    delayMs: 195,
  },
  // T
  {
    d: 'M 284 9.5 L 335 9.5 M 309.5 9.5 L 309.5 73',
    dash: 120,
    delayMs: 260,
  },
  // C
  {
    d: 'M 397 17 C 389 10, 376 8.5, 365 11 C 350 15, 343.5 27, 343.5 40.5 C 343.5 54, 350 66, 365 70 C 376 72.5, 389 71, 397 64',
    dash: 175,
    delayMs: 325,
  },
  // A
  {
    d: 'M 406.5 73 L 436.5 11 L 466.5 73',
    dash: 145,
    delayMs: 390,
  },
  // R
  {
    d: 'M 483.5 73 L 483.5 10 L 508 10 C 522 10, 529 18, 529 29.5 C 529 41, 522 49.5, 508 49.5 L 483.5 49.5 M 512 50 L 529.5 73',
    dash: 205,
    delayMs: 455,
  },
  // T
  {
    d: 'M 538 9.5 L 589 9.5 M 563.5 9.5 L 563.5 73',
    dash: 120,
    delayMs: 520,
  },
];

export interface SmartCartWordmarkAnimationProps {
  className?: string;
  /** Optional callback fired once Stage 4 (complete original wordmark) is settled. */
  onSequenceComplete?: () => void;
}

/**
 * 4-stage animated SMARTCART wordmark (Stroke Draw -> Progressive Reveal -> Near Complete -> Exact Supplied Vector Logo).
 */
export const SmartCartWordmarkAnimation: React.FC<SmartCartWordmarkAnimationProps> = ({
  className = 'w-[min(82vw,340px)] sm:w-[380px]',
  onSequenceComplete,
}) => {
  const [revealFinal, setRevealFinal] = useState(false);
  const onSequenceCompleteRef = React.useRef(onSequenceComplete);
  onSequenceCompleteRef.current = onSequenceComplete;

  useEffect(() => {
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
    }, 760);

    const completeTimer = window.setTimeout(() => {
      onSequenceCompleteRef.current?.();
    }, 1050);

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(completeTimer);
    };
  }, []);

  return (
    <div
      className={`relative aspect-[598/82] select-none ${className}`}
      role="img"
      aria-label="SMARTCART"
    >
      {/* Stage 1-3: Left-to-right SVG single-stroke drawing layer */}
      <svg
        viewBox="0 0 598 82"
        className={`w-full h-full transition-opacity duration-300 ${
          revealFinal ? 'opacity-0' : 'opacity-100'
        }`}
        fill="none"
        aria-hidden="true"
      >
        {SMARTCART_GLYPHS.map((glyph, idx) => (
          <path
            key={idx}
            d={glyph.d}
            stroke="#000000"
            strokeWidth={3.4}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="smartcart-stroke-glyph"
            style={
              {
                '--sc-dash': String(glyph.dash),
                animationDelay: `${glyph.delayMs}ms`,
              } as React.CSSProperties
            }
          />
        ))}
      </svg>

      {/* Stage 4: Exact original SMARTCART vector wordmark */}
      <img
        src="/assets/smartcart-wordmark.svg"
        alt="SMARTCART"
        className={`absolute inset-0 w-full h-full object-contain pointer-events-none transition-opacity duration-300 ${
          revealFinal ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
