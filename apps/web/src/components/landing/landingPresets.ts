import { PRICING_CONFIG } from '../../config/pricingConfig';
import { DELIVERY_SLOTS } from '../../config/deliverySlots';

export type HeroDemoStatus = 'ready' | 'loading' | 'error' | 'empty';

export interface HeroDemoIngredient {
  id: string;
  name: string;
  qtyPerServing: number;
  unit: string;
  kind: 'hub' | 'pantry' | 'local';
  packNote: string;
}

export interface HeroDishPreset {
  id: string;
  label: string;
  hinglishHint: string;
  defaultServings: number;
  items: HeroDemoIngredient[];
}

export interface LandingFaqItem {
  id: string;
  question: string;
  answer: string;
}

export const HERO_DISH_PRESETS: HeroDishPreset[] = [
  {
    id: 'paneer-bhurji',
    label: 'Paneer bhurji',
    hinglishHint: 'पनीर भुर्जी · Dry sabzi',
    defaultServings: 2,
    items: [
      {
        id: 'paneer',
        name: 'Fresh malai paneer',
        qtyPerServing: 100,
        unit: 'g',
        kind: 'hub',
        packNote: 'Matched at hub',
      },
      {
        id: 'onion',
        name: 'Red onions',
        qtyPerServing: 75,
        unit: 'g',
        kind: 'hub',
        packNote: 'Matched at hub',
      },
      {
        id: 'tomato',
        name: 'Country tomatoes',
        qtyPerServing: 75,
        unit: 'g',
        kind: 'hub',
        packNote: 'Matched at hub',
      },
      {
        id: 'turmeric',
        name: 'Turmeric & cumin',
        qtyPerServing: 4,
        unit: 'g',
        kind: 'pantry',
        packNote: 'Check your kitchen',
      },
      {
        id: 'coriander',
        name: 'Fresh coriander',
        qtyPerServing: 10,
        unit: 'g',
        kind: 'local',
        packNote: 'Out at hub · Buy locally',
      },
    ],
  },
  {
    id: 'dal-makhani',
    label: 'Dal makhani',
    hinglishHint: 'दाल मखनी · Slow simmer',
    defaultServings: 2,
    items: [
      {
        id: 'urad',
        name: 'Whole black urad dal',
        qtyPerServing: 50,
        unit: 'g',
        kind: 'hub',
        packNote: 'Matched at hub',
      },
      {
        id: 'rajma',
        name: 'Red rajma',
        qtyPerServing: 15,
        unit: 'g',
        kind: 'hub',
        packNote: 'Matched at hub',
      },
      {
        id: 'butter',
        name: 'Salted butter',
        qtyPerServing: 15,
        unit: 'g',
        kind: 'hub',
        packNote: 'Matched at hub',
      },
      {
        id: 'salt',
        name: 'Whole spices & salt',
        qtyPerServing: 5,
        unit: 'g',
        kind: 'pantry',
        packNote: 'Check your kitchen',
      },
      {
        id: 'kasuri',
        name: 'Kasuri methi',
        qtyPerServing: 2,
        unit: 'g',
        kind: 'local',
        packNote: 'Out at hub · Buy locally',
      },
    ],
  },
  {
    id: 'kanda-poha',
    label: 'Poha',
    hinglishHint: 'कांदा पोहा · Breakfast',
    defaultServings: 2,
    items: [
      {
        id: 'poha',
        name: 'Thick flattened poha',
        qtyPerServing: 60,
        unit: 'g',
        kind: 'hub',
        packNote: 'Matched at hub',
      },
      {
        id: 'peanuts',
        name: 'Raw peanuts',
        qtyPerServing: 20,
        unit: 'g',
        kind: 'hub',
        packNote: 'Matched at hub',
      },
      {
        id: 'mustard',
        name: 'Mustard seeds & haldi',
        qtyPerServing: 4,
        unit: 'g',
        kind: 'pantry',
        packNote: 'Check your kitchen',
      },
      {
        id: 'curry-leaf',
        name: 'Curry leaves & lemon',
        qtyPerServing: 10,
        unit: 'g',
        kind: 'local',
        packNote: 'Out at hub · Buy locally',
      },
    ],
  },
];

const morningSlotText = DELIVERY_SLOTS[0]?.timeRange ?? '6:00 AM – 10:00 AM';
const eveningSlotText = DELIVERY_SLOTS[1]?.timeRange ?? '5:00 PM – 9:00 PM';

export const LANDING_FAQ_ITEMS: LandingFaqItem[] = [
  {
    id: 'delivery-speed',
    question: 'How fast is delivery?',
    answer: `Orders arrive the next day from your local hub in two scheduled windows: Morning (${morningSlotText}) or Evening (${eveningSlotText}). You pick the slot you prefer at checkout.`,
  },
  {
    id: 'login-to-try',
    question: 'Do I need to log in to try?',
    answer:
      'No. You can browse groceries and build dish ingredient lists in CartPilot AI without logging in. We ask for your +91 mobile number and a 6-digit OTP only when you save addresses or check out.',
  },
  {
    id: 'out-of-stock',
    question: 'What if an item is out of stock?',
    answer:
      'Anything unstocked at your hub is clearly marked "Out at hub, buy locally" before you add to cart. If stock runs short while packing or you approve a lower-priced swap, the difference is refunded automatically.',
  },
  {
    id: 'ai-control',
    question: 'Will the AI order by itself?',
    answer:
      'Never. CartPilot prepares the ingredient quantities, pack matches, and estimated bill for your review—nothing is ordered or charged until you tap Place order.',
  },
  {
    id: 'payment-methods',
    question: 'How can I pay?',
    answer:
      'Pay with UPI, debit/credit cards, or NetBanking via Razorpay, use your CartPilot Wallet balance, or choose Cash on Delivery.',
  },
  {
    id: 'fees',
    question: 'What are the fees?',
    answer: `Every order adds a ₹${PRICING_CONFIG.platformFee} handling fee. Orders under ₹${PRICING_CONFIG.freeDeliveryThreshold} add a ₹${PRICING_CONFIG.deliveryFee} delivery fee; orders at or above ₹${PRICING_CONFIG.freeDeliveryThreshold} get free delivery. Official single-use coupons: WELCOME (₹100 off ₹300+, first order) and FRESH50 (₹50 off ₹399+).`,
  },
];
