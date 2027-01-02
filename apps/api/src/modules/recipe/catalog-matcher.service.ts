import { resolveProductLocalizedCopy } from '@cartpilot/shared/catalog';
import { getAiChatCopy, resolveServerLang } from '../../common/i18n/server-messages.js';
import { ProductModel, IProduct } from '../catalog/product.model.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { CanonicalIngredientModel, ICanonicalIngredient } from './canonical-ingredient.model.js';
import { DemandLogModel } from './demand-log.model.js';
import {
  IRecipeIngredient,
  ScalingMode,
  computeIngredientScaledQty,
  resolveIngredientScalingMode,
} from './recipe-plan.model.js';

export type IngredientMatchStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NOT_IN_CATALOG';

export interface CatalogSubstituteOption {
  id: string;
  name: string;
  category: string;
  packageSize: number;
  packageUnit: string;
  unitPricePaise: number;
  availableStock: number;
  imageUrl?: string;
  isSubstitute: boolean;
  substituteLabel: string;
}

export interface SelectedPackPick {
  productId: string;
  name: string;
  packageSize: number;
  packageUnit: string;
  packCount: number;
  unitPricePaise: number;
  subtotalPaise: number;
}

export interface MatchedCatalogLine {
  ingredientKey: string;
  ingredientId?: string;
  ingredientName: string;
  dish?: string;
  role: 'core' | 'optional' | 'pantry';
  scaling?: ScalingMode;
  section?: 'to_buy' | 'check_kitchen';
  isPantry: boolean;
  alreadyInKitchen?: boolean;
  defaultSelected: boolean;
  requiredAmount: number;
  requiredUnit: string;
  kitchenDisplay?: string;
  packDisplay?: string;
  extraAmount?: number;
  extraLabel?: string;
  cheaperPackTip?: string;
  selectedPacks?: SelectedPackPick[];
  outlierFlag?: 'too_low' | 'too_high';
  outlierNote?: string;
  status: IngredientMatchStatus;
  statusLabel: string;
  matchMethod: 'canonical_alias' | 'text_fuzzy' | 'category_substitute' | 'unmatched';
  packCount: number;
  subtotalPaise: number;
  product?: {
    id: string;
    name: string;
    slug: string;
    category: string;
    packageSize: number;
    packageUnit: string;
    unitPricePaise: number;
    availableStock: number;
    imageUrl?: string;
  };
  alternatives?: CatalogSubstituteOption[];
}

export interface CatalogMatchResult {
  dishKey: string;
  dishName: string;
  servings: number;
  servingsBase: number;
  totalIngredientsCount: number;
  availableCount: number;
  missingCount: number;
  lines: MatchedCatalogLine[];
  unmatchedKeys: string[];
  outlierWarnings?: string[];
  totalAvailablePaise: number;
  coreTotalPaise: number;
  defaultSelectedTotalPaise: number;
}

function normalizeTerm(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholePhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  if (haystack === needle) return true;
  const re = new RegExp(`(?:^|\\s)${escapeRegex(needle)}(?:$|\\s)`, 'u');
  return re.test(haystack);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n]!;
}

function convertToBaseMetric(
  amount: number,
  rawUnit: string,
  canonical?: ICanonicalIngredient
): { value: number; base: 'g' | 'ml' | 'piece' } {
  const u = (rawUnit || 'g').trim().toLowerCase();
  const conv = canonical?.unitConversions;
  if (u === 'kg' || u === 'kgs' || u === 'kilo' || u === 'kilogram')
    return { value: amount * 1000, base: 'g' };
  if (u === 'l' || u === 'litre' || u === 'liter' || u === 'litres')
    return { value: amount * 1000, base: 'ml' };
  if (u === 'tbsp' || u === 'tablespoon')
    return {
      value: amount * (conv?.tbspGrams || 12),
      base: canonical?.baseUnit === 'ml' ? 'ml' : 'g',
    };
  if (u === 'tsp' || u === 'teaspoon')
    return {
      value: amount * (conv?.tspGrams || 4),
      base: canonical?.baseUnit === 'ml' ? 'ml' : 'g',
    };
  if (u === 'cup' || u === 'cups')
    return {
      value: amount * (conv?.cupGrams || 200),
      base: canonical?.baseUnit === 'ml' ? 'ml' : 'g',
    };
  if (u === 'ml' || u === 'millilitre') return { value: amount, base: 'ml' };
  if (
    u === 'piece' ||
    u === 'pieces' ||
    u === 'pc' ||
    u === 'pcs' ||
    u === 'pack' ||
    u === 'packet'
  ) {
    return { value: amount, base: 'piece' };
  }
  return { value: amount, base: 'g' };
}

