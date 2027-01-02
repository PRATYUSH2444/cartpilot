import {
  RecipePlanModel,
  IRecipeIngredient,
  IRecipeBandCheck,
  RecipeStatus,
  ScalingMode,
  ServingBand,
} from './recipe-plan.model.js';
import { PlanModel, IPlanConstraint, IPlanItem, PlanStage } from './plan.model.js';
import { SEED_RECIPES, DISH_ALIAS_MAP } from './recipe-seed.data.js';
import { CanonicalIngredientModel } from './canonical-ingredient.model.js';
import { ChatSessionModel } from '../chat/chat-session.model.js';
import { logger } from '../../common/logging/logger.js';

export interface ResolvedRecipePlan {
  dishKey: string;
  dishName: string;
  cuisine: string;
  diet?: string;
  servingsBase: number;
  ingredients: IRecipeIngredient[];
  source: 'library';
  sourceModel: string;
  status: RecipeStatus;
  needsReview: boolean;
  bandChecks?: Partial<Record<ServingBand, IRecipeBandCheck>>;
}

export const EXCLUDE_DERIVATIVES: Record<string, string[]> = {
  dairy: ['paneer', 'curd', 'dahi', 'ghee', 'butter', 'makkhan', 'cream', 'milk', 'cheese'],
  milk: ['milk', 'paneer', 'curd', 'dahi', 'ghee', 'butter', 'cream', 'cheese'],
  onion: ['onion', 'pyaz', 'shallot'],
  garlic: ['garlic', 'lahsun'],
  nuts: ['cashew', 'kaju', 'almond', 'badam', 'peanut', 'walnut', 'pistachio'],
  peanut: ['peanut', 'moongphali'],
  gluten: ['atta', 'wheat', 'maida', 'bread', 'pasta', 'noodles', 'sooji', 'semolina'],
  sugar: ['sugar', 'cheeni', 'jaggery', 'gud'],
};

const UNICODE_DISH_ALIASES: Record<string, string> = {
  'पनीर भुर्जी': 'paneer_bhurji',
  'પનીર ભુરજી': 'paneer_bhurji',
  'दाल मखनी': 'dal_makhani',
  'દાળ મખની': 'dal_makhani',
  'આલૂ મટર': 'aloo_matar',
  'आलू मटर': 'aloo_matar',
  'कांदा पोहा': 'kanda_poha',
  'કાંદા પોહા': 'kanda_poha',
  पोहा: 'kanda_poha',
  પોહા: 'kanda_poha',
  'पालक पनीर': 'palak_paneer',
  'પાલક પનીર': 'palak_paneer',
  'मटर पनीर': 'matar_paneer',
  'વટાણા પનીર': 'matar_paneer',
  छोले: 'chole',
  છોલે: 'chole',
  'राजमा चावल': 'rajma_chawal',
  'રાજમા ભાત': 'rajma_chawal',
};

