import crypto from 'crypto';
import { ChatRouterService, RouterResult } from '../chat/chat-router.service.js';
import { IChatActiveState } from '../chat/chat-session.model.js';
import { ChatCardType, ICardRehydrateSpec, MessageSource } from '../chat/chat-message.model.js';
import { AiUsageService } from './ai-usage.service.js';
import { AiCacheService } from './ai-cache.service.js';
import { LLMFactory } from './llm-factory.js';
import { detectUserLanguage } from './language-detector.js';
import { DegradedSearchService } from './degraded-search.service.js';
import { getAiChatCopy } from '../../common/i18n/server-messages.js';
import { SupportedLanguageCode } from '@cartpilot/shared/languages';
import { ParsedAiIntent } from './ai-cache.model.js';
import {
  RecipePlannerService,
  EXCLUDE_DERIVATIVES,
  ResolvedRecipePlan,
} from '../recipe/recipe-planner.service.js';
import { IPlanConstraint, IPlanItem } from '../recipe/plan.model.js';
import { resolveIngredientScalingMode } from '../recipe/recipe-plan.model.js';
import { CatalogMatcherService } from '../recipe/catalog-matcher.service.js';
import { CartService } from '../cart/cart.service.js';
import { OrderModel } from '../orders/order.model.js';
import { UserModel } from '../users/user.model.js';

export type AiProgressStage = 'understanding' | 'checking_stock' | 'ready';

export interface OrchestrationResult {
  content: string;
  source: MessageSource;
  modelUsed?: string;
  resolvedLanguage?: SupportedLanguageCode;
  toolCalls: Array<{ toolName: string; arguments: Record<string, any>; result?: any }>;
  cardType?: ChatCardType;
  cardData?: Record<string, any>;
  rehydrateSpec?: ICardRehydrateSpec;
  resourceType?: 'order' | 'payment' | 'approval' | 'rules' | 'cart';
  resourceId?: string;
  sessionStateUpdate?: IChatActiveState;
  messageHash: string;
}

export class AiOrchestratorService {
  private static hashMessage(text: string): string {
    return crypto.createHash('sha256').update(text.trim().toLowerCase()).digest('hex').slice(0, 24);
  }

