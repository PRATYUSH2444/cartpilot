import { DELIVERY_SLOTS } from './deliverySlots';
import { PRICING_CONFIG } from './pricingConfig';
import { OFFICIAL_COUPONS } from './couponConfig';

export type LegalDocSlug = 'privacy' | 'terms' | 'refunds' | 'shipping';

export interface LegalPolicySection {
  heading: string;
  body: string;
}

export interface LegalPolicyDocument {
  slug: LegalDocSlug;
  route: `/${LegalDocSlug}`;
  navLabel: string;
  title: string;
  effectiveNote: string;
  summary: string;
  sections: LegalPolicySection[];
}

export interface BusinessDisclosureField {
  label: string;
  value: string;
  isMissing: boolean;
}

/**
 * Business & regulatory fields verified against codebase.
 * Any value not verified in the codebase is explicitly flagged TODO for pre-launch completion.
 */
export const BUSINESS_DISCLOSURE_FIELDS: BusinessDisclosureField[] = [
  {
    label: 'Legal entity name',
    value: 'TODO: Add registered legal entity name',
    isMissing: true,
  },
  {
    label: 'Registered office address',
    value: 'TODO: Add registered business street address',
    isMissing: true,
  },
  {
    label: 'Customer care email',
    value: 'TODO: Confirm official public care email (codebase fallback: support@cartpilot.in)',
    isMissing: true,
  },
  {
    label: 'Customer care phone',
    value: 'TODO: Add verified customer care phone number',
    isMissing: true,
  },
  {
    label: 'Grievance Officer',
    value: 'TODO: Add Grievance Officer name, designation, and contact email/phone',
    isMissing: true,
  },
  {
    label: 'FSSAI licence no.',
    value: 'TODO: Add central/state FSSAI licence number',
    isMissing: true,
  },
  {
    label: 'GSTIN',
    value: 'TODO: Add registered GSTIN',
    isMissing: true,
  },
];

const morningSlot = DELIVERY_SLOTS[0]?.timeRange ?? '6:00 AM – 10:00 AM';
const eveningSlot = DELIVERY_SLOTS[1]?.timeRange ?? '5:00 PM – 9:00 PM';
const welcomeCoupon = OFFICIAL_COUPONS[0];
const freshCoupon = OFFICIAL_COUPONS[1];