function normalizePhraseText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export class RecipePlannerService {
  /**
   * Whole-phrase dish normalization (NO substring `.includes(alias)` collisions).
   * Strips only harmless carrier verbs/greetings so modifiers ("without butter", "jain",
   * "and jeera rice", "under 500") are preserved intact for exact vs planner routing.
   */
  public static normalizeDishQuery(rawQuery: string): string {
    const clean = rawQuery
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
      .replace(
        /\b(?:would\s+like\s+to|want\s+to|let\s+s|how\s+to|banana\s+hai|banani\s+hai|kya\s+banaye|de\s+do|lets|let|us|i|we|me|my|need|want|to|cook|make|prepare|recipes?|ingredients|give|show|for|today|tonight|aaj|mujhe|hume|humko|banaye|chahiye|dedo|bhai|bhaiya|ji|please|pls|banao|karo)\b/gu,
        ' '
      )
      .replace(/(?:के\s*लिए|बनाना\s*है|बनाओ|चाहिए|मुझे|સામગ્રી|બનાવવું\s*છે|બનાવો|માટે)/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!clean) return '';

    if (DISH_ALIAS_MAP[clean]) {
      return DISH_ALIAS_MAP[clean]!;
    }
    if (UNICODE_DISH_ALIASES[clean]) {
      return UNICODE_DISH_ALIASES[clean]!;
    }

    return clean.replace(/\s+/g, '_');
  }

  /**
   * Deterministically extracts diet preference, ingredient exclusions, and budget
   * from natural shopper messages.
   */
  public static parseConstraintsFromText(rawText: string): {
    diet?: 'any' | 'veg' | 'vegan' | 'jain' | 'non_veg';
    exclude: string[];
    budgetPaise?: number;
  } {
    const lower = rawText.toLowerCase();
    let diet: 'any' | 'veg' | 'vegan' | 'jain' | 'non_veg' | undefined;
    if (/\bjain\b/.test(lower)) diet = 'jain';
    else if (/\bvegan\b/.test(lower)) diet = 'vegan';
    else if (/\bnon[\s-]?veg\b/.test(lower)) diet = 'non_veg';
    else if (/\b(?:pure\s+)?veg(?:etarian)?\b/.test(lower)) diet = 'veg';

    const excludes = new Set<string>();
    const exclRegex =
      /\b(?:without|no|bina|skip|avoid|exclude)\s+([a-z][a-z\s]{1,28}?)(?=\s*(?:,|and|\+|with|for|under|below|pls|please|$))/gi;
    let m: RegExpExecArray | null;
    while ((m = exclRegex.exec(lower)) !== null) {
      const phrase = m[1]?.trim();
      if (!phrase) continue;
      for (const token of phrase.split(/\s+(?:and|or)\s+/)) {
        const cleaned = token.trim().replace(/\s+/g, '_');
        if (cleaned.length >= 2 && cleaned !== 'butter_masala' && cleaned !== 'garlic_naan') {
          excludes.add(cleaned);
          const derivatives = EXCLUDE_DERIVATIVES[cleaned] || [];
          for (const d of derivatives) excludes.add(d);
        }
      }
    }

    const budgetMatch = lower.match(
      /(?:under|below|within|budget)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})/i
    );
    const budgetPaise =
      budgetMatch && budgetMatch[1] ? parseInt(budgetMatch[1], 10) * 100 : undefined;

    return {
      ...(diet ? { diet } : {}),
      exclude: Array.from(excludes),
      ...(budgetPaise ? { budgetPaise } : {}),
    };
  }

  /**
   * Resolves a dish by normalized whole phrase from `recipes` or backup `SEED_RECIPES`.
   * When `options.llmFirstOnly` is true (live LLM available), only LLM-learned / Admin recipes
   * are returned here so unseen dishes go to the LLM Mind first rather than static seeds.
   */
  public static async findInLibrary(
    dishQuery: string,
    options?: { llmFirstOnly?: boolean }
  ): Promise<ResolvedRecipePlan | null> {
    const dishKey = this.normalizeDishQuery(dishQuery);
    if (!dishKey) return null;

    const cleanAlias = normalizePhraseText(dishQuery);
    const strippedPhrase = dishKey.replace(/_/g, ' ');

    // 1. Check MongoDB `recipes` first (admin/LLM recipes take precedence over seeds)
    try {
      const aliasCandidates = Array.from(
        new Set([cleanAlias, strippedPhrase].filter((v) => v.length > 0))
      );
      const excludedSources = options?.llmFirstOnly
        ? ['deterministic_fallback', 'seed']
        : ['deterministic_fallback'];
      const dbRecipe = await RecipePlanModel.findOne({
        $or: [
          { dishKey },
          ...(aliasCandidates.length > 0 ? [{ aliases: { $in: aliasCandidates } }] : []),
        ],
        sourceModel: { $nin: excludedSources },
        status: { $ne: 'disabled' },
      });

      if (dbRecipe && dbRecipe.ingredients.length > 0) {
        dbRecipe.hits += 1;
        dbRecipe.useCount = (dbRecipe.useCount || 0) + 1;
        await dbRecipe.save().catch(() => {});
        return {
          dishKey: dbRecipe.dishKey,
          dishName: dbRecipe.dishName,
          cuisine: dbRecipe.cuisine,
          diet: dbRecipe.diet,
          servingsBase: dbRecipe.servingsBase || 4,
          ingredients: dbRecipe.ingredients,
          source: 'library',
          sourceModel: dbRecipe.sourceModel,
          status: dbRecipe.status || 'approved',
          needsReview: dbRecipe.needsReview,
          bandChecks: dbRecipe.bandChecks,
        };
      }
    } catch (err) {
      logger.warn({ err, dishKey }, 'Recipe DB library lookup failed');
    }

    if (options?.llmFirstOnly) {
      return null;
    }

    // 2. Backup: curated 100+ seed library (used when LLM is offline/down or on unlearned fallback)
    const seed = SEED_RECIPES.find(
      (r) =>
        r.dishKey === dishKey ||
        r.aliases.some((a) => {
          const normA = normalizePhraseText(a);
          return normA === cleanAlias || normA === strippedPhrase;
        })
    );
    if (seed) {
      return {
        dishKey: seed.dishKey,
        dishName: seed.dishName,
        cuisine: seed.cuisine,
        servingsBase: seed.servingsBase,
        ingredients: seed.ingredients,
        source: 'library',
        sourceModel: 'seed',
        status: 'approved',
        needsReview: seed.needsReview,
      };
    }

    return null;
  }

  /**
   * Combines multiple saved dishes deterministically when every part resolves whole-phrase.
   */
  public static async combineDishesFromLibrary(
    dishQueries: string[],
    options?: { llmFirstOnly?: boolean }
  ): Promise<ResolvedRecipePlan | null> {
    if (dishQueries.length < 2 || dishQueries.length > 4) return null;

    const foundPlans: ResolvedRecipePlan[] = [];
    for (const q of dishQueries) {
      const plan = await this.findInLibrary(q, options);
      if (!plan) return null;
      foundPlans.push(plan);
    }

    const mergedMap = new Map<string, IRecipeIngredient>();
    for (const p of foundPlans) {
      const baseScale = 4 / Math.max(1, p.servingsBase || 4);
      for (const ing of p.ingredients) {
        const key = ing.key.toLowerCase();
        const base4 = Number(
          (
            (typeof ing.qtyBase4 === 'number' ? ing.qtyBase4 : ing.qtyPerServing * 4) * baseScale ||
            4
          ).toFixed(2)
        );
        const existing = mergedMap.get(key);
        if (existing) {
          const combinedBase4 = Number(
            ((existing.qtyBase4 || existing.qtyPerServing * 4) + base4).toFixed(2)
          );
          existing.qtyBase4 = combinedBase4;
          existing.qtyPerServing = Number((combinedBase4 / 4).toFixed(2));
          existing.dish = existing.dish ? `${existing.dish}, ${p.dishName}` : p.dishName;
        } else {
          mergedMap.set(key, {
            key,
            name: ing.name,
            qtyBase4: base4,
            qtyPerServing: Number((base4 / 4).toFixed(2)),
            unit: ing.unit,
            role: ing.role,
            scaling: ing.scaling || (ing.scale === 'sub' ? 'gentle' : 'linear'),
            scale: ing.scale,
            dish: p.dishName,
            ...(ing.alt ? { alt: ing.alt } : {}),
          });
        }
      }
    }

    return {
      dishKey: foundPlans.map((p) => p.dishKey).join('__'),
      dishName: foundPlans.map((p) => p.dishName).join(' + '),
      cuisine: foundPlans[0]?.cuisine || 'Indian',
      servingsBase: 4,
      ingredients: Array.from(mergedMap.values()),
      source: 'library',
      sourceModel: 'library_combined',
      status: 'approved',
      needsReview: false,
    };
  }

  /**
   * Computes & persists a once-per-band scaling check (9-20 or 21-50 servings) on `recipes`
   * so large-party scaling adjustments are checked once and reused for all future requests.
   */
  public static async ensureBandCheckForRecipe(
    dishKey: string,
    servings: number,
    ingredients: IRecipeIngredient[],
    existingBandChecks?: Partial<Record<ServingBand, IRecipeBandCheck>>
  ): Promise<Record<string, number>> {
    const band: ServingBand | null = servings >= 21 ? '21-50' : servings >= 9 ? '9-20' : null;
    if (!band) return {};

    if (existingBandChecks?.[band]?.multipliers) {
      return existingBandChecks[band]!.multipliers;
    }

    const multipliers: Record<string, number> = {};
    if (band === '21-50') {
      for (const ing of ingredients) {
        const mode =
          ing.scaling ||
          (ing.scale === 'sub' || ing.unit === 'tsp' || ing.unit === 'tbsp' || ing.role === 'pantry'
            ? 'gentle'
            : 'linear');
        if (mode === 'gentle') {
          multipliers[ing.key.toLowerCase()] = 0.85;
        }
      }
    }

    const check: IRecipeBandCheck = {
      checkedAt: new Date(),
      source: 'rules',
      multipliers,
    };

    await RecipePlanModel.updateOne({ dishKey }, { $set: { [`bandChecks.${band}`]: check } }).catch(
      () => {}
    );

    return multipliers;
  }

  /**
   * Saves a Gemini-parsed & Zod-validated new dish into MongoDB `recipes` normalized to base 4 servings
   * (`status: 'auto'`, `needsReview: true`) so future shoppers get 0-token lookups.
   */
  public static async saveValidatedDishPlan(input: {
    dishKey: string;
    dishName: string;
    servingsBase: number;
    items: Array<{
      canonicalName: string;
      quantity: number | null;
      unit: string | null;
      optional?: boolean;
      scaling?: ScalingMode | null;
      role?: 'core' | 'optional' | 'pantry' | null;
      dish?: string | null;
    }>;
    modelUsed: string;
  }): Promise<ResolvedRecipePlan> {
    const canonicals = await CanonicalIngredientModel.find().lean();
    const aliasToCanonical = new Map<string, (typeof canonicals)[number]>();
    for (const c of canonicals) {
      aliasToCanonical.set(c.ingredientKey.toLowerCase(), c);
      aliasToCanonical.set(c.displayName.toLowerCase(), c);
      for (const a of c.aliases || []) {
        aliasToCanonical.set(a.toLowerCase().trim(), c);
      }
    }

    const inputServings = Math.max(1, Math.min(20, Math.round(input.servingsBase || 4)));

    const ingredients: IRecipeIngredient[] = input.items.slice(0, 16).map((item) => {
      const cleanName = item.canonicalName.trim();
      const lower = cleanName.toLowerCase();
      const matchedCanonical =
        aliasToCanonical.get(lower) || aliasToCanonical.get(lower.replace(/\s+/g, '_'));
      const key =
        matchedCanonical?.ingredientKey || lower.replace(/[^\w\s]/g, '').replace(/\s+/g, '_');

      const rawQty = item.quantity && item.quantity > 0 ? item.quantity : 100;
      const qtyBase4 = Math.max(0.25, Number(((rawQty / inputServings) * 4).toFixed(2)));
      const qtyPerServing = Math.max(0.1, Number((qtyBase4 / 4).toFixed(2)));

      const rawUnit = (item.unit || 'g').toLowerCase();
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
        : 'g';

      const role: IRecipeIngredient['role'] = item.role || (item.optional ? 'optional' : 'core');
      const scaling: ScalingMode =
        item.scaling ||
        (unit === 'tsp' || unit === 'tbsp' || role === 'pantry' ? 'gentle' : 'linear');

      return {
        key,
        name: cleanName,
        qtyPerServing,
        qtyBase4,
        unit,
        role,
        scaling,
        scale: scaling === 'linear' ? 'linear' : 'sub',
        ...(item.dish ? { dish: item.dish } : {}),
      };
    });

    const diet = 'ANY';

    const dishKey = this.normalizeDishQuery(input.dishKey || input.dishName) || 'custom_dish';
    const existing = await RecipePlanModel.findOne({ dishKey })
      .select('sourceModel status')
      .lean()
      .catch(() => null);

    if (
      !existing ||
      existing.sourceModel === 'seed' ||
      existing.sourceModel === 'deterministic_fallback'
    ) {
      await RecipePlanModel.findOneAndUpdate(
        { dishKey },
        {
          $set: {
            dishKey,
            dishName: input.dishName,
            aliases: [dishKey.replace(/_/g, ' '), input.dishName.toLowerCase()],
            cuisine: 'Custom',
            diet,
            servingsBase: 4,
            ingredients,
            sourceModel: input.modelUsed,
            status: 'auto',
            needsReview: true,
          },
          $inc: { hits: 1, useCount: 1 },
        },
        { upsert: true, returnDocument: 'after' }
      ).catch((err) => logger.warn({ err, dishKey }, 'Failed persisting AI recipe to library'));
    } else {
      await RecipePlanModel.updateOne({ dishKey }, { $inc: { hits: 1, useCount: 1 } }).catch(
        () => {}
      );
    }

    return {
      dishKey,
      dishName: input.dishName,
      cuisine: 'Custom',
      diet,
      servingsBase: 4,
      ingredients,
      source: 'library',
      sourceModel: input.modelUsed,
      status: 'auto',
      needsReview: true,
    };
  }

  /**
   * Creates or increments a versioned `PlanModel` document and updates the active ChatSession pointer.
   */
  public static async savePlanVersion(input: {
    planId?: string;
    sessionId?: string;
    userId?: string;
    guestToken?: string;
    stage?: PlanStage;
    intent: string;
    dishes: string[];
    servings: number;
    constraints?: IPlanConstraint;
    items: IPlanItem[];
    assumptions?: string[];
    outlierWarnings?: string[];
    allergenNotice?: string;
    promptVersion?: string;
  }): Promise<{ planId: string; version: number; stage: PlanStage }> {
    let planId = input.planId;
    let nextVersion = 1;

    if (planId) {
      const latest = await PlanModel.findOne({ planId }).sort({ version: -1 }).lean();
      if (latest) {
        nextVersion = latest.version + 1;
        await PlanModel.updateOne(
          { _id: latest._id },
          { $set: { supersededByVersion: nextVersion } }
        ).catch(() => {});
      }
    }

    const created = await PlanModel.create({
      ...(planId ? { planId } : {}),
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      ...(input.userId ? { userId: input.userId } : {}),
      ...(input.guestToken ? { guestToken: input.guestToken } : {}),
      version: nextVersion,
      stage: input.stage || 'PLANNING',
      intent: input.intent,
      dishes: input.dishes,
      servings: Math.max(1, Math.min(50, input.servings || 2)),
      constraints: input.constraints || {},
      items: input.items,
      assumptions: input.assumptions || [],
      outlierWarnings: input.outlierWarnings || [],
      ...(input.allergenNotice ? { allergenNotice: input.allergenNotice } : {}),
      promptVersion: input.promptVersion || 'v2.0-s5',
    });

    planId = created.planId;

    if (input.sessionId) {
      await ChatSessionModel.updateOne(
        { _id: input.sessionId },
        {
          $set: {
            activePlanId: planId,
            activePlanVersion: created.version,
            ...(input.constraints
              ? {
                  preferences: {
                    diet: input.constraints.diet,
                    exclude: input.constraints.exclude,
                    budgetPaise: input.constraints.budgetPaise,
                    servings: created.servings,
                  },
                }
              : {}),
          },
        }
      ).catch(() => {});
    }

    return {
      planId,
      version: created.version,
      stage: created.stage,
    };
  }

  /**
   * Logs shopper feedback ("too much" / "too little") on a recipe and disables after >=5 reports.
   */
  public static async reportRecipeIssue(
    dishKey: string,
    reason: 'too_much' | 'too_little' | 'wrong_ingredient' | 'other',
    userId?: string,
    note?: string
  ): Promise<{ reportCount: number; status: RecipeStatus } | null> {
    const updated = await RecipePlanModel.findOneAndUpdate(
      { dishKey },
      {
        $inc: { reportCount: 1 },
        $set: { needsReview: true },
        $push: {
          reports: {
            ...(userId ? { userId } : {}),
            reason,
            ...(note ? { note: note.slice(0, 200) } : {}),
            reportedAt: new Date(),
          },
        },
      },
      { returnDocument: 'after' }
    );
    if (!updated) return null;

    if (updated.reportCount >= 5 && updated.status !== 'disabled') {
      updated.status = 'disabled';
      await updated.save();
    }

    return { reportCount: updated.reportCount, status: updated.status };
  }

  /**
   * Backward-compatible wrapper used by /api/v1/recipe/resolve and legacy call sites.
   */
  public static async getOrPlanRecipe(
    dishQuery: string,
    requestedServings = 2
  ): Promise<{
    dishKey: string;
    dishName: string;
    servingsBase: number;
    ingredients: IRecipeIngredient[];
    fromCache: boolean;
  } | null> {
    const found = await this.findInLibrary(dishQuery);
    if (!found) return null;
    return {
      dishKey: found.dishKey,
      dishName: found.dishName,
      servingsBase: requestedServings || found.servingsBase,
      ingredients: found.ingredients,
      fromCache: true,
    };
  }
}
