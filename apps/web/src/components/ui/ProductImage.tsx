import React, { useState, useEffect } from 'react';
import {
  Apple,
  Carrot,
  Coffee,
  Cookie,
  Croissant,
  Flame,
  Milk,
  Package,
  ShoppingBasket,
  Sparkles,
  Wheat,
} from 'lucide-react';

export interface ProductImageProps {
  src?: string;
  alt: string;
  category?: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}

function getCategoryVisual(category?: string): {
  icon: React.ComponentType<{ className?: string }>;
  bgClass: string;
  iconClass: string;
} {
  const c = (category || '').toUpperCase();
  if (c.includes('VEGETABLE')) {
    return {
      icon: Carrot,
      bgClass: 'bg-emerald-50 dark:bg-emerald-950/40',
      iconClass: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  if (c.includes('FRUIT')) {
    return {
      icon: Apple,
      bgClass: 'bg-rose-50 dark:bg-rose-950/40',
      iconClass: 'text-rose-600 dark:text-rose-400',
    };
  }
  if (c.includes('DAIRY')) {
    return {
      icon: Milk,
      bgClass: 'bg-sky-50 dark:bg-sky-950/40',
      iconClass: 'text-sky-600 dark:text-sky-400',
    };
  }
  if (c.includes('GRAIN') || c.includes('PULSE') || c.includes('ATTA')) {
    return {
      icon: Wheat,
      bgClass: 'bg-amber-50 dark:bg-amber-950/40',
      iconClass: 'text-amber-700 dark:text-amber-400',
    };
  }
  if (c.includes('SPICE') || c.includes('OIL') || c.includes('MASALA')) {
    return {
      icon: Flame,
      bgClass: 'bg-orange-50 dark:bg-orange-950/40',
      iconClass: 'text-orange-600 dark:text-orange-400',
    };
  }
  if (c.includes('BAKERY')) {
    return {
      icon: Croissant,
      bgClass: 'bg-yellow-50 dark:bg-yellow-950/40',
      iconClass: 'text-yellow-700 dark:text-yellow-400',
    };
  }
  if (c.includes('SNACK')) {
    return {
      icon: Cookie,
      bgClass: 'bg-violet-50 dark:bg-violet-950/40',
      iconClass: 'text-violet-600 dark:text-violet-400',
    };
  }
  if (c.includes('DRINK') || c.includes('JUICE')) {
    return {
      icon: Coffee,
      bgClass: 'bg-cyan-50 dark:bg-cyan-950/40',
      iconClass: 'text-cyan-600 dark:text-cyan-400',
    };
  }
  if (c.includes('CARE') || c.includes('HOUSEHOLD')) {
    return {
      icon: Sparkles,
      bgClass: 'bg-teal-50 dark:bg-teal-950/40',
      iconClass: 'text-teal-600 dark:text-teal-400',
    };
  }
  if (c.includes('BABY') || c.includes('PET')) {
    return {
      icon: Package,
      bgClass: 'bg-pink-50 dark:bg-pink-950/40',
      iconClass: 'text-pink-600 dark:text-pink-400',
    };
  }
  return { icon: ShoppingBasket, bgClass: 'bg-[var(--surface-2)]', iconClass: 'text-[var(--mut)]' };
}

export const ProductImage: React.FC<ProductImageProps> = ({
  src,
  alt,
  category,
  className = '',
  sizes,
  priority = false,
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    const visual = getCategoryVisual(category);
    const Icon = visual.icon;
    const initials = alt
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');

    const hasExplicitSize = /\b(?:w-|h-|size-)/.test(className);
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${hasExplicitSize ? '' : 'w-full h-full'} flex flex-col items-center justify-center gap-1.5 p-2 select-none ${visual.bgClass} ${className}`}
      >
        <Icon className={`w-7 h-7 ${visual.iconClass}`} />
        <span className="text-[11px] font-semibold text-[var(--mut)] tracking-tight line-clamp-1">
          {initials || alt.slice(0, 12)}
        </span>
      </div>
    );
  }

  const hasExplicitSize = /\b(?:w-|h-|size-)/.test(className);
  return (
    <img
      src={src}
      alt={alt}
      sizes={sizes}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setHasError(true)}
      className={`${hasExplicitSize ? '' : 'w-full h-full'} object-cover ${className}`}
    />
  );
};
