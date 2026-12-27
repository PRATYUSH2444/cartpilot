import React from 'react';
import { SmartCartCircularLoader, CircularLoaderTone } from './SmartCartCircularLoader';

export interface SmartCartButtonLoaderProps {
  label?: string;
  tone?: CircularLoaderTone;
  className?: string;
}

/**
 * Compact inline loader for Add to Cart, Save, Checkout, and Auth buttons.
 */
export const SmartCartButtonLoader: React.FC<SmartCartButtonLoaderProps> = ({
  label,
  tone = 'default',
  className = '',
}) => (
  <span className={`inline-flex items-center justify-center gap-2 ${className}`}>
    <SmartCartCircularLoader size="sm" tone={tone} />
    {label && <span>{label}</span>}
  </span>
);
