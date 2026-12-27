import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingBasket,
  Store,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { PRICING_CONFIG } from '../../config/pricingConfig';
import { DELIVERY_SLOTS } from '../../config/deliverySlots';
import { HERO_DISH_PRESETS, HeroDemoStatus, HeroDishPreset } from './landingPresets';
import { buildShopHandoffUrl, savePendingShopHandoff } from '../../utils/shopHandoff';

export interface PublicPreviewLine {
  ingredientKey: string;
  ingredientName: string;
  section: 'to_buy' | 'check_kitchen';
  isPantry: boolean;
  requiredAmount: number;
  requiredUnit: string;
  kitchenDisplay?: string;
  packDisplay?: string;
  status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NOT_IN_CATALOG';
  statusLabel: string;
  packCount: number;
  subtotalPaise: number;
  product?: {
    id: string;
    name: string;
    packageSize: number;
    packageUnit: string;
    unitPricePaise: number;
    availableStock: number;
  };
}

export interface PublicPreviewResponse {
  found: boolean;
  dishKey?: string;
  dishName?: string;
  dishQuery?: string;
  servings: number;
  storeId?: string;
  storeName?: string | null;
  storeCity?: string | null;
  availableCount?: number;
  missingCount?: number;
  defaultSelectedTotalPaise?: number;
  totalAvailablePaise?: number;
  suggestions?: string[];
  lines?: PublicPreviewLine[];
}

interface LandingHeroProps {
  pincode: string | null;
  localityLabel: string | null;
  hubName?: string | null;
  onPincodeClick: () => void;
  onDemoInteraction?: (summary: {
    dish: string;
    servings: number;
    packCount: number;
    totalPaise: number;
  }) => void;
  initialDemoState?: HeroDemoStatus;
}

function formatPaiseToRupees(paise: number): string {
  return `₹${Math.round(paise / 100)}`;
}

