import React from 'react';
import { motion } from 'motion/react';

export interface BottomNavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  activeIcon?: React.ReactNode;
  badgeCount?: number;
  showDot?: boolean;
  testId?: string;
  dataTour?: string;
  ariaLabel?: string;
}

export interface BottomNavProps {
  items: BottomNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel?: string;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  items,
  activeId,
  onSelect,
  ariaLabel = 'Bottom Navigation',
}) => {
  return (
    <nav
      role="tablist"
      aria-label={ariaLabel}
      data-tour="bottom-nav"
      className="w-full bg-[var(--surface)] border-t border-[var(--line)] select-none"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="max-w-lg mx-auto h-[var(--bottom-nav-h,64px)] flex items-center justify-around px-1">
        {items.map((item) => {
          const isActive = item.id === activeId;
          const badge = item.badgeCount || 0;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={item.ariaLabel || item.label}
              data-testid={item.testId}
              data-tour={item.dataTour}
              onClick={() => onSelect(item.id)}
              className={[
                'flex-1 min-w-0 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 relative',
                'transition-colors cursor-pointer active:scale-95',
                isActive
                  ? 'text-[var(--primary-text)] font-semibold'
                  : 'text-[var(--mut)] hover:text-[var(--ink)] font-medium',
              ].join(' ')}
            >
              <div className="relative flex items-center justify-center w-12 h-7 rounded-full">
                {isActive && (
                  <motion.span
                    layoutId="bottom-nav-pill"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-full bg-[var(--primary-soft)] ring-1 ring-[var(--primary)]/30"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 flex items-center justify-center">
                  {isActive && item.activeIcon ? item.activeIcon : item.icon}
                </span>

                {badge > 0 && (
                  <motion.span
                    key={badge}
                    initial={{ scale: 0.8 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.16 }}
                    className="absolute -top-0.5 -right-0.5 z-20 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-[12px] leading-none font-bold tabular-nums flex items-center justify-center"
                  >
                    {badge > 99 ? '99+' : badge}
                  </motion.span>
                )}

                {item.showDot && badge === 0 && (
                  <span
                    className="absolute top-0.5 right-2 z-20 w-2 h-2 rounded-full bg-[var(--offer)]"
                    aria-hidden="true"
                  />
                )}
              </div>
              <span className="text-[10.5px] min-[360px]:text-[11.5px] sm:text-[12px] tracking-[-0.02em] min-[360px]:tracking-normal leading-tight whitespace-nowrap truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
