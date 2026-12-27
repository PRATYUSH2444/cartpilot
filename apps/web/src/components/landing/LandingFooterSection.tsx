import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { buildShopHandoffUrl, savePendingShopHandoff } from '../../utils/shopHandoff';

interface LandingFooterSectionProps {
  pincode: string | null;
}

export const LandingFooterSection: React.FC<LandingFooterSectionProps> = ({ pincode }) => {
  const planHref = buildShopHandoffUrl({ tab: 'assistant', pincode });
  const browseHref = buildShopHandoffUrl({ tab: 'browse', pincode });

  const handlePersistPincode = (tab: 'assistant' | 'browse') => {
    if (pincode) {
      savePendingShopHandoff({ tab, pincode });
    }
  };

  return (
    <footer className="border-t border-lp-line bg-lp-surface">
      {/* Final Call Band */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 py-12 sm:py-16 border-b border-lp-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
        <div className="space-y-1.5">
          <h2 className="font-lp-heading font-bold tracking-[-0.02em] text-2xl sm:text-3xl text-lp-text">
            What’s for dinner tomorrow?
          </h2>
          <p className="text-sm sm:text-base text-lp-muted">
            Type any dish in English or Hinglish and preview live packs from your local hub.
          </p>
        </div>

        <Link
          to={planHref}
          onClick={() => handlePersistPincode('assistant')}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm sm:text-base font-semibold shrink-0 transition-colors"
        >
          <span>Plan a meal</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>

      {/* Footer Navigation (Verified Existing Routes Only; Single Merchant Link) */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 py-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6 text-sm">
        <div className="flex items-center gap-2.5">
          <span className="font-lp-heading font-bold text-base text-lp-text">CartPilot</span>
          <span className="text-xs text-lp-muted">Next-day local hub groceries</span>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link
            to={browseHref}
            onClick={() => handlePersistPincode('browse')}
            className="text-lp-muted hover:text-lp-primary transition-colors min-h-[40px] inline-flex items-center"
          >
            Shop
          </Link>
          <Link
            to="/shopper?tab=account"
            className="text-lp-muted hover:text-lp-primary transition-colors min-h-[40px] inline-flex items-center"
          >
            Support
          </Link>
          <Link
            to="/become-merchant"
            className="text-lp-muted hover:text-lp-primary transition-colors min-h-[40px] inline-flex items-center"
          >
            Become a merchant
          </Link>
          <Link
            to="/privacy"
            className="text-lp-muted hover:text-lp-primary transition-colors min-h-[40px] inline-flex items-center"
          >
            Privacy
          </Link>
          <Link
            to="/terms"
            className="text-lp-muted hover:text-lp-primary transition-colors min-h-[40px] inline-flex items-center"
          >
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
};

export default LandingFooterSection;
