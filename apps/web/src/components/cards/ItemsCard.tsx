import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Minus,
  Check,
  ShoppingCart,
  CheckCircle2,
  XCircle,
  Info,
  RefreshCw,
  ArrowLeftRight,
  Loader2,
} from 'lucide-react';
import { PopulatedCartItem } from '../../types';
import { Button, ProductImage } from '../ui';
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

export const ItemsCard: React.FC<ItemsCardProps> = ({
  messageId,
  cardData,
  onAddToCart,
  onAddAllToCart,
  onRecalculate,
  onMarkAlreadyHave,
  cartItems,
}) => {
  const [addingId, setAddingId] = useState<string | null>(null);
  const [isAddingAll, setIsAddingAll] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [openSwapKey, setOpenSwapKey] = useState<string | null>(null);
  const [showKitchenSection, setShowKitchenSection] = useState(true);
  const [overrides, setOverrides] = useState<Record<string, string>>({});

  const payload: DynamicRecipeCardPayload = cardData || {};
  const initialServings = Number(payload.servings) || 2;
  const [servings, setServings] = useState<number>(initialServings);
  const [includePantry, setIncludePantry] = useState<boolean>(Boolean(payload.includePantry));

  useEffect(() => {
    setServings(Number(payload.servings) || 2);
    setIncludePantry(Boolean(payload.includePantry));
  }, [payload.servings, payload.includePantry]);

  const rawLines: IngredientLineItem[] = useMemo(() => {
    if (Array.isArray(payload.lines) && payload.lines.length > 0) return payload.lines;
    if (Array.isArray(payload.items) && payload.items.length > 0) return payload.items;
    if (Array.isArray(cardData)) return cardData;
    return [];
  }, [payload.lines, payload.items, cardData]);

  const dishName = payload.dishName || payload.dish || 'Recipe ingredients';
  const dishKey = payload.dishKey || '';
  const canServerRecalc = Boolean(
    onRecalculate && dishKey && dishKey !== 'custom_grocery_list' && dishKey !== 'catalog_items'
  );
  const scaleRatio = !canServerRecalc && initialServings > 0 ? servings / initialServings : 1;

  const normalizedItems = useMemo(() => {
    return rawLines.map((item, idx) => {
      const name = item.ingredientName || item.name || `Ingredient #${idx + 1}`;
      const ingKey = item.ingredientKey || name.toLowerCase().replace(/\s+/g, '_');
      const prod = item.product || item.matchedProduct || null;
      const prodId = prod?.id || item.productId || '';
      const unitPricePaise = prod?.unitPricePaise || item.unitPricePaise || item.pricePaise || 0;
      const stock = prod?.availableStock ?? item.availableStock ?? 10;
      const rawPackCount = item.packCount || item.quantity || 1;
      const scaledPackCount = Math.max(1, Math.round(rawPackCount * scaleRatio));
      const requiredAmount = item.requiredAmount
        ? Math.round(item.requiredAmount * scaleRatio)
        : undefined;
      const requiredUnit = item.requiredUnit || '';
      const isPantry = Boolean(item.isPantry || item.role === 'pantry');

      let status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NOT_IN_CATALOG' = 'IN_STOCK';
      const rawStatus = (item.status || '').toUpperCase();

      if (rawStatus === 'NOT_IN_CATALOG' || rawStatus === 'NOT_LISTED' || !prodId) {
        status = 'NOT_IN_CATALOG';
      } else if (rawStatus === 'OUT_OF_STOCK' || stock <= 0) {
        status = 'OUT_OF_STOCK';
      } else if (rawStatus === 'LOW_STOCK' || stock <= 5) {
        status = 'LOW_STOCK';
      }

      return {
        id: prodId || `unmatched-${idx}`,
        ingredientKey: ingKey,
        productId: prodId,
        name,
        productName: prod?.name || name,
        category: prod?.category,
        imageUrl: prod?.imageUrl,
        packageSize: prod?.packageSize,
        packageUnit: prod?.packageUnit,
        unitPricePaise,
        stock,
        packCount: scaledPackCount,
        requiredAmount,
        requiredUnit,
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
        role: item.role || (isPantry ? 'pantry' : 'core'),
        status,
        subtotalPaise:
          item.subtotalPaise && scaleRatio === 1
            ? item.subtotalPaise
            : unitPricePaise * scaledPackCount,
        alternatives: item.alternatives || [],
        altSuggestion: item.alternativeSuggestion,
      };
    });
  }, [rawLines, scaleRatio]);

  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>(() => {
    const initialMap: Record<string, boolean> = {};
    for (const item of rawLines) {
      const prod = item.product || item.matchedProduct;
      const prodId = prod?.id || item.productId;
      if (prodId) {
        const isPantry = item.isPantry || item.role === 'pantry';
        const defSel = typeof item.defaultSelected === 'boolean' ? item.defaultSelected : !isPantry;
        initialMap[prodId] = defSel;
      }
    }
    return initialMap;
  });

  // Sync newly swapped or recalculated items into selection cleanly
  useEffect(() => {
    setSelectedIds((prev) => {
      const next: Record<string, boolean> = { ...prev };
      for (const it of normalizedItems) {
        if (!it.productId) continue;
        if (next[it.productId] === undefined) {
          next[it.productId] = it.defaultSelected;
        }
      }
      return next;
    });
  }, [normalizedItems]);

  const triggerServerRecalc = async (nextState: {
    servings?: number;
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
        servings: nextState.servings ?? servings,
        excludedKeys: payload.excludedKeys || [],
        includePantry: nextState.includePantry ?? includePantry,
        overrides: nextState.overrides ?? overrides,
      });
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleServingsStep = async (delta: number) => {
    const nextServings = Math.max(1, Math.min(20, servings + delta));
    if (nextServings === servings) return;
    setServings(nextServings);
    if (canServerRecalc) {
      await triggerServerRecalc({ servings: nextServings });
    }
  };

  const handleTogglePantryBasics = async () => {
    const nextPantry = !includePantry;
    setIncludePantry(nextPantry);
    setSelectedIds((prev) => {
      const next = { ...prev };
      for (const it of normalizedItems) {
        if (it.isPantry && it.productId && it.status !== 'OUT_OF_STOCK') {
          next[it.productId] = nextPantry;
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
    setSelectedIds((prev) => ({ ...prev, [altProductId]: true }));
    setOpenSwapKey(null);
    if (canServerRecalc) {
      await triggerServerRecalc({ overrides: nextOverrides });
    }
  };

  const toggleSelect = (productId: string) => {
    setSelectedIds((prev) => ({
      ...prev,
      [productId]: !prev[productId],
    }));
  };

  const { availableItems, toBuyItems, kitchenCheckItems, unavailableItems, hasPantryItems } =
    useMemo(() => {
      const avail: typeof normalizedItems = [];
      const toBuy: typeof normalizedItems = [];
      const kitchen: typeof normalizedItems = [];
      const unavail: typeof normalizedItems = [];
      let pantryFound = false;
      for (const it of normalizedItems) {
        if (
          (it.isPantry || it.section === 'check_kitchen') &&
          it.productId &&
          it.status !== 'OUT_OF_STOCK'
        ) {
          pantryFound = true;
        }
        if (it.status === 'NOT_IN_CATALOG') {
          unavail.push(it);
        } else {
          avail.push(it);
          if (it.section === 'check_kitchen') kitchen.push(it);
          else toBuy.push(it);
        }
      }
      return {
        availableItems: avail,
        toBuyItems: toBuy,
        kitchenCheckItems: kitchen,
        unavailableItems: unavail,
        hasPantryItems: pantryFound,
      };
    }, [normalizedItems]);

  const { selectedCount, totalSelectedPaise, itemsToBulkAdd } = useMemo(() => {
    let count = 0;
    let totalPaise = 0;
    const packTotals = new Map<string, number>();

    for (const it of availableItems) {
      if (it.status !== 'OUT_OF_STOCK' && it.productId && selectedIds[it.productId]) {
        count++;
        totalPaise += it.subtotalPaise;
        if (it.selectedPacks && it.selectedPacks.length > 0 && scaleRatio === 1) {
          for (const pk of it.selectedPacks) {
            packTotals.set(pk.productId, (packTotals.get(pk.productId) || 0) + pk.packCount);
          }
        } else {
          packTotals.set(it.productId, (packTotals.get(it.productId) || 0) + it.packCount);
        }
      }
    }
    const toAdd = Array.from(packTotals.entries()).map(([productId, quantity]) => ({
      productId,
      quantity,
    }));
    return { selectedCount: count, totalSelectedPaise: totalPaise, itemsToBulkAdd: toAdd };
  }, [availableItems, selectedIds, scaleRatio]);

  const getCartQuantity = (productId: string): number => {
    if (!cartItems || !productId) return 0;
    const match = cartItems.find(
      (ci) =>
        (ci as any).product?._id === productId ||
        (ci as any).productId === productId ||
        ci.productId === productId
    );
    return match ? match.quantity : 0;
  };

  const handleSingleAdd = async (
    productId: string,
    qty: number,
    selectedPacks?: Array<{ productId: string; packCount: number }>
  ) => {
    if (!productId || addingId) return;
    setAddingId(productId);
    try {
      if (selectedPacks && selectedPacks.length > 1 && scaleRatio === 1) {
        for (const pk of selectedPacks) {
          await onAddToCart(pk.productId, pk.packCount);
        }
      } else {
        await onAddToCart(productId, qty);
      }
    } finally {
      setAddingId(null);
    }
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

  const renderIngredientRow = (item: (typeof normalizedItems)[number]) => {
    const inCartQty = getCartQuantity(item.productId);
    const isSelected = Boolean(selectedIds[item.productId]);
    const isOOS = item.status === 'OUT_OF_STOCK';
    const isLow = item.status === 'LOW_STOCK';
    const hasAlternatives = Array.isArray(item.alternatives) && item.alternatives.length > 0;
    const swapOpen = openSwapKey === item.ingredientKey;

    return (
      <div
        key={`${item.ingredientKey}-${item.id}`}
        className={`p-2.5 sm:p-3 rounded-[--r-md] border transition-colors ${
          isOOS
            ? 'bg-[--bg] border-[--line] opacity-75'
            : isSelected
              ? 'bg-[--bg] border-[--brand]'
              : 'bg-[--bg] border-[--line]'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3">
          {!isOOS ? (
            <button
              type="button"
              onClick={() => toggleSelect(item.productId)}
              aria-label={`Select ${item.productName}`}
              className={`w-5 h-5 rounded flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                isSelected
                  ? 'bg-[--brand] text-[--on-brand]'
                  : 'border-2 border-[--mut] bg-transparent'
              }`}
            >
              {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>
          ) : (
            <div className="w-5 h-5 flex items-center justify-center text-[--mut] shrink-0">
              <XCircle className="w-4 h-4" />
            </div>
          )}

          <ProductImage
            src={item.imageUrl}
            alt={item.productName}
            category={item.category}
            className="w-11 h-11 rounded-[--r-sm] shrink-0 object-cover border border-[--line]"
          />

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-xs sm:text-sm text-[--ink] truncate">
                {item.productName}
              </span>

              {item.alreadyInKitchen && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[--brand-soft] text-[--brand] font-medium">
                  In your kitchen
                </span>
              )}

              {isLow && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500/10 text-[--danger] font-semibold tabular-nums">
                  Only {item.stock} left
                </span>
              )}
              {isOOS && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[--surface-2] text-[--mut] font-medium">
                  Out of stock
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 mt-0.5 text-xs text-[--mut] tabular-nums flex-wrap">
              <span>
                {item.kitchenDisplay ||
                  (item.requiredAmount ? `Need ${item.requiredAmount} ${item.requiredUnit}` : '')}
              </span>
              <span>
                ·{' '}
                {item.packDisplay ||
                  `${item.packageSize ?? ''} ${item.packageUnit ?? ''} × ${item.packCount}`}
              </span>

              {hasAlternatives && canServerRecalc && (
                <button
                  type="button"
                  onClick={() => setOpenSwapKey(swapOpen ? null : item.ingredientKey)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[--surface-2] text-[--brand] text-[11px] font-semibold hover:underline cursor-pointer"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>{swapOpen ? 'Hide' : 'Swap'}</span>
                </button>
              )}

              {onMarkAlreadyHave && dishKey !== 'custom_grocery_list' && (
                <button
                  type="button"
                  onClick={() =>
                    onMarkAlreadyHave(item.ingredientKey, !item.alreadyInKitchen, messageId)
                  }
                  className="inline-flex items-center px-1.5 py-0.5 rounded bg-[--surface-2] text-[--ink-2] text-[11px] font-medium hover:text-[--brand] cursor-pointer"
                >
                  {item.alreadyInKitchen ? 'Need to buy' : 'Have this'}
                </button>
              )}
            </div>

            {(item.extraLabel || item.cheaperPackTip || item.outlierNote) && (
              <div className="mt-1 space-y-0.5 text-[11px]">
                {item.extraLabel && <p className="text-[--mut] tabular-nums">{item.extraLabel}</p>}
                {item.cheaperPackTip && (
                  <p className="text-[--brand] font-medium tabular-nums">
                    Tip: {item.cheaperPackTip}
                  </p>
                )}
                {item.outlierNote && <p className="text-[--warn]">{item.outlierNote}</p>}
              </div>
            )}
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <span className="font-bold text-xs sm:text-sm text-[--ink] tabular-nums">
              {formatRupeesFromPaise(item.subtotalPaise, 2)}
            </span>

            {!isOOS &&
              (inCartQty > 0 ? (
                <div className="inline-flex items-center gap-1 px-2 py-1 rounded-[--r-sm] bg-[--brand-soft] text-[--brand] text-xs font-semibold tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{inCartQty} in cart</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    handleSingleAdd(item.productId, item.packCount, item.selectedPacks)
                  }
                  disabled={addingId === item.productId}
                  className="min-h-[34px] px-2.5 rounded-[--r-sm] bg-[--surface] border border-[--line] hover:border-[--brand] text-[--ink] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40"
                >
                  {addingId === item.productId ? 'Adding...' : 'Add'}
                </button>
              ))}
          </div>
        </div>

        {/* Explicit Substitute / Swap Picker */}
        {(swapOpen || (isOOS && hasAlternatives)) && (
          <div className="mt-2 pt-2 border-t border-[--line] space-y-1.5">
            <span className="block text-[11px] font-semibold text-[--mut]">
              {isOOS ? 'In-stock alternatives (tap to swap):' : 'Switch brand or pack:'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {item.alternatives.map((alt) => (
                <button
                  key={alt.id}
                  type="button"
                  onClick={() => handleSwapProduct(item.ingredientKey, alt.id)}
                  disabled={isRecalculating}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[--r-sm] bg-[--surface] border border-[--line] hover:border-[--brand] text-xs text-[--ink] cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-3 h-3 text-[--brand]" />
                  <span className="font-medium">{alt.name}</span>
                  <span className="text-[--mut] tabular-nums">
                    ({alt.packageSize}
                    {alt.packageUnit} · {formatRupeesFromPaise(alt.unitPricePaise, 0)})
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {isOOS && !hasAlternatives && item.altSuggestion && (
          <div className="mt-2 p-2 rounded-[--r-sm] bg-[--surface] text-xs text-[--ink-2]">
            <span className="font-semibold text-[--brand]">Alternative: </span>
            {item.altSuggestion?.name}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full max-w-xl mx-auto rounded-[--r-lg] bg-[--surface] border border-[--line] overflow-hidden my-2">
      {/* Header */}
      <div className="p-3.5 sm:p-4 bg-[--bg] border-b border-[--line] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-[--ink] truncate">{dishName}</h3>
            {payload.planVersion && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[--surface-2] text-[--mut] font-semibold tabular-nums">
                v{payload.planVersion}
              </span>
            )}
            {isRecalculating && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[--brand] shrink-0" />
            )}
          </div>
          <p className="text-xs text-[--mut] tabular-nums mt-0.5">
            {toBuyItems.length} to buy
            {kitchenCheckItems.length > 0 ? ` · ${kitchenCheckItems.length} check kitchen` : ''}
            {unavailableItems.length > 0 ? ` · ${unavailableItems.length} local shop` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {hasPantryItems && (
            <button
              type="button"
              onClick={handleTogglePantryBasics}
              disabled={isRecalculating}
              className={`min-h-[32px] px-2.5 rounded-[--r-sm] border text-[11px] font-semibold transition-colors cursor-pointer ${
                includePantry
                  ? 'bg-[--brand-soft] border-[--brand] text-[--brand]'
                  : 'bg-[--surface] border-[--line] text-[--mut] hover:text-[--ink]'
              }`}
            >
              {includePantry ? 'Pantry included' : '+ Include pantry'}
            </button>
          )}

          {dishKey !== 'custom_grocery_list' && dishKey !== 'catalog_items' && (
            <div className="flex flex-col items-end">
              <span className="text-[11px] text-[--mut] mb-0.5">Servings</span>
              <div className="inline-flex items-center rounded-[--r-sm] bg-[--surface] border border-[--line] p-0.5">
                <button
                  type="button"
                  onClick={() => handleServingsStep(-1)}
                  disabled={servings <= 1 || isRecalculating}
                  className="min-w-[30px] min-h-[30px] rounded-[--r-sm] flex items-center justify-center text-[--ink] hover:bg-[--surface-2] disabled:opacity-30 cursor-pointer"
                  aria-label="Decrease servings"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-7 text-center text-xs font-bold text-[--ink] tabular-nums">
                  {servings}
                </span>
                <button
                  type="button"
                  onClick={() => handleServingsStep(1)}
                  disabled={servings >= 20 || isRecalculating}
                  className="min-w-[30px] min-h-[30px] rounded-[--r-sm] flex items-center justify-center text-[--ink] hover:bg-[--surface-2] disabled:opacity-30 cursor-pointer"
                  aria-label="Increase servings"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {(payload.allergenNotice || payload.budgetComparison) && (
        <div className="px-3.5 py-2 bg-[--surface-2] border-b border-[--line] flex flex-wrap items-center justify-between gap-2 text-[11px]">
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
                ? `Fits ${payload.budgetComparison.formattedStatedBudget} budget`
                : `Above ${payload.budgetComparison.formattedStatedBudget} budget`}
            </span>
          )}
        </div>
      )}

      {/* Ingredients Split: To Buy -> Check your kitchen -> Buy from local shop */}
      <div className="p-3 sm:p-4 space-y-3 max-h-[460px] overflow-y-auto overscroll-contain">
        {toBuyItems.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[--mut]">To buy</p>
            {toBuyItems.map(renderIngredientRow)}
          </div>
        )}

        {kitchenCheckItems.length > 0 && (
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => setShowKitchenSection((prev) => !prev)}
              className="w-full flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[--mut] hover:text-[--ink] cursor-pointer"
            >
              <span>Check your kitchen ({kitchenCheckItems.length})</span>
              <span>{showKitchenSection ? 'Hide' : 'Show'}</span>
            </button>
            {showKitchenSection && (
              <div className="space-y-2">{kitchenCheckItems.map(renderIngredientRow)}</div>
            )}
          </div>
        )}

        {unavailableItems.length > 0 && (
          <div className="mt-2 p-3 rounded-[--r-md] bg-[--bg] border border-dashed border-[--line]">
            <div className="flex items-center gap-1.5 text-[--mut] text-xs font-semibold mb-2">
              <Info className="w-3.5 h-3.5" />
              <span>Not available in store — buy from a local shop:</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {unavailableItems.map((u, i) => (
                <span
                  key={i}
                  className="px-2.5 py-1 rounded-[--r-sm] bg-[--surface-2] text-xs font-medium text-[--ink-2] tabular-nums"
                >
                  {u.name}{' '}
                  {u.kitchenDisplay
                    ? `(${u.kitchenDisplay})`
                    : u.requiredAmount
                      ? `(${u.requiredAmount} ${u.requiredUnit})`
                      : ''}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-3.5 sm:p-4 bg-[--bg] border-t border-[--line] space-y-2">
        <Button
          fullWidth
          onClick={handleBulkAdd}
          disabled={isAddingAll || isRecalculating || selectedCount === 0}
          className="w-full justify-between"
        >
          <span className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4" />
            <span>
              {isAddingAll ? 'Adding items...' : `Add selected to cart (${selectedCount})`}
            </span>
          </span>
          <span className="font-bold tabular-nums">
            {formatRupeesFromPaise(totalSelectedPaise, 2)}
          </span>
        </Button>

        <p className="text-center text-[11px] text-[--mut]">
          Kitchen staples stay unticked unless needed · Live store pack prices &amp; stock
        </p>
      </div>
    </div>
  );
};
