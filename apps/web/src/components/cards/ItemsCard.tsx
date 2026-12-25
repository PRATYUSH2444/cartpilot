import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Plus,
  Minus,
  Check,
  ShoppingCart,
  ChevronDown,
  ChevronUp,
  Store,
  RefreshCw,
  ArrowLeftRight,
  Loader2,
  ChefHat,
  PackageCheck,
} from 'lucide-react';
import { PopulatedCartItem } from '../../types';
import { Button } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

export interface IngredientLineItem {
  ingredientKey?: string;
  ingredientId?: string;
  ingredientName: string;
  name?: string;
  dish?: string;
  role?: 'core' | 'optional' | 'pantry';
  scaling?: 'linear' | 'gentle' | 'fixed';
  section?: 'to_buy' | 'check_kitchen';
  isPantry?: boolean;
  alreadyInKitchen?: boolean;
  defaultSelected?: boolean;
  requiredAmount?: number;
  requiredUnit?: string;
  kitchenDisplay?: string;
  packDisplay?: string;
  extraAmount?: number;
  extraLabel?: string;
  cheaperPackTip?: string;
  selectedPacks?: Array<{
    productId: string;
    name: string;
    packageSize: number;
    packageUnit: string;
    packCount: number;
    unitPricePaise: number;
    subtotalPaise: number;
  }>;
  outlierFlag?: 'too_low' | 'too_high';
  outlierNote?: string;
  status:
    | 'IN_STOCK'
    | 'LOW_STOCK'
    | 'OUT_OF_STOCK'
    | 'NOT_IN_CATALOG'
    | 'AVAILABLE'
    | 'PARTIALLY_AVAILABLE'
    | 'NOT_LISTED'
    | 'ALTERNATIVE_AVAILABLE';
  statusLabel?: string;
  packCount?: number;
  subtotalPaise?: number;
  product?: {
    id: string;
    name: string;
    slug?: string;
    category?: string;
    packageSize: number;
    packageUnit: string;
    unitPricePaise: number;
    availableStock: number;
    imageUrl?: string;
  };
  matchedProduct?: {
    id: string;
    name: string;
    category?: string;
    packageSize: number;
    packageUnit: string;
    unitPricePaise: number;
    formattedUnitPrice?: string;
    availableStock: number;
    imageUrl?: string;
  };
  alternatives?: Array<{
    id: string;
    name: string;
    category?: string;
    packageSize: number;
    packageUnit: string;
    unitPricePaise: number;
    availableStock: number;
    imageUrl?: string;
    isSubstitute?: boolean;
    substituteLabel?: string;
  }>;
  alternativeSuggestion?: {
    name: string;
    reason?: string;
    availableProduct?: {
      id: string;
      name: string;
      packageSize: number;
      packageUnit: string;
      pricePaise: number;
      formattedPrice?: string;
      availableStock: number;
    };
  };
  productId?: string;
  unitPricePaise?: number;
  pricePaise?: number;
  availableStock?: number;
  quantity?: number;
  surplusNote?: string;
}

export interface DynamicRecipeCardPayload {
  planId?: string;
  planVersion?: number;
  dishKey?: string;
  dishName?: string;
  dish?: string;
  servings?: number;
  servingsBase?: number;
  includePantry?: boolean;
  excludedKeys?: string[];
  allergenNotice?: string;
  outlierWarnings?: string[];
  budgetComparison?: {
    statedBudgetPaise: number;
    formattedStatedBudget: string;
    isUnderBudget: boolean;
    diffPaise: number;
  };
  cuisine?: string;
  instructions?: string[];
  totalIngredientsCount?: number;
  availableCount?: number;
  missingCount?: number;
  lines?: IngredientLineItem[];
  items?: IngredientLineItem[];
  availableItems?: IngredientLineItem[];
  missingItems?: IngredientLineItem[];
  unmatchedKeys?: string[];
  totalAvailablePaise?: number;
  coreTotalPaise?: number;
}

export interface RecalculateParams {
  messageId?: string;
  dishKey: string;
  dishName?: string;
  servings: number;
  excludedKeys?: string[];
  includePantry?: boolean;
  overrides?: Record<string, string>;
}

