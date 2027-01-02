import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Monitor,
  Moon,
  PackageOpen,
  Phone,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  Tag,
  Truck,
} from 'lucide-react';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Input,
  ListRow,
  OtpInput,
  ProductGridSkeleton,
  Skeleton,
  StatusBadge,
  Toast,
} from '../../components/ui';
import { ProductCard } from '../../components/shopper/ProductCard';
import { SmartCartLogo } from '../../components/BrandMark';
import { Product } from '../../types';
import {
  applyThemePreference,
  getStoredThemePreference,
  saveThemePreference,
  subscribeSystemThemeChange,
  ThemePreference,
} from '../../lib/theme';

const SAMPLE_PRODUCTS: Product[] = [
  {
    _id: 'design-sample-1',
    slug: 'fresh-red-onions-1kg',
    name: 'Fresh Red Onions from Nashik Farm Pack',
    description: 'Selected firm red onions for everyday Indian cooking.',
    aliases: ['pyaz', 'kanda'],
    category: 'VEGETABLES',
    packageSize: 1,
    packageUnit: 'kg',
    pricePaise: 4200,
    mrpPaise: 5200,
    availableStock: 24,
    isVegetarian: true,
    imageUrl: '',
  },
  {
    _id: 'design-sample-2',
    slug: 'malai-fresh-paneer-200g',
    name: 'Malai Fresh Paneer Artisanal Stone-Pressed Block',
    description: 'Soft cow-milk malai paneer cut fresh at the hub.',
    aliases: ['paneer', 'cottage cheese'],
    category: 'DAIRY',
    packageSize: 200,
    packageUnit: 'g',
    pricePaise: 9500,
    mrpPaise: 11000,
    availableStock: 12,
    isVegetarian: true,
    imageUrl: '',
  },
];

const COLOR_ROLE_ROWS = [
  {
    role: 'Charcoal · Structure',
    usage: 'Headers, primary text, neutral shell & brand panels',
    swatches: [
      { label: 'bg', light: '#FBF9F7', dark: '#12100F', varName: '--bg' },
      { label: 'surface', light: '#FFFFFF', dark: '#1E1B19', varName: '--surface' },
      { label: 'surface-2', light: '#F3EFEB', dark: '#292522', varName: '--surface-2' },
      { label: 'header', light: '#1C1917', dark: '#1E1B19', varName: '--header' },
      { label: 'text', light: '#1C1917', dark: '#F7F3F0', varName: '--ink' },
      { label: 'muted', light: '#6B625C', dark: '#B5ACA5', varName: '--mut' },
      { label: 'border', light: '#E7E1DB', dark: '#3A3430', varName: '--line' },
    ],
  },
  {
    role: 'Tangerine · Buy Actions',
    usage: 'ADD, quantity stepper, cart CTA, Checkout, Place order',
    swatches: [
      { label: 'primary', light: '#FF7A1A', dark: '#FF8A33', varName: '--primary' },
      { label: 'on-primary', light: '#1C1917', dark: '#1C1917', varName: '--on-primary' },
      { label: 'primary-text', light: '#A8450A', dark: '#FF9D55', varName: '--primary-text' },
    ],
  },
  {
    role: 'Tomato · Offers & Problems',
    usage: 'Coupons, MRP % off badges, promo banner, error state + icon',
    swatches: [
      { label: 'offer', light: '#C93A2B', dark: '#FF7A6E', varName: '--offer' },
      { label: 'on-offer', light: '#FFFFFF', dark: '#2A0A07', varName: '--on-offer' },
      { label: 'error', light: '#B42318', dark: '#FF9C92', varName: '--error' },
    ],
  },
  {
    role: 'Blue · Information',
    usage: 'Delivery slots, live order tracking, delivery info strips & links',
    swatches: [
      { label: 'info', light: '#1F4FD8', dark: '#8AAEFF', varName: '--info' },
      { label: 'info-soft', light: '#E9EEFF', dark: '#17213F', varName: '--info-soft' },
    ],
  },
  {
    role: 'Green · Tiny Status Only',
    usage: 'In-stock dot, Confirmed badge, verified checkmark (never brand CTA)',
    swatches: [
      { label: 'success', light: '#0F7B46', dark: '#4ED18A', varName: '--success' },
      { label: 'warning', light: '#8A5800', dark: '#F5C15C', varName: '--warning' },
    ],
  },
];

