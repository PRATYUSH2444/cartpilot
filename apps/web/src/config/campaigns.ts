export interface CampaignHeroConfig {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  startDate: string; // ISO YYYY-MM-DD
  endDate: string; // ISO YYYY-MM-DD
  targetCategory?: string;
  couponCode?: string;
  tone: 'offer' | 'savings' | 'info' | 'brand';
  imageUrl: string;
  secondaryImageUrl?: string;
}

export const CAMPAIGN_HEROES: CampaignHeroConfig[] = [
  {
    id: 'winter-harvest-kitchen',
    badge: 'SEASONAL HARVEST',
    title: 'Fresh morning harvest & warm pantry',
    subtitle: 'Crisp winter carrots, green peas, spinach, desi ghee & chakki atta.',
    ctaLabel: 'Shop fresh produce',
    startDate: '2025-11-01',
    endDate: '2027-03-31',
    targetCategory: 'VEGETABLES',
    tone: 'offer',
    imageUrl: '/products/red-sweet-carrots-500g.jpg',
    secondaryImageUrl: '/products/farm-fresh-green-peas-500g.jpg',
  },
  {
    id: 'first-order-welcome',
    badge: 'FIRST ORDER · FLAT ₹100 OFF',
    title: 'Stock your kitchen, save ₹100 today',
    subtitle: 'Use code WELCOME on your first basket of ₹300 or more.',
    ctaLabel: 'Claim offer',
    startDate: '2025-01-01',
    endDate: '2027-12-31',
    couponCode: 'WELCOME',
    tone: 'savings',
    imageUrl: '/products/california-almonds-badam-250g.jpg',
    secondaryImageUrl: '/products/pure-desi-cow-ghee-500ml.jpg',
  },
  {
    id: 'morning-dairy-breakfast',
    badge: 'TOMORROW 6–10 AM',
    title: 'Milk, paneer & bakery at sunrise',
    subtitle: 'Schedule next-day morning delivery before bedtime and wake up stocked.',
    ctaLabel: 'Browse breakfast',
    startDate: '2025-01-01',
    endDate: '2027-12-31',
    targetCategory: 'DAIRY',
    tone: 'info',
    imageUrl: '/products/farm-fresh-cow-milk-1l.jpg',
    secondaryImageUrl: '/products/whole-wheat-brown-bread-400g.jpg',
  },
];

export function getActiveCampaigns(referenceDate: Date = new Date()): CampaignHeroConfig[] {
  const isoDay = referenceDate.toISOString().slice(0, 10);
  return CAMPAIGN_HEROES.filter((c) => isoDay >= c.startDate && isoDay <= c.endDate);
}
