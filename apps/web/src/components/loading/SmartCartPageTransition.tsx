import React from 'react';

export interface SmartCartPageTransitionProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Lightweight, zero-delay page transition wrapper (respects prefers-reduced-motion).
 */
export const SmartCartPageTransition: React.FC<SmartCartPageTransitionProps> = ({
  children,
  className = '',
}) => {
  return <div className={`smartcart-page-enter ${className}`}>{children}</div>;
};
