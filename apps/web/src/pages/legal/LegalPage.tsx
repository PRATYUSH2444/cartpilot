import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, FileText } from 'lucide-react';

interface LegalPageProps {
  doc: 'privacy' | 'terms';
}

export const LegalPage: React.FC<LegalPageProps> = ({ doc }) => {
  const isPrivacy = doc === 'privacy';

  return (
    <div className="min-h-dvh bg-[--bg] text-[--ink] px-4 py-8 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-[--line] pb-4 gap-3 flex-wrap">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[--mut] hover:text-[--ink] transition-colors min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to CartPilot</span>
          </Link>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link
              to="/privacy"
              className={`min-h-[40px] flex items-center ${
                isPrivacy ? 'text-[--brand] font-bold' : 'text-[--mut] hover:text-[--ink]'
              }`}
            >
              Privacy Policy
            </Link>
            <span className="text-[--line]">|</span>
            <Link
              to="/terms"
              className={`min-h-[40px] flex items-center ${
                !isPrivacy ? 'text-[--brand] font-bold' : 'text-[--mut] hover:text-[--ink]'
              }`}
            >
              Terms of Service
            </Link>
          </div>
        </div>

        <article className="p-6 sm:p-8 rounded-[--r-lg] bg-[--surface] border border-[--line] space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center shrink-0">
              {isPrivacy ? <Shield className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[--ink]">
                {isPrivacy
                  ? 'CartPilot Privacy & Data Protection Policy'
                  : 'CartPilot Terms of Service'}
              </h1>
              <p className="text-xs text-[--mut]">
                Effective Date: 2026 · Governed by DPDP Act, 2023 (India)
              </p>
            </div>
          </div>

          {isPrivacy ? (
            <div className="space-y-4 text-sm text-[--mut] leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-[--ink]">1. Data We Collect</h2>
                <p>
                  CartPilot collects your name, verified phone number, delivery addresses,
                  serviceable PIN code, order history, and spending limit preferences strictly to
                  operate grocery fulfillment and AI-assisted shopping.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-[--ink]">2. Supplier PII Shielding</h2>
                <p>
                  Under CartPilot&apos;s warehouse fulfillment model, merchant suppliers never
                  receive customer phone numbers, residential street addresses, or personal order
                  receipts. Handover verification is protected by 4-digit OTP codes verified at
                  delivery.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-[--ink]">
                  3. Payments, Wallet Ledger &amp; Retention
                </h2>
                <p>
                  All card and UPI checkouts process securely via Razorpay. Wallet credits, refunds,
                  and immutable audit logs are stored accurately in paise and protected with secure
                  HTTP-only refresh sessions.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-4 text-sm text-[--mut] leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-[--ink]">1. Scheduled Next-Day Delivery</h2>
                <p>
                  CartPilot operates scheduled next-day grocery delivery in two windows: Morning
                  (6:00 AM – 10:00 AM IST) and Evening (5:00 PM – 9:00 PM IST). You select your
                  delivery slot during checkout.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-[--ink]">
                  2. Cancellations, Short-Picks &amp; Substitutions
                </h2>
                <p>
                  Pre-dispatch cancellations and approved lower-priced substitutions automatically
                  trigger refunds for the price difference to your CartPilot Wallet or original
                  online payment method.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-bold text-[--ink]">3. Merchant Compliance</h2>
                <p>
                  Registered supplier partners maintain valid FSSAI and GSTIN registrations and
                  submit product proposals for review before listing.
                </p>
              </section>
            </div>
          )}
        </article>
      </div>
    </div>
  );
};
