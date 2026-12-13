import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, FileText } from 'lucide-react';

interface LegalPageProps {
  doc: 'privacy' | 'terms';
}

export const LegalPage: React.FC<LegalPageProps> = ({ doc }) => {
  const isPrivacy = doc === 'privacy';

  return (
    <div className="min-h-screen bg-bg text-ink px-4 py-8 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-line pb-4">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 text-xs font-semibold text-mut hover:text-ink transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to CartPilot</span>
          </Link>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link
              to="/privacy"
              className={isPrivacy ? 'text-brand font-bold' : 'text-mut hover:text-ink'}
            >
              Privacy Policy
            </Link>
            <span className="text-line">|</span>
            <Link
              to="/terms"
              className={!isPrivacy ? 'text-brand font-bold' : 'text-mut hover:text-ink'}
            >
              Terms of Service
            </Link>
          </div>
        </div>

        <article className="p-6 sm:p-8 rounded-2xl bg-surface border border-line space-y-6 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
              {isPrivacy ? <Shield className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-heading font-bold text-ink">
                {isPrivacy
                  ? 'CartPilot Privacy & Data Protection Policy'
                  : 'CartPilot Terms of Service'}
              </h1>
              <p className="text-xs text-mut">
                Effective Date: 2026 · Governed by DPDP Act, 2023 (India)
              </p>
            </div>
          </div>

          {isPrivacy ? (
            <div className="space-y-4 text-sm text-mut leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-ink">1. Data We Collect</h2>
                <p>
                  CartPilot collects your name, verified phone number, delivery addresses,
                  serviceable PIN code, order history, and policy mandate preferences strictly to
                  operate Dark Store quick-commerce fulfillment and AI-assisted grocery planning.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-ink">2. Supplier PII Shielding</h2>
                <p>
                  Under CartPilot&apos;s Dark Store fulfillment model, merchant suppliers never
                  receive customer phone numbers, residential street addresses, or personal order
                  receipts. Handover verification is gated by 4-digit HMAC-hashed OTPs held
                  exclusively for the customer and verified at delivery.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-ink">
                  3. Payments, Wallet Ledger & Retention
                </h2>
                <p>
                  All card/UPI checkouts process over TLS via Razorpay with HMAC-SHA256
                  verification. Wallet credits, refunds, and immutable audit logs are stored in
                  integer paise and protected with token-versioned access and HTTP-only refresh
                  sessions.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-4 text-sm text-mut leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-ink">1. Dark Store Fulfilment & Cutoffs</h2>
                <p>
                  CartPilot operates pure-vegetarian Dark Store grocery fulfillment. Orders placed
                  prior to 2:00 PM IST qualify for Same-Day Evening delivery (5:00–9:00 PM IST);
                  subsequent orders schedule for Next-Day Morning delivery (6:00–10:00 AM IST).
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-ink">
                  2. Cancellations, Short-Picks & Substitutions
                </h2>
                <p>
                  Pre-dispatch cancellations and approved lower-priced substitutions automatically
                  trigger idempotent refunds for the price delta to your CartPilot Wallet or
                  original online payment instrument.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-ink">3. Merchant Compliance</h2>
                <p>
                  Registered supplier partners certify 100% pure-vegetarian sourcing, maintain valid
                  FSSAI &amp; GSTIN registrations, and submit catalog proposals for Admin review
                  prior to Dark Store activation.
                </p>
              </section>
            </div>
          )}
        </article>
      </div>
    </div>
  );
};