function formatKitchenNeedDisplay(
  neededAmount: number,
  unit: string,
  reqMetric: { value: number; base: 'g' | 'ml' | 'piece' },
  canonical?: ICanonicalIngredient
): string {
  const u = unit.toLowerCase();
  if (u === 'tsp' || u === 'tbsp') {
    const tspG = canonical?.unitConversions?.tspGrams || 4;
    const tbspG = canonical?.unitConversions?.tbspGrams || 12;
    const approxGrams = Math.round(neededAmount * (u === 'tbsp' ? tbspG : tspG));
    return `about ${neededAmount} ${u} (~${approxGrams} ${reqMetric.base})`;
  }
  const conv = canonical?.unitConversions;
  if (conv?.preferredKitchenUnit === 'tsp' && reqMetric.base !== 'piece' && reqMetric.value <= 15) {
    const tsps = Math.max(0.5, Math.round((reqMetric.value / (conv.tspGrams || 4)) * 2) / 2);
    return `about ${tsps} tsp (~${Math.round(reqMetric.value)} ${reqMetric.base})`;
  }
  if (
    conv?.preferredKitchenUnit === 'tbsp' &&
    reqMetric.base !== 'piece' &&
    reqMetric.value <= 45
  ) {
    const tbsps = Math.max(0.5, Math.round((reqMetric.value / (conv.tbspGrams || 12)) * 2) / 2);
    return `about ${tbsps} tbsp (~${Math.round(reqMetric.value)} ${reqMetric.base})`;
  }
  return `${neededAmount} ${unit}`;
}

function solveLeastWastePackCombo(
  neededInPackBase: number,
  variants: Array<{ product: IProduct; sizeBase: number }>
): {
  picks: Array<{ product: IProduct; packCount: number; sizeBase: number }>;
  totalCovered: number;
  totalPricePaise: number;
  cheaperSingleTip?: string;
} | null {
  const usable = variants.filter((v) => v.product.availableStock > 0 && v.sizeBase > 0);
  if (usable.length === 0) return null;

  // Bounded DFS over up to 5 pack variants to minimize: (extra, totalPricePaise, totalPacks)
  const limited = usable
    .slice()
    .sort((a, b) => b.sizeBase - a.sizeBase || a.product.pricePaise - b.product.pricePaise)
    .slice(0, 5);

  const maxSize = Math.max(...limited.map((v) => v.sizeBase));
  const upperCap = neededInPackBase + maxSize;

  let bestExtra = Infinity;
  let bestPrice = Infinity;
  let bestPacks = Infinity;
  let bestCounts: number[] = [];

  const currentCounts = new Array<number>(limited.length).fill(0);

  const search = (idx: number, covered: number, price: number, packs: number) => {
    if (covered >= neededInPackBase) {
      const extra = covered - neededInPackBase;
      if (
        extra < bestExtra ||
        (extra === bestExtra && price < bestPrice) ||
        (extra === bestExtra && price === bestPrice && packs < bestPacks)
      ) {
        bestExtra = extra;
        bestPrice = price;
        bestPacks = packs;
        bestCounts = [...currentCounts];
      }
      return;
    }
    if (idx >= limited.length || packs >= 6) return;

    const item = limited[idx]!;
    const maxForItem = Math.min(
      item.product.availableStock,
      Math.max(1, Math.ceil((neededInPackBase - covered) / item.sizeBase)),
      6 - packs
    );

    for (let c = 0; c <= maxForItem; c++) {
      const nextCovered = covered + c * item.sizeBase;
      if (nextCovered > upperCap && covered >= neededInPackBase) continue;
      currentCounts[idx] = c;
      search(idx + 1, nextCovered, price + c * item.product.pricePaise, packs + c);
      currentCounts[idx] = 0;
    }
  };

  search(0, 0, 0, 0);

  if (bestCounts.length === 0) {
    // Stock-constrained fallback: pick best single in-stock pack capped at available stock
    const single = limited[limited.length - 1]!;
    const packCount = Math.max(
      1,
      Math.min(single.product.availableStock, Math.ceil(neededInPackBase / single.sizeBase))
    );
    return {
      picks: [{ product: single.product, packCount, sizeBase: single.sizeBase }],
      totalCovered: packCount * single.sizeBase,
      totalPricePaise: packCount * single.product.pricePaise,
    };
  }

  const picks = limited
    .map((item, i) => ({
      product: item.product,
      packCount: bestCounts[i] || 0,
      sizeBase: item.sizeBase,
    }))
    .filter((p) => p.packCount > 0);

  const totalCovered = picks.reduce((s, p) => s + p.packCount * p.sizeBase, 0);

  // Check if any single larger variant covers >= neededInPackBase at a strictly lower price
  let cheaperSingleTip: string | undefined;
  let lowestSingleAltPrice = bestPrice;
  for (const v of limited) {
    if (v.sizeBase >= neededInPackBase && v.product.pricePaise < lowestSingleAltPrice) {
      lowestSingleAltPrice = v.product.pricePaise;
      const savings = Math.round((bestPrice - v.product.pricePaise) / 100);
      if (savings >= 1) {
        cheaperSingleTip = `1 × ${v.product.packageSize} ${v.product.packageUnit} costs ₹${(
          v.product.pricePaise / 100
        ).toFixed(0)} (saves ₹${savings})`;
      }
    }
  }

  return {
    picks,
    totalCovered,
    totalPricePaise: bestPrice,
    ...(cheaperSingleTip ? { cheaperSingleTip } : {}),
  };
}

