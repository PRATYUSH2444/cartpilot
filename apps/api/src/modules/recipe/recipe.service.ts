import { CatalogService } from '../catalog/catalog.service.js';
import { PricingService } from '../pricing/pricing.service.js';
import { IProduct } from '../catalog/product.model.js';
import { logger } from '../../common/logging/logger.js';
import { RecipePlannerService } from './recipe-planner.service.js';

export interface CulinaryIngredientSpec {
  name: string;
  searchTerm: string;
  category?: string;
  baseAmountPerServing: number;
  unit: 'G' | 'KG' | 'ML' | 'L' | 'PIECE';
  isMandatory: boolean;
}

export interface KnownRecipe {
  id: string;
  title: string;
  aliases: string[];
  description: string;
  defaultServings: number;
  ingredients: CulinaryIngredientSpec[];
}

export interface MatchedRecipeItem {
  ingredientName: string;
  productId: string;
  name: string;
  slug: string;
  category: string;
  packageSize: number;
  packageUnit: string;
  unitPricePaise: number;
  formattedUnitPrice: string;
  requiredAmount: number;
  requiredUnit: string;
  packCount: number;
  subtotalPaise: number;
  formattedSubtotal: string;
  availableStock: number;
  imageUrl?: string;
  isOptional?: boolean;
  explain?: {
    method: 'exact_alias' | 'text_search' | 'category_fallback';
    confidence: number;
    matchedAlias?: string;
    sourceStamp: string;
    leftoverAmount?: number;
    leftoverUnit?: string;
  };
}

export interface AmbiguousRecipeItem {
  ingredientName: string;
  reason: string;
  candidates: Array<{
    productId: string;
    name: string;
    packageSize: number;
    packageUnit: string;
    unitPricePaise: number;
    formattedUnitPrice: string;
    availableStock: number;
  }>;
}

export interface MissingRecipeItem {
  ingredientName: string;
  reason: string;
  isVegetarianViolation?: boolean;
}

export interface RecipeResolutionResult {
  dishName: string;
  servings: number;
  description: string;
  matchedItems: MatchedRecipeItem[];
  ambiguousItems: AmbiguousRecipeItem[];
  missingItems: MissingRecipeItem[];
  estimatedTotalPaise: number;
  formattedEstimatedTotal: string;
  budgetComparison?: {
    statedBudgetPaise: number;
    formattedStatedBudget: string;
    isUnderBudget: boolean;
    diffPaise: number;
    formattedDiff: string;
    statusText: string;
  };
}

function mapIngredientSpec(
  name: string,
  searchTerm: string,
  perServingQty: number,
  rawUnit: string,
  isMandatory: boolean
): CulinaryIngredientSpec {
  const u = (rawUnit || 'g').toLowerCase();
  if (u === 'kg') {
    return { name, searchTerm, baseAmountPerServing: perServingQty, unit: 'KG', isMandatory };
  }
  if (u === 'ml') {
    return { name, searchTerm, baseAmountPerServing: perServingQty, unit: 'ML', isMandatory };
  }
  if (u === 'l') {
    return { name, searchTerm, baseAmountPerServing: perServingQty, unit: 'L', isMandatory };
  }
  if (u === 'tsp') {
    return { name, searchTerm, baseAmountPerServing: perServingQty * 4, unit: 'G', isMandatory };
  }
  if (u === 'tbsp') {
    return { name, searchTerm, baseAmountPerServing: perServingQty * 14, unit: 'G', isMandatory };
  }
  if (u === 'cup') {
    return { name, searchTerm, baseAmountPerServing: perServingQty * 200, unit: 'ML', isMandatory };
  }
  if (u === 'g') {
    return { name, searchTerm, baseAmountPerServing: perServingQty, unit: 'G', isMandatory };
  }
  return { name, searchTerm, baseAmountPerServing: perServingQty, unit: 'PIECE', isMandatory };
}

/**
 * Resolves a culinary query or dish name into catalog SKUs backed by the unified MongoDB
 * RecipePlannerService library rather than a duplicate static list.
 */