const RollingRupees: React.FC<{ targetPaise: number }> = ({ targetPaise }) => {
  const prefersReduced = useReducedMotion();
  const targetRupees = Math.round(targetPaise / 100);
  const [displayRupees, setDisplayRupees] = useState<number>(targetRupees);
  const currentRef = useRef<number>(targetRupees);

  useEffect(() => {
    if (
      prefersReduced ||
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      currentRef.current = targetRupees;
      setDisplayRupees(targetRupees);
      return;
    }

    const startVal = currentRef.current;
    if (startVal === targetRupees) return;

    const startTime = performance.now();
    const duration = 260;
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - (1 - progress) * (1 - progress);
      const next = Math.round(startVal + (targetRupees - startVal) * eased);
      currentRef.current = next;
      setDisplayRupees(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [targetRupees, prefersReduced]);

  return <>₹{displayRupees}</>;
};

export const LandingHero: React.FC<LandingHeroProps> = ({
  pincode,
  localityLabel,
  hubName,
  onPincodeClick,
  onDemoInteraction,
  initialDemoState,
}) => {
  const [hasUserInteracted, setHasUserInteracted] = useState(false);
  const [selectedDishQuery, setSelectedDishQuery] = useState<string>(HERO_DISH_PRESETS[0].label);
  const [customDishInput, setCustomDishInput] = useState<string>('');
  const [servings, setServings] = useState<number>(HERO_DISH_PRESETS[0].defaultServings);
  const [kitchenCheckedKeys, setKitchenCheckedKeys] = useState<Record<string, boolean>>({});
  const [manualStateOverride, setManualStateOverride] = useState<HeroDemoStatus | undefined>(
    initialDemoState
  );

  const activePreset = useMemo(
    () =>
      HERO_DISH_PRESETS.find((d) => d.label.toLowerCase() === selectedDishQuery.toLowerCase()) ??
      null,
    [selectedDishQuery]
  );

  const previewQuery = useQuery<PublicPreviewResponse>({
    queryKey: ['landing-recipe-preview', selectedDishQuery, servings, pincode || ''],
    enabled: manualStateOverride === undefined && selectedDishQuery.trim().length >= 2,
    staleTime: 30_000,
    retry: 1,
    queryFn: async () => {
      const qs = new URLSearchParams({
        dish: selectedDishQuery,
        servings: String(servings),
      });
      if (pincode) qs.set('pincode', pincode);
      const res = await fetch(`${API_BASE}/recipe/public-preview?${qs.toString()}`);
      if (!res.ok) {
        throw new Error(`Preview unavailable (${res.status})`);
      }
      const json = await res.json();
      if (!json?.success || !json?.data) {
        throw new Error('Unexpected recipe preview response');
      }
      return json.data as PublicPreviewResponse;
    },
  });

  const liveData = previewQuery.data;

  const effectiveStatus: HeroDemoStatus = useMemo(() => {
    if (manualStateOverride !== undefined) return manualStateOverride;
    if (previewQuery.isPending) return 'loading';
    if (previewQuery.isError) return 'error';
    if (!liveData || !liveData.found || !Array.isArray(liveData.lines)) return 'empty';
    return 'ready';
  }, [manualStateOverride, previewQuery.isPending, previewQuery.isError, liveData]);

  // Real store lines partitioned cleanly into To Buy / Check Kitchen / Out at Hub
  const lines = useMemo<PublicPreviewLine[]>(() => {
    if (liveData?.found && Array.isArray(liveData.lines)) {
      return liveData.lines;
    }
    if (manualStateOverride === 'ready') {
      const preset = activePreset ?? HERO_DISH_PRESETS[0];
      return preset.items.map((item) => ({
        ingredientKey: item.id,
        ingredientName: item.name,
        section: item.kind === 'pantry' ? 'check_kitchen' : 'to_buy',
        isPantry: item.kind === 'pantry',
        requiredAmount: item.qtyPerServing * servings,
        requiredUnit: item.unit,
        kitchenDisplay: `${item.qtyPerServing * servings} ${item.unit}`,
        status: item.kind === 'local' ? 'NOT_IN_CATALOG' : 'IN_STOCK',
        statusLabel: item.packNote,
        packCount: item.kind === 'local' ? 0 : 1,
        subtotalPaise: 0,
      }));
    }
    return [];
  }, [liveData, manualStateOverride, activePreset, servings]);

  const stockedHubLines = useMemo(
    () =>
      lines.filter(
        (l) => l.section === 'to_buy' && (l.status === 'IN_STOCK' || l.status === 'LOW_STOCK')
      ),
    [lines]
  );
  const pantryLines = useMemo(() => lines.filter((l) => l.section === 'check_kitchen'), [lines]);
  const localShopLines = useMemo(
    () =>
      lines.filter(
        (l) =>
          l.section === 'to_buy' && (l.status === 'OUT_OF_STOCK' || l.status === 'NOT_IN_CATALOG')
      ),
    [lines]
  );

  const selectedSummary = useMemo(() => {
    let packCount = stockedHubLines.length;
    let totalPaise = stockedHubLines.reduce((sum, l) => sum + (l.subtotalPaise || 0), 0);

    for (const pLine of pantryLines) {
      if (
        kitchenCheckedKeys[pLine.ingredientKey] &&
        (pLine.status === 'IN_STOCK' || pLine.status === 'LOW_STOCK')
      ) {
        packCount += 1;
        totalPaise += pLine.subtotalPaise || 0;
      }
    }

    return { packCount, totalPaise };
  }, [stockedHubLines, pantryLines, kitchenCheckedKeys]);

  const morningSlot = DELIVERY_SLOTS[0]?.timeRange ?? '6:00 AM – 10:00 AM';
  const eveningSlot = DELIVERY_SLOTS[1]?.timeRange ?? '5:00 PM – 9:00 PM';

  const activeDishTitle =
    (liveData?.found && liveData.dishName) || activePreset?.label || selectedDishQuery;

  useEffect(() => {
    if (!hasUserInteracted || effectiveStatus !== 'ready' || !onDemoInteraction) return;
    onDemoInteraction({
      dish: activeDishTitle,
      servings,
      packCount: selectedSummary.packCount,
      totalPaise: selectedSummary.totalPaise,
    });
  }, [
    hasUserInteracted,
    effectiveStatus,
    activeDishTitle,
    servings,
    selectedSummary.packCount,
    selectedSummary.totalPaise,
    onDemoInteraction,
  ]);

  const assistantHref = buildShopHandoffUrl({
    tab: 'assistant',
    dish: activeDishTitle,
    servings,
    pincode,
  });
  const browseHref = buildShopHandoffUrl({ tab: 'browse', pincode });

  const handlePersistHandoff = (tab: 'assistant' | 'browse') => {
    savePendingShopHandoff({
      tab,
      dish: tab === 'assistant' ? activeDishTitle : undefined,
      servings: tab === 'assistant' ? servings : undefined,
      pincode: pincode ?? undefined,
    });
  };

  const handleSelectDishChip = (dish: HeroDishPreset) => {
    setHasUserInteracted(true);
    setManualStateOverride(undefined);
    setSelectedDishQuery(dish.label);
    setCustomDishInput('');
    setServings(dish.defaultServings);
    setKitchenCheckedKeys({});
  };

  const handleCustomDishSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customDishInput.trim();
    if (clean.length < 2) return;
    setHasUserInteracted(true);
    setManualStateOverride(undefined);
    setSelectedDishQuery(clean);
    setKitchenCheckedKeys({});
  };

  const handleToggleKitchenItem = (key: string) => {
    setHasUserInteracted(true);
    setKitchenCheckedKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const displayHubName = liveData?.storeName || hubName || localityLabel || null;

  return (
    <section
      id="top"
      aria-labelledby="hero-heading"
      className="pt-5 pb-12 sm:pt-8 sm:pb-14 lg:pt-10 lg:pb-16"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 xl:gap-12 items-start">
        {/* Left Column — Editorial Value Proposition */}
        <div className="lg:col-span-6 lg:pt-2 min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-lp-line bg-lp-surface text-xs font-medium text-lp-muted">
            <Clock className="w-3.5 h-3.5 text-lp-primary shrink-0" aria-hidden="true" />
            <span>Next-day local store delivery · English &amp; Hinglish</span>
          </div>

          <h1
            id="hero-heading"
            className="mt-4 font-lp-heading font-bold tracking-[-0.03em] text-[clamp(2.1rem,3.6vw,3.35rem)] leading-[1.06] text-lp-text max-w-[14ch]"
          >
            Say what’s cooking. We’ll fill the cart.
          </h1>

          <p className="mt-4 font-lp-body text-base sm:text-[1.0625rem] leading-relaxed text-lp-muted max-w-[48ch]">
            Type a dish in English or Hinglish. Get the ingredients, packs and prices from your
            local store, delivered tomorrow.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={assistantHref}
              onClick={() => handlePersistHandoff('assistant')}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary font-semibold text-base transition-colors"
            >
              <span>Plan a meal</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>

            <Link
              to={browseHref}
              onClick={() => handlePersistHandoff('browse')}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl border border-lp-line-strong bg-lp-surface hover:bg-lp-surface-alt text-lp-text font-medium text-base transition-colors"
            >
              <ShoppingBasket className="w-4 h-4 text-lp-muted" aria-hidden="true" />
              <span>Browse the store</span>
            </Link>
          </div>

          {/* Delivering-to pincode & slots indicator */}
          <div className="mt-7 p-4 rounded-2xl border border-lp-line bg-lp-surface flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 max-w-xl">
            <div className="flex items-start gap-2.5 min-w-0">
              <span
                className="mt-1.5 w-2 h-2 rounded-full bg-lp-primary shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-lp-text">
                  {pincode
                    ? `Delivering tomorrow to ${pincode}${displayHubName ? ` · ${displayHubName}` : ''}`
                    : `Next-day slots${displayHubName ? ` · ${displayHubName}` : ' across Bengaluru, NCR & Patna hubs'}`}
                </p>
                <p className="text-xs text-lp-muted mt-0.5 tabular-nums">
                  {morningSlot} or {eveningSlot}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onPincodeClick}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-lp-line hover:bg-lp-surface-alt text-xs font-semibold text-lp-text shrink-0 transition-colors"
            >
              <MapPin className="w-3.5 h-3.5 text-lp-primary" aria-hidden="true" />
              <span>{pincode ? 'Change pincode' : 'Check pincode'}</span>
            </button>
          </div>
        </div>

        {/* Right Column — Signature Element: Live Dish-to-Receipt Demo */}
        <div className="lg:col-span-6 min-w-0">
          <div
            aria-label="Dish to grocery receipt preview"
            className="rounded-2xl border border-lp-line bg-lp-surface shadow-lp-card overflow-hidden"
          >
            {/* Card Header, Dish Chips, and Search */}
            <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-lp-line space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-lp-heading font-semibold text-base text-lp-text truncate">
                    {activeDishTitle}
                  </p>
                  <p className="text-xs text-lp-muted truncate">
                    {displayHubName
                      ? `Live store catalog · ${displayHubName}`
                      : 'Live store catalog'}
                  </p>
                </div>

                {/* Servings Stepper */}
                <div className="inline-flex items-center gap-1 rounded-xl border border-lp-line bg-lp-bg p-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setHasUserInteracted(true);
                      setServings((s) => Math.max(1, s - 1));
                    }}
                    disabled={servings <= 1}
                    aria-label="Decrease servings"
                    className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-lp-text hover:bg-lp-surface disabled:opacity-40 transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span
                    className="px-2 text-xs font-semibold text-lp-text tabular-nums select-none"
                    aria-live="polite"
                  >
                    {servings} {servings === 1 ? 'person' : 'people'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setHasUserInteracted(true);
                      setServings((s) => Math.min(8, s + 1));
                    }}
                    disabled={servings >= 8}
                    aria-label="Increase servings"
                    className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-lp-text hover:bg-lp-surface disabled:opacity-40 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Dish chips */}
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Sample dishes"
              >
                {HERO_DISH_PRESETS.map((dish) => {
                  const selected =
                    effectiveStatus !== 'empty' &&
                    selectedDishQuery.toLowerCase() === dish.label.toLowerCase();
                  return (
                    <button
                      key={dish.id}
                      type="button"
                      onClick={() => handleSelectDishChip(dish)}
                      aria-pressed={selected}
                      className={`min-h-[40px] px-3.5 rounded-full text-xs font-medium border transition-colors ${
                        selected
                          ? 'border-lp-primary bg-lp-primary text-lp-on-primary font-semibold'
                          : 'border-lp-line bg-lp-bg text-lp-text hover:bg-lp-surface-alt'
                      }`}
                    >
                      {dish.label}
                    </button>
                  );
                })}
              </div>

              {/* Try another dish (deterministic zero-LLM lookup) */}
              <form onSubmit={handleCustomDishSubmit} className="flex gap-2">
                <label htmlFor="hero-dish-input" className="sr-only">
                  Try another dish name
                </label>
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-3.5 h-3.5 text-lp-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="hero-dish-input"
                    type="text"
                    value={customDishInput}
                    onChange={(e) => setCustomDishInput(e.target.value)}
                    placeholder="Try Palak paneer, Chole, Khichdi..."
                    maxLength={60}
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-lp-line bg-lp-bg text-xs text-lp-text placeholder:text-lp-muted focus:outline-none focus:border-lp-primary"
                  />
                </div>
                <button
                  type="submit"
                  disabled={customDishInput.trim().length < 2}
                  className="min-h-[40px] px-3.5 rounded-xl border border-lp-line bg-lp-bg hover:bg-lp-surface-alt text-xs font-semibold text-lp-primary disabled:opacity-45 transition-colors shrink-0"
                >
                  Check dish
                </button>
              </form>
            </div>

            {/* Card Body: Explicit States (loading | error | empty | ready) */}
            {effectiveStatus === 'loading' && (
              <div
                className="p-4 sm:p-5 space-y-3"
                aria-busy="true"
                aria-label="Loading recipe receipt"
              >
                <p className="text-xs text-lp-muted">Checking live store packs and prices…</p>
                {[1, 2, 3, 4].map((row) => (
                  <div
                    key={row}
                    className="flex items-center justify-between gap-3 py-2 border-b border-lp-line last:border-b-0"
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3.5 w-40 rounded bg-lp-surface-alt animate-pulse" />
                      <div className="h-3 w-24 rounded bg-lp-surface-alt animate-pulse" />
                    </div>
                    <div className="h-5 w-16 rounded bg-lp-surface-alt animate-pulse" />
                  </div>
                ))}
              </div>
            )}

            {effectiveStatus === 'error' && (
              <div className="p-6 text-center space-y-3" role="alert">
                <div className="w-10 h-10 rounded-full bg-lp-error-soft text-lp-error flex items-center justify-center mx-auto">
                  <AlertCircle className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-lp-text">Could not load store preview</p>
                  <p className="text-xs text-lp-muted max-w-xs mx-auto">
                    The store API may be waking up. Try again or plan directly inside the app.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setManualStateOverride(undefined);
                    void previewQuery.refetch();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-lp-line bg-lp-bg hover:bg-lp-surface-alt text-xs font-semibold text-lp-primary transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Try again</span>
                </button>
              </div>
            )}

            {effectiveStatus === 'empty' && (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm font-semibold text-lp-text">
                  No preset match for “{selectedDishQuery}”
                </p>
                <p className="text-xs text-lp-muted max-w-xs mx-auto">
                  Pick a dish above or open CartPilot AI in the app for custom recipes in English or
                  Hinglish.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectDishChip(HERO_DISH_PRESETS[0])}
                    className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-xs font-semibold transition-colors"
                  >
                    Load Paneer bhurji
                  </button>
                  <Link
                    to={assistantHref}
                    onClick={() => handlePersistHandoff('assistant')}
                    className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl border border-lp-line bg-lp-bg hover:bg-lp-surface-alt text-xs font-semibold text-lp-primary transition-colors"
                  >
                    Ask CartPilot AI
                  </Link>
                </div>
              </div>
            )}

            {effectiveStatus === 'ready' && (
              <div className="divide-y divide-lp-line lg:max-h-[300px] xl:max-h-[330px] lg:overflow-y-auto">
                {/* Hub-matched stocked items */}
                <ul
                  className="divide-y divide-lp-line px-4 sm:px-5"
                  aria-label="Matched hub ingredients"
                >
                  {stockedHubLines.map((line) => (
                    <li
                      key={line.ingredientKey}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-lp-text truncate">
                          {line.product?.name || line.ingredientName}
                        </p>
                        <p className="text-xs text-lp-muted tabular-nums">
                          {line.packDisplay ||
                            `Need ${line.kitchenDisplay || `${line.requiredAmount} ${line.requiredUnit}`}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {line.subtotalPaise > 0 && (
                          <span className="font-semibold text-lp-text tabular-nums">
                            {formatPaiseToRupees(line.subtotalPaise)}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-lp-success-soft text-lp-success text-xs font-medium">
                          <Check className="w-3 h-3" aria-hidden="true" />
                          <span>{line.status === 'LOW_STOCK' ? 'Low stock' : 'In stock'}</span>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Check your kitchen (pantry staples) */}
                {pantryLines.length > 0 && (
                  <div className="px-4 sm:px-5 py-3 bg-lp-bg/50 space-y-1.5">
                    <p className="text-xs font-semibold text-lp-muted">Check your kitchen</p>
                    {pantryLines.map((line) => {
                      const checked = Boolean(kitchenCheckedKeys[line.ingredientKey]);
                      const canAdd = line.status === 'IN_STOCK' || line.status === 'LOW_STOCK';
                      return (
                        <label
                          key={line.ingredientKey}
                          className="flex items-center justify-between gap-3 min-h-[40px] cursor-pointer text-sm"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!canAdd}
                              onChange={() => handleToggleKitchenItem(line.ingredientKey)}
                              className="w-4 h-4 rounded accent-lp-primary cursor-pointer shrink-0 disabled:opacity-40"
                            />
                            <span className="text-lp-text truncate">
                              {line.product?.name || line.ingredientName}{' '}
                              <span className="text-xs text-lp-muted tabular-nums">
                                (
                                {line.kitchenDisplay ||
                                  `${line.requiredAmount} ${line.requiredUnit}`}
                                )
                              </span>
                            </span>
                          </span>
                          <span className="text-xs text-lp-muted shrink-0 tabular-nums">
                            {!canAdd
                              ? 'Out at hub'
                              : checked && line.subtotalPaise > 0
                                ? `+${formatPaiseToRupees(line.subtotalPaise)}`
                                : line.subtotalPaise > 0
                                  ? `${formatPaiseToRupees(line.subtotalPaise)} · skip if stocked`
                                  : 'Skip if stocked'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {/* Out at hub, buy locally */}
                {localShopLines.length > 0 && (
                  <div className="px-4 sm:px-5 py-3 space-y-1.5">
                    {localShopLines.map((line) => (
                      <div
                        key={line.ingredientKey}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-lp-text truncate">{line.ingredientName}</p>
                          <p className="text-xs text-lp-muted tabular-nums">
                            Need{' '}
                            {line.kitchenDisplay || `${line.requiredAmount} ${line.requiredUnit}`}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-lp-surface-alt text-lp-muted text-xs font-medium shrink-0">
                          <Store className="w-3 h-3" aria-hidden="true" />
                          <span>Out at hub, buy locally</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Receipt Footer — Polite Live Total & Add in the app */}
            <div
              id="hero-receipt-footer"
              className="px-4 py-3.5 sm:px-5 sm:py-4 border-t border-lp-line bg-lp-bg/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-baseline gap-2" aria-live="polite">
                  <span className="text-xs font-medium text-lp-muted">Total</span>
                  <span className="font-lp-heading font-bold text-base text-lp-text tabular-nums">
                    {effectiveStatus === 'ready' ? (
                      selectedSummary.totalPaise > 0 ? (
                        <>
                          <RollingRupees targetPaise={selectedSummary.totalPaise} /> ·{' '}
                          {selectedSummary.packCount}{' '}
                          {selectedSummary.packCount === 1 ? 'pack' : 'packs'}
                        </>
                      ) : (
                        `${selectedSummary.packCount} store ${
                          selectedSummary.packCount === 1 ? 'pack' : 'packs'
                        } matched`
                      )
                    ) : (
                      'Store price on load'
                    )}
                  </span>
                </div>
                <p className="text-xs text-lp-muted mt-0.5 tabular-nums">
                  Items + ₹{PRICING_CONFIG.platformFee} handling · Free delivery over ₹
                  {PRICING_CONFIG.freeDeliveryThreshold} (else ₹{PRICING_CONFIG.deliveryFee})
                </p>
              </div>

              <Link
                to={assistantHref}
                onClick={() => handlePersistHandoff('assistant')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm font-semibold shrink-0 transition-colors"
              >
                <span>Add in the app</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