function productPackSizeInBase(product: IProduct): { size: number; base: 'g' | 'ml' | 'piece' } {
  const unit = (product.packageUnit || 'G').toUpperCase();
  const sz = Math.max(1, Number(product.packageSize) || 1);
  if (unit === 'KG') return { size: sz * 1000, base: 'g' };
  if (unit === 'L') return { size: sz * 1000, base: 'ml' };
  if (unit === 'ML') return { size: sz, base: 'ml' };
  if (unit === 'PIECE') return { size: sz, base: 'piece' };
  return { size: sz, base: 'g' };
}

export class CatalogMatcherService {
  /**
   * Matches recipe ingredients or arbitrary grocery items against live canonical_ingredients + products.
   * Zero LLM calls. Single batch DB read, deterministic scaling, pack rounding, and same-category swaps.
   */
  public static async matchRecipeToCatalog(
    dishKey: string,
    dishName: string,
    ingredients: IRecipeIngredient[],
    servings?: number,
    options?: {
      servingsBase?: number;
      excludedKeys?: string[];
      overrides?: Record<string, string>;
      includePantryByDefault?: boolean;
      diet?: 'any' | 'veg' | 'vegan' | 'jain' | 'non_veg';
      bandMultipliers?: Record<string, number>;
      userPantryKeys?: string[];
      userId?: string;
      storeId?: string;
      lang?: string;
    }
  ): Promise<CatalogMatchResult> {
    const lang = resolveServerLang(options?.lang);
    const copy = getAiChatCopy(lang);
    const safeServings = Math.max(1, Math.min(50, Math.round(servings || 2)));
    const servingsBase = Math.max(1, Math.round(options?.servingsBase || 4));
    const excludedSet = new Set((options?.excludedKeys || []).map((k) => k.toLowerCase()));
    const userPantrySet = new Set((options?.userPantryKeys || []).map((k) => k.toLowerCase()));
    const overrides = options?.overrides || {};
    const bandMultipliers = options?.bandMultipliers || {};

    const productQuery: Record<string, unknown> = {
      isActive: true,
      approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
    };

    const [canonicalDocs, rawProducts] = await Promise.all([
      CanonicalIngredientModel.find().lean() as unknown as Promise<ICanonicalIngredient[]>,
      ProductModel.find(productQuery)
        .sort({ availableStock: -1, pricePaise: 1 })
        .lean() as unknown as Promise<IProduct[]>,
    ]);

    const invStockMap = options?.storeId
      ? await InventoryService.getStoreSellableStockMap(
          options.storeId,
          rawProducts.map((p) => p._id)
        )
      : new Map<string, number>();

    const products: IProduct[] = rawProducts.map((p) => {
      const storeAvail = invStockMap.get(p._id.toString());
      return storeAvail !== undefined ? ({ ...p, availableStock: storeAvail } as IProduct) : p;
    });

    const productById = new Map<string, IProduct>();
    for (const p of products) {
      productById.set(p._id.toString(), p);
    }

    const canonicalByKey = new Map<string, ICanonicalIngredient>();
    const canonicalByAlias = new Map<string, ICanonicalIngredient>();
    for (const c of canonicalDocs) {
      canonicalByKey.set(c.ingredientKey.toLowerCase(), c);
      const nk = normalizeTerm(c.ingredientKey);
      const nd = normalizeTerm(c.displayName);
      if (nk) canonicalByAlias.set(nk, c);
      if (nd) canonicalByAlias.set(nd, c);
      for (const al of c.aliases || []) {
        const na = normalizeTerm(al);
        if (na) canonicalByAlias.set(na, c);
      }
    }

    const lines: MatchedCatalogLine[] = [];
    const unmatchedKeys: string[] = [];
    const outlierWarnings: string[] = [];
    const missingDemandItems: Array<{ key: string; name: string }> = [];

    let totalAvailablePaise = 0;
    let coreTotalPaise = 0;
    let defaultSelectedTotalPaise = 0;
    let availableCount = 0;
    let missingCount = 0;

    for (const ing of ingredients) {
      const ingKey = ing.key.toLowerCase();
      if (excludedSet.has(ingKey)) {
        continue;
      }

      const normKey = normalizeTerm(ingKey);
      const normName = normalizeTerm(ing.name);

      // Lookup canonical ingredient dictionary first for diet filtering, scaling & outlier sanity bounds
      const canonical =
        canonicalByKey.get(ingKey) ||
        (normKey ? canonicalByAlias.get(normKey) : undefined) ||
        (normName ? canonicalByAlias.get(normName) : undefined) ||
        canonicalDocs.find((c) =>
          (c.aliases || []).some((al) => {
            const normAl = normalizeTerm(al);
            return normAl.length >= 3 && hasWholePhrase(normName, normAl);
          })
        );

      // 1. Scale required quantity cleanly from base-4 servings using linear / gentle / fixed rules
      const scalingMode = resolveIngredientScalingMode(ing);
      const bandMult = bandMultipliers[ingKey] ?? 1;
      const rawNeeded = computeIngredientScaledQty(ing, safeServings, bandMult);
      const neededAmount =
        ing.unit === 'tsp' || ing.unit === 'tbsp'
          ? Math.max(0.25, Number(rawNeeded.toFixed(2)))
          : Math.max(1, Math.round(rawNeeded));

      // Check per-person sanity range against CanonicalIngredient bounds
      let outlierFlag: 'too_low' | 'too_high' | undefined;
      let outlierNote: string | undefined;
      if (canonical?.perPersonRange && safeServings > 0 && dishKey !== 'custom_grocery_list') {
        let baseQty = neededAmount;
        const conv = canonical.unitConversions;
        const u = ing.unit.toLowerCase();
        if (u === 'kg' || u === 'l') baseQty = neededAmount * 1000;
        else if (u === 'tsp') baseQty = neededAmount * (conv?.tspGrams || 4);
        else if (u === 'tbsp') baseQty = neededAmount * (conv?.tbspGrams || 12);
        else if (u === 'piece' && canonical.perPersonRange.baseUnit !== 'piece') {
          baseQty = neededAmount * (conv?.pieceGrams || 80);
        }
        const perServingBase = baseQty / safeServings;
        if (perServingBase > canonical.perPersonRange.maxPerServing * 1.5) {
          outlierFlag = 'too_high';
          outlierNote = `${canonical.displayName} (~${Math.round(perServingBase)} ${canonical.perPersonRange.baseUnit}/serving) is unusually high (expected <= ${canonical.perPersonRange.maxPerServing} ${canonical.perPersonRange.baseUnit}).`;
          outlierWarnings.push(outlierNote);
        } else if (perServingBase < canonical.perPersonRange.minPerServing * 0.5) {
          outlierFlag = 'too_low';
          outlierNote = `${canonical.displayName} (~${Number(perServingBase.toFixed(2))} ${canonical.perPersonRange.baseUnit}/serving) looks very low (expected >= ${canonical.perPersonRange.minPerServing} ${canonical.perPersonRange.baseUnit}).`;
          outlierWarnings.push(outlierNote);
        }
      }

      const reqMetric = convertToBaseMetric(neededAmount, ing.unit, canonical);
      const isPantry = Boolean(canonical?.isPantryBasic ?? ing.role === 'pantry');
      const alreadyInKitchen = userPantrySet.has(ingKey);
      const section: 'to_buy' | 'check_kitchen' =
        dishKey === 'custom_grocery_list'
          ? 'to_buy'
          : isPantry || alreadyInKitchen
            ? 'check_kitchen'
            : 'to_buy';
      const defaultSelected = options?.includePantryByDefault
        ? !alreadyInKitchen
        : section === 'to_buy';

      // 3. Respect explicit user override product swap if valid in DB
      let candidates: IProduct[] = [];
      let matchMethod: MatchedCatalogLine['matchMethod'] = 'unmatched';

      const overrideProdId = overrides[ingKey];
      if (overrideProdId && productById.has(overrideProdId)) {
        const overrideProd = productById.get(overrideProdId)!;
        candidates = [overrideProd];
        matchMethod = 'canonical_alias';
      }

      // Step 3a: Exact alias / canonical_ingredients product link
      if (candidates.length === 0) {
        const keyTerms = new Set<string>(
          [
            normKey,
            normName,
            ...(canonical?.aliases || []).map(normalizeTerm),
            ...(ing.alt || []).map(normalizeTerm),
          ].filter((t) => Boolean(t && t.length >= 2))
        );

        const canonicalProducts: IProduct[] = [];
        if (canonical?.productIds && canonical.productIds.length > 0) {
          for (const pid of canonical.productIds) {
            const found = productById.get(pid.toString());
            if (found) canonicalProducts.push(found);
          }
        }
        if (canonicalProducts.length === 0 && canonical?.productSlugs?.length) {
          for (const slug of canonical.productSlugs) {
            const found = products.find((p) => p.slug === slug);
            if (found) canonicalProducts.push(found);
          }
        }
        if (canonicalProducts.length > 0) {
          candidates = canonicalProducts;
          matchMethod = 'canonical_alias';
        } else {
          const directAliasMatches = products.filter((p) => {
            const pKeys = (p.ingredientKeys || []).map(normalizeTerm);
            const pAliases = (p.aliases || []).map(normalizeTerm);
            for (const term of keyTerms) {
              if (!term) continue;
              if (pKeys.includes(term) || pAliases.includes(term)) return true;
            }
            return false;
          });
          const matchTerms = (canonical as { matchTerms?: string[] } | undefined)?.matchTerms;
          if (directAliasMatches.length > 0) {
            candidates = directAliasMatches;
            matchMethod = 'canonical_alias';
          } else if (Array.isArray(matchTerms) && matchTerms.length > 0) {
            const matchTermHits = products.filter((p) => {
              const pNorm = normalizeTerm(p.name);
              const sNorm = normalizeTerm(p.slug || '');
              return matchTerms.some((mt: string) => {
                const nm = normalizeTerm(mt);
                return nm.length >= 2 && (pNorm.includes(nm) || sNorm.includes(nm));
              });
            });
            if (matchTermHits.length > 0) {
              candidates = matchTermHits;
              matchMethod = 'canonical_alias';
            }
          }
        }
      }

      if (candidates.length === 0 && (normKey || normName)) {
        const directTransHits = products.filter((p) => {
          const pAliases = (p.searchAliases || []).map(normalizeTerm);
          const hiName = normalizeTerm((p as any).translations?.hi?.name || '');
          const guName = normalizeTerm((p as any).translations?.gu?.name || '');
          return (
            pAliases.some((a) => a.includes(normKey) || normKey.includes(a)) ||
            (hiName && (hiName.includes(normName) || normName.includes(hiName))) ||
            (guName && (guName.includes(normName) || normName.includes(guName)))
          );
        });
        if (directTransHits.length > 0) {
          candidates = directTransHits;
          matchMethod = 'text_fuzzy';
        }
      }

      // Step 3b: Text / Fuzzy match across product names
      if (candidates.length === 0) {
        const NON_DISCRIMINATING_TOKENS = new Set([
          'green',
          'red',
          'white',
          'black',
          'yellow',
          'fresh',
          'organic',
          'whole',
          'pure',
          'raw',
          'desi',
          'farm',
          'natural',
          'premium',
          'mirch',
          'powder',
          'leaves',
          'seeds',
          'seed',
          'paste',
        ]);
        const tokens = Array.from(
          new Set(`${normKey} ${normName}`.split(' ').filter((t) => t.length >= 3))
        );
        const scored = products
          .map((p) => {
            const pNorm = normalizeTerm(p.name);
            const pWords = pNorm.split(' ');
            let score = 0;
            if (pNorm.includes(normKey) || pNorm.includes(normName)) score += 100;
            for (const t of tokens) {
              const isGeneric = NON_DISCRIMINATING_TOKENS.has(t);
              if (pNorm.includes(t)) {
                score += isGeneric ? 5 : 30;
              } else if (!isGeneric) {
                for (const pw of pWords) {
                  if (Math.abs(pw.length - t.length) <= 2 && levenshtein(pw, t) <= 1) {
                    score += 20;
                    break;
                  }
                }
              }
            }
            return { p, score };
          })
          .filter((entry) => entry.score >= 25)
          .sort((a, b) => b.score - a.score || b.p.availableStock - a.p.availableStock);

        if (scored.length > 0) {
          candidates = scored.slice(0, 5).map((s) => s.p);
          matchMethod = 'text_fuzzy';
        }
      }

      // Order in-stock first without mutating preference
      const sortedCandidates = [...candidates].sort((a, b) => {
        if (a.availableStock > 0 !== b.availableStock > 0) {
          return b.availableStock - a.availableStock;
        }
        return a.pricePaise - b.pricePaise;
      });

      const primary = sortedCandidates[0];

      // Step 3c: Same-category substitute discovery (explicitly labelled, never silently auto-substituted!)
      const substituteOptions: CatalogSubstituteOption[] = [];
      const seenSubIds = new Set<string>(primary ? [primary._id.toString()] : []);

      // Check secondary product options for this ingredient
      for (const extra of sortedCandidates.slice(1, 3)) {
        if (extra.availableStock > 0 && !seenSubIds.has(extra._id.toString())) {
          seenSubIds.add(extra._id.toString());
          substituteOptions.push({
            id: extra._id.toString(),
            name: extra.name,
            category: extra.category,
            packageSize: extra.packageSize,
            packageUnit: extra.packageUnit,
            unitPricePaise: extra.pricePaise,
            availableStock: extra.availableStock,
            imageUrl: extra.imageUrl,
            isSubstitute: false,
            substituteLabel: 'Other pack size / brand',
          });
        }
      }

      // Add explicit same-category substitutes from canonical.substituteKeys or same category
      const subKeysToCheck = [...(canonical?.substituteKeys || []), ...(ing.alt || [])];
      for (const sk of subKeysToCheck) {
        const subCanon = canonicalByKey.get(sk.toLowerCase());
        const subMatches = products.filter(
          (p) =>
            p.availableStock > 0 &&
            !seenSubIds.has(p._id.toString()) &&
            ((subCanon?.productIds || []).some((id) => id.toString() === p._id.toString()) ||
              (p.ingredientKeys || []).map((k) => k.toLowerCase()).includes(sk.toLowerCase()))
        );
        for (const sm of subMatches.slice(0, 2)) {
          seenSubIds.add(sm._id.toString());
          substituteOptions.push({
            id: sm._id.toString(),
            name: sm.name,
            category: sm.category,
            packageSize: sm.packageSize,
            packageUnit: sm.packageUnit,
            unitPricePaise: sm.pricePaise,
            availableStock: sm.availableStock,
            imageUrl: sm.imageUrl,
            isSubstitute: true,
            substituteLabel: `Substitute (${sm.category.replace(/_/g, ' ').toLowerCase()})`,
          });
        }
      }

      const fallbackCategory = primary?.category || canonical?.category;
      if (
        substituteOptions.length === 0 &&
        fallbackCategory &&
        (!primary || primary.availableStock <= 0)
      ) {
        const sameCategoryInStock = products.filter(
          (p) =>
            p.category === fallbackCategory &&
            p.availableStock > 0 &&
            !seenSubIds.has(p._id.toString())
        );
        for (const sc of sameCategoryInStock.slice(0, 2)) {
          seenSubIds.add(sc._id.toString());
          const scDisplayName = resolveProductLocalizedCopy(sc, lang).name || sc.name;
          substituteOptions.push({
            id: sc._id.toString(),
            name: scDisplayName,
            category: sc.category,
            packageSize: sc.packageSize,
            packageUnit: sc.packageUnit,
            unitPricePaise: sc.pricePaise,
            availableStock: sc.availableStock,
            imageUrl: sc.imageUrl,
            isSubstitute: true,
            substituteLabel: `Same category (${sc.category.replace(/_/g, ' ').toLowerCase()})`,
          });
        }
      }

      const kitchenDisplay = formatKitchenNeedDisplay(neededAmount, ing.unit, reqMetric, canonical);

      if (!primary) {
        missingCount++;
        unmatchedKeys.push(ing.name);
        missingDemandItems.push({ key: ingKey, name: canonical?.displayName || ing.name });
        lines.push({
          ingredientKey: ingKey,
          ingredientId: canonical?.ingredientId,
          ingredientName: canonical?.displayName || ing.name,
          ...(ing.dish ? { dish: ing.dish } : {}),
          role: ing.role,
          scaling: scalingMode,
          section,
          isPantry,
          alreadyInKitchen,
          defaultSelected: false,
          requiredAmount: neededAmount,
          requiredUnit: ing.unit,
          kitchenDisplay,
          ...(outlierFlag ? { outlierFlag, outlierNote } : {}),
          status: 'NOT_IN_CATALOG',
          statusLabel: 'Not available — buy from a local shop',
          matchMethod: 'unmatched',
          packCount: 0,
          subtotalPaise: 0,
          alternatives: substituteOptions.length > 0 ? substituteOptions : undefined,
        });
        continue;
      }

      // Compute optimal least-waste multi-pack combination (unless user locked explicit override)
      const inStockSameIng =
        overrideProdId && productById.has(overrideProdId)
          ? [primary]
          : sortedCandidates.filter((c) => c.availableStock > 0);

      let chosenPrimary = primary;
      let packCount = 1;
      let subtotalPaise = primary.pricePaise;
      let selectedPacks: SelectedPackPick[] | undefined;
      let cheaperPackTip: string | undefined;
      let coveredAmount = 0;

      const convVariants = inStockSameIng
        .map((prod) => {
          const pm = productPackSizeInBase(prod);
          let neededForThisPack = reqMetric.value;
          if (reqMetric.base !== pm.base) {
            if (reqMetric.base === 'piece' && pm.base === 'g') {
              neededForThisPack = reqMetric.value * (canonical?.unitConversions?.pieceGrams || 90);
            } else {
              return null;
            }
          }
          return { product: prod, sizeBase: pm.size, neededForThisPack, unitBase: pm.base };
        })
        .filter((v): v is NonNullable<typeof v> => v !== null);

      if (convVariants.length > 0 && !(overrideProdId && productById.has(overrideProdId))) {
        const targetNeed = convVariants[0]!.neededForThisPack;
        const solved = solveLeastWastePackCombo(
          targetNeed,
          convVariants.map((v) => ({ product: v.product, sizeBase: v.sizeBase }))
        );
        if (solved && solved.picks.length > 0) {
          chosenPrimary = solved.picks[0]!.product;
          packCount = solved.picks[0]!.packCount;
          subtotalPaise = solved.totalPricePaise;
          coveredAmount = solved.totalCovered;
          cheaperPackTip = solved.cheaperSingleTip;
          selectedPacks = solved.picks.map((pk) => ({
            productId: pk.product._id.toString(),
            name: resolveProductLocalizedCopy(pk.product, lang).name || pk.product.name,
            packageSize: pk.product.packageSize,
            packageUnit: pk.product.packageUnit,
            packCount: pk.packCount,
            unitPricePaise: pk.product.pricePaise,
            subtotalPaise: pk.packCount * pk.product.pricePaise,
          }));
        }
      } else {
        const packMetric = productPackSizeInBase(chosenPrimary);
        if (reqMetric.base === packMetric.base) {
          packCount = Math.max(1, Math.ceil(reqMetric.value / packMetric.size));
        } else if (reqMetric.base === 'piece' && packMetric.base === 'g') {
          packCount = Math.max(
            1,
            Math.ceil(
              (reqMetric.value * (canonical?.unitConversions?.pieceGrams || 90)) / packMetric.size
            )
          );
        }
        coveredAmount = packCount * packMetric.size;
      }

      let status: IngredientMatchStatus = 'IN_STOCK';
      let statusLabel: string = copy.inStock;

      if (chosenPrimary.availableStock <= 0) {
        status = 'OUT_OF_STOCK';
        statusLabel = copy.outOfStock;
        missingCount++;
      } else if (chosenPrimary.availableStock < packCount || chosenPrimary.availableStock <= 5) {
        status = 'LOW_STOCK';
        statusLabel = copy.lowStock(chosenPrimary.availableStock);
        availableCount++;
      } else {
        availableCount++;
      }

      const effectivePacks =
        status === 'OUT_OF_STOCK' ? 0 : Math.min(packCount, chosenPrimary.availableStock);
      if (status === 'OUT_OF_STOCK' || (selectedPacks && selectedPacks.length <= 1)) {
        subtotalPaise = chosenPrimary.pricePaise * (effectivePacks || packCount);
      }

      const chosenPackMetric = productPackSizeInBase(chosenPrimary);
      const packDisplay =
        selectedPacks && selectedPacks.length > 1
          ? selectedPacks
              .map((pk) => `${pk.packageSize} ${pk.packageUnit} × ${pk.packCount}`)
              .join(' + ')
          : `${chosenPrimary.packageSize} ${chosenPrimary.packageUnit} pack × ${effectivePacks || packCount}`;

      const neededRounded =
        reqMetric.base === chosenPackMetric.base
          ? Math.round(reqMetric.value)
          : Math.round(reqMetric.value * (canonical?.unitConversions?.pieceGrams || 90));
      const extraAmount =
        coveredAmount > neededRounded ? Math.round(coveredAmount - neededRounded) : 0;
      const extraLabel =
        extraAmount > 0 && (reqMetric.base === chosenPackMetric.base || reqMetric.base === 'piece')
          ? `Need ${neededRounded} ${chosenPackMetric.base} · pack gives ${Math.round(coveredAmount)} ${chosenPackMetric.base}`
          : undefined;

      if (status !== 'OUT_OF_STOCK') {
        totalAvailablePaise += subtotalPaise;
        if (section === 'to_buy') {
          coreTotalPaise += subtotalPaise;
        }
        if (defaultSelected) {
          defaultSelectedTotalPaise += subtotalPaise;
        }
      }

      lines.push({
        ingredientKey: ingKey,
        ingredientId: canonical?.ingredientId || chosenPrimary.ingredientId,
        ingredientName: canonical?.displayName || ing.name,
        ...(ing.dish ? { dish: ing.dish } : {}),
        role: ing.role,
        scaling: scalingMode,
        section,
        isPantry,
        alreadyInKitchen,
        defaultSelected: status !== 'OUT_OF_STOCK' && defaultSelected,
        requiredAmount: neededAmount,
        requiredUnit: ing.unit,
        kitchenDisplay,
        packDisplay,
        ...(extraAmount > 0 ? { extraAmount, extraLabel } : {}),
        ...(cheaperPackTip ? { cheaperPackTip } : {}),
        ...(selectedPacks ? { selectedPacks } : {}),
        ...(outlierFlag ? { outlierFlag, outlierNote } : {}),
        status,
        statusLabel,
        matchMethod,
        packCount: effectivePacks || packCount,
        subtotalPaise,
        product: {
          id: chosenPrimary._id.toString(),
          name: resolveProductLocalizedCopy(chosenPrimary, lang).name || chosenPrimary.name,
          slug: chosenPrimary.slug,
          category: chosenPrimary.category,
          packageSize: chosenPrimary.packageSize,
          packageUnit: chosenPrimary.packageUnit,
          unitPricePaise: chosenPrimary.pricePaise,
          availableStock: chosenPrimary.availableStock,
          imageUrl: chosenPrimary.imageUrl,
        },
        alternatives: substituteOptions.length > 0 ? substituteOptions : undefined,
      });
    }

    // Fire-and-forget demand logging for unstocked ingredients
    if (missingDemandItems.length > 0) {
      DemandLogModel.bulkWrite(
        missingDemandItems.map((m) => ({
          updateOne: {
            filter: { ingredientKey: m.key },
            update: {
              $setOnInsert: { ingredientKey: m.key, name: m.name },
              $set: {
                dishKey,
                lastRequestedAt: new Date(),
                ...(options?.userId ? { lastUserId: options.userId } : {}),
              },
              $inc: { requestCount: 1 },
            },
            upsert: true,
          },
        }))
      ).catch(() => {});
    }

    return {
      dishKey,
      dishName,
      servings: safeServings,
      servingsBase,
      totalIngredientsCount: lines.length,
      availableCount,
      missingCount,
      lines,
      unmatchedKeys,
      ...(outlierWarnings.length > 0 ? { outlierWarnings } : {}),
      totalAvailablePaise,
      coreTotalPaise,
      defaultSelectedTotalPaise,
    };
  }

