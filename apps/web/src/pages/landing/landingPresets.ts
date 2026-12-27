import { DELIVERY_SLOTS } from '../../config/deliverySlots';
import { PRICING_CONFIG } from '../../config/pricingConfig';
import { OFFICIAL_COUPONS } from '../../config/couponConfig';

export interface StaticDishExample {
  id: 'paneer-bhurji' | 'dal-makhani' | 'poha';
  label: string;
  promptExample: string;
  serves: string;
  items: Array<{
    name: string;
    quantity: string;
    note: 'From hub' | 'Pantry staple' | 'Buy locally if out';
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
    promptExample: 'Let’s cook Paneer bhurji for 2',
    serves: 'Serves 2',
    items: [
      { name: 'Malai paneer', quantity: '200 g', note: 'From hub' },
      { name: 'Red onions', quantity: '150 g', note: 'From hub' },
      { name: 'Tomatoes', quantity: '150 g', note: 'From hub' },
      { name: 'Green chillies', quantity: '2 pcs', note: 'From hub' },
      {
        name: 'Turmeric, cumin & cooking oil',
        quantity: 'Basics',
        note: 'Pantry staple',
      },
      { name: 'Fresh coriander', quantity: '20 g', note: 'Buy locally if out' },
    ],
  },
  {
    id: 'dal-makhani',
    label: 'Dal makhani',
    promptExample: 'Dal makhani banana hai 3 logo ke liye',
    serves: 'Serves 2–3',
    items: [
      { name: 'Whole black urad dal', quantity: '120 g', note: 'From hub' },
      { name: 'Red rajma', quantity: '30 g', note: 'From hub' },
      { name: 'Salted butter', quantity: '30 g', note: 'From hub' },
      { name: 'Tomatoes & ginger-garlic', quantity: '180 g', note: 'From hub' },
      { name: 'Chilli powder & salt', quantity: 'Basics', note: 'Pantry staple' },
      { name: 'Kasuri methi', quantity: '5 g', note: 'Buy locally if out' },
    ],
  },
  {
    id: 'poha',
    label: 'Poha',
    promptExample: 'Quick breakfast poha for 2 people',
    serves: 'Serves 2',
    items: [
      { name: 'Thick flattened poha', quantity: '120 g', note: 'From hub' },
      { name: 'Raw peanuts', quantity: '40 g', note: 'From hub' },
      { name: 'Onions', quantity: '100 g', note: 'From hub' },
      { name: 'Mustard seeds & turmeric', quantity: 'Basics', note: 'Pantry staple' },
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
    id: 'ai-planning',
    question: 'How does CartPilot’s AI shopping assistant work?',
    answer:
      'Describe any Indian dish, occasion, or rough grocery list in English or Hinglish. CartPilot AI breaks it down into exact ingredient quantities for your household size, maps them to real in-stock hub packs, and highlights kitchen staples so you never overbuy.',
  },
  {
    id: 'ai-confirmation',
    question: 'Can the AI place an order or pay on my behalf?',
    answer:
      'Never. CartPilot AI prepares pack suggestions and estimates for you to review, untick, or swap. Nothing is added, reserved, or charged until you confirm checkout yourself.',
  },
  {
    id: 'delivery-speed',
    question: 'When are orders delivered and where do you serve?',
    answer: `Orders arrive the next day from local hubs in Patna, Greater Noida, and Bengaluru across two scheduled windows: Morning (${morningSlot} IST) and Evening (${eveningSlot} IST).`,
  },
  {
    id: 'out-of-stock',
    question: 'What if an ingredient is unavailable at my local hub?',
    answer:
      'CartPilot AI clearly flags missing items as buy locally before you add to cart—never silently replacing items. If stock changes while packing, lower-priced approved swaps trigger automatic difference refunds.',
  },
  {
    id: 'payments-fees',
    question: 'How do fees, coupons, and payments work?',
    answer: `Every basket shows a flat ₹${PRICING_CONFIG.platformFee} handling fee plus ₹${PRICING_CONFIG.deliveryFee} delivery below ₹${PRICING_CONFIG.freeDeliveryThreshold} (free delivery from ₹${PRICING_CONFIG.freeDeliveryThreshold}+). Coupons ${welcomeCoupon?.code ?? 'WELCOME'} and ${freshCoupon?.code ?? 'FRESH50'} apply at checkout. Pay via Razorpay UPI/cards/NetBanking, Wallet, or Cash on Delivery.`,
  },
];