const TYPE_SCALE = [
  {
    size: 44,
    cls: 'text-3xl font-heading font-bold',
    label: 'Hero Display',
    sample: 'Shop by dish in seconds',
  },
  {
    size: 32,
    cls: 'text-2xl font-heading font-bold',
    label: 'Page Title',
    sample: 'Fresh groceries tomorrow morning',
  },
  {
    size: 24,
    cls: 'text-xl font-heading font-semibold',
    label: 'Section Heading',
    sample: 'Dal Makhani for 2',
  },
  {
    size: 20,
    cls: 'text-lg font-heading font-semibold',
    label: 'Card Group Title',
    sample: 'Your weekly staples',
  },
  {
    size: 16,
    cls: 'text-base font-sans font-normal',
    label: 'Body Copy',
    sample: 'Every ingredient matched against live dark-store stock.',
  },
  {
    size: 14,
    cls: 'text-sm font-sans font-medium',
    label: 'Control / Row Label',
    sample: 'Morning slot · 6:00 AM – 10:00 AM',
  },
  {
    size: 12,
    cls: 'text-xs font-sans font-medium',
    label: 'Caption / Helper',
    sample: '₹5 handling · Free delivery ₹500+',
  },
];

export const DesignSystemPage: React.FC = () => {
  const [themePref, setThemePref] = useState<ThemePreference>(() => getStoredThemePreference());
  const [resolvedDark, setResolvedDark] = useState<boolean>(() =>
    applyThemePreference(getStoredThemePreference())
  );

  useEffect(() => {
    setResolvedDark(applyThemePreference(themePref));
    if (themePref !== 'system') return;
    return subscribeSystemThemeChange(() => {
      setResolvedDark(applyThemePreference('system'));
    });
  }, [themePref]);

  const handleSelectTheme = (next: ThemePreference) => {
    setThemePref(next);
    setResolvedDark(saveThemePreference(next));
  };

  // Interactive base component states
  const [selectedChip, setSelectedChip] = useState<string>('vegetables');
  const [phoneInput, setPhoneInput] = useState('9876543210');
  const [otpVal, setOtpVal] = useState('482');
  const [quantities, setQuantities] = useState<Record<string, number>>({
    'design-sample-1': 0,
    'design-sample-2': 2,
  });
  const [favorites, setFavorites] = useState<string[]>(['design-sample-2']);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [showLiveToast, setShowLiveToast] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--ink)] font-sans">
      {/* Charcoal Structure Header */}
      <header className="sticky top-0 z-30 bg-[var(--header)] text-[var(--header-ink)] border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 min-h-[64px] py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SmartCartLogo size="sm" />
            <div className="min-w-0">
              <p className="text-sm font-heading font-semibold text-white leading-tight truncate">
                Design System · Step 1
              </p>
              <p className="text-xs text-white/70 truncate">
                Four colors, four jobs · Active: {resolvedDark ? 'Dark' : 'Light'} ({themePref})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Light / Dark / System Theme Switcher */}
            <div
              role="group"
              aria-label="Theme preference"
              className="inline-flex items-center rounded-[var(--r-control)] bg-white/10 p-1 gap-1"
            >
              {(
                [
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'system', label: 'System', icon: Monitor },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = themePref === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`theme-btn-${id}`}
                    aria-pressed={active}
                    onClick={() => handleSelectTheme(id)}
                    className={[
                      'min-h-[36px] px-2.5 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                      active
                        ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                        : 'text-white/80 hover:text-white hover:bg-white/10',
                    ].join(' ')}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <Link
              to="/shopper"
              className="min-h-[44px] px-3 rounded-[var(--r-control)] bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center"
            >
              Open Shopper
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-10">
        {/* Intro Strip */}
        <section className="space-y-2">
          <div className="inline-flex items-center gap-2">
            <StatusBadge
              tone="info"
              icon={<Info className="w-3.5 h-3.5" />}
              label="Tokens · Typography · Base Components"
            />
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight">
            Four colors, four jobs
          </h1>
          <p className="text-base text-[var(--mut)] max-w-2xl">
            Charcoal frames the app, Tangerine drives buy actions, Tomato marks offers and problems,
            Blue carries delivery and tracking information, and Green stays strictly on small
            confirmation indicators.
          </p>
        </section>

        {/* 1. Color Tokens */}
        <section className="space-y-4">
          <h2 className="text-xl font-heading font-bold">1. Color Tokens (Light &amp; Dark)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {COLOR_ROLE_ROWS.map((group) => (
              <Card key={group.role} padding="md" className="space-y-3">
                <div>
                  <h3 className="text-base font-heading font-semibold">{group.role}</h3>
                  <p className="text-xs text-[var(--mut)] mt-0.5">{group.usage}</p>
                </div>
                <div className="space-y-2">
                  {group.swatches.map((s) => (
                    <div key={s.label} className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-8 h-8 rounded-[var(--r-control)] border border-[var(--line)] shrink-0"
                          style={{ backgroundColor: `var(${s.varName})` }}
                        />
                        <span className="text-sm font-medium truncate">{s.label}</span>
                      </div>
                      <span className="text-xs text-[var(--mut)] tabular-nums shrink-0">
                        {resolvedDark ? s.dark : s.light}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* 2. Typography & Tabular Numbers */}
        <section className="space-y-4">
          <h2 className="text-xl font-heading font-bold">
            2. Type Scale (Bricolage Grotesque + Instrument Sans)
          </h2>
          <Card padding="lg" className="space-y-5">
            {TYPE_SCALE.map((row) => (
              <div
                key={row.size}
                className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-[var(--line)] last:border-b-0 last:pb-0"
              >
                <div className="flex items-baseline gap-3 shrink-0">
                  <span className="text-xs font-semibold text-[var(--info)] tabular-nums w-12">
                    {row.size}px
                  </span>
                  <span className="text-xs text-[var(--mut)] w-32">{row.label}</span>
                </div>
                <p className={`${row.cls} min-w-0 flex-1`}>{row.sample}</p>
              </div>
            ))}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4 bg-[var(--surface-2)] rounded-[var(--r-control)] p-4">
              <span className="text-sm font-medium">Tabular prices comparison</span>
              <div className="flex items-center gap-6 text-base font-bold tabular-nums">
                <span>₹1,118.00</span>
                <span>₹245.50</span>
                <span>₹5.00</span>
              </div>
            </div>
          </Card>
        </section>

        {/* 3. Spacing, Radius & Depth */}
        <section className="space-y-4">
          <h2 className="text-xl font-heading font-bold">3. Radius, 4px Grid &amp; Depth</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card padding="md" className="space-y-3">
              <div className="h-14 rounded-[var(--r-control)] bg-[var(--primary)] text-[var(--on-primary)] flex items-center justify-center text-sm font-semibold">
                8px · Controls
              </div>
              <p className="text-xs text-[var(--mut)]">Buttons, inputs, checkboxes, nav tabs</p>
            </Card>
            <Card padding="md" className="space-y-3">
              <div className="h-14 rounded-[var(--r-card)] bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-sm font-semibold">
                14px · Cards
              </div>
              <p className="text-xs text-[var(--mut)]">
                Product cards, order cards, list containers
              </p>
            </Card>
            <Card padding="md" className="space-y-3">
              <div className="h-14 rounded-[var(--r-sheet)] bg-[var(--surface)] border border-[var(--line)] shadow-[var(--shadow-float)] flex items-center justify-center text-sm font-semibold">
                20px · Sheets
              </div>
              <p className="text-xs text-[var(--mut)]">Bottom sheets, dialogs, floating shadow</p>
            </Card>
            <Card padding="md" className="space-y-3">
              <div className="h-14 flex items-center justify-center">
                <Chip selected tone="neutral">
                  9999px · Chips only
                </Chip>
              </div>
              <p className="text-xs text-[var(--mut)]">Pills used exclusively for chips</p>
            </Card>
          </div>
        </section>

        {/* 4. Interactive Base Components */}
        <section className="space-y-4">
          <h2 className="text-xl font-heading font-bold">
            4. Base Components (All Interactive States)
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Buttons */}
            <Card padding="lg" className="space-y-4">
              <h3 className="text-base font-heading font-semibold">Buttons (44px+ targets)</h3>
              <div className="flex flex-wrap gap-2.5">
                <Button variant="primary">Add to cart</Button>
                <Button variant="secondary">Secondary action</Button>
                <Button variant="text">Text link</Button>
                <Button variant="danger">Remove item</Button>
              </div>
              <div className="flex flex-wrap gap-2.5 pt-2 border-t border-[var(--line)]">
                <Button variant="primary" loading>
                  Saving order…
                </Button>
                <Button variant="primary" disabled>
                  Disabled primary
                </Button>
                <Button variant="secondary" disabled>
                  Disabled secondary
                </Button>
              </div>
            </Card>

            {/* Chips & StatusBadges */}
            <Card padding="lg" className="space-y-4">
              <h3 className="text-base font-heading font-semibold">
                Chips (Pills) &amp; Status Badges (Icon + Text)
              </h3>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'vegetables', label: 'Vegetables' },
                  { id: 'dairy', label: 'Dairy & Eggs' },
                  { id: 'staples', label: 'Grains & Dal' },
                ].map((c) => (
                  <Chip
                    key={c.id}
                    selected={selectedChip === c.id}
                    onClick={() => setSelectedChip(c.id)}
                  >
                    {c.label}
                  </Chip>
                ))}
                <Chip loading>Checking…</Chip>
                <Chip disabled>Unavailable</Chip>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--line)]">
                <StatusBadge tone="success" label="In stock" />
                <StatusBadge tone="success" label="Confirmed" />
                <StatusBadge
                  tone="offer"
                  icon={<Tag className="w-3.5 h-3.5" />}
                  label="₹100 OFF · WELCOME"
                />
                <StatusBadge
                  tone="info"
                  icon={<Clock className="w-3.5 h-3.5" />}
                  label="Morning · 6–10 AM"
                />
                <StatusBadge tone="warning" label="Low stock" />
                <StatusBadge tone="error" label="Payment failed" />
              </div>
            </Card>

            {/* Inputs & OTP */}
            <Card padding="lg" className="space-y-4">
              <h3 className="text-base font-heading font-semibold">Inputs &amp; OTP Control</h3>
              <Input
                label="Mobile number"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                prefix={<span>+91</span>}
                suffix={<Phone className="w-4 h-4 text-[var(--mut)]" />}
                hint="Shopper OTP sign-in only"
              />
              <Input
                label="Pincode lookup (loading & error preview)"
                placeholder="Search pincode or area"
                prefix={<Search className="w-4 h-4 text-[var(--mut)]" />}
                loading
              />
              <Input
                label="Error state with icon"
                defaultValue="000123"
                error="Enter a valid 6-digit Indian pincode."
              />
              <div className="space-y-1.5 pt-1">
                <span className="block text-sm font-medium">6-digit OTP</span>
                <OtpInput value={otpVal} onChange={setOtpVal} autoFocus={false} />
              </div>
            </Card>

            {/* Info strips, ListRow, Sheets, Toast */}
            <Card padding="lg" className="space-y-4">
              <h3 className="text-base font-heading font-semibold">
                Info Strip, ListRows, Sheet &amp; Toast
              </h3>

              {/* Blue Info Strip */}
              <div className="rounded-[var(--r-control)] bg-[var(--info-soft)] text-[var(--info)] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Truck className="w-4 h-4 shrink-0" />
                  <span className="text-sm font-medium truncate">
                    Next-day slot: 6:00 AM – 10:00 AM
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSheetOpen(true)}
                  className="text-sm font-semibold underline shrink-0 cursor-pointer"
                >
                  Change
                </button>
              </div>

              <Card padding="none" className="divide-y divide-[var(--line)] overflow-hidden">
                <ListRow
                  title="Delivery address"
                  subtitle="Kankarbagh, Patna · 800020"
                  leftIcon={<MapPin className="w-4 h-4" />}
                  onClick={() => setIsSheetOpen(true)}
                />
                <ListRow
                  title="AI Assistant"
                  subtitle="Generate cart from any Indian meal"
                  value="Ready"
                  leftIcon={<Sparkles className="w-4 h-4" />}
                  onClick={() => setShowLiveToast(true)}
                />
              </Card>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <Button variant="secondary" onClick={() => setIsSheetOpen(true)}>
                  Open BottomSheet / Dialog
                </Button>
                <Button variant="primary" onClick={() => setShowLiveToast(true)}>
                  Preview Toast
                </Button>
              </div>

              <Toast
                tone="info"
                title="Morning delivery slot selected"
                message="Your groceries arrive tomorrow between 6:00 AM and 10:00 AM."
                actionLabel="Change"
                onAction={() => setIsSheetOpen(true)}
              />
            </Card>
          </div>
        </section>

        {/* 5. Product Card & Feedback States */}
        <section className="space-y-4">
          <h2 className="text-xl font-heading font-bold">
            5. Product Card Specimen, Skeleton, Empty &amp; Error States
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-5 grid grid-cols-2 gap-3">
              {SAMPLE_PRODUCTS.map((product) => (
                <ProductCard
                  key={product._id}
                  product={product}
                  quantityInCart={quantities[product._id] ?? 0}
                  isFavorite={favorites.includes(product._id)}
                  onSelect={() => setShowLiveToast(true)}
                  onAdd={(id, qty) => setQuantities((p) => ({ ...p, [id]: qty }))}
                  onUpdateQuantity={(id, qty) =>
                    setQuantities((p) => ({ ...p, [id]: Math.max(0, qty) }))
                  }
                  onToggleFavorite={(id) =>
                    setFavorites((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
                  }
                />
              ))}
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <EmptyState
                  icon={<PackageOpen className="w-6 h-6" />}
                  title="No items in this aisle"
                  description="Try clearing a filter or browse another category."
                  actionLabel="Browse store"
                  onAction={() => setSelectedChip('vegetables')}
                />
                <ErrorState
                  title="Couldn't load prices"
                  message="We lost connection for a moment. Your cart items are still saved."
                  onRetry={() => setRetryCount((c) => c + 1)}
                  retryLabel={retryCount > 0 ? `Retried (${retryCount})` : 'Try again'}
                />
              </div>

              <Card padding="md" className="space-y-3">
                <p className="text-sm font-semibold">Skeleton loading primitives</p>
                <div className="flex items-center gap-3">
                  <Skeleton className="w-12 h-12 rounded-[var(--r-control)]" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </div>
                <ProductGridSkeleton count={4} className="!grid-cols-2 sm:!grid-cols-4" />
              </Card>
            </div>
          </div>
        </section>
      </main>

      {showLiveToast && (
        <div className="fixed bottom-4 right-4 z-[150] max-w-[calc(100vw-2rem)]">
          <Toast
            tone="success"
            title="Design system action"
            message="Floating Toast uses 14px radius and single soft shadow."
            onDismiss={() => setShowLiveToast(false)}
          />
        </div>
      )}

      <BottomSheet
        open={isSheetOpen}
        onClose={() => setIsSheetOpen(false)}
        title="Delivery slot"
        subtitle="Next-day scheduled windows only"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setIsSheetOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setIsSheetOpen(false)}>
              Confirm slot
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="p-3 rounded-[var(--r-control)] bg-[var(--info-soft)] text-[var(--info)] text-sm font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Same 20px sheet on mobile, centered dialog on desktop.</span>
          </div>
          <ListRow
            title="Morning window"
            subtitle="6:00 AM – 10:00 AM tomorrow"
            leftIcon={<ShoppingBag className="w-4 h-4" />}
            onClick={() => setIsSheetOpen(false)}
          />
          <ListRow
            title="Evening window"
            subtitle="5:00 PM – 9:00 PM tomorrow"
            leftIcon={<ShoppingBag className="w-4 h-4" />}
            onClick={() => setIsSheetOpen(false)}
          />
        </div>
      </BottomSheet>
    </div>
  );
};
