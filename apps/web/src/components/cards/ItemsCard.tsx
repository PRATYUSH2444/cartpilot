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
  ingredientName: string;
  name?: string;
  role?: 'core' | 'optional' | 'pantry';
  isPantry?: boolean;
  defaultSelected?: boolean;
  requiredAmount?: number;
  requiredUnit?: string;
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
  dishKey?: string;
  dishName?: string;
  dish?: string;
  servings?: number;
  servingsBase?: number;
  includePantry?: boolean;
  excludedKeys?: string[];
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
    messageId?: string
  ) => Promise<void> | void;
  onRecalculate?: (params: RecalculateParams) => Promise<void> | void;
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
  cartItems,
}) => {
  const [addingId, setAddingId] = useState<string | null>(null);
  const [isAddingAll, setIsAddingAll] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [openSwapKey, setOpenSwapKey] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>({});

  const payload: DynamicRecipeCardPayload = cardData || {};
  const initialServings = Number(payload.servings) || 4;
  const [servings, setServings] = useState<number>(initialServings);
  const [includePantry, setIncludePantry] = useState<boolean>(Boolean(payload.includePantry));

  useEffect(() => {
    setServings(Number(payload.servings) || 4);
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
        isPantry,
        defaultSelected:
          typeof item.defaultSelected === 'boolean' ? item.defaultSelected : !isPantry,
        role: item.role || (isPantry ? 'pantry' : 'core'),
        status,
        subtotalPaise: unitPricePaise * scaledPackCount,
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

  const { availableItems, unavailableItems, hasPantryItems } = useMemo(() => {
    const avail: typeof normalizedItems = [];
    const unavail: typeof normalizedItems = [];
    let pantryFound = false;
    for (const it of normalizedItems) {
      if (it.isPantry && it.productId && it.status !== 'OUT_OF_STOCK') pantryFound = true;
      if (it.status === 'NOT_IN_CATALOG') unavail.push(it);
      else avail.push(it);
    }
    return { availableItems: avail, unavailableItems: unavail, hasPantryItems: pantryFound };
  }, [normalizedItems]);

  const { selectedCount, totalSelectedPaise, itemsToBulkAdd } = useMemo(() => {
    let count = 0;
    let totalPaise = 0;
    const toAdd: Array<{ productId: string; quantity: number }> = [];

    for (const it of availableItems) {
      if (it.status !== 'OUT_OF_STOCK' && it.productId && selectedIds[it.productId]) {
        count++;
        totalPaise += it.subtotalPaise;
        toAdd.push({ productId: it.productId, quantity: it.packCount });
      }
    }
    return { selectedCount: count, totalSelectedPaise: totalPaise, itemsToBulkAdd: toAdd };
  }, [availableItems, selectedIds]);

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

  const handleSingleAdd = async (productId: string, qty: number) => {
    if (!productId || addingId) return;
    setAddingId(productId);
    try {
      await onAddToCart(productId, qty);
    } finally {
      setAddingId(null);
    }
  };

  const handleBulkAdd = async () => {
    if (itemsToBulkAdd.length === 0 || isAddingAll) return;
    setIsAddingAll(true);
    try {
      if (onAddAllToCart) {
        await onAddAllToCart(itemsToBulkAdd, messageId);
      } else {
        for (const item of itemsToBulkAdd) {
          await onAddToCart(item.productId, item.quantity);
        }
      }
    } finally {
      setIsAddingAll(false);
    }
  };

  return (
    <div className="w-full max-w-xl mx-auto rounded-[--r-lg] bg-[--surface] border border-[--line] overflow-hidden my-2">
      {/* Header */}
      <div className="p-3.5 sm:p-4 bg-[--bg] border-b border-[--line] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-[--ink] truncate">{dishName}</h3>
            {isRecalculating && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[--brand] shrink-0" />
            )}
          </div>
          <p className="text-xs text-[--mut] tabular-nums mt-0.5">
            {availableItems.length} in store
            {unavailableItems.length > 0 ? ` · ${unavailableItems.length} not stocked` : ''}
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

      {/* Ingredients */}
      <div className="p-3 sm:p-4 space-y-2.5 max-h-[440px] overflow-y-auto overscroll-contain">
        {availableItems.map((item) => {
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

                    {item.isPantry && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/10 text-[--warn] font-medium">
                        Pantry staple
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
                    {item.packageSize && (
                      <span>
                        {item.packageSize} {item.packageUnit}
                      </span>
                    )}
                    {item.requiredAmount && (
                      <span>
                        · Need {item.requiredAmount} {item.requiredUnit}
                      </span>
                    )}
                    <span>
                      · {item.packCount} {item.packCount > 1 ? 'packs' : 'pack'}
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
                  </div>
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
                        onClick={() => handleSingleAdd(item.productId, item.packCount)}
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
        })}

        {unavailableItems.length > 0 && (
          <div className="mt-3 p-3 rounded-[--r-md] bg-[--bg] border border-dashed border-[--line]">
            <div className="flex items-center gap-1.5 text-[--mut] text-xs font-semibold mb-2">
              <Info className="w-3.5 h-3.5" />
              <span>Not in store (use from pantry):</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {unavailableItems.map((u, i) => (
                <span
                  key={i}
                  className="px-2.5 py-1 rounded-[--r-sm] bg-[--surface-2] text-xs font-medium text-[--ink-2] tabular-nums"
                >
                  {u.name} {u.requiredAmount ? `(${u.requiredAmount} ${u.requiredUnit})` : ''}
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
          Pantry basics stay unchecked unless toggled · Live store prices & stock
        </p>
      </div>
    </div>
  );
};