export class RecipeService {
  public static async resolveRecipe(
    dishName: string,
    servings = 2,
    customIngredients?: string[],
    budgetPaise?: number
  ): Promise<RecipeResolutionResult> {
    logger.info(
      { dishName, servings, customIngredients, budgetPaise },
      'Resolving recipe to catalog SKUs'
    );

    const budgetMatch = dishName.match(/under\s*(?:₹|rs\.?|inr)?\s*(\d+)/i);
    const statedBudget =
      budgetPaise ||
      (budgetMatch && budgetMatch[1] ? parseInt(budgetMatch[1], 10) * 100 : undefined);

    const cleanDish = dishName.trim().toLowerCase();
    const cleanDishTokens = cleanDish.split(/\s+/);
    const libraryRecipe =
      customIngredients && customIngredients.length > 0
        ? null
        : await RecipePlannerService.findInLibrary(cleanDish);

    let ingredientSpecs: CulinaryIngredientSpec[] = [];

    if (customIngredients && customIngredients.length > 0) {
      ingredientSpecs = customIngredients.map((item) => ({
        name: item,
        searchTerm: item,
        baseAmountPerServing: 50,
        unit: 'G' as const,
        isMandatory: true,
      }));
    } else if (libraryRecipe) {
      const baseServings = libraryRecipe.servingsBase || 4;
      ingredientSpecs = libraryRecipe.ingredients.map((ing) =>
        mapIngredientSpec(
          ing.name,
          ing.key.replace(/_/g, ' '),
          ing.qtyBase4 !== undefined ? ing.qtyBase4 / baseServings : ing.qtyPerServing,
          ing.unit,
          ing.role === 'core'
        )
      );
    } else {
      const candidateTerms = cleanDishTokens.filter(
        (t) =>
          ![
            'for',
            'people',
            'person',
            'servings',
            'make',
            'cook',
            'prepare',
            'recipe',
            'with',
            'and',
            'the',
            'some',
            'please',
            'a',
            'in',
          ].includes(t) && isNaN(Number(t))
      );

      ingredientSpecs = candidateTerms.map((term) => ({
        name: term.charAt(0).toUpperCase() + term.slice(1),
        searchTerm: term,
        baseAmountPerServing: 50,
        unit: 'G' as const,
        isMandatory: true,
      }));
    }

    const matchedItems: MatchedRecipeItem[] = [];
    const ambiguousItems: AmbiguousRecipeItem[] = [];
    const missingItems: MissingRecipeItem[] = [];

    for (const spec of ingredientSpecs) {
      const totalRequiredAmount = Math.max(1, spec.baseAmountPerServing * servings);
      const searchRes = await CatalogService.searchCatalog({
        page: 1,
        query: spec.searchTerm,
        inStockOnly: false,
        limit: 10,
      });

      const products = searchRes.products;
      if (products.length === 0) {
        missingItems.push({
          ingredientName: spec.name,
          reason: `No matching product currently stocked in catalog for "${spec.name}".`,
        });
        continue;
      }

      if (products.length > 1) {
        const distinctSizes = new Set(products.map((p) => `${p.packageSize}${p.packageUnit}`));
        if (distinctSizes.size > 1) {
          ambiguousItems.push({
            ingredientName: spec.name,
            reason: `Multiple package sizes and options available for "${spec.name}".`,
            candidates: products.map((p) => ({
              productId: p._id.toString(),
              name: p.name,
              packageSize: p.packageSize,
              packageUnit: p.packageUnit,
              unitPricePaise: p.pricePaise,
              formattedUnitPrice: PricingService.formatPaise(p.pricePaise),
              availableStock: p.availableStock,
            })),
          });
        }
      }

      const selectedProduct = this.selectBestProductMatch(products, totalRequiredAmount, spec.unit);
      if (!selectedProduct) {
        missingItems.push({
          ingredientName: spec.name,
          reason: `Could not determine suitable product match for "${spec.name}".`,
        });
        continue;
      }

      const normalizedPackageSize = this.normalizeUnit(
        selectedProduct.packageSize,
        selectedProduct.packageUnit
      );
      const normalizedRequiredAmount = this.normalizeUnit(totalRequiredAmount, spec.unit);
      const packCount = Math.max(1, Math.ceil(normalizedRequiredAmount / normalizedPackageSize));
      const subtotalPaise = packCount * selectedProduct.pricePaise;
      const totalProvidedAmount = packCount * normalizedPackageSize;
      const leftoverAmount = Math.max(0, totalProvidedAmount - normalizedRequiredAmount);
      const isExactAlias = selectedProduct.aliases?.some(
        (a) =>
          a.toLowerCase().includes(spec.searchTerm.toLowerCase()) ||
          spec.searchTerm.toLowerCase().includes(a.toLowerCase())
      );

      matchedItems.push({
        ingredientName: spec.name,
        productId: selectedProduct._id.toString(),
        name: selectedProduct.name,
        slug: selectedProduct.slug,
        category: selectedProduct.category,
        packageSize: selectedProduct.packageSize,
        packageUnit: selectedProduct.packageUnit,
        unitPricePaise: selectedProduct.pricePaise,
        formattedUnitPrice: PricingService.formatPaise(selectedProduct.pricePaise),
        requiredAmount: totalRequiredAmount,
        requiredUnit: spec.unit,
        packCount,
        subtotalPaise,
        formattedSubtotal: PricingService.formatPaise(subtotalPaise),
        availableStock: selectedProduct.availableStock,
        imageUrl: selectedProduct.imageUrl,
        isOptional: !spec.isMandatory,
        explain: {
          method: isExactAlias ? 'exact_alias' : 'text_search',
          confidence: isExactAlias ? 0.98 : 0.91,
          matchedAlias: selectedProduct.aliases?.[0] || selectedProduct.name,
          sourceStamp: 'Fresh Greens catalog, checked just now',
          leftoverAmount: leftoverAmount > 0 ? leftoverAmount : undefined,
          leftoverUnit: spec.unit,
        },
      });
    }

    const estimatedTotalPaise = matchedItems.reduce((sum, item) => sum + item.subtotalPaise, 0);

    let budgetComparison: RecipeResolutionResult['budgetComparison'] = undefined;
    if (statedBudget) {
      const diffPaise = Math.abs(estimatedTotalPaise - statedBudget);
      const isUnder = estimatedTotalPaise <= statedBudget;
      budgetComparison = {
        statedBudgetPaise: statedBudget,
        formattedStatedBudget: PricingService.formatPaise(statedBudget),
        isUnderBudget: isUnder,
        diffPaise,
        formattedDiff: PricingService.formatPaise(diffPaise),
        statusText: isUnder
          ? `Under budget by ${PricingService.formatPaise(diffPaise)}`
          : `Over budget by ${PricingService.formatPaise(diffPaise)}. Optional items can be removed to fit budget.`,
      };
    }

    return {
      dishName: libraryRecipe ? libraryRecipe.dishName : dishName,
      servings,
      description: libraryRecipe
        ? `Live catalog plan for ${servings} servings of ${libraryRecipe.dishName}.`
        : `Recipe resolution for ${servings} servings of ${dishName}.`,
      matchedItems,
      ambiguousItems,
      missingItems,
      estimatedTotalPaise,
      formattedEstimatedTotal: PricingService.formatPaise(estimatedTotalPaise),
      budgetComparison,
    };
  }

  private static selectBestProductMatch(
    products: IProduct[],
    requiredAmount: number,
    requiredUnit: string
  ): IProduct | undefined {
    if (products.length === 0) return undefined;
    if (products.length === 1) return products[0];

    const normalizedReq = this.normalizeUnit(requiredAmount, requiredUnit);
    return products.slice().sort((a, b) => {
      const aPackSize = this.normalizeUnit(a.packageSize, a.packageUnit);
      const bPackSize = this.normalizeUnit(b.packageSize, b.packageUnit);
      const aExcess = Math.ceil(normalizedReq / aPackSize) * aPackSize - normalizedReq;
      const bExcess = Math.ceil(normalizedReq / bPackSize) * bPackSize - normalizedReq;
      if (aExcess !== bExcess) return aExcess - bExcess;
      return a.pricePaise - b.pricePaise;
    })[0];
  }

  private static normalizeUnit(amount: number, unit: string): number {
    const u = unit.toUpperCase();
    if (u === 'KG' || u === 'L') return amount * 1000;
    return amount;
  }
}
