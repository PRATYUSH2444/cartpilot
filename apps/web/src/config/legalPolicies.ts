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

export const BUSINESS_DISCLOSURE_FIELDS: BusinessDisclosureField[] = [
  {
    label: 'Platform',
    value: 'SMARTCART AI Grocery Platform',
    isMissing: false,
  },
  {
    label: 'Support & Data Requests',
    value: 'support@smartcart.in · In-app & landing Contact & Support form',
    isMissing: false,
  },
  {
    label: 'Service Regions',
    value: 'Selected pincodes across Patna, Greater Noida, and Bengaluru',
    isMissing: false,
  },
  {
    label: 'Payments & Custody',
    value: 'Razorpay (UPI, cards, NetBanking), SMARTCART Wallet, Cash on Delivery',
    isMissing: false,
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
    effectiveNote: 'Effective · Applies across SMARTCART web and mobile ordering',
    summary:
      'How SMARTCART collects, protects, and uses your phone number, addresses, AI meal prompts, and order history.',
    sections: [
      {
        heading: '1. Data We Collect',
        body: 'To deliver groceries and run SMARTCART AI planning, we collect your +91 mobile number (verified via 6-digit OTP), display name, delivery address and serviceable pincode, AI meal prompts when signed in, order items, and support tickets you submit.',
      },
      {
        heading: '2. Supplier PII Shielding',
        body: 'Supplier partners stock our local hubs and never receive your phone number, street address, or personal order receipts. Doorstep delivery handover uses a 4-digit delivery OTP generated per order.',
      },
      {
        heading: '3. Payments, Wallet & Security',
        body: 'UPI, card, and NetBanking payments are processed via Razorpay; SMARTCART stores order payment references, wallet ledger credits/debits in paise, and audit logs. Sessions use HTTP-only refresh cookies and in-memory access tokens.',
      },
      {
        heading: '4. Access, Correction & Contact',
        body: 'You can review account details in-app or request data access, corrections, and deletion through the Contact & Support form on the homepage or by writing to support@smartcart.in.',
      },
    ],
  },
  terms: {
    slug: 'terms',
    route: '/terms',
    navLabel: 'Terms',
    title: 'Terms of Service',
    effectiveNote: 'Effective · Applies across SMARTCART web and mobile ordering',
    summary:
      'Account access, next-day hub delivery rules, AI assistance limits, pricing, and coupons.',
    sections: [
      {
        heading: '1. Eligibility & Account Sign-In',
        body: 'Shoppers sign in using a verified +91 Indian mobile number and a 6-digit OTP. You can inspect public planning examples and check delivery availability before signing in; mobile verification is required to place orders.',
      },
      {
        heading: '2. AI Planning Scope',
        body: 'SMARTCART AI prepares ingredient quantities and hub pack suggestions based on your prompt. Nothing is ordered, reserved, or charged unless you tap Place order at checkout.',
      },
      {
        heading: '3. Fees & Promotional Coupons',
        body: `Orders carry a ₹${PRICING_CONFIG.platformFee} handling fee. Baskets under ₹${PRICING_CONFIG.freeDeliveryThreshold} add ₹${PRICING_CONFIG.deliveryFee} delivery; baskets at or above ₹${PRICING_CONFIG.freeDeliveryThreshold} qualify for free delivery. Official single-use coupons: ${welcomeCoupon?.code ?? 'WELCOME'} (₹${welcomeCoupon?.discountAmount ?? 100} off ₹${welcomeCoupon?.minCartValue ?? 300}+ first order) and ${freshCoupon?.code ?? 'FRESH50'} (₹${freshCoupon?.discountAmount ?? 50} off ₹${freshCoupon?.minCartValue ?? 399}+).`,
      },
      {
        heading: '4. Governing Law & Support',
        body: 'These terms are governed by the laws of India. For billing questions or order disputes, contact our team anytime through the Contact & Support form or support@smartcart.in.',
      },
    ],
  },
  refunds: {
    slug: 'refunds',
    route: '/refunds',
    navLabel: 'Refunds and Cancellation',
    title: 'Refunds and Cancellation Policy',
    effectiveNote: 'Effective · Applies across SMARTCART web and mobile ordering',
    summary:
      'When you can cancel an order, how item short-picks/substitutions work, and refund routing.',
    sections: [
      {
        heading: '1. Pre-Dispatch Cancellations',
        body: 'You can cancel an order before it leaves the local hub (while status is pending payment, paid, confirmed, accepted, preparing, packing, or packed). Once dispatched for delivery, raise a ticket via Contact & Support for assistance.',
      },
      {
        heading: '2. Short-Picks & Substitutions',
        body: 'If stock falls short during packing, SMARTCART offers substitutions only with your approval. Approved lower-priced substitutions or unavailable items trigger an automatic price-difference refund.',
      },
      {
        heading: '3. Refund Destination & Timeline',
        body: 'Paid Razorpay amounts refund through Razorpay to your original payment source (typically settling in 5–7 working days depending on your bank), and Wallet payments return immediately to your SMARTCART Wallet ledger. COD orders carry no online charge to reverse.',
      },
      {
        heading: '4. Fresh Produce & Missing Items',
        body: 'If any delivered item arrives damaged, spoiled, or missing, submit a ticket through Order History or Contact & Support with your order number right after delivery so our team can verify and process a wallet credit or refund.',
      },
    ],
  },
  shipping: {
    slug: 'shipping',
    route: '/shipping',
    navLabel: 'Shipping',
    title: 'Shipping and Delivery Policy',
    effectiveNote: 'Effective · Applies across SMARTCART web and mobile ordering',
    summary: 'Serviceable cities, scheduled next-day windows, delivery fee rules, and 4-digit OTP.',
    sections: [
      {
        heading: '1. Delivery Schedule & Time Slots',
        body: `SMARTCART operates scheduled next-day grocery delivery only. Pick Morning (${morningSlot} IST) or Evening (${eveningSlot} IST) during checkout.`,
      },
      {
        heading: '2. Serviceable Hubs & Pincodes',
        body: 'Deliveries fulfill from our dark-store hubs in Patna (800001, 800004, 800013, 800014, 800016, 800020, 801503), Greater Noida NCR (201308, 201301, 201305, 201310, 201009), and Bengaluru (560038, 560103, 560066, 560034).',
      },
      {
        heading: '3. Delivery Charges',
        body: `Baskets at ₹${PRICING_CONFIG.freeDeliveryThreshold} or higher qualify for free delivery. Baskets below ₹${PRICING_CONFIG.freeDeliveryThreshold} carry a flat ₹${PRICING_CONFIG.deliveryFee} delivery fee (plus the standard ₹${PRICING_CONFIG.platformFee} handling fee).`,
      },
      {
        heading: '4. Handover Verification',
        body: 'Orders are handed over at your doorstep against your order’s 4-digit delivery OTP shown inside the app.',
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