export const LEGAL_POLICIES: Record<LegalDocSlug, LegalPolicyDocument> = {
  privacy: {
    slug: 'privacy',
    route: '/privacy',
    navLabel: 'Privacy',
    title: 'Privacy Policy',
    effectiveNote: 'Draft reflecting live platform behaviour (needs legal review before launch)',
    summary:
      'How CartPilot collects, protects, and uses your phone number, addresses, and order history.',
    sections: [
      {
        heading: '1. Data We Collect',
        body: 'To deliver groceries and run CartPilot AI planning, we collect your +91 mobile number (verified via 6-digit OTP), display name, delivery address and serviceable pincode, AI meal prompts when signed in, order items, and support tickets you submit.',
      },
      {
        heading: '2. Supplier PII Shielding',
        body: 'Supplier partners stock our local hubs and never receive your phone number, street address, or personal order receipts. Doorstep delivery handover uses a 4-digit delivery OTP generated per order.',
      },
      {
        heading: '3. Payments, Wallet & Security',
        body: 'UPI, card, and NetBanking payments are processed via Razorpay; CartPilot stores order payment references, wallet ledger credits/debits in paise, and audit logs. Sessions use HTTP-only refresh cookies and in-memory access tokens.',
      },
      {
        heading: '4. Retention, Deletion & Contact',
        body: 'TODO: Specify exact retention schedules and verified DPDP Grievance Officer contact details prior to production launch.',
      },
    ],
  },
  terms: {
    slug: 'terms',
    route: '/terms',
    navLabel: 'Terms',
    title: 'Terms of Service',
    effectiveNote: 'Draft reflecting live platform behaviour (needs legal review before launch)',
    summary:
      'Account access, next-day hub delivery rules, AI assistance limits, pricing, and coupons.',
    sections: [
      {
        heading: '1. Eligibility & Account Sign-In',
        body: 'Shoppers sign in using a verified +91 Indian mobile number and a 6-digit OTP. You can browse products and preview dish lists without signing in; mobile verification is required before checkout.',
      },
      {
        heading: '2. AI Planning Scope',
        body: 'CartPilot AI prepares ingredient quantities and hub pack suggestions based on your prompt. Nothing is ordered, reserved, or charged unless you tap Place order at checkout.',
      },
      {
        heading: '3. Fees & Promotional Coupons',
        body: `Orders carry a ₹${PRICING_CONFIG.platformFee} handling fee. Baskets under ₹${PRICING_CONFIG.freeDeliveryThreshold} add ₹${PRICING_CONFIG.deliveryFee} delivery; baskets at or above ₹${PRICING_CONFIG.freeDeliveryThreshold} qualify for free delivery. Two single-use coupons exist: ${welcomeCoupon?.code ?? 'WELCOME'} (₹${welcomeCoupon?.discountAmount ?? 100} off ₹${welcomeCoupon?.minCartValue ?? 300}+ on first order) and ${freshCoupon?.code ?? 'FRESH50'} (₹${freshCoupon?.discountAmount ?? 50} off ₹${freshCoupon?.minCartValue ?? 399}+).`,
      },
      {
        heading: '4. Governing Law & Jurisdiction',
        body: 'Governed by the laws of India. TODO: Specify legal entity name and city of exclusive jurisdiction after business registration check.',
      },
    ],
  },
  refunds: {
    slug: 'refunds',
    route: '/refunds',
    navLabel: 'Refunds and Cancellation',
    title: 'Refunds and Cancellation Policy',
    effectiveNote: 'Draft reflecting live platform behaviour (needs legal review before launch)',
    summary:
      'When you can cancel an order, how item short-picks/substitutions work, and refund routing.',
    sections: [
      {
        heading: '1. Pre-Dispatch Cancellations',
        body: 'You can cancel an order before it leaves the local hub (while status is pending payment, paid, confirmed, accepted, preparing, packing, or packed). Once dispatched for delivery, self-serve cancellation is locked; raise a ticket via Support for help.',
      },
      {
        heading: '2. Short-Picks & Substitutions',
        body: 'If stock falls short during packing, our hub operator or AI/manual flow offers substitutions only with your approval. Approved lower-priced substitutions or cancelled items trigger an automatic price-difference refund.',
      },
      {
        heading: '3. Refund Destination & Timeline',
        body: 'Paid Razorpay amounts refund through Razorpay to your original payment source, and Wallet payments return to your CartPilot Wallet ledger. COD orders have zero online charge to reverse. TODO: Confirm exact bank settlement days shown to customers (typically 5–7 working days via Razorpay).',
      },
      {
        heading: '4. Non-Refundable / Perishable Claims',
        body: 'TODO: Define exact inspection window (e.g., hours from doorstep handover) and photo verification policy for damaged or spoiled fresh groceries.',
      },
    ],
  },
  shipping: {
    slug: 'shipping',
    route: '/shipping',
    navLabel: 'Shipping',
    title: 'Shipping and Delivery Policy',
    effectiveNote: 'Draft reflecting live platform behaviour (needs legal review before launch)',
    summary: 'Serviceable cities, scheduled next-day windows, delivery fee rules, and 4-digit OTP.',
    sections: [
      {
        heading: '1. Delivery Schedule & Time Slots',
        body: `CartPilot operates scheduled next-day grocery delivery only (no 10-minute instant dispatch). Pick Morning (${morningSlot} IST) or Evening (${eveningSlot} IST) at checkout.`,
      },
      {
        heading: '2. Serviceable Hubs & Pincodes',
        body: 'Deliveries fulfill from our dark-store hubs in Patna (800001, 800004, 800013, 800014, 800016, 800020, 801503), Greater Noida NCR (201308, 201301, 201305, 201310, 201009), and Bengaluru (560038, 560103, 560066, 560034).',
      },
      {
        heading: '3. Delivery Charges',
        body: `Baskets at ₹${PRICING_CONFIG.freeDeliveryThreshold} or higher qualify for free delivery. Baskets below ₹${PRICING_CONFIG.freeDeliveryThreshold} pay a flat ₹${PRICING_CONFIG.deliveryFee} delivery fee (plus the standard ₹${PRICING_CONFIG.platformFee} handling fee).`,
      },
      {
        heading: '4. Handover Verification',
        body: 'Orders are handed over at your doorstep against your order’s 4-digit delivery OTP shown inside the app. Unattended drop-off is not used when COD cash collection or OTP confirmation is active.',
      },
    ],
  },
};

export const LEGAL_POLICY_ORDER: LegalPolicyDocument[] = [
  LEGAL_POLICIES.privacy,
  LEGAL_POLICIES.terms,
  LEGAL_POLICIES.refunds,
  LEGAL_POLICIES.shipping,
];
