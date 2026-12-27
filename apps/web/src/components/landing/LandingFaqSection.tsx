import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { LANDING_FAQ_ITEMS } from './landingPresets';

export const LandingFaqSection: React.FC = () => {
  const [openId, setOpenId] = useState<string | null>(LANDING_FAQ_ITEMS[0]?.id ?? null);

  const toggle = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="py-12 sm:py-16 border-t border-lp-line"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <div className="lg:col-span-5 space-y-2.5">
          <h2
            id="faq-heading"
            className="font-lp-heading font-bold tracking-[-0.02em] text-2xl sm:text-3xl text-lp-text"
          >
            Common questions
          </h2>
          <p className="text-sm sm:text-base text-lp-muted leading-relaxed">
            Straight answers about next-day delivery slots, stock checks, fees, and payments.
          </p>
        </div>

        <div className="lg:col-span-7 divide-y divide-lp-line rounded-2xl border border-lp-line bg-lp-surface shadow-lp-card">
          {LANDING_FAQ_ITEMS.map((item) => {
            const isOpen = openId === item.id;
            const panelId = `faq-panel-${item.id}`;
            return (
              <div key={item.id}>
                <h3>
                  <button
                    type="button"
                    onClick={() => toggle(item.id)}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    className="w-full min-h-[56px] px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-lp-bg/50 transition-colors"
                  >
                    <span className="font-lp-heading font-semibold text-sm sm:text-base text-lp-text">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-lp-primary shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </h3>
                {isOpen && (
                  <div
                    id={panelId}
                    className="px-5 pb-4 text-xs sm:text-sm text-lp-muted leading-relaxed"
                  >
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default LandingFaqSection;
