import crypto from 'crypto';
import {
  ChatRouterService,
  OUT_OF_SCOPE_REPLY,
  RouterResult,
} from '../chat/chat-router.service.js';
import { IChatActiveState } from '../chat/chat-session.model.js';
import { ChatCardType, ICardRehydrateSpec, MessageSource } from '../chat/chat-message.model.js';
import { AiUsageService } from './ai-usage.service.js';
import { AiCacheService } from './ai-cache.service.js';
import { GeminiNluService } from './gemini-nlu.service.js';
import { DegradedSearchService } from './degraded-search.service.js';
import { ParsedAiIntent } from './ai-cache.model.js';
import { RecipePlannerService } from '../recipe/recipe-planner.service.js';
import { CatalogMatcherService } from '../recipe/catalog-matcher.service.js';
import { CartService } from '../cart/cart.service.js';
import { OrderModel } from '../orders/order.model.js';

export type AiProgressStage = 'understanding' | 'checking_stock' | 'ready';

export interface OrchestrationResult {
  content: string;
  source: MessageSource;
  modelUsed?: string;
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
    userId: string;
    text: string;
    sessionState?: IChatActiveState;
    lastMessageHash?: string;
    lastMessageAt?: Date;
    onProgress?: (stage: AiProgressStage, label: string) => void;
  }): Promise<OrchestrationResult> {
    const { userId, text, sessionState = {}, lastMessageHash, lastMessageAt, onProgress } = params;
    const trimmed = text.trim();
    const messageHash = this.hashMessage(trimmed);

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
        content: 'Tell me what dish you want to cook or what groceries you need.',
        source: 'guard',
        toolCalls: [],
        messageHash,
      };
    }

    if (trimmed.length > 300) {
      await AiUsageService.recordEvent('guard_blocked');
      return {
        content:
          'Please keep your request under 300 characters (for example: "Paneer Bhurji for 4").',
        source: 'guard',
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
        content: 'Still working on that — or check the reply just above!',
        source: 'guard',
        toolCalls: [],
        messageHash,
      };
    }

    const userBudget = await AiUsageService.checkUserDailyBudget(userId);
    if (!userBudget.allowed) {
      await AiUsageService.recordEvent('guard_blocked');
      return {
        content: `Daily smart assistant limit (${userBudget.limit}) reached. You can still browse all products, search catalog, and manage your cart normally!`,
        source: 'guard',
        toolCalls: [],
        messageHash,
      };
    }

    emit('understanding', 'Understanding');

    // ── Layer 2 & Layer 3: Rule Router + 100+ Dish Library (0 tokens) ────────
    const routed: RouterResult = await ChatRouterService.route(userId, trimmed, sessionState);
    if (routed.handled) {
      emit('checking_stock', 'Checking stock');
      emit('ready', 'Ready');
      return {
        content: routed.content,
        source: routed.source,
        modelUsed: routed.modelUsed,
        toolCalls: routed.toolCalls || [],
        cardType: routed.cardType,
        cardData: routed.cardData,
        rehydrateSpec: routed.rehydrateSpec,
        resourceType: routed.resourceType,
        resourceId: routed.resourceId,
        sessionStateUpdate: routed.sessionStateUpdate,
        messageHash,
      };
    }

    // ── Layer 4: Normalized Versioned ai_cache (0 tokens, never caches price/stock) ──
    const cacheLookup = await AiCacheService.getCachedIntent(trimmed, {
      lastDishKey: sessionState.lastDishKey,
      servings: sessionState.servings,
    });

    if (cacheLookup.hit) {
      await AiUsageService.recordEvent('cache_hit');
      emit('checking_stock', 'Checking stock');
      const executed = await this.executeParsedIntent({
        userId,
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

    // ── Layer 5: Single Grounded Gemini Call (Interactions API + Zod) ────────
    const geminiResult = await GeminiNluService.parseIntent(
      trimmed,
      {
        lastDish: sessionState.lastDish || null,
        servings: sessionState.servings || null,
        lastItemIdsCount: sessionState.lastItemIds?.length || 0,
      },
      userId
    );

    if (geminiResult.ok) {
      await AiCacheService.setCachedIntent(trimmed, geminiResult.intent, geminiResult.modelUsed, {
        lastDishKey: sessionState.lastDishKey,
        servings: sessionState.servings,
      });

      emit('checking_stock', 'Checking stock');
      const executed = await this.executeParsedIntent({
        userId,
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

    // ── Layer 6: Degraded Mode (Real catalog keyword search + clear notice) ───
    emit('checking_stock', 'Checking stock');
    const degraded = await DegradedSearchService.search(trimmed);
    emit('ready', 'Ready');
    return {
      content: degraded.content,
      source: 'degraded',
      toolCalls: [],
      cardType: degraded.cardType,
      cardData: degraded.cardData,
      messageHash,
    };
  }

  private static async executeParsedIntent(params: {
    userId: string;
    intent: ParsedAiIntent;
    source: MessageSource;
    modelUsed: string;
    sessionState: IChatActiveState;
    messageHash: string;
    fromCache: boolean;
  }): Promise<OrchestrationResult> {
    const { userId, intent, source, modelUsed, sessionState, messageHash } = params;

    if (intent.intent === 'out_of_scope') {
      return {
        content: OUT_OF_SCOPE_REPLY,
        source,
        modelUsed,
        toolCalls: [],
        messageHash,
      };
    }

    if (intent.intent === 'unclear') {
      const clarType = intent.clarification || 'dish';
      return {
        content:
          clarType === 'servings' && sessionState.lastDish
            ? `How many people are you cooking ${sessionState.lastDish} for?`
            : 'Which dish or grocery items are you looking for?',
        source,
        modelUsed,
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
        const match = await CatalogMatcherService.matchProductList(intent.items);
        const firstAvail = match.lines.find((l) => l.product && l.status !== 'OUT_OF_STOCK');
        if (match.lines.length === 1 && firstAvail?.product) {
          const cart = await CartService.addItem(
            userId,
            firstAvail.product.id,
            firstAvail.packCount
          );
          return {
            content: `Added **${firstAvail.product.name} × ${firstAvail.packCount}** to your cart (${cart.pricing.formatted.total}).`,
            source,
            modelUsed,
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
          content: `Matched ${match.availableCount} of ${match.totalIngredientsCount} item(s). Review and add to cart:`,
          source,
          modelUsed,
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

      const cart = await CartService.getOrCreateActiveCart(userId);
      return {
        content:
          cart.items.length > 0
            ? `Your cart has ${cart.itemCount} item(s) totaling ${cart.pricing.formatted.total}.`
            : 'Your cart is empty right now.',
        source,
        modelUsed,
        toolCalls: [],
        cardType: cart.items.length > 0 ? 'cart' : undefined,
        cardData: cart.items.length > 0 ? (cart as any) : undefined,
        resourceType: cart.items.length > 0 ? 'cart' : undefined,
        resourceId: cart.items.length > 0 ? cart.id : undefined,
        messageHash,
      };
    }

    if (intent.intent === 'order_help') {
      const latestOrder = await OrderModel.findOne({ userId }).sort({ createdAt: -1 }).lean();
      if (!latestOrder) {
        return {
          content:
            'You have no past orders yet. Orders deliver next day in 6–10 AM or 5–9 PM slots selected at checkout.',
          source,
          modelUsed,
          toolCalls: [],
          messageHash,
        };
      }
      return {
        content: `Your latest order #${latestOrder.orderNumber} is **${latestOrder.status.replace(/_/g, ' ')}**.`,
        source,
        modelUsed,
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

    if (intent.intent === 'product_list' && intent.items.length > 0) {
      const match = await CatalogMatcherService.matchProductList(intent.items);
      return {
        content:
          match.availableCount > 0
            ? `Matched ${match.availableCount} of ${match.totalIngredientsCount} item(s) to our live catalog:`
            : 'None of those requested items are currently stocked in our catalog.',
        source,
        modelUsed,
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

    // intent.intent === 'dish'
    const dishTitle = intent.dish || sessionState.lastDish || 'Requested dish';
    const servings = Math.max(1, Math.min(50, intent.servings || sessionState.servings || 4));
    const dishKey = RecipePlannerService.normalizeDishQuery(dishTitle);

    // Check library once more in case Gemini normalized a creative spelling into a seeded dish
    let plan = await RecipePlannerService.findInLibrary(dishKey);
    if (!plan && intent.items.length > 0) {
      plan = await RecipePlannerService.saveValidatedDishPlan({
        dishKey,
        dishName: dishTitle,
        servingsBase: servings,
        items: intent.items,
        modelUsed,
      });
    }

    if (!plan) {
      const degraded = await DegradedSearchService.search(dishTitle);
      return {
        content: degraded.content,
        source: 'degraded',
        toolCalls: [],
        cardType: degraded.cardType,
        cardData: degraded.cardData,
        messageHash,
      };
    }

    const match = await CatalogMatcherService.matchRecipeToCatalog(
      plan.dishKey,
      plan.dishName,
      plan.ingredients,
      servings,
      { servingsBase: plan.servingsBase }
    );

    return {
      content: `Matched ingredients for **${plan.dishName}** (${servings} servings) against live stock:`,
      source,
      modelUsed,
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
      cardData: ChatRouterService.formatMatchCardData(match),
      rehydrateSpec: {
        kind: 'dish',
        dishKey: plan.dishKey,
        dishName: plan.dishName,
        servings,
      },
      sessionStateUpdate: {
        lastDish: plan.dishName,
        lastDishKey: plan.dishKey,
        servings,
        lastItemIds: match.lines.map((l) => l.product?.id).filter(Boolean) as string[],
        excludedIngredientKeys: [],
        clarificationPending: null,
      },
      messageHash,
    };
  }
}