  public static async processUserMessage(params: {
    userId?: string;
    guestToken?: string;
    sessionId?: string;
    storeId?: string;
    lang?: string;
    text: string;
    sessionState?: IChatActiveState;
    lastMessageHash?: string;
    lastMessageAt?: Date;
    onProgress?: (stage: AiProgressStage, label: string) => void;
  }): Promise<OrchestrationResult> {
    const {
      userId,
      guestToken,
      sessionId,
      storeId,
      lang,
      text,
      sessionState = {},
      lastMessageHash,
      lastMessageAt,
      onProgress,
    } = params;
    const isGuest = !userId || Boolean(guestToken);
    const actorKey = userId || `guest:${guestToken || 'anon'}`;
    const trimmed = text.trim();
    const messageHash = this.hashMessage(trimmed);
    const langInfo = detectUserLanguage(trimmed, lang);
    const resolvedLang = langInfo.language;
    const copy = getAiChatCopy(resolvedLang);

    const emit = (stage: AiProgressStage, label: string) => {
      try {
        onProgress?.(stage, label);
      } catch {
        // Ignore progress listener errors
      }
    };

    // ── Layer 1: Guard (0 tokens) ────────────────────────────────────────────
    if (trimmed.length === 0) {
      await AiUsageService.recordEvent('guard_blocked');
      return {
        content: copy.emptyInput,
        source: 'guard',
        resolvedLanguage: resolvedLang,
        toolCalls: [],
        messageHash,
      };
    }

    if (trimmed.length > 300) {
      await AiUsageService.recordEvent('guard_blocked');
      return {
        content: copy.tooLong,
        source: 'guard',
        resolvedLanguage: resolvedLang,
        toolCalls: [],
        messageHash,
      };
    }

    if (
      lastMessageHash &&
      lastMessageHash === messageHash &&
      lastMessageAt &&
      Date.now() - new Date(lastMessageAt).getTime() < 4000
    ) {
      await AiUsageService.recordEvent('guard_blocked');
      return {
        content: copy.duplicateBurst,
        source: 'guard',
        resolvedLanguage: resolvedLang,
        toolCalls: [],
        messageHash,
      };
    }

    const userBudget = await AiUsageService.checkUserDailyBudget(actorKey);
    if (!userBudget.allowed) {
      await AiUsageService.recordEvent('guard_blocked');
      return {
        content: `Daily smart assistant limit (${userBudget.limit}) reached. You can still browse all products, search catalog, and manage your cart normally!`,
        source: 'guard',
        resolvedLanguage: resolvedLang,
        toolCalls: [],
        messageHash,
      };
    }

    emit('understanding', 'Understanding');

    // ── Layer 2 & Layer 3: Rule Router + Learned Dish Memory (0 tokens) ────────
    // When live LLM is available, static 147 seeds do NOT intercept before Gemini;
    // already LLM-learned dishes saved in MongoDB still resolve instantly at 0 tokens!
    const llmProvider = LLMFactory.getProvider();
    const llmOnline = llmProvider.isConfigured();
    const routed: RouterResult = await ChatRouterService.route(actorKey, trimmed, sessionState, {
      llmOnline,
      ...(guestToken ? { guestToken } : {}),
      ...(storeId ? { storeId } : {}),
      lang: resolvedLang,
    });
    if (routed.handled) {
      emit('checking_stock', 'Checking stock');
      let cardData = routed.cardData;
      let sessionStateUpdate = routed.sessionStateUpdate;

      if (routed.cardType === 'items' && routed.cardData) {
        const rawLines: Array<Record<string, any>> = Array.isArray(routed.cardData.lines)
          ? routed.cardData.lines
          : [];
        const planMeta = await RecipePlannerService.savePlanVersion({
          planId:
            routed.sessionStateUpdate?.lastDishKey &&
            routed.sessionStateUpdate.lastDishKey === sessionState.lastDishKey
              ? sessionState.activePlanId
              : undefined,
          sessionId,
          ...(isGuest ? { guestToken } : { userId }),
          stage: 'PLANNING',
          intent: routed.rehydrateSpec?.kind === 'dish' ? 'plan' : 'list',
          dishes: routed.cardData.dishName ? [String(routed.cardData.dishName)] : [],
          servings: Number(routed.cardData.servings || sessionState.servings || 2),
          constraints: RecipePlannerService.parseConstraintsFromText(trimmed),
          items: rawLines.map((l) => ({
            ingredientId: l.ingredientId,
            key: String(l.ingredientKey || l.ingredientName || 'item').toLowerCase(),
            name: String(l.ingredientName || 'Item'),
            dish: l.dish,
            scaledQty: Number(l.requiredAmount || 1),
            unit: String(l.requiredUnit || 'g').toLowerCase(),
            scaling: l.scaling || 'linear',
            role: l.role || 'core',
            section: l.isPantry ? 'check_kitchen' : 'to_buy',
            checked: Boolean(l.defaultSelected),
            outlierFlag: l.outlierFlag,
            outlierNote: l.outlierNote,
            productId: l.product?.id,
            packCount: l.packCount,
            unitPricePaise: l.product?.unitPricePaise,
          })),
          outlierWarnings: routed.cardData.outlierWarnings,
          allergenNotice: routed.cardData.allergenNotice,
        }).catch(() => undefined);

        if (planMeta) {
          cardData = {
            ...routed.cardData,
            planId: planMeta.planId,
            planVersion: planMeta.version,
          };
          sessionStateUpdate = {
            ...(routed.sessionStateUpdate || sessionState),
            activePlanId: planMeta.planId,
            activePlanVersion: planMeta.version,
          };
        }
      }

      emit('ready', 'Ready');
      return {
        content: routed.content,
        source: routed.source,
        modelUsed: routed.modelUsed,
        resolvedLanguage: routed.resolvedLanguage || resolvedLang,
        toolCalls: routed.toolCalls || [],
        cardType: routed.cardType,
        cardData,
        rehydrateSpec: routed.rehydrateSpec,
        resourceType: routed.resourceType,
        resourceId: routed.resourceId,
        sessionStateUpdate,
        messageHash,
      };
    }

    // ── Layer 4: Normalized Versioned ai_cache (lang + store + state key) ──
    const cacheContext = {
      lastDishKey: sessionState.lastDishKey,
      servings: sessionState.servings,
      lang: resolvedLang,
      storeId,
    };
    const cacheLookup = await AiCacheService.getCachedIntent(trimmed, cacheContext);

    if (cacheLookup.hit) {
      await AiUsageService.recordEvent('cache_hit');
      emit('checking_stock', 'Checking stock');
      const executed = await this.executeParsedIntent({
        userId,
        guestToken,
        sessionId,
        storeId,
        lang: resolvedLang,
        rawText: trimmed,
        intent: cacheLookup.parsedIntent,
        source: 'cache',
        modelUsed: cacheLookup.modelUsed,
        sessionState,
        messageHash,
        fromCache: true,
      });
      emit('ready', 'Ready');
      return executed;
    }

    // ── Layer 5: Single Grounded LLM Call via LLMFactory (Interactions + Zod) ──
    const geminiResult = await llmProvider.parseIntent(
      trimmed,
      {
        lastDish: sessionState.lastDish || null,
        servings: sessionState.servings || null,
        lastItemIdsCount: sessionState.lastItemIds?.length || 0,
      },
      actorKey,
      resolvedLang
    );

    if (geminiResult.ok) {
      await AiCacheService.setCachedIntent(
        trimmed,
        geminiResult.intent,
        geminiResult.modelUsed,
        cacheContext
      );

      emit('checking_stock', 'Checking stock');
      const executed = await this.executeParsedIntent({
        userId,
        guestToken,
        sessionId,
        storeId,
        lang: resolvedLang,
        rawText: trimmed,
        intent: geminiResult.intent,
        source: 'gemini',
        modelUsed: geminiResult.modelUsed,
        sessionState,
        messageHash,
        fromCache: false,
      });
      emit('ready', 'Ready');
      return executed;
    }

    // ── Backup Seed Library (only if live LLM was down/rate-limited) ───────
    if (llmOnline) {
      const seedBackup = await ChatRouterService.route(actorKey, trimmed, sessionState, {
        llmOnline: false,
        ...(guestToken ? { guestToken } : {}),
        ...(storeId ? { storeId } : {}),
        lang: resolvedLang,
      });
      if (seedBackup.handled) {
        emit('checking_stock', 'Checking stock');
        let cardData = seedBackup.cardData;
        let sessionStateUpdate = seedBackup.sessionStateUpdate;
        if (seedBackup.cardType === 'items' && seedBackup.cardData) {
          const rawLines: Array<Record<string, any>> = Array.isArray(seedBackup.cardData.lines)
            ? seedBackup.cardData.lines
            : [];
          const planMeta = await RecipePlannerService.savePlanVersion({
            sessionId,
            ...(isGuest ? { guestToken } : { userId }),
            stage: 'PLANNING',
            intent: 'plan',
            dishes: seedBackup.cardData.dishName ? [String(seedBackup.cardData.dishName)] : [],
            servings: Number(seedBackup.cardData.servings || sessionState.servings || 2),
            constraints: RecipePlannerService.parseConstraintsFromText(trimmed),
            items: rawLines.map((l) => ({
              ingredientId: l.ingredientId,
              key: String(l.ingredientKey || l.ingredientName || 'item').toLowerCase(),
              name: String(l.ingredientName || 'Item'),
              dish: l.dish,
              scaledQty: Number(l.requiredAmount || 1),
              unit: String(l.requiredUnit || 'g').toLowerCase(),
              scaling: l.scaling || 'linear',
              role: l.role || 'core',
              section: l.section || (l.isPantry ? 'check_kitchen' : 'to_buy'),
              checked: Boolean(l.defaultSelected),
              outlierFlag: l.outlierFlag,
              outlierNote: l.outlierNote,
              productId: l.product?.id,
              packCount: l.packCount,
              unitPricePaise: l.product?.unitPricePaise,
            })),
            outlierWarnings: seedBackup.cardData.outlierWarnings,
            allergenNotice: seedBackup.cardData.allergenNotice,
          }).catch(() => undefined);
          if (planMeta) {
            cardData = {
              ...seedBackup.cardData,
              planId: planMeta.planId,
              planVersion: planMeta.version,
            };
            sessionStateUpdate = {
              ...(seedBackup.sessionStateUpdate || sessionState),
              activePlanId: planMeta.planId,
              activePlanVersion: planMeta.version,
            };
          }
        }
        emit('ready', 'Ready');
        return {
          content: seedBackup.content,
          source: seedBackup.source,
          modelUsed: seedBackup.modelUsed || 'seed_backup',
          resolvedLanguage: seedBackup.resolvedLanguage || resolvedLang,
          toolCalls: seedBackup.toolCalls || [],
          cardType: seedBackup.cardType,
          cardData,
          rehydrateSpec: seedBackup.rehydrateSpec,
          resourceType: seedBackup.resourceType,
          resourceId: seedBackup.resourceId,
          sessionStateUpdate,
          messageHash,
        };
      }
    }

    // ── Layer 6: Degraded Mode (Real localized catalog keyword search + clear notice) ───
    emit('checking_stock', 'Checking stock');
    const degraded = await DegradedSearchService.search(trimmed, resolvedLang, storeId);
    emit('ready', 'Ready');
    return {
      content: degraded.content,
      source: 'degraded',
      resolvedLanguage: resolvedLang,
      toolCalls: [],
      cardType: degraded.cardType,
      cardData: degraded.cardData,
      messageHash,
    };
  }