interface NormalizedIngredient {
  rowKey: string;
  id: string;
  ingredientKey: string;
  productId: string;
  name: string;
  productName: string;
  packageSize?: number;
  packageUnit?: string;
  unitPricePaise: number;
  stock: number;
  defaultPackCount: number;
  requiredAmount?: number;
  requiredUnit: string;
  kitchenDisplay?: string;
  packDisplay?: string;
  extraLabel?: string;
  cheaperPackTip?: string;
  selectedPacks?: IngredientLineItem['selectedPacks'];
  outlierNote?: string;
  isPantry: boolean;
  alreadyInKitchen: boolean;
  section: 'to_buy' | 'check_kitchen';
  defaultSelected: boolean;
  status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NOT_IN_CATALOG';
  subtotalPaise: number;
  alternatives: NonNullable<IngredientLineItem['alternatives']>;
  altSuggestion?: IngredientLineItem['alternativeSuggestion'];
}

interface ItemsCardProps {
  messageId?: string;
  cardData: DynamicRecipeCardPayload | any;
  onAddToCart: (productId: string, quantity: number) => void;
  onAddAllToCart?: (
    items: Array<{ productId: string; quantity: number }>,
    messageId?: string,
    meta?: { planId?: string; planVersion?: number }
  ) => Promise<void> | void;
  onRecalculate?: (params: RecalculateParams) => Promise<void> | void;
  onMarkAlreadyHave?: (
    ingredientKey: string,
    haveIt: boolean,
    messageId?: string
  ) => Promise<void> | void;
  cartItems?: PopulatedCartItem[];
  onUpdateQuantity?: (productId: string, quantity: number) => void;
  title?: string;
}