  /**
   * Matches explicit search/product-list requests (EN/HI/Hinglish quantities) against real catalog SKUs.
   */
  public static async matchProductList(
    requestedItems: Array<{
      canonicalName: string;
      quantity?: number | null;
      unit?: string | null;
      optional?: boolean;
    }>,
    options?: {
      diet?: 'any' | 'veg' | 'vegan' | 'jain' | 'non_veg';
      excludedKeys?: string[];
      storeId?: string;
      lang?: string;
    }
  ): Promise<CatalogMatchResult> {
    const specs: IRecipeIngredient[] = requestedItems.map((item) => {
      const qty = item.quantity && item.quantity > 0 ? item.quantity : 1;
      const rawUnit = (item.unit || 'piece').toLowerCase();
      const unit: IRecipeIngredient['unit'] = [
        'g',
        'kg',
        'ml',
        'l',
        'tsp',
        'tbsp',
        'piece',
      ].includes(rawUnit)
        ? (rawUnit as IRecipeIngredient['unit'])
        : 'piece';
      return {
        key: normalizeTerm(item.canonicalName).replace(/\s+/g, '_'),
        name: item.canonicalName,
        qtyPerServing: qty,
        qtyBase4: qty,
        unit,
        role: item.optional ? 'optional' : 'core',
        scaling: 'fixed',
        scale: 'linear',
      };
    });

    return this.matchRecipeToCatalog('custom_grocery_list', 'Grocery items', specs, 1, {
      includePantryByDefault: true,
      ...(options?.diet ? { diet: options.diet } : {}),
      ...(options?.excludedKeys ? { excludedKeys: options.excludedKeys } : {}),
      ...(options?.storeId ? { storeId: options.storeId } : {}),
      ...(options?.lang ? { lang: options.lang } : {}),
    });
  }
}
