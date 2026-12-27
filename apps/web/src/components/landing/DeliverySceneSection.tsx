import React, { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { DELIVERY_SLOTS, SlotId } from '../../config/deliverySlots';

export const DeliverySceneSection: React.FC = () => {
  // Strictly local UI state: never modifies [data-landing-theme] or global site theme
  const [slot, setSlot] = useState<SlotId>('morning');
  const isMorning = slot === 'morning';

  const morningSlot = DELIVERY_SLOTS[0]?.timeRange ?? '6:00 AM – 10:00 AM';
  const eveningSlot = DELIVERY_SLOTS[1]?.timeRange ?? '5:00 PM – 9:00 PM';

  return (
    <section
      id="delivery"
      aria-labelledby="delivery-scene-heading"
      className="py-12 sm:py-16 border-t border-lp-line"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Column — Narrative + Slot Switch */}
        <div className="lg:col-span-5 space-y-4">
          <h2
            id="delivery-scene-heading"
            className="font-lp-heading font-bold tracking-[-0.02em] text-2xl sm:text-3xl text-lp-text"
          >
            Tomorrow morning or tomorrow evening.
          </h2>
          <p className="text-sm sm:text-base text-lp-muted leading-relaxed">
            Every CartPilot order schedules directly into tomorrow’s morning or evening window from
            your hub, with no rush promises or unverified countdowns.
          </p>

          {/* Local Morning / Evening Switch (isolated from global theme) */}
          <div
            role="group"
            aria-label="Preview next-day delivery window"
            className="inline-flex items-center p-1 rounded-xl border border-lp-line bg-lp-surface"
          >
            <button
              type="button"
              onClick={() => setSlot('morning')}
              aria-pressed={isMorning}
              className={`inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-medium transition-colors tabular-nums ${
                isMorning
                  ? 'bg-lp-primary text-lp-on-primary font-semibold'
                  : 'text-lp-muted hover:text-lp-text'
              }`}
            >
              <Sun className="w-4 h-4" aria-hidden="true" />
              <span>Morning ({morningSlot})</span>
            </button>
            <button
              type="button"
              onClick={() => setSlot('evening')}
              aria-pressed={!isMorning}
              className={`inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-medium transition-colors tabular-nums ${
                !isMorning
                  ? 'bg-lp-primary text-lp-on-primary font-semibold'
                  : 'text-lp-muted hover:text-lp-text'
              }`}
            >
              <Moon className="w-4 h-4" aria-hidden="true" />
              <span>Evening ({eveningSlot})</span>
            </button>
          </div>
        </div>

        {/* Right Column — Scoped Sunrise-to-Night Horizon Card */}
        <div className="lg:col-span-7">
          <div
            data-delivery-scene={slot}
            className="rounded-2xl border p-6 sm:p-8 transition-colors duration-500 motion-reduce:transition-none overflow-hidden"
            style={{
              backgroundColor: 'var(--scene-bg)',
              color: 'var(--scene-text)',
              borderColor: 'var(--scene-border)',
            }}
          >
            {/* Single Arc SVG + Sun/Moon Motion */}
            <div className="relative h-36 sm:h-44 flex items-end justify-between pb-4">
              <svg
                viewBox="0 0 400 120"
                className="w-full h-full overflow-visible"
                aria-hidden="true"
              >
                {/* Dotted Horizon Arc */}
                <path
                  d="M 28 106 Q 200 -24 372 106"
                  fill="none"
                  stroke="var(--scene-arc)"
                  strokeWidth="2"
                  strokeDasharray="5 6"
                />
                {/* Horizon baseline */}
                <line
                  x1="12"
                  y1="106"
                  x2="388"
                  y2="106"
                  stroke="var(--scene-border)"
                  strokeWidth="1.5"
                />

                {/* Sun to Moon moving cleanly along the arc */}
                <g
                  className="transition-transform duration-500 ease-out motion-reduce:transition-none"
                  style={{
                    transform: isMorning ? 'translate(88px, 44px)' : 'translate(312px, 44px)',
                  }}
                >
                  <circle cx="0" cy="0" r="20" fill="var(--scene-orb-ring)" />
                  <circle cx="0" cy="0" r="11" fill="var(--scene-orb)" />
                </g>
              </svg>
            </div>

            {/* Scene Readout */}
            <div
              className="rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition-colors duration-300 motion-reduce:transition-none"
              style={{
                backgroundColor: 'var(--scene-surface)',
                borderColor: 'var(--scene-border)',
              }}
            >
              <div>
                <p className="font-lp-heading font-semibold text-base">
                  {isMorning ? 'Tomorrow morning slot' : 'Tomorrow evening slot'}
                </p>
                <p className="text-xs sm:text-sm" style={{ color: 'var(--scene-muted)' }}>
                  {isMorning
                    ? 'Fresh milk, paneer, and vegetables stocked early for breakfast prep.'
                    : 'Scheduled arrival before dinner prep, packed and dispatched from your hub.'}
                </p>
              </div>
              <span className="font-lp-heading font-bold text-sm sm:text-base tabular-nums shrink-0">
                {isMorning ? morningSlot : eveningSlot}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default DeliverySceneSection;
