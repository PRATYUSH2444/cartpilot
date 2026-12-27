import { DELIVERY_SLOTS } from '../../config/deliverySlots';
import { PRICING_CONFIG } from '../../config/pricingConfig';
import { OFFICIAL_COUPONS } from '../../config/couponConfig';

export interface StaticDishExample {
  id: 'paneer-bhurji' | 'dal-makhani' | 'poha';
  label: string;
  serves: string;
  items: Array<{
    name: string;
    quantity: string;
    note: 'From hub' | 'Check your kitchen' | 'Buy locally if out';
  }>;
}

export interface LandingFaqEntry {
  id: string;
  question: string;
  answer: string;
}

export const STATIC_DISH_EXAMPLES: StaticDishExample[] = [
  {
    id: 'paneer-bhurji',
    label: 'Paneer bhurji',
    serves: 'Serves 2',
    items: [
      { name: 'Malai paneer', quantity: '200 g', note: 'From hub' },
      { name: 'Red onions', quantity: '150 g', note: 'From hub' },
      { name: 'Tomatoes', quantity: '150 g', note: 'From hub' },
      { name: 'Green chillies', quantity: '2 pcs', note: 'From hub' },
      {
        name: 'Turmeric, cumin & cooking oil',
        quantity: 'Kitchen basics',
        note: 'Check your kitchen',
      },
      { name: 'Fresh coriander', quantity: '20 g', note: 'Buy locally if out' },
    ],
  },
  {
    id: 'dal-makhani',
    label: 'Dal makhani',
    serves: 'Serves 2–3',
    items: [
      { name: 'Whole black urad dal', quantity: '120 g', note: 'From hub' },
      { name: 'Red rajma', quantity: '30 g', note: 'From hub' },
      { name: 'Salted butter', quantity: '30 g', note: 'From hub' },
      { name: 'Tomatoes & ginger-garlic', quantity: '180 g', note: 'From hub' },
      { name: 'Chilli powder & salt', quantity: 'Kitchen basics', note: 'Check your kitchen' },
      { name: 'Kasuri methi', quantity: '5 g', note: 'Buy locally if out' },
    ],
  },
  {
    id: 'poha',
    label: 'Poha',
    serves: 'Serves 2',
    items: [
      { name: 'Thick flattened poha', quantity: '120 g', note: 'From hub' },
      { name: 'Raw peanuts', quantity: '40 g', note: 'From hub' },
      { name: 'Onions', quantity: '100 g', note: 'From hub' },
      { name: 'Mustard seeds & turmeric', quantity: 'Kitchen basics', note: 'Check your kitchen' },
      { name: 'Curry leaves & lemon', quantity: '1 bunch / 1 pc', note: 'Buy locally if out' },
    ],
  },
];

const morningSlot = DELIVERY_SLOTS[0]?.timeRange ?? '6:00 AM – 10:00 AM';
const eveningSlot = DELIVERY_SLOTS[1]?.timeRange ?? '5:00 PM – 9:00 PM';
const welcomeCoupon = OFFICIAL_COUPONS[0];
const freshCoupon = OFFICIAL_COUPONS[1];

export const LANDING_FAQ_ENTRIES: LandingFaqEntry[] = [
  {
    id: 'delivery-speed',
    question: 'How fast does CartPilot deliver?',
    answer: `All orders arrive the next day from your nearest local hub in two scheduled windows: Morning (${morningSlot} IST) or Evening (${eveningSlot} IST). We do not promise 10-minute delivery.`,
  },
  {
    id: 'sign-in-requirement',
    question: 'Do I need an account before looking around?',
    answer:
      'No account is needed to read delivery slots, check pincodes, or reach Support here. When you tap Start shopping, you sign in with a +91 mobile number and 6-digit OTP to save addresses and place orders.',
  },
  {
    id: 'out-of-stock',
    question: 'What if an ingredient is out of stock at the hub?',
    answer:
      'Unavailable ingredients are shown clearly before checkout so you can skip them or buy locally. If an item runs short during packing or you approve a lower-priced swap, any price difference is refunded automatically.',
  },
  {
    id: 'ai-confirmation',
    question: 'Can CartPilot order or pay by itself?',
    answer:
      'No. CartPilot plans ingredients and pack quantities for you to review. Nothing is reserved or charged until you confirm checkout yourself.',
  },
  {
    id: 'payments-fees-cancellations',
    question: 'How do fees, payments, cancellations, and handover OTP work?',
    answer: `Orders include a ₹${PRICING_CONFIG.platformFee} handling fee, plus ₹${PRICING_CONFIG.deliveryFee} delivery below ₹${PRICING_CONFIG.freeDeliveryThreshold} (free at ₹${PRICING_CONFIG.freeDeliveryThreshold}+). Official coupons: ${welcomeCoupon?.code ?? 'WELCOME'} (₹${welcomeCoupon?.discountAmount ?? 100} off ₹${welcomeCoupon?.minCartValue ?? 300}+ first order) and ${freshCoupon?.code ?? 'FRESH50'} (₹${freshCoupon?.discountAmount ?? 50} off ₹${freshCoupon?.minCartValue ?? 399}+). Pay by Razorpay UPI/cards/NetBanking, Wallet, or Cash on Delivery; confirm handover with your 4-digit delivery OTP. Pre-dispatch orders can be cancelled in-app.`,
  },
];
