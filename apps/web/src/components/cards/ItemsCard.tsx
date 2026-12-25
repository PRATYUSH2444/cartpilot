import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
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
  PackageCheck,
  RotateCcw,
} from 'lucide-react';
import { PopulatedCartItem } from '../../types';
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

export interface RecipeCardLiveSummary {
  messageId: string;
  dishName: string;
  selectedCount: number;
  totalIngredientsCount: number;
  totalSelectedPaise: number;
  itemsToBulkAdd: Array<{ productId: string; quantity: number }>;
  isBusy: boolean;
  triggerBulkAdd: () => Promise<boolean>;
}

interface NormalizedIngredient {
  rowKey: string;
  id: string;
  ingredientKey: string;
  productId: string;
  name: string;
  productName: string;
  imageUrl?: string;
  packageSize?: number;
  packageUnit?: string;
  unitPricePaise: number;
  stock: number;
  defaultPackCount: number;
  requiredAmount?: number;
  requiredUnit: string;
  kitchenDisplay?: string;
  packDisplay?: string;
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
  isStickyActive?: boolean;
  onSummaryChange?: (summary: RecipeCardLiveSummary) => void;
  onOpenCartDrawer?: () => void;
}

function normalizeLabelWords(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:fresh|organic|pure|country|farm|raw|salted|refined|iodized|whole|malai)\b/gi, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function shouldShowDistinctProductName(ingredientName: string, productName: string): boolean {
  if (!productName) return false;
  const a = normalizeLabelWords(ingredientName);
  const b = normalizeLabelWords(productName);
  if (!a || !b || a === b) return false;
  if (b.includes(a) && b.length - a.length <= 6) return false;
  return true;
}

/* ── Compact Per-Ingredient Quantity Control ─────────────────────────────── */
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
      className="inline-flex items-center rounded-[12px] border border-[--line] bg-[--surface-2] h-9 shrink-0"
      role="group"
      aria-label={`Purchase quantity for ${label}`}
    >
      <button
        type="button"
        onClick={() => canDecrease && onChange(quantity - 1)}
        disabled={!canDecrease}
        aria-label={`Decrease ${label} quantity`}
        className="w-9 h-9 rounded-l-[12px] flex items-center justify-center text-[--ink-2] hover:text-[--ink] hover:bg-[--bg]/60 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>

      <span className="min-w-[26px] px-1 text-center text-[13px] font-bold text-[--ink] tabular-nums select-none">
        {quantity}
      </span>

      <button
        type="button"
        onClick={() => canIncrease && onChange(quantity + 1)}
        disabled={!canIncrease}
        aria-label={`Increase ${label} quantity`}
        className="w-9 h-9 rounded-r-[12px] flex items-center justify-center text-[--ink-2] hover:text-[--ink] hover:bg-[--bg]/60 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

/* ── Recipe Card Header ──────────────────────────────────────────────────── */
const RecipeHeader: React.FC<{
  dishName: string;
  isRecipeCard: boolean;
  servingsCount: number;
  selectedCount: number;
  totalCount: number;
  isRecalculating: boolean;
}> = ({ dishName, isRecipeCard, servingsCount, selectedCount, totalCount, isRecalculating }) => (
  <div className="px-4 py-3.5 border-b border-[--line] flex items-start justify-between gap-3">
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="text-[18px] leading-snug font-bold text-[--ink] break-words">{dishName}</h3>
        {isRecalculating && (
          <Loader2 className="w-4 h-4 animate-spin text-[--brand] shrink-0" aria-label="Updating" />
        )}
      </div>
      <p className="text-[13px] text-[--mut] tabular-nums mt-0.5">
        {isRecipeCard ? `${servingsCount} ${servingsCount === 1 ? 'serving' : 'servings'}, ` : ''}
        {selectedCount} of {totalCount} selected
      </p>
    </div>

    <span className="px-2.5 py-1 rounded-full bg-[--surface-2] border border-[--line] text-[--mut] text-[12px] font-medium shrink-0">
      {isRecipeCard ? 'Recipe' : 'List'}
    </span>
  </div>
);

