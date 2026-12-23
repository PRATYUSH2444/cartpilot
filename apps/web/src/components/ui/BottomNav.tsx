import React from 'react';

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
      className="w-full bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--line)] select-none"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="max-w-lg mx-auto h-[var(--bottom-nav-h,64px)] flex items-center justify-around px-1.5">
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
                'flex-1 min-w-0 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1',
                'transition-colors cursor-pointer active:scale-95',
                isActive
                  ? 'text-[var(--brand)] font-semibold'
                  : 'text-[var(--mut)] hover:text-[var(--ink)] font-medium',
              ].join(' ')}
            >
              <div className="relative flex items-center justify-center w-11 h-7 rounded-full">
                {isActive && item.activeIcon ? item.activeIcon : item.icon}

                {badge > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] text-[10px] font-semibold tabular-nums flex items-center justify-center">
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}

                {item.showDot && badge === 0 && (
                  <span
                    className="absolute top-0.5 right-2 w-2 h-2 rounded-full bg-[var(--danger)]"
                    aria-hidden="true"
                  />
                )}
              </div>
              <span className="text-[11px] leading-none whitespace-nowrap truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
