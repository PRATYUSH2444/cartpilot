import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  subtle?: boolean;
  floating?: boolean;
}

const PADDING_MAP = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5 sm:p-6',
};

export const Card: React.FC<CardProps> = ({
  padding = 'md',
  subtle = false,
  floating = false,
  className = '',
  children,
  ...rest
}) => {
  return (
    <div
      className={[
        'rounded-[var(--r-card)] border border-[var(--line)]',
        subtle ? 'bg-[var(--surface-2)]' : 'bg-[var(--surface)]',
        floating ? 'shadow-[var(--shadow-float)]' : '',
        PADDING_MAP[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
};
