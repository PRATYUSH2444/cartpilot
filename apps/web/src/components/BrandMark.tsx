import React from 'react';

type LogoSize = 'xs' | 'sm' | 'md' | 'lg';

interface SmartCartLogoProps {
  size?: LogoSize;
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<LogoSize, { box: string; img: string }> = {
  xs: { box: 'px-2 py-1 rounded-md', img: 'h-3.5 w-auto' },
  sm: { box: 'px-2.5 py-1.5 rounded-lg', img: 'h-4 w-auto' },
  md: { box: 'px-3 py-1.5 rounded-xl', img: 'h-5 w-auto' },
  lg: { box: 'px-4 py-2 rounded-xl', img: 'h-6 w-auto' },
};

/**
 * Primary SMARTCART yellow-background brand wordmark.
 * Uses the exact supplied vector SVG on #FFD500 clear-space backing without distortion or recoloring.
 */
export const SmartCartLogo: React.FC<SmartCartLogoProps> = ({
  size = 'sm',
  className = '',
  alt = 'SMARTCART',
}) => {
  const styles = SIZE_CLASSES[size];
  return (
    <span
      className={`inline-flex items-center justify-center bg-[#FFD500] shrink-0 select-none ${styles.box} ${className}`}
    >
      <img
        src="/assets/smartcart-wordmark.svg"
        alt={alt}
        className={`${styles.img} object-contain block pointer-events-none`}
      />
    </span>
  );
};

interface SmartCartIconProps {
  className?: string;
  alt?: string;
}

/**
 * Compact square SMARTCART monogram icon (#FFD500 + #000000 SC vector).
 */
export const SmartCartIcon: React.FC<SmartCartIconProps> = ({
  className = 'w-8 h-8 rounded-lg',
  alt = 'SMARTCART',
}) => (
  <img
    src="/favicon.svg"
    alt={alt}
    className={`object-contain shrink-0 select-none block ${className}`}
  />
);