/* ── Structured Ingredient Row ───────────────────────────────────────────── */
const IngredientRow: React.FC<{
  item: NormalizedIngredient;
  quantity: number;
  inCartQty: number;
  canServerRecalc: boolean;
  isRecalculating: boolean;
  swapOpen: boolean;
  allowCollapseWhenUnselected?: boolean;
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
  allowCollapseWhenUnselected = true,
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
  const showProductSubname = shouldShowDistinctProductName(item.name, item.productName);

  const packUnitLabel =
    item.packageSize && item.packageUnit
      ? `${item.packageSize} ${item.packageUnit.toLowerCase()} pack`
      : 'pack';
  const reqText = item.kitchenDisplay
    ? `Need ${item.kitchenDisplay}`
    : item.requiredAmount
      ? `Need ${item.requiredAmount} ${item.requiredUnit}`
      : '';

  const lineTotalPaise =
    quantity <= 0
      ? item.unitPricePaise
      : quantity === item.defaultPackCount && item.selectedPacks && item.selectedPacks.length > 1
        ? item.subtotalPaise
        : item.unitPricePaise * quantity;

  const isCollapsedDimmed =
    !isOOS && allowCollapseWhenUnselected && (item.alreadyInKitchen || quantity === 0);

  if (isCollapsedDimmed) {
    return (
      <div className="py-2 flex items-center justify-between gap-2 opacity-65 transition-opacity">
        <button
          type="button"
          onClick={() => {
            if (item.alreadyInKitchen && onMarkAlreadyHave) {
              void onMarkAlreadyHave(item.ingredientKey, false, messageId);
            } else {
              onToggleCheck();
            }
          }}
          className="flex-1 min-w-0 min-h-[44px] flex items-center gap-3 text-left cursor-pointer"
          aria-label={`Restore ${item.name}`}
        >
          <span className="w-5 h-5 rounded-[6px] border-2 border-[--mut] shrink-0 flex items-center justify-center" />
          <span className="text-[14px] font-medium text-[--ink-2] truncate">{item.name}</span>
          <span className="text-[12px] text-[--mut] shrink-0">
            · {item.alreadyInKitchen ? 'Already have' : 'Unselected'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (item.alreadyInKitchen && onMarkAlreadyHave) {
              void onMarkAlreadyHave(item.ingredientKey, false, messageId);
            } else {
              onToggleCheck();
            }
          }}
          className="min-h-[40px] px-3 rounded-[12px] text-[13px] font-semibold text-[--brand] hover:bg-[--surface-2] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Undo</span>
        </button>
      </div>
    );
  }

  return (
    <div className={`py-3 ${isOOS ? 'opacity-70' : ''}`}>
      {/* Line 1: Tappable checkbox + name area (>= 44px) + optional thumbnail + Line total */}
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={onToggleCheck}
          disabled={isOOS}
          role="checkbox"
          aria-checked={isSelected}
          aria-label={`Toggle ${item.name}`}
          className={`flex-1 min-w-0 min-h-[44px] flex items-start gap-3 text-left py-0.5 ${
            isOOS ? 'cursor-not-allowed' : 'cursor-pointer'
          }`}
        >
          <span
            className={`mt-0.5 w-5 h-5 rounded-[6px] flex items-center justify-center transition-colors shrink-0 ${
              isOOS
                ? 'border border-[--line] bg-[--surface-2] opacity-50'
                : isSelected
                  ? 'bg-[--brand-btn-bg)] text-white'
                  : 'border-2 border-[--mut] bg-transparent'
            }`}
          >
            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </span>

          {item.imageUrl && (
            <img
              src={item.imageUrl}
              alt=""
              loading="lazy"
              className="w-10 h-10 rounded-[12px] object-cover border border-[--line] bg-[--surface-2] shrink-0"
            />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-[15px] font-semibold text-[--ink] leading-snug break-words">
                {item.name}
              </span>
              {showProductSubname && (
                <span className="text-[13px] text-[--mut] break-words">({item.productName})</span>
              )}
            </div>

            {/* Line 2: Need quantity + Pack size + Unit price ONLY if qty > 1 */}
            <p className="mt-0.5 text-[13px] text-[--mut] tabular-nums leading-snug">
              {[
                reqText,
                packUnitLabel,
                quantity > 1
                  ? `${quantity} × ${formatRupeesFromPaise(item.unitPricePaise, 0)}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>

            {(isLow || isOOS || inCartQty > 0) && (
              <div className="mt-1 flex items-center gap-2 flex-wrap">
                {isLow && (
                  <span className="text-[12px] text-[--danger] font-medium tabular-nums">
                    Only {item.stock} left
                  </span>
                )}
                {isOOS && (
                  <span className="text-[12px] text-[--mut] font-medium">Out of stock</span>
                )}
                {inCartQty > 0 && (
                  <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[--brand] tabular-nums">
                    <PackageCheck className="w-3.5 h-3.5" />
                    <span>{inCartQty} in cart</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </button>

        <span
          className={`pt-0.5 text-[15px] font-bold tabular-nums shrink-0 ${
            isSelected ? 'text-[--ink]' : 'text-[--mut]'
          }`}
        >
          {formatRupeesFromPaise(lineTotalPaise, 2)}
        </span>
      </div>

      {/* Line 3: Compact stepper on the left + clear action buttons on the right */}
      <div className="mt-2 pl-8 flex items-center justify-between gap-2 flex-wrap">
        {!isOOS ? (
          <IngredientQuantityControl
            label={item.name}
            quantity={quantity}
            maxStock={item.stock}
            disabled={isRecalculating}
            onChange={onChangeQty}
          />
        ) : (
          <span className="text-[12px] text-[--mut]">Currently unavailable</span>
        )}

        <div className="flex items-center gap-1.5 ml-auto">
          {onMarkAlreadyHave && dishKey !== 'custom_grocery_list' && !isOOS && (
            <button
              type="button"
              onClick={() =>
                void onMarkAlreadyHave(item.ingredientKey, !item.alreadyInKitchen, messageId)
              }
              className="min-h-[40px] px-3 rounded-[12px] border border-[--line] bg-[--surface-2]/80 hover:bg-[--surface-2] text-[13px] font-medium text-[--ink-2] hover:text-[--ink] transition-colors cursor-pointer"
            >
              {item.alreadyInKitchen ? 'Need to buy' : 'Already have'}
            </button>
          )}

          {hasAlternatives && canServerRecalc && (
            <button
              type="button"
              onClick={onToggleSwap}
              className="min-h-[40px] px-3 rounded-[12px] border border-[--line] bg-[--surface-2]/80 hover:border-[--brand] text-[13px] font-medium text-[--brand] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{swapOpen ? 'Close' : 'Swap pack'}</span>
            </button>
          )}
        </div>
      </div>

      {(item.cheaperPackTip || item.outlierNote) && (
        <div className="mt-1.5 pl-8 space-y-0.5 text-[12px]">
          {item.cheaperPackTip && <p className="text-[--brand]">Tip: {item.cheaperPackTip}</p>}
          {item.outlierNote && <p className="text-[--warn]">{item.outlierNote}</p>}
        </div>
      )}

      {/* Inline Pack / Substitute Picker */}
      {(swapOpen || (isOOS && hasAlternatives)) && (
        <div className="mt-2.5 ml-8 p-3 rounded-[12px] bg-[--surface-2] border border-[--line] space-y-2">
          <span className="block text-[12px] font-semibold text-[--mut]">
            {isOOS ? 'In-stock alternatives (tap to swap):' : 'Choose pack or substitute:'}
          </span>
          <div className="flex flex-wrap gap-2">
            {item.alternatives.map((alt) => (
              <button
                key={alt.id}
                type="button"
                onClick={() => onSwapProduct(item.ingredientKey, alt.id)}
                disabled={isRecalculating}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] bg-[--surface] border border-[--line] hover:border-[--brand] text-[13px] text-[--ink] cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[--brand] shrink-0" />
                <span className="font-medium">{alt.name}</span>
                <span className="text-[--mut] tabular-nums">
                  ({alt.packageSize} {alt.packageUnit.toLowerCase()} ·{' '}
                  {formatRupeesFromPaise(alt.unitPricePaise, 0)})
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {isOOS && !hasAlternatives && item.altSuggestion && (
        <p className="mt-1.5 pl-8 text-[12px] text-[--mut]">
          <span className="font-semibold text-[--brand]">Alternative: </span>
          {item.altSuggestion.name}
        </p>
      )}
    </div>
  );
};

/* ── Main Recipe / Grocery Card ──────────────────────────────────────────── */
export const ItemsCard: React.FC<ItemsCardProps> = ({
  messageId,
  cardData,
  onAddToCart,
  onAddAllToCart,
  onRecalculate,
  onMarkAlreadyHave,
  cartItems,
  isStickyActive = false,
  onSummaryChange,
  onOpenCartDrawer,
}) => {
  const [addStatus, setAddStatus] = useState<'idle' | 'loading' | 'added' | 'error'>('idle');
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
        imageUrl: prod?.imageUrl,
        packageSize: prod?.packageSize,
        packageUnit: prod?.packageUnit,
        unitPricePaise,
        stock,
        defaultPackCount,
        requiredAmount: item.requiredAmount,
        requiredUnit: item.requiredUnit || '',
        kitchenDisplay: item.kitchenDisplay,
        packDisplay: item.packDisplay,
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

  const lastNonZeroQtyRef = useRef<Record<string, number>>({});
  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const it of normalizedItems) {
      if (it.status === 'NOT_IN_CATALOG' || it.status === 'OUT_OF_STOCK' || !it.productId) {
        init[it.rowKey] = 0;
      } else if (it.defaultSelected && !it.alreadyInKitchen) {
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

  useEffect(() => {
    setQuantities((prev) => {
      const next: Record<string, number> = {};
      for (const it of normalizedItems) {
        if (
          it.status === 'NOT_IN_CATALOG' ||
          it.status === 'OUT_OF_STOCK' ||
          !it.productId ||
          it.alreadyInKitchen
        ) {
          next[it.rowKey] = 0;
        } else if (prev[it.rowKey] !== undefined) {
          next[it.rowKey] = Math.min(prev[it.rowKey]!, it.stock);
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
    setAddStatus('idle');
    setQuantities((prev) => ({ ...prev, [item.rowKey]: clamped }));
  };

  const toggleRowCheck = (item: NormalizedIngredient) => {
    if (item.status === 'OUT_OF_STOCK' || item.status === 'NOT_IN_CATALOG') return;
    const current = quantities[item.rowKey] ?? 0;
    setAddStatus('idle');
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
    setAddStatus('idle');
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
          it.status !== 'NOT_IN_CATALOG' &&
          !it.alreadyInKitchen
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
    setAddStatus('idle');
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
      } else if (it.isPantry || (it.section === 'check_kitchen' && !it.alreadyInKitchen)) {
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
      if (it.status !== 'OUT_OF_STOCK' && it.productId && qty > 0 && !it.alreadyInKitchen) {
        count++;
        if (it.isPantry || it.section === 'check_kitchen') pantrySel++;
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

  const triggerBulkAddRef = useRef<() => Promise<boolean>>(async () => false);
  const triggerBulkAdd = async (): Promise<boolean> => {
    if (itemsToBulkAdd.length === 0 || addStatus === 'loading') return false;
    setAddStatus('loading');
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
      setAddStatus('added');
      return true;
    } catch {
      setAddStatus('error');
      return false;
    }
  };
  triggerBulkAddRef.current = triggerBulkAdd;

  const totalIngredientCount = normalizedItems.length;

  useEffect(() => {
    if (!onSummaryChange || !messageId) return;
    onSummaryChange({
      messageId,
      dishName,
      selectedCount,
      totalIngredientsCount: totalIngredientCount,
      totalSelectedPaise,
      itemsToBulkAdd,
      isBusy: addStatus === 'loading' || isRecalculating,
      triggerBulkAdd: () => triggerBulkAddRef.current(),
    });
  }, [
    onSummaryChange,
    messageId,
    dishName,
    selectedCount,
    totalIngredientCount,
    totalSelectedPaise,
    itemsToBulkAdd,
    addStatus,
    isRecalculating,
  ]);

  return (
    <div
      data-recipe-card-id={messageId}
      className="w-full rounded-[20px] bg-[--surface] border border-[--line] overflow-hidden my-1.5"
    >
      <RecipeHeader
        dishName={dishName}
        isRecipeCard={isRecipeCard}
        servingsCount={servingsCount}
        selectedCount={selectedCount}
        totalCount={totalIngredientCount}
        isRecalculating={isRecalculating}
      />

      {(payload.allergenNotice || payload.budgetComparison) && (
        <div className="px-4 py-2 bg-[--surface-2] border-b border-[--line] flex flex-wrap items-center justify-between gap-2 text-[12px]">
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

      {/* Main Ingredients */}
      <div className="px-4 divide-y divide-[--line]">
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
              allowCollapseWhenUnselected={true}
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
          <div className="py-3.5 text-[13px] text-[--mut]">
            No main ingredients need purchasing — review pantry staples or local-shop items below.
          </div>
        )}
      </div>

      {/* Pantry Staples (Quiet Expandable Accordion) */}
      {pantryItems.length > 0 && (
        <div className="border-t border-[--line]">
          <div className="px-4 py-2.5 flex items-center justify-between gap-2 min-h-[48px]">
            <button
              type="button"
              onClick={handleTogglePantryBasics}
              disabled={isRecalculating}
              role="checkbox"
              aria-checked={selectedPantryCount > 0}
              aria-label="Include pantry staples"
              className="w-8 h-8 -ml-1.5 rounded-[12px] flex items-center justify-center shrink-0 cursor-pointer hover:bg-[--surface-2]"
            >
              <span
                className={`w-5 h-5 rounded-[6px] flex items-center justify-center transition-colors ${
                  selectedPantryCount > 0
                    ? 'bg-[--brand-btn-bg)] text-white'
                    : 'border-2 border-[--mut] bg-transparent'
                }`}
              >
                {selectedPantryCount > 0 && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowPantrySection((v) => !v)}
              aria-expanded={showPantrySection}
              className="flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-semibold text-[--ink]">
                    Pantry Staples ({pantryItems.length})
                  </span>
                  <span className="text-[12px] text-[--mut]">Optional</span>
                </div>
                <p className="text-[13px] text-[--mut] truncate">
                  {pantryItems.map((p) => p.name).join(', ')}
                </p>
              </div>
              {showPantrySection ? (
                <ChevronUp className="w-4 h-4 text-[--mut] shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[--mut] shrink-0" />
              )}
            </button>
          </div>

          <AnimatePresence initial={false}>
            {showPantrySection && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="px-4 pb-2 divide-y divide-[--line] border-t border-[--line]"
              >
                {pantryItems.map((item) => (
                  <IngredientRow
                    key={item.rowKey}
                    item={item}
                    quantity={quantities[item.rowKey] ?? 0}
                    inCartQty={getCartQuantity(item.productId)}
                    canServerRecalc={canServerRecalc}
                    isRecalculating={isRecalculating}
                    swapOpen={openSwapKey === item.ingredientKey}
                    allowCollapseWhenUnselected={false}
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
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Not in Store (Quiet Expandable Row) */}
      {unavailableItems.length > 0 && (
        <div className="border-t border-[--line]">
          <button
            type="button"
            onClick={() => setShowUnavailableSection((v) => !v)}
            aria-expanded={showUnavailableSection}
            className="w-full px-4 py-2.5 min-h-[48px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[--surface-2]/40 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Store className="w-4 h-4 text-[--mut] shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-[--ink-2]">
                  Not in Store ({unavailableItems.length})
                </p>
                <p className="text-[13px] text-[--mut] truncate">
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
            <div className="px-4 pb-3 pt-2 space-y-2 border-t border-[--line]">
              {unavailableItems.map((u) => (
                <div
                  key={u.rowKey}
                  className="flex items-baseline justify-between gap-2 text-[13px]"
                >
                  <span className="text-[--ink-2] font-medium">
                    {u.name}
                    {u.kitchenDisplay
                      ? ` · Need ${u.kitchenDisplay}`
                      : u.requiredAmount
                        ? ` · Need ${u.requiredAmount} ${u.requiredUnit}`
                        : ''}
                  </span>
                  <span className="text-[12px] text-[--mut] shrink-0">Local shop</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer Note + Non-sticky Fallback Summary */}
      <div className="px-4 py-3 border-t border-[--line] bg-[--surface-2]/40 space-y-2.5">
        {!isStickyActive && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2" aria-live="polite">
              <span className="text-[13px] text-[--mut] font-medium tabular-nums">
                {selectedCount === 0 ? '0 selected' : `${selectedCount} selected`}
              </span>
              <motion.span
                key={totalSelectedPaise}
                initial={{ opacity: 0.7 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.16 }}
                className="text-[16px] font-bold text-[--ink] tabular-nums"
              >
                {formatRupeesFromPaise(totalSelectedPaise, 2)}
              </motion.span>
            </div>

            {addStatus === 'added' ? (
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[--brand]">
                  <Check className="w-4 h-4" />
                  <span>Added to cart</span>
                </span>
                {onOpenCartDrawer && (
                  <button
                    type="button"
                    onClick={onOpenCartDrawer}
                    className="min-h-[44px] px-4 rounded-[12px] bg-[--brand-btn-bg)] hover:bg-[--brand-hover] text-white text-[13px] font-semibold cursor-pointer transition-colors"
                  >
                    View cart
                  </button>
                )}
              </div>
            ) : addStatus === 'error' ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-[--danger]">Could not add items.</span>
                <button
                  type="button"
                  onClick={() => void triggerBulkAdd()}
                  className="min-h-[44px] px-4 rounded-[12px] border border-[--line] bg-[--surface] text-[13px] font-semibold text-[--ink] cursor-pointer"
                >
                  Try again
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void triggerBulkAdd()}
                disabled={addStatus === 'loading' || isRecalculating || selectedCount === 0}
                className="w-full min-h-[44px] px-4 rounded-[12px] bg-[--brand-btn-bg)] hover:bg-[--brand-hover] disabled:bg-[--surface-2] disabled:text-[--mut] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {addStatus === 'loading' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Adding…</span>
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-4 h-4" />
                    <span>
                      {selectedCount === 0 ? 'Select items to add' : 'Add Selected Items to Cart'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        <p className="text-center text-[12px] text-[--mut]">
          Live store pack prices &amp; stock · Nothing is ordered until you confirm.
        </p>
      </div>
    </div>
  );
};