/* ── Per-Ingredient Quantity Stepper ─────────────────────────────────────── */
const IngredientQuantityControl: React.FC<{
  label: string;
  quantity: number;
  maxStock: number;
  disabled?: boolean;
  onChange: (nextQty: number) => void;
}> = ({ label, quantity, maxStock, disabled = false, onChange }) => {
  const canDecrease = !disabled && quantity > 0;
  const canIncrease = !disabled && quantity < maxStock;

  return (
    <div
      className="inline-flex items-center rounded-full border border-[--line] bg-[--bg] h-8 shrink-0"
      role="group"
      aria-label={`Purchase quantity for ${label}`}
    >
      <button
        type="button"
        onClick={() => canDecrease && onChange(quantity - 1)}
        disabled={!canDecrease}
        aria-label={`Decrease ${label} quantity`}
        className="w-8 h-8 rounded-l-full flex items-center justify-center text-[--ink-2] hover:text-[--ink] hover:bg-[--surface-2] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>

      <span className="min-w-[24px] px-1 text-center text-xs font-bold text-[--ink] tabular-nums select-none">
        {quantity}
      </span>

      <button
        type="button"
        onClick={() => canIncrease && onChange(quantity + 1)}
        disabled={!canIncrease}
        aria-label={`Increase ${label} quantity`}
        className="w-8 h-8 rounded-r-full flex items-center justify-center text-[--ink-2] hover:text-[--ink] hover:bg-[--surface-2] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

/* ── Clean Text-First Ingredient Row (Zero Images) ───────────────────────── */
const IngredientRow: React.FC<{
  item: NormalizedIngredient;
  quantity: number;
  inCartQty: number;
  canServerRecalc: boolean;
  isRecalculating: boolean;
  swapOpen: boolean;
  onToggleSwap: () => void;
  onSwapProduct: (ingredientKey: string, altProductId: string) => void;
  onToggleCheck: () => void;
  onChangeQty: (nextQty: number) => void;
  onMarkAlreadyHave?: (
    ingredientKey: string,
    haveIt: boolean,
    messageId?: string
  ) => Promise<void> | void;
  dishKey: string;
  messageId?: string;
}> = ({
  item,
  quantity,
  inCartQty,
  canServerRecalc,
  isRecalculating,
  swapOpen,
  onToggleSwap,
  onSwapProduct,
  onToggleCheck,
  onChangeQty,
  onMarkAlreadyHave,
  dishKey,
  messageId,
}) => {
  const isOOS = item.status === 'OUT_OF_STOCK';
  const isLow = item.status === 'LOW_STOCK';
  const isSelected = !isOOS && quantity > 0;
  const hasAlternatives = item.alternatives.length > 0;

  const packUnitLabel =
    item.packageSize && item.packageUnit ? `${item.packageSize} ${item.packageUnit} pack` : 'pack';
  const reqText = item.kitchenDisplay
    ? `${item.kitchenDisplay} required`
    : item.requiredAmount
      ? `${item.requiredAmount} ${item.requiredUnit} required`
      : '';

  const rowTotalPaise =
    quantity <= 0
      ? item.unitPricePaise
      : quantity === item.defaultPackCount && item.selectedPacks && item.selectedPacks.length > 1
        ? item.subtotalPaise
        : item.unitPricePaise * quantity;

  return (
    <div className={`py-3 transition-opacity ${isOOS ? 'opacity-65' : ''}`}>
      <div className="flex items-start gap-2.5 sm:gap-3">
        {/* Selection Checkbox */}
        <button
          type="button"
          onClick={onToggleCheck}
          disabled={isOOS}
          role="checkbox"
          aria-checked={isSelected}
          aria-label={`Select ${item.name}`}
          className={`mt-0.5 w-5 h-5 rounded-[6px] flex items-center justify-center transition-colors shrink-0 ${
            isOOS
              ? 'border border-[--line] bg-[--surface-2] cursor-not-allowed opacity-50'
              : isSelected
                ? 'bg-[--brand] text-[--on-brand] cursor-pointer'
                : 'border-2 border-[--mut] bg-transparent hover:border-[--ink] cursor-pointer'
          }`}
        >
          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        </button>

        {/* Ingredient Text + Actions + Mobile/Desktop Alignment */}
        <div className="flex-1 min-w-0">
          {/* Line 1: Ingredient name + Price (always visible on mobile & desktop) */}
          <div className="flex items-baseline justify-between gap-2">
            <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-sm font-semibold leading-snug break-words ${
                  isSelected ? 'text-[--ink]' : 'text-[--ink-2]'
                }`}
              >
                {item.name}
              </span>
              {item.productName && item.productName.toLowerCase() !== item.name.toLowerCase() && (
                <span className="text-xs text-[--mut] break-words">({item.productName})</span>
              )}
              {item.alreadyInKitchen && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[--brand-soft] text-[--brand] font-semibold">
                  In kitchen
                </span>
              )}
              {isLow && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/10 text-[--danger] font-semibold tabular-nums">
                  Only {item.stock} left
                </span>
              )}
              {isOOS && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[--surface-2] text-[--mut] font-semibold">
                  Out of stock
                </span>
              )}
            </div>

            <span
              className={`text-sm font-bold tabular-nums shrink-0 ${
                isSelected ? 'text-[--ink]' : 'text-[--mut]'
              }`}
            >
              {formatRupeesFromPaise(rowTotalPaise, 2)}
            </span>
          </div>

          {/* Line 2: Recipe requirement vs Store pack + Stepper */}
          <div className="mt-1.5 flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs text-[--mut] tabular-nums leading-relaxed min-w-0">
              <span>
                {[reqText, `${packUnitLabel} · ${formatRupeesFromPaise(item.unitPricePaise, 2)}`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>

              {(hasAlternatives && canServerRecalc) ||
              (onMarkAlreadyHave && dishKey !== 'custom_grocery_list') ||
              inCartQty > 0 ? (
                <div className="mt-1 flex items-center gap-2.5 flex-wrap">
                  {hasAlternatives && canServerRecalc && (
                    <button
                      type="button"
                      onClick={onToggleSwap}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[--brand] hover:underline cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      <span>{swapOpen ? 'Hide options' : 'Swap pack'}</span>
                    </button>
                  )}

                  {onMarkAlreadyHave && dishKey !== 'custom_grocery_list' && (
                    <button
                      type="button"
                      onClick={() =>
                        onMarkAlreadyHave(item.ingredientKey, !item.alreadyInKitchen, messageId)
                      }
                      className="text-[11px] font-medium text-[--mut] hover:text-[--ink] underline-offset-2 hover:underline cursor-pointer"
                    >
                      {item.alreadyInKitchen ? 'Need to buy' : 'Already have'}
                    </button>
                  )}

                  {inCartQty > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[--brand] tabular-nums">
                      <PackageCheck className="w-3 h-3" />
                      <span>{inCartQty} in cart</span>
                    </span>
                  )}
                </div>
              ) : null}

              {(item.cheaperPackTip || item.outlierNote) && (
                <div className="mt-0.5 space-y-0.5 text-[11px]">
                  {item.cheaperPackTip && (
                    <p className="text-[--brand] font-medium">Tip: {item.cheaperPackTip}</p>
                  )}
                  {item.outlierNote && <p className="text-[--warn]">{item.outlierNote}</p>}
                </div>
              )}
            </div>

            {!isOOS && (
              <IngredientQuantityControl
                label={item.name}
                quantity={quantity}
                maxStock={item.stock}
                disabled={isRecalculating}
                onChange={onChangeQty}
              />
            )}
          </div>

          {/* Inline Substitute / Pack Switcher */}
          {(swapOpen || (isOOS && hasAlternatives)) && (
            <div className="mt-2 pt-2 border-t border-[--line] space-y-1.5">
              <span className="block text-[11px] font-semibold text-[--mut]">
                {isOOS ? 'In-stock alternatives (tap to swap):' : 'Available pack or brand swaps:'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {item.alternatives.map((alt) => (
                  <button
                    key={alt.id}
                    type="button"
                    onClick={() => onSwapProduct(item.ingredientKey, alt.id)}
                    disabled={isRecalculating}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[--r-sm] bg-[--bg] border border-[--line] hover:border-[--brand] text-xs text-[--ink] cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3 h-3 text-[--brand]" />
                    <span className="font-medium">{alt.name}</span>
                    <span className="text-[--mut] tabular-nums">
                      ({alt.packageSize} {alt.packageUnit} ·{' '}
                      {formatRupeesFromPaise(alt.unitPricePaise, 2)})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isOOS && !hasAlternatives && item.altSuggestion && (
            <p className="mt-1.5 text-xs text-[--mut]">
              <span className="font-semibold text-[--brand]">Alternative: </span>
              {item.altSuggestion.name}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

/* ── Main Recipe / Grocery List Card ─────────────────────────────────────── */
export const ItemsCard: React.FC<ItemsCardProps> = ({
  messageId,
  cardData,
  onAddToCart,
  onAddAllToCart,
  onRecalculate,
  onMarkAlreadyHave,
  cartItems,
}) => {
  const [isAddingAll, setIsAddingAll] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [openSwapKey, setOpenSwapKey] = useState<string | null>(null);
  const [showPantrySection, setShowPantrySection] = useState(false);
  const [showUnavailableSection, setShowUnavailableSection] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, string>>({});

  const payload: DynamicRecipeCardPayload = cardData || {};
  const servingsCount = Number(payload.servings) || 2;
  const [includePantry, setIncludePantry] = useState<boolean>(Boolean(payload.includePantry));

  useEffect(() => {
    setIncludePantry(Boolean(payload.includePantry));
  }, [payload.includePantry]);

  const rawLines: IngredientLineItem[] = useMemo(() => {
    if (Array.isArray(payload.lines) && payload.lines.length > 0) return payload.lines;
    if (Array.isArray(payload.items) && payload.items.length > 0) return payload.items;
    if (Array.isArray(cardData)) return cardData;
    return [];
  }, [payload.lines, payload.items, cardData]);

  const dishName = payload.dishName || payload.dish || 'Grocery items';
  const dishKey = payload.dishKey || '';
  const isRecipeCard = Boolean(
    dishKey && dishKey !== 'custom_grocery_list' && dishKey !== 'catalog_items'
  );
  const canServerRecalc = Boolean(onRecalculate && isRecipeCard);

  const normalizedItems: NormalizedIngredient[] = useMemo(() => {
    return rawLines.map((item, idx) => {
      const name = item.ingredientName || item.name || `Ingredient #${idx + 1}`;
      const ingKey = item.ingredientKey || name.toLowerCase().replace(/\s+/g, '_');
      const prod = item.product || item.matchedProduct || null;
      const prodId = prod?.id || item.productId || '';
      const unitPricePaise = prod?.unitPricePaise || item.unitPricePaise || item.pricePaise || 0;
      const stock = prod?.availableStock ?? item.availableStock ?? 10;
      const defaultPackCount = Math.max(1, item.packCount || item.quantity || 1);
      const isPantry = Boolean(item.isPantry || item.role === 'pantry');

      let status: NormalizedIngredient['status'] = 'IN_STOCK';
      const rawStatus = (item.status || '').toUpperCase();

      if (rawStatus === 'NOT_IN_CATALOG' || rawStatus === 'NOT_LISTED' || !prodId) {
        status = 'NOT_IN_CATALOG';
      } else if (rawStatus === 'OUT_OF_STOCK' || stock <= 0) {
        status = 'OUT_OF_STOCK';
      } else if (rawStatus === 'LOW_STOCK' || stock <= 5) {
        status = 'LOW_STOCK';
      }

      return {
        rowKey: `${ingKey}__${idx}`,
        id: prodId || `unmatched-${idx}`,
        ingredientKey: ingKey,
        productId: prodId,
        name,
        productName: prod?.name || name,
        packageSize: prod?.packageSize,
        packageUnit: prod?.packageUnit,
        unitPricePaise,
        stock,
        defaultPackCount,
        requiredAmount: item.requiredAmount,
        requiredUnit: item.requiredUnit || '',
        kitchenDisplay: item.kitchenDisplay,
        packDisplay: item.packDisplay,
        extraLabel: item.extraLabel,
        cheaperPackTip: item.cheaperPackTip,
        selectedPacks: item.selectedPacks,
        outlierNote: item.outlierNote,
        isPantry,
        alreadyInKitchen: Boolean(item.alreadyInKitchen),
        section:
          item.section ||
          (isPantry || item.alreadyInKitchen ? ('check_kitchen' as const) : ('to_buy' as const)),
        defaultSelected:
          typeof item.defaultSelected === 'boolean' ? item.defaultSelected : !isPantry,
        status,
        subtotalPaise: item.subtotalPaise || unitPricePaise * defaultPackCount,
        alternatives: item.alternatives || [],
        altSuggestion: item.alternativeSuggestion,
      };
    });
  }, [rawLines]);

  // Per-row purchase quantities (0 = unchecked, >= 1 = selected pack count)
  const lastNonZeroQtyRef = useRef<Record<string, number>>({});
  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const it of normalizedItems) {
      if (it.status === 'NOT_IN_CATALOG' || it.status === 'OUT_OF_STOCK' || !it.productId) {
        init[it.rowKey] = 0;
      } else if (it.defaultSelected) {
        const clamped = Math.min(it.defaultPackCount, Math.max(1, it.stock));
        init[it.rowKey] = clamped;
        lastNonZeroQtyRef.current[it.rowKey] = clamped;
      } else {
        init[it.rowKey] = 0;
        lastNonZeroQtyRef.current[it.rowKey] = Math.min(it.defaultPackCount, Math.max(1, it.stock));
      }
    }
    return init;
  });

  // Sync any newly recalculated/swapped rows cleanly while preserving existing user adjustments
  useEffect(() => {
    setQuantities((prev) => {
      const next: Record<string, number> = {};
      for (const it of normalizedItems) {
        const prevVal = prev[it.rowKey];
        if (it.status === 'NOT_IN_CATALOG' || it.status === 'OUT_OF_STOCK' || !it.productId) {
          next[it.rowKey] = 0;
        } else if (prevVal !== undefined) {
          next[it.rowKey] = Math.min(prevVal, it.stock);
        } else if (it.defaultSelected) {
          const def = Math.min(it.defaultPackCount, Math.max(1, it.stock));
          next[it.rowKey] = def;
          lastNonZeroQtyRef.current[it.rowKey] = def;
        } else {
          next[it.rowKey] = 0;
          lastNonZeroQtyRef.current[it.rowKey] = Math.min(
            it.defaultPackCount,
            Math.max(1, it.stock)
          );
        }
      }
      return next;
    });
  }, [normalizedItems]);

  const setRowQty = (item: NormalizedIngredient, nextQty: number) => {
    if (item.status === 'OUT_OF_STOCK' || item.status === 'NOT_IN_CATALOG') return;
    const clamped = Math.max(0, Math.min(item.stock, Math.round(nextQty)));
    if (clamped > 0) {
      lastNonZeroQtyRef.current[item.rowKey] = clamped;
    }
    setQuantities((prev) => ({ ...prev, [item.rowKey]: clamped }));
  };

  const toggleRowCheck = (item: NormalizedIngredient) => {
    if (item.status === 'OUT_OF_STOCK' || item.status === 'NOT_IN_CATALOG') return;
    const current = quantities[item.rowKey] ?? 0;
    if (current > 0) {
      lastNonZeroQtyRef.current[item.rowKey] = current;
      setQuantities((prev) => ({ ...prev, [item.rowKey]: 0 }));
    } else {
      const restored = Math.min(
        Math.max(1, lastNonZeroQtyRef.current[item.rowKey] || item.defaultPackCount),
        Math.max(1, item.stock)
      );
      setQuantities((prev) => ({ ...prev, [item.rowKey]: restored }));
    }
  };

  const triggerServerRecalc = async (nextState: {
    includePantry?: boolean;
    overrides?: Record<string, string>;
  }) => {
    if (!canServerRecalc || !onRecalculate || isRecalculating) return;
    setIsRecalculating(true);
    try {
      await onRecalculate({
        messageId,
        dishKey,
        dishName,
        servings: servingsCount,
        excludedKeys: payload.excludedKeys || [],
        includePantry: nextState.includePantry ?? includePantry,
        overrides: nextState.overrides ?? overrides,
      });
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleTogglePantryBasics = async () => {
    const nextPantry = !includePantry;
    setIncludePantry(nextPantry);
    if (nextPantry) {
      setShowPantrySection(true);
    }
    setQuantities((prev) => {
      const next = { ...prev };
      for (const it of normalizedItems) {
        if (
          (it.isPantry || it.section === 'check_kitchen') &&
          it.productId &&
          it.status !== 'OUT_OF_STOCK' &&
          it.status !== 'NOT_IN_CATALOG'
        ) {
          next[it.rowKey] = nextPantry
            ? Math.min(
                Math.max(1, lastNonZeroQtyRef.current[it.rowKey] || it.defaultPackCount),
                it.stock
              )
            : 0;
        }
      }
      return next;
    });
    if (canServerRecalc) {
      await triggerServerRecalc({ includePantry: nextPantry });
    }
  };

  const handleSwapProduct = async (ingredientKey: string, altProductId: string) => {
    const nextOverrides = { ...overrides, [ingredientKey]: altProductId };
    setOverrides(nextOverrides);
    setOpenSwapKey(null);
    if (canServerRecalc) {
      await triggerServerRecalc({ overrides: nextOverrides });
    }
  };

  const { toBuyItems, pantryItems, unavailableItems } = useMemo(() => {
    const toBuy: NormalizedIngredient[] = [];
    const pantry: NormalizedIngredient[] = [];
    const unavail: NormalizedIngredient[] = [];

    for (const it of normalizedItems) {
      if (it.status === 'NOT_IN_CATALOG' || !it.productId) {
        unavail.push(it);
      } else if (it.section === 'check_kitchen' || it.isPantry) {
        pantry.push(it);
      } else {
        toBuy.push(it);
      }
    }
    return { toBuyItems: toBuy, pantryItems: pantry, unavailableItems: unavail };
  }, [normalizedItems]);

  const { selectedCount, totalSelectedPaise, itemsToBulkAdd, selectedPantryCount } = useMemo(() => {
    let count = 0;
    let pantrySel = 0;
    let totalPaise = 0;
    const packTotals = new Map<string, number>();

    for (const it of [...toBuyItems, ...pantryItems]) {
      const qty = quantities[it.rowKey] ?? 0;
      if (it.status !== 'OUT_OF_STOCK' && it.productId && qty > 0) {
        count++;
        if (it.section === 'check_kitchen' || it.isPantry) pantrySel++;
        if (qty === it.defaultPackCount && it.selectedPacks && it.selectedPacks.length > 1) {
          totalPaise += it.subtotalPaise;
          for (const pk of it.selectedPacks) {
            packTotals.set(pk.productId, (packTotals.get(pk.productId) || 0) + pk.packCount);
          }
        } else {
          totalPaise += it.unitPricePaise * qty;
          packTotals.set(it.productId, (packTotals.get(it.productId) || 0) + qty);
        }
      }
    }
    return {
      selectedCount: count,
      selectedPantryCount: pantrySel,
      totalSelectedPaise: totalPaise,
      itemsToBulkAdd: Array.from(packTotals.entries()).map(([productId, quantity]) => ({
        productId,
        quantity,
      })),
    };
  }, [toBuyItems, pantryItems, quantities]);

  const getCartQuantity = (productId: string): number => {
    if (!cartItems || !productId) return 0;
    const match = cartItems.find(
      (ci) => (ci as any).product?._id === productId || ci.productId === productId
    );
    return match ? match.quantity : 0;
  };

  const handleBulkAdd = async () => {
    if (itemsToBulkAdd.length === 0 || isAddingAll) return;
    setIsAddingAll(true);
    try {
      if (onAddAllToCart) {
        await onAddAllToCart(itemsToBulkAdd, messageId, {
          planId: payload.planId,
          planVersion: payload.planVersion,
        });
      } else {
        for (const item of itemsToBulkAdd) {
          await onAddToCart(item.productId, item.quantity);
        }
      }
    } finally {
      setIsAddingAll(false);
    }
  };

  const totalIngredientCount = normalizedItems.length;

  return (
    <div className="w-full rounded-[--r-lg] bg-[--surface] border border-[--line] overflow-hidden my-1.5">
      {/* 1. Recipe Header (Informational only — NO servings stepper, NO title truncation) */}
      <div className="px-4 py-3.5 border-b border-[--line] flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center shrink-0 mt-0.5">
            <ChefHat className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-[--ink] leading-snug break-words">
                {dishName}
              </h3>
              {isRecalculating && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[--brand] shrink-0" />
              )}
            </div>
            <p className="text-xs text-[--mut] tabular-nums mt-0.5">
              {isRecipeCard
                ? `${servingsCount} ${servingsCount === 1 ? 'serving' : 'servings'} · `
                : ''}
              {totalIngredientCount} {totalIngredientCount === 1 ? 'ingredient' : 'ingredients'} ·{' '}
              {selectedCount} selected
            </p>
          </div>
        </div>

        <span className="px-2.5 py-0.5 rounded-full bg-[--brand-soft] text-[--brand] text-[11px] font-semibold shrink-0">
          {isRecipeCard ? 'Recipe' : 'Grocery list'}
        </span>
      </div>

      {/* Optional Policy / Allergen / Budget Notice */}
      {(payload.allergenNotice || payload.budgetComparison) && (
        <div className="px-4 py-2 bg-[--surface-2] border-b border-[--line] flex flex-wrap items-center justify-between gap-2 text-xs">
          {payload.allergenNotice && (
            <span className="text-[--warn] font-medium">{payload.allergenNotice}</span>
          )}
          {payload.budgetComparison && (
            <span
              className={`font-semibold tabular-nums ${
                payload.budgetComparison.isUnderBudget ? 'text-[--brand]' : 'text-[--warn]'
              }`}
            >
              {payload.budgetComparison.isUnderBudget
                ? `Within ${payload.budgetComparison.formattedStatedBudget} budget`
                : `Above ${payload.budgetComparison.formattedStatedBudget} budget`}
            </span>
          )}
        </div>
      )}

      {/* 2. Ingredients List (Natural flow, NO nested scrollbar) */}
      <div className="px-4 py-1 divide-y divide-[--line]">
        {toBuyItems.length > 0 ? (
          toBuyItems.map((item) => (
            <IngredientRow
              key={item.rowKey}
              item={item}
              quantity={quantities[item.rowKey] ?? 0}
              inCartQty={getCartQuantity(item.productId)}
              canServerRecalc={canServerRecalc}
              isRecalculating={isRecalculating}
              swapOpen={openSwapKey === item.ingredientKey}
              onToggleSwap={() =>
                setOpenSwapKey((curr) => (curr === item.ingredientKey ? null : item.ingredientKey))
              }
              onSwapProduct={handleSwapProduct}
              onToggleCheck={() => toggleRowCheck(item)}
              onChangeQty={(nextQty) => setRowQty(item, nextQty)}
              onMarkAlreadyHave={onMarkAlreadyHave}
              dishKey={dishKey}
              messageId={messageId}
            />
          ))
        ) : (
          <div className="py-3 text-xs text-[--mut]">
            No main ingredients need purchasing — review optional pantry staples or local items
            below.
          </div>
        )}
      </div>

      {/* 3. Pantry Staples (Compact Collapsible Section + Quick Include Toggle) */}
      {pantryItems.length > 0 && (
        <div className="border-t border-[--line] bg-[--bg]/40">
          <div className="px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={handleTogglePantryBasics}
                disabled={isRecalculating}
                role="checkbox"
                aria-checked={selectedPantryCount > 0}
                aria-label="Include pantry staples"
                className={`w-5 h-5 rounded-[6px] flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                  selectedPantryCount > 0
                    ? 'bg-[--brand] text-[--on-brand]'
                    : 'border-2 border-[--mut] bg-transparent hover:border-[--ink]'
                }`}
              >
                {selectedPantryCount > 0 && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              </button>

              <button
                type="button"
                onClick={() => setShowPantrySection((v) => !v)}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[--ink]">
                    Pantry Staples ({pantryItems.length})
                  </span>
                  <span className="text-[11px] text-[--mut]">· Optional</span>
                </div>
                <p className="text-[11px] text-[--mut] truncate">
                  {pantryItems.map((p) => p.name).join(', ')}
                </p>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowPantrySection((v) => !v)}
              aria-expanded={showPantrySection}
              aria-label={showPantrySection ? 'Collapse pantry staples' : 'Expand pantry staples'}
              className="w-8 h-8 rounded-[--r-sm] flex items-center justify-center text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] cursor-pointer shrink-0"
            >
              {showPantrySection ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>

          {showPantrySection && (
            <div className="px-4 pb-2 divide-y divide-[--line] border-t border-[--line]">
              {pantryItems.map((item) => (
                <IngredientRow
                  key={item.rowKey}
                  item={item}
                  quantity={quantities[item.rowKey] ?? 0}
                  inCartQty={getCartQuantity(item.productId)}
                  canServerRecalc={canServerRecalc}
                  isRecalculating={isRecalculating}
                  swapOpen={openSwapKey === item.ingredientKey}
                  onToggleSwap={() =>
                    setOpenSwapKey((curr) =>
                      curr === item.ingredientKey ? null : item.ingredientKey
                    )
                  }
                  onSwapProduct={handleSwapProduct}
                  onToggleCheck={() => toggleRowCheck(item)}
                  onChangeQty={(nextQty) => setRowQty(item, nextQty)}
                  onMarkAlreadyHave={onMarkAlreadyHave}
                  dishKey={dishKey}
                  messageId={messageId}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Not in Store (Compact Collapsible Status Row — Excluded from Cart & Totals) */}
      {unavailableItems.length > 0 && (
        <div className="border-t border-[--line] bg-[--bg]/40">
          <button
            type="button"
            onClick={() => setShowUnavailableSection((v) => !v)}
            aria-expanded={showUnavailableSection}
            className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[--surface-2]/50 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-5 h-5 rounded-[6px] bg-[--surface-2] text-[--mut] flex items-center justify-center shrink-0">
                <Store className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[--ink-2]">
                  Not in Store ({unavailableItems.length})
                </p>
                <p className="text-[11px] text-[--mut] truncate">
                  {unavailableItems.map((u) => u.name).join(', ')} — buy from a local shop
                </p>
              </div>
            </div>
            {showUnavailableSection ? (
              <ChevronUp className="w-4 h-4 text-[--mut] shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[--mut] shrink-0" />
            )}
          </button>

          {showUnavailableSection && (
            <div className="px-4 pb-3 pt-1 space-y-1.5 border-t border-[--line]">
              {unavailableItems.map((u) => (
                <div
                  key={u.rowKey}
                  className="flex items-baseline justify-between gap-2 text-xs text-[--mut]"
                >
                  <span className="font-medium text-[--ink-2]">
                    {u.name}
                    {u.kitchenDisplay
                      ? ` (${u.kitchenDisplay})`
                      : u.requiredAmount
                        ? ` (${u.requiredAmount} ${u.requiredUnit})`
                        : ''}
                  </span>
                  <span className="text-[11px] shrink-0">Buy locally</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. Purchase Summary & Add Selected Items Action */}
      <div className="px-4 py-3.5 bg-[--bg]/70 border-t border-[--line] space-y-2.5">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="text-xs sm:text-sm text-[--mut] font-medium tabular-nums">
            {selectedCount === 0
              ? 'No items selected'
              : `${selectedCount} ${selectedCount === 1 ? 'item' : 'items'} selected`}
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xs text-[--mut]">Total</span>
            <span className="text-base font-bold text-[--brand] tabular-nums">
              {formatRupeesFromPaise(totalSelectedPaise, 2)}
            </span>
          </div>
        </div>

        <Button
          fullWidth
          onClick={handleBulkAdd}
          disabled={isAddingAll || isRecalculating || selectedCount === 0}
          className="w-full"
        >
          <ShoppingCart className="w-4 h-4" />
          <span>
            {isAddingAll
              ? 'Adding items...'
              : selectedCount === 0
                ? 'Select items to add'
                : 'Add Selected Items to Cart'}
          </span>
        </Button>

        <p className="text-center text-[11px] text-[--mut]">
          Live store pack prices &amp; stock · Pantry staples stay optional
        </p>
      </div>
    </div>
  );
};