  private static buildGuardConstraints(
    intent: ParsedAiIntent,
    rawText: string,
    sessionState: IChatActiveState
  ): {
    excludedKeys: string[];
    diet?: 'any' | 'veg' | 'vegan' | 'jain' | 'non_veg';
    budgetPaise?: number;
    allergenNotice?: string;
  } {
    const textConstraints = RecipePlannerService.parseConstraintsFromText(rawText);
    const excludeSet = new Set<string>(sessionState.excludedIngredientKeys || []);
    for (const k of textConstraints.exclude) excludeSet.add(k);
    for (const ex of intent.constraints?.exclude || []) {
      const clean = ex.toLowerCase().trim().replace(/\s+/g, '_');
      if (clean) {
        excludeSet.add(clean);
        for (const deriv of EXCLUDE_DERIVATIVES[clean] || []) excludeSet.add(deriv);
      }
    }
    const diet = intent.constraints?.diet || textConstraints.diet || undefined;
    if (diet === 'jain') {
      excludeSet.add('onion');
      excludeSet.add('pyaz');
      excludeSet.add('garlic');
      excludeSet.add('lahsun');
    }
    const budgetPaise =
      (intent.constraints?.budgetRupees && intent.constraints.budgetRupees > 0
        ? Math.round(intent.constraints.budgetRupees * 100)
        : undefined) || textConstraints.budgetPaise;
    const hasExclOrAllergen =
      excludeSet.size > 0 || /\ballerg|intoleran|celiac|lactose/i.test(rawText);

    return {
      excludedKeys: Array.from(excludeSet),
      ...(diet ? { diet } : {}),
      ...(budgetPaise ? { budgetPaise } : {}),
      ...(hasExclOrAllergen
        ? { allergenNotice: 'Always check product labels for allergens.' }
        : {}),
    };
  }

  private static async executeParsedIntent(params: {
    userId?: string;
    guestToken?: string;
    sessionId?: string;
    storeId?: string;
    lang?: SupportedLanguageCode;
    rawText?: string;
    intent: ParsedAiIntent;
    source: MessageSource;
    modelUsed: string;
    sessionState: IChatActiveState;
    messageHash: string;
    fromCache: boolean;
  }): Promise<OrchestrationResult> {
    const {
      userId,
      guestToken,
      sessionId,
      storeId,
      lang = 'en',
      rawText = '',
      intent,
      source,
      modelUsed,
      sessionState,
      messageHash,
    } = params;
    const isGuest = !userId || Boolean(guestToken);
    const guard = this.buildGuardConstraints(intent, rawText, sessionState);
    const copy = getAiChatCopy(lang);

    if (intent.intent === 'out_of_scope') {
      return {
        content: copy.outOfScope,
        source,
        modelUsed,
        resolvedLanguage: lang,
        toolCalls: [],
        messageHash,
      };
    }

    if (intent.intent === 'unclear' || intent.intent === 'clarify') {
      const clarType = intent.clarification || 'dish';
      return {
        content:
          intent.question ||
          (clarType === 'servings' && sessionState.lastDish
            ? copy.clarifyServings(sessionState.lastDish)
            : copy.clarifyServings()),
        source,
        modelUsed,
        resolvedLanguage: lang,
        toolCalls: [],
        cardType: 'clarification',
        cardData: {
          clarification: clarType,
          options:
            clarType === 'servings'
              ? [
                  { label: '2 servings', query: 'for 2 people' },
                  { label: '4 servings', query: 'for 4 people' },
                  { label: '6 servings', query: 'for 6 people' },
                ]
              : [
                  { label: 'Paneer Bhurji', query: 'Paneer Bhurji for 4' },
                  { label: 'Dal Makhani', query: 'Dal Makhani for 4' },
                  { label: 'Show cart', query: 'show cart' },
                ],
        },
        sessionStateUpdate: {
          ...sessionState,
          clarificationPending: clarType,
        },
        messageHash,
      };
    }

    if (intent.intent === 'cart_action') {
      if (intent.items.length > 0) {
        const match = await CatalogMatcherService.matchProductList(intent.items, {
          ...(storeId ? { storeId } : {}),
          lang,
        });
        const firstAvail = match.lines.find((l) => l.product && l.status !== 'OUT_OF_STOCK');
        if (match.lines.length === 1 && firstAvail?.product) {
          const cart = isGuest
            ? await CartService.addGuestItem(
                guestToken!,
                firstAvail.product.id,
                firstAvail.packCount
              )
            : await CartService.addItem(userId!, firstAvail.product.id, firstAvail.packCount);
          return {
            content: copy.addedToCart(
              firstAvail.product.name,
              firstAvail.packCount,
              cart.pricing.formatted.total
            ),
            source,
            modelUsed,
            resolvedLanguage: lang,
            toolCalls: [
              {
                toolName: 'addCartItem',
                arguments: { productId: firstAvail.product.id, quantity: firstAvail.packCount },
              },
            ],
            cardType: 'cart',
            cardData: {
              ...(cart as any),
              undoItems: [{ productId: firstAvail.product.id, quantity: firstAvail.packCount }],
            },
            resourceType: 'cart',
            resourceId: cart.id,
            messageHash,
          };
        }
        return {
          content: copy.matchedList(match.availableCount, match.totalIngredientsCount),
          source,
          modelUsed,
          resolvedLanguage: lang,
          toolCalls: [],
          cardType: 'items',
          cardData: ChatRouterService.formatMatchCardData(match, { status: 'PRODUCT_LIST_MATCH' }),
          rehydrateSpec: {
            kind: 'products',
            dishName: 'Grocery items',
            productIds: match.lines.map((l) => l.product?.id).filter(Boolean) as string[],
          },
          messageHash,
        };
      }

      const cart = isGuest
        ? await CartService.getOrCreateGuestCart(guestToken!)
        : await CartService.getOrCreateActiveCart(userId!);
      return {
        content:
          cart.items.length > 0
            ? copy.cartSummary(cart.itemCount, cart.pricing.formatted.total)
            : copy.cartEmpty,
        source,
        modelUsed,
        resolvedLanguage: lang,
        toolCalls: [],
        cardType: cart.items.length > 0 ? 'cart' : undefined,
        cardData: cart.items.length > 0 ? (cart as any) : undefined,
        resourceType: cart.items.length > 0 ? 'cart' : undefined,
        resourceId: cart.items.length > 0 ? cart.id : undefined,
        messageHash,
      };
    }

    if (intent.intent === 'order_help' || intent.intent === 'support') {
      if (isGuest) {
        return {
          content: copy.signInOrders,
          source,
          modelUsed,
          resolvedLanguage: lang,
          toolCalls: [],
          messageHash,
        };
      }
      const latestOrder = await OrderModel.findOne({ userId }).sort({ createdAt: -1 }).lean();
      if (!latestOrder) {
        return {
          content: copy.noPastOrders,
          source,
          modelUsed,
          resolvedLanguage: lang,
          toolCalls: [],
          messageHash,
        };
      }
      return {
        content: copy.orderStatus(latestOrder.orderNumber, latestOrder.status.replace(/_/g, ' ')),
        source,
        modelUsed,
        resolvedLanguage: lang,
        toolCalls: [],
        cardType: 'order',
        resourceType: 'order',
        resourceId: latestOrder._id.toString(),
        cardData: {
          orderId: latestOrder._id,
          orderNumber: latestOrder.orderNumber,
          status: latestOrder.status,
          totalPaise: latestOrder.pricingSnapshot.totalPaise,
          itemsCount: latestOrder.items.length,
          placedAt: latestOrder.placedAt,
          items: latestOrder.items,
        },
        messageHash,
      };
    }

    if ((intent.intent === 'product_list' || intent.intent === 'list') && intent.items.length > 0) {
      const match = await CatalogMatcherService.matchProductList(intent.items, {
        diet: guard.diet,
        excludedKeys: guard.excludedKeys,
        ...(storeId ? { storeId } : {}),
        lang,
      });
      const planMeta = await RecipePlannerService.savePlanVersion({
        planId: sessionState.activePlanId,
        sessionId,
        ...(isGuest ? { guestToken } : { userId }),
        stage: 'PLANNING',
        intent: intent.intent,
        dishes: [],
        servings: 1,
        constraints: {
          ...(guard.diet ? { diet: guard.diet } : {}),
          exclude: guard.excludedKeys,
          ...(guard.budgetPaise ? { budgetPaise: guard.budgetPaise } : {}),
        },
        items: match.lines.map((l) => ({
          ingredientId: l.ingredientId,
          key: l.ingredientKey,
          name: l.ingredientName,
          scaledQty: l.requiredAmount,
          unit: l.requiredUnit,
          scaling: l.scaling || 'fixed',
          role: l.role,
          section: l.isPantry ? 'check_kitchen' : 'to_buy',
          checked: l.defaultSelected,
          productId: l.product?.id,
          packCount: l.packCount,
          unitPricePaise: l.product?.unitPricePaise,
        })),
        allergenNotice: guard.allergenNotice,
      }).catch(() => undefined);

      return {
        content: copy.matchedList(match.availableCount, match.totalIngredientsCount),
        source,
        modelUsed,
        resolvedLanguage: lang,
        toolCalls: [],
        cardType: 'items',
        cardData: ChatRouterService.formatMatchCardData(match, {
          status: 'PRODUCT_LIST_MATCH',
          excludedKeys: guard.excludedKeys,
          allergenNotice: guard.allergenNotice,
          planId: planMeta?.planId,
          planVersion: planMeta?.version,
        }),
        rehydrateSpec: {
          kind: 'products',
          dishName: 'Grocery items',
          productIds: match.lines.map((l) => l.product?.id).filter(Boolean) as string[],
        },
        sessionStateUpdate: {
          ...sessionState,
          ...(planMeta
            ? { activePlanId: planMeta.planId, activePlanVersion: planMeta.version }
            : {}),
          excludedIngredientKeys: guard.excludedKeys,
          clarificationPending: null,
        },
        messageHash,
      };
    }

    // intent.intent === 'plan' | 'dish' | 'modify'
    const dishesList =
      intent.dishes && intent.dishes.length > 0
        ? intent.dishes
        : [intent.dish || sessionState.lastDish || 'Requested dish'];
    const dishTitle = dishesList.join(' + ');
    let servings = Math.max(1, Math.min(50, intent.servings || sessionState.servings || 2));

    const excludedSet = new Set(guard.excludedKeys);
    for (const edit of intent.edits || []) {
      if (edit.action === 'set_servings' && edit.servings) {
        servings = Math.max(1, Math.min(50, edit.servings));
      } else if ((edit.action === 'remove' || edit.action === 'exclude') && edit.target) {
        const cleanTarget = edit.target.toLowerCase().trim().replace(/\s+/g, '_');
        if (cleanTarget) {
          excludedSet.add(cleanTarget);
          for (const d of EXCLUDE_DERIVATIVES[cleanTarget] || []) excludedSet.add(d);
        }
      }
    }
    const finalExcludedKeys = Array.from(excludedSet);
    const dishKey = RecipePlannerService.normalizeDishQuery(dishTitle);

    let plan: ResolvedRecipePlan | null = null;
    const useLlmItems = source === 'gemini' && intent.items.length > 0;
    if (dishesList.length >= 2) {
      plan = await RecipePlannerService.combineDishesFromLibrary(dishesList, {
        llmFirstOnly: useLlmItems,
      });
    } else {
      plan = await RecipePlannerService.findInLibrary(dishKey, {
        llmFirstOnly: useLlmItems,
      });
    }

    if (!plan && intent.items.length > 0) {
      plan = await RecipePlannerService.saveValidatedDishPlan({
        dishKey,
        dishName: dishTitle,
        servingsBase: intent.servings || 4,
        items: intent.items,
        modelUsed,
      });
    }

    if (!plan) {
      const degraded = await DegradedSearchService.search(dishTitle, lang, storeId);
      return {
        content: degraded.content,
        source: 'degraded',
        resolvedLanguage: lang,
        toolCalls: [],
        cardType: degraded.cardType,
        cardData: degraded.cardData,
        messageHash,
      };
    }

    const [bandMultipliers, userDoc] = await Promise.all([
      RecipePlannerService.ensureBandCheckForRecipe(
        plan.dishKey,
        servings,
        plan.ingredients,
        plan.bandChecks
      ),
      isGuest
        ? Promise.resolve(null)
        : UserModel.findById(userId)
            .select('pantryStaples dietaryPreferences')
            .lean()
            .catch(() => null),
    ]);
    const legacyCategoryTokens = new Set([
      'vegetarian',
      'vegan',
      'jain',
      'non_vegetarian',
      'organic_only',
      'gluten_free',
    ]);
    const profileExclusions = new Set(finalExcludedKeys);
    for (const pref of userDoc?.dietaryPreferences || []) {
      const clean = String(pref).toLowerCase().trim().replace(/\s+/g, '_');
      if (clean && !legacyCategoryTokens.has(clean)) {
        profileExclusions.add(clean);
        for (const deriv of EXCLUDE_DERIVATIVES[clean] || []) profileExclusions.add(deriv);
      }
    }
    const mergedExcludedKeys = Array.from(profileExclusions);
    const match = await CatalogMatcherService.matchRecipeToCatalog(
      plan.dishKey,
      plan.dishName,
      plan.ingredients,
      servings,
      {
        servingsBase: plan.servingsBase,
        excludedKeys: mergedExcludedKeys,
        bandMultipliers,
        userPantryKeys: userDoc?.pantryStaples || [],
        ...(isGuest ? {} : { userId }),
        ...(storeId ? { storeId } : {}),
        lang,
      }
    );

    const estTotalPaise = match.defaultSelectedTotalPaise || match.totalAvailablePaise;
    const budgetComparison = guard.budgetPaise
      ? {
          statedBudgetPaise: guard.budgetPaise,
          formattedStatedBudget: `₹${(guard.budgetPaise / 100).toFixed(0)}`,
          isUnderBudget: estTotalPaise <= guard.budgetPaise,
          diffPaise: guard.budgetPaise - estTotalPaise,
        }
      : undefined;

    const constraintsPayload: IPlanConstraint = {
      ...(guard.diet ? { diet: guard.diet } : {}),
      exclude: mergedExcludedKeys,
      ...(guard.budgetPaise ? { budgetPaise: guard.budgetPaise } : {}),
    };
    const planItems: IPlanItem[] = match.lines.map((l) => ({
      ingredientId: l.ingredientId,
      key: l.ingredientKey,
      name: l.ingredientName,
      dish: l.dish,
      scaledQty: l.requiredAmount,
      unit: l.requiredUnit,
      scaling:
        l.scaling ||
        resolveIngredientScalingMode({
          scaling: l.scaling,
          unit: l.requiredUnit as any,
          role: l.role,
        }),
      role: l.role,
      section: l.section || (l.isPantry ? 'check_kitchen' : 'to_buy'),
      checked: l.defaultSelected,
      outlierFlag: l.outlierFlag,
      outlierNote: l.outlierNote,
      productId: l.product?.id,
      packCount: l.packCount,
      unitPricePaise: l.product?.unitPricePaise,
    }));

    const planMeta = await RecipePlannerService.savePlanVersion({
      planId: intent.intent === 'modify' ? sessionState.activePlanId : undefined,
      sessionId,
      ...(isGuest ? { guestToken } : { userId }),
      stage: 'PLANNING',
      intent: intent.intent,
      dishes: dishesList,
      servings,
      constraints: constraintsPayload,
      items: planItems,
      assumptions: intent.assumptions || [],
      outlierWarnings: match.outlierWarnings || [],
      allergenNotice: guard.allergenNotice,
    }).catch(() => undefined);

    const budgetNote = budgetComparison
      ? budgetComparison.isUnderBudget
        ? ` Estimated total fits within your ${budgetComparison.formattedStatedBudget} budget.`
        : ` Estimated total exceeds your ${budgetComparison.formattedStatedBudget} budget—untick optional/pantry items if needed.`
      : '';

    return {
      content: copy.matchedDish(
        plan.dishName,
        servings,
        guard.allergenNotice ? copy.allergenNotice : undefined,
        budgetNote
      ),
      source,
      modelUsed,
      resolvedLanguage: lang,
      toolCalls: [
        {
          toolName: 'resolveRecipe',
          arguments: { dishName: plan.dishName, servings },
          result: {
            dishName: plan.dishName,
            servings,
            totalIngredients: match.totalIngredientsCount,
            availableCount: match.availableCount,
          },
        },
      ],
      cardType: 'items',
      cardData: ChatRouterService.formatMatchCardData(match, {
        excludedKeys: mergedExcludedKeys,
        allergenNotice: guard.allergenNotice,
        budgetComparison,
        planId: planMeta?.planId,
        planVersion: planMeta?.version,
      }),
      rehydrateSpec: {
        kind: 'dish',
        dishKey: plan.dishKey,
        dishName: plan.dishName,
        servings,
        excludedKeys: mergedExcludedKeys,
      },
      sessionStateUpdate: {
        lastDish: plan.dishName,
        lastDishKey: plan.dishKey,
        servings,
        ...(planMeta ? { activePlanId: planMeta.planId, activePlanVersion: planMeta.version } : {}),
        lastItemIds: match.lines.map((l) => l.product?.id).filter(Boolean) as string[],
        excludedIngredientKeys: finalExcludedKeys,
        clarificationPending: null,
      },
      messageHash,
    };
  }
}
