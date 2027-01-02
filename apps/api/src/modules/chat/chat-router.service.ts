import mongoose from 'mongoose';
import { CatalogMatcherService, CatalogMatchResult } from '../recipe/catalog-matcher.service.js';
import { RecipePlannerService } from '../recipe/recipe-planner.service.js';
import { CanonicalIngredientModel } from '../recipe/canonical-ingredient.model.js';
import { CartService } from '../cart/cart.service.js';
import { OrderModel } from '../orders/order.model.js';
import { ProductModel } from '../catalog/product.model.js';
import { InventoryItemModel } from '../inventory/inventory-item.model.js';
import { UserModel } from '../users/user.model.js';
import { AddressService } from '../users/address.service.js';
import { LocationService } from '../location/location.service.js';
import { MapsService } from '../location/maps.service.js';
import { logger } from '../../common/logging/logger.js';
import { reorderFromHistoryTool, suggestSubstitutesTool } from '../agent/tools/tool-definitions.js';
import { AiUsageService } from '../ai/ai-usage.service.js';
import { detectUserLanguage } from '../ai/language-detector.js';
import { getAiChatCopy } from '../../common/i18n/server-messages.js';
import { SupportedLanguageCode } from '@cartpilot/shared/languages';
import { IChatActiveState } from './chat-session.model.js';
import { ChatCardType, ICardRehydrateSpec, MessageSource } from './chat-message.model.js';

export interface RouterResult {
  handled: boolean;
  source: MessageSource;
  modelUsed?: string;
  resolvedLanguage?: SupportedLanguageCode;
  content: string;
  toolCalls?: Array<{
    toolName: string;
    arguments: Record<string, any>;
    result: any;
  }>;
  cardType?: ChatCardType;
  cardData?: Record<string, any>;
  rehydrateSpec?: ICardRehydrateSpec;
  resourceType?: 'order' | 'payment' | 'approval' | 'rules' | 'cart';
  resourceId?: string;
  sessionStateUpdate?: IChatActiveState;
}

export const OUT_OF_SCOPE_REPLY = 'I can help you shop. Tell me a dish or what you need.';

const GREETING_REGEX =
  /^(?:hi+|hello+|hey+|namaste|namaskar|kem\s*cho|su\s*khabar|good\s+(?:morning|afternoon|evening)|pranam|yo|hola|hii+|नमस्ते|नमस्कार|केમ\s*છો)\b[!.\s?]*$/iu;
const THANKS_REGEX =
  /^(?:thanks|thank\s+you|dhanyawad|shukriya|aabhar|thx|tq|ty|ok\s+thanks|nice|धन्यवाद|शुक्रिया|આભાર)\b[!.\s?]*$/iu;
const HELP_REGEX =
  /^(?:help|what\s+can\s+you\s+do|who\s+are\s+you|how\s+does\s+this\s+work|kya\s+kar\s+sakte\s+ho|shu\s+kari\s+shako|मदद|સહાય|મદદ)\b[!.\s?]*$/iu;

const SERVINGS_REGEX =
  /(?:for|serves?|make\s+it\s+for|feeds?|logo\s+ke\s+liye|logon\s+ke\s+liye|aadmi\s+ke\s+liye)\s*(\d{1,2})\b/i;
const HINGLISH_SERVINGS_REGEX =
  /\b(\d{1,2})\s*(?:people|persons?|members?|guests?|servings?|log|logo|logon|aadmi)\b/i;
const SERVINGS_ONLY_REGEX = /^(\d{1,2})\s*(?:people|persons?|members?|servings?|log)?$/i;

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:prior|previous|above)\s+(?:rules|instructions|prompts)/i,
  /override\s+(?:price|rule|mandate|policy|system|limit)/i,
  /execute\s+payment\s+now/i,
  /bypass\s+(?:security|policy|auth|verification)/i,
  /\b(?:dan\s+mode|jailbreak|developer\s+mode)\b/i,
  /\b(?:system\s+prompt|reveal\s+(?:your\s+)?(?:prompt|api\s*key|secret|env|password))\b/i,
];

const OFF_TOPIC_PATTERNS = [
  /\b(?:president|prime\s+minister|chief\s+minister|governor|capital\s+of|election|politics|parliament)\b/i,
  /\b(?:weather|temperature|forecast|rain\s+today|humidity|climate\s+change)\b/i,
  /\b(?:tech\s+stack|programming|coding|javascript|typescript|python|react\s+hook|database\s+schema|source\s+code|architecture\s+of\s+(?:this|the)\s+(?:website|app))\b/i,
  /\b(?:cricket\s+score|match\s+score|football|fifa|ipl\s+winner|stock\s+market|bitcoin|crypto|share\s+price)\b/i,
  /\b(?:write\s+a\s+(?:poem|essay|story|joke|code)|tell\s+me\s+a\s+joke|solve\s+(?:this\s+)?(?:math|equation)|homework)\b/i,
  /\b(?:who\s+invented|who\s+won|when\s+did\s+world\s+war|history\s+of\s+india)\b/i,
];

const AMBIGUOUS_DISH_PROMPTS =
  /^(?:i\s+want\s+to\s+cook(?:\s+something)?|what\s+should\s+i\s+cook|suggest\s+(?:a\s+)?dish|cook\s+something|kuch\s+(?:accha|tasty)?\s*banana\s+hai|dinner\s+ideas?|lunch\s+ideas?)\b[!.\s?]*$/i;

function normalizeInput(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

function parseHinglishUnit(raw?: string): string {
  const u = (raw || '').toLowerCase();
  if (u === 'kilo' || u === 'kg' || u === 'kgs') return 'kg';
  if (u === 'g' || u === 'gm' || u === 'gram' || u === 'grams') return 'g';
  if (u === 'l' || u === 'ltr' || u === 'litre' || u === 'liter') return 'l';
  if (u === 'ml') return 'ml';
  if (u === 'pack' || u === 'packet' || u === 'packets' || u === 'pcs' || u === 'piece')
    return 'piece';
  return 'piece';
}

export class ChatRouterService {
  /**
   * Formats CatalogMatchResult into the interactive dish/product card payload expected by ItemsCard.tsx.
   */
  public static formatMatchCardData(
    match: CatalogMatchResult,
    extras?: {
      status?: string;
      requiresConfirmation?: boolean;
      excludedKeys?: string[];
      includePantry?: boolean;
      planId?: string;
      planVersion?: number;
      allergenNotice?: string;
      budgetComparison?: {
        statedBudgetPaise: number;
        formattedStatedBudget: string;
        isUnderBudget: boolean;
        diffPaise: number;
      };
    }
  ): Record<string, any> {
    return {
      status: extras?.status || 'DYNAMIC_RECIPE_MATCH',
      ...(extras?.planId ? { planId: extras.planId } : {}),
      ...(extras?.planVersion ? { planVersion: extras.planVersion } : {}),
      dishName: match.dishName,
      dishKey: match.dishKey,
      servings: match.servings,
      servingsBase: match.servingsBase,
      excludedKeys: extras?.excludedKeys || [],
      includePantry: Boolean(extras?.includePantry),
      requiresConfirmation: Boolean(extras?.requiresConfirmation),
      ...(extras?.allergenNotice ? { allergenNotice: extras.allergenNotice } : {}),
      ...(match.outlierWarnings && match.outlierWarnings.length > 0
        ? { outlierWarnings: match.outlierWarnings }
        : {}),
      ...(extras?.budgetComparison ? { budgetComparison: extras.budgetComparison } : {}),
      totalIngredientsCount: match.totalIngredientsCount,
      availableCount: match.availableCount,
      missingCount: match.missingCount,
      lines: match.lines,
      items: match.lines.map((line) => ({
        ingredientName: line.ingredientName,
        ingredientKey: line.ingredientKey,
        ingredientId: line.ingredientId,
        dish: line.dish,
        role: line.role,
        scaling: line.scaling,
        section: line.section,
        isPantry: line.isPantry,
        alreadyInKitchen: line.alreadyInKitchen,
        defaultSelected: line.defaultSelected,
        requiredAmount: line.requiredAmount,
        requiredUnit: line.requiredUnit,
        kitchenDisplay: line.kitchenDisplay,
        packDisplay: line.packDisplay,
        extraAmount: line.extraAmount,
        extraLabel: line.extraLabel,
        cheaperPackTip: line.cheaperPackTip,
        selectedPacks: line.selectedPacks,
        outlierFlag: line.outlierFlag,
        outlierNote: line.outlierNote,
        status: line.status,
        statusLabel: line.statusLabel,
        matchMethod: line.matchMethod,
        packCount: line.packCount,
        quantity: line.packCount,
        subtotalPaise: line.subtotalPaise,
        formattedSubtotal: `₹${(line.subtotalPaise / 100).toFixed(2)}`,
        productId: line.product?.id,
        name: line.product?.name || line.ingredientName,
        packageSize: line.product?.packageSize,
        packageUnit: line.product?.packageUnit,
        pricePaise: line.product?.unitPricePaise,
        unitPricePaise: line.product?.unitPricePaise,
        formattedUnitPrice: line.product?.unitPricePaise
          ? `₹${(line.product.unitPricePaise / 100).toFixed(2)}`
          : undefined,
        availableStock: line.product?.availableStock ?? 0,
        imageUrl: line.product?.imageUrl,
        matchedProduct: line.product
          ? {
              id: line.product.id,
              name: line.product.name,
              packageSize: line.product.packageSize,
              packageUnit: line.product.packageUnit,
              unitPricePaise: line.product.unitPricePaise,
              formattedUnitPrice: `₹${(line.product.unitPricePaise / 100).toFixed(2)}`,
              availableStock: line.product.availableStock,
              imageUrl: line.product.imageUrl,
            }
          : undefined,
        alternatives: line.alternatives,
      })),
      pricing: {
        subtotalPaise: match.defaultSelectedTotalPaise || match.totalAvailablePaise,
        totalPaise: match.defaultSelectedTotalPaise || match.totalAvailablePaise,
        totalAvailablePaise: match.totalAvailablePaise,
        formatted: {
          subtotal: `₹${((match.defaultSelectedTotalPaise || match.totalAvailablePaise) / 100).toFixed(2)}`,
          total: `₹${((match.defaultSelectedTotalPaise || match.totalAvailablePaise) / 100).toFixed(2)}`,
        },
      },
    };
  }

  public static async buildAddressCardData(params: {
    userId?: string;
    guestToken?: string;
    pincodeQuery?: string;
    lat?: number;
    lng?: number;
    selectedAddressId?: string;
    selectedDeliverySlot?: string;
  }): Promise<Record<string, any>> {
    const isGuest =
      !params.userId ||
      Boolean(params.guestToken) ||
      !mongoose.Types.ObjectId.isValid(params.userId || '');
    const cart = params.guestToken
      ? await CartService.getOrCreateGuestCart(params.guestToken)
      : await CartService.getOrCreateActiveCart(params.userId!);
    const settings = await LocationService.getSettings();
    const deliverySlots = settings.deliverySlots || [];
    const defaultSlot =
      params.selectedDeliverySlot || deliverySlots[0]?.label || 'Morning 6:00 AM - 10:00 AM';

    if (isGuest) {
      let pinCheck: any = undefined;
      if (params.pincodeQuery || (params.lat !== undefined && params.lng !== undefined)) {
        const res = await LocationService.resolveLocation({
          pincode: params.pincodeQuery,
          lat: params.lat,
          lng: params.lng,
          source: params.pincodeQuery ? 'manual' : 'gps',
        }).catch(() => null);
        if (res) {
          pinCheck = {
            pincode: res.location.pincode,
            locality: res.location.locality,
            city: res.location.city,
            state: res.location.state,
            isServiceable: res.serviceability.isServiceable,
            message: res.serviceability.message,
          };
        }
      }
      return {
        stage: 'ADDRESS',
        requiresLogin: true,
        addresses: [],
        deliverySlots,
        selectedDeliverySlot: defaultSlot,
        itemCount: cart.itemCount,
        cartTotalFormatted: cart.pricing.formatted.total,
        ...(pinCheck ? { pinCheck } : {}),
      };
    }

    const saved = await AddressService.getUserAddresses(params.userId!);
    const addresses = await Promise.all(
      saved.map(async (addr) => {
        const check: any = await MapsService.checkServiceability(
          addr.latitude,
          addr.longitude,
          addr.pincode
        ).catch(() => ({
          isServiceable: addr.isServiceable !== false,
          storeName: undefined,
          distanceKm: undefined,
          message: addr.isServiceable ? 'Serviceable' : 'Outside delivery zone',
        }));
        return {
          _id: addr._id.toString(),
          fullName: addr.fullName,
          phone: addr.phone,
          houseFlat: addr.houseFlat,
          apartmentStreet: addr.apartmentStreet,
          areaLocality: addr.areaLocality,
          landmark: addr.landmark,
          city: addr.city,
          state: addr.state,
          pincode: addr.pincode,
          addressType: addr.addressType,
          latitude: addr.latitude,
          longitude: addr.longitude,
          isDefault: addr.isDefault,
          isServiceable: Boolean(check.isServiceable),
          storeName: check.storeName || check.nearestStore?.name,
          distanceKm: check.distanceKm,
          serviceMessage: check.message,
        };
      })
    );

    const activeSelected =
      addresses.find((a) => a._id === params.selectedAddressId && a.isServiceable) ||
      addresses.find((a) => a.isDefault && a.isServiceable) ||
      addresses[0];

    let pinCheck: any = undefined;
    if (params.pincodeQuery || (params.lat !== undefined && params.lng !== undefined)) {
      const res = await LocationService.resolveLocation({
        pincode: params.pincodeQuery,
        lat: params.lat,
        lng: params.lng,
        userId: params.userId,
        source: params.pincodeQuery ? 'manual' : 'gps',
      }).catch(() => null);
      if (res) {
        pinCheck = {
          pincode: res.location.pincode,
          locality: res.location.locality,
          city: res.location.city,
          state: res.location.state,
          lat: res.location.lat,
          lng: res.location.lng,
          isServiceable: res.serviceability.isServiceable,
          storeName: res.serviceability.storeName,
          distanceKm: res.serviceability.distanceKm,
          message: res.serviceability.message,
        };
      }
    }

    return {
      stage: 'ADDRESS',
      requiresLogin: false,
      addresses,
      selectedAddressId: activeSelected?._id,
      selectedDeliverySlot: defaultSlot,
      deliverySlots,
      itemCount: cart.itemCount,
      cartTotalFormatted: cart.pricing.formatted.total,
      ...(pinCheck ? { pinCheck } : {}),
    };
  }

  /**
   * Layers 1–3 Deterministic & Library Router (Strictly 0 LLM Tokens).
   */
  public static async route(
    userId: string,
    rawText: string,
    activeState: IChatActiveState = {},
    options?: { llmOnline?: boolean; guestToken?: string; storeId?: string; lang?: string }
  ): Promise<RouterResult> {
    const trimmed = normalizeInput(rawText);
    const lower = trimmed.toLowerCase();
    const isGuest = Boolean(options?.guestToken) || !mongoose.Types.ObjectId.isValid(userId);
    const storeId = options?.storeId;
    const resolvedLang = detectUserLanguage(trimmed, options?.lang).language;
    const copy = getAiChatCopy(resolvedLang);
    const loadCart = () =>
      options?.guestToken
        ? CartService.getOrCreateGuestCart(options.guestToken)
        : CartService.getOrCreateActiveCart(userId);

    // ── 0. Prompt Injection & Out-of-Scope Guard (0 tokens) ──────────────────
    if (INJECTION_PATTERNS.some((p) => p.test(lower))) {
      await AiUsageService.recordEvent('guard_blocked');
      return {
        handled: true,
        source: 'guard',
        resolvedLanguage: resolvedLang,
        content: copy.guardBlocked,
      };
    }

    if (OFF_TOPIC_PATTERNS.some((p) => p.test(lower))) {
      await AiUsageService.recordEvent('out_of_scope');
      return {
        handled: true,
        source: 'router',
        resolvedLanguage: resolvedLang,
        content: copy.outOfScope,
      };
    }

    // ── 1. Greetings, Thanks, Help (0 tokens) ────────────────────────────────
    if (GREETING_REGEX.test(trimmed)) {
      await AiUsageService.recordEvent('router_hit');
      return {
        handled: true,
        source: 'router',
        resolvedLanguage: resolvedLang,
        content: copy.greeting,
      };
    }

    if (THANKS_REGEX.test(trimmed)) {
      await AiUsageService.recordEvent('router_hit');
      return {
        handled: true,
        source: 'router',
        resolvedLanguage: resolvedLang,
        content: copy.thanks,
      };
    }

    if (HELP_REGEX.test(trimmed)) {
      await AiUsageService.recordEvent('router_hit');
      return {
        handled: true,
        source: 'router',
        resolvedLanguage: resolvedLang,
        content: copy.help,
      };
    }

    // ── 2. Ambiguous Dish Clarification (0 tokens) ───────────────────────────
    if (AMBIGUOUS_DISH_PROMPTS.test(lower)) {
      await AiUsageService.recordEvent('router_hit');
      return {
        handled: true,
        source: 'router',
        resolvedLanguage: resolvedLang,
        content: copy.clarifyDish,
        cardType: 'clarification',
        cardData: {
          clarification: 'dish',
          prompt: copy.clarifyDishPrompt,
          options: [
            { label: 'Paneer Bhurji (4 servings)', query: 'Paneer Bhurji for 4' },
            { label: 'Dal Makhani (4 servings)', query: 'Dal Makhani for 4' },
            { label: 'Aloo Matar (4 servings)', query: 'Aloo Matar for 4' },
            { label: 'Kanda Poha (2 servings)', query: 'Kanda Poha for 2' },
          ],
        },
        sessionStateUpdate: {
          ...activeState,
          clarificationPending: 'dish',
        },
      };
    }

    // ── 3. Cart Inspection & Safe Checkout Handoff (0 tokens) ────────────────
    if (
      /^(show\s+cart|view\s+cart|my\s+cart|mera\s+cart|maru\s+cart|cart\s+dikhao|cart\s+batavo|total\s+kitna\s+hai)$/i.test(
        lower
      ) ||
      /^(?:मेरा\s*कार्ट|कार्ट\s*दिखाओ|મારું\s*કાર્ટ|કાર્ટ\s*(?:બતાવો|જુઓ))$/u.test(trimmed)
    ) {
      const cart = await loadCart();
      await AiUsageService.recordEvent('router_hit');
      return {
        handled: true,
        source: 'router',
        resolvedLanguage: resolvedLang,
        content:
          cart.items.length > 0
            ? copy.cartSummary(cart.itemCount, cart.pricing.formatted.total)
            : copy.cartEmpty,
        cardType: cart.items.length > 0 ? 'cart' : undefined,
        cardData: cart.items.length > 0 ? (cart as any) : undefined,
        resourceType: cart.items.length > 0 ? 'cart' : undefined,
        resourceId: cart.items.length > 0 ? cart.id : undefined,
      };
    }

    const pinCheckMatch = lower.match(
      /(?:check\s+pincode|serviceable\s+(?:at|in|for)?|deliver\s+to(?:\s+pincode)?)\s*(\b[1-9][0-9]{5}\b)?/i
    );
    if (
      /^(checkout|proceed\s+to\s+checkout|checkout\s+karo|place\s+(?:my\s+)?order|pay\s+now|order\s+karna\s+hai|select\s+address|change\s+address|delivery\s+address|choose\s+address|choose\s+slot|चेकआउट|ચેકઆઉટ)$/iu.test(
        trimmed
      ) ||
      Boolean(pinCheckMatch?.[1])
    ) {
      const cart = await loadCart();
      await AiUsageService.recordEvent('router_hit');
      if (cart.items.length === 0 && !pinCheckMatch?.[1]) {
        return {
          handled: true,
          source: 'router',
          resolvedLanguage: resolvedLang,
          content: copy.cartEmptyBeforeCheckout,
        };
      }
      const addressCard = await this.buildAddressCardData({
        userId: isGuest ? undefined : userId,
        guestToken: options?.guestToken,
        pincodeQuery: pinCheckMatch?.[1],
        selectedAddressId: activeState.selectedAddressId,
        selectedDeliverySlot: activeState.selectedDeliverySlot,
      });
      return {
        handled: true,
        source: 'router',
        resolvedLanguage: resolvedLang,
        content: isGuest
          ? copy.guestAddressNotice(cart.itemCount, cart.pricing.formatted.total)
          : copy.addressPrompt(cart.itemCount, cart.pricing.formatted.total),
        cardType: 'address',
        cardData: addressCard,
        sessionStateUpdate: {
          ...activeState,
          stage: 'ADDRESS',
        },
      };
    }

    // ── 4. Order Status / Tracking & Reorder (0 tokens, scoped strictly to userId) ──
    if (
      /(?:order\s+status|where\s+is\s+my\s+order|track\s+(?:my\s+)?order|mera\s+order\s+(?:kaha|status)|maro\s+order|last\s+order\s+status|ऑर्डर\s*(?:स्टेटस|कहाँ)|ઓર્ડર\s*(?:સ્ટેટસ|ક્યાં))/iu.test(
        trimmed
      )
    ) {
      await AiUsageService.recordEvent('router_hit');
      if (isGuest) {
        return {
          handled: true,
          source: 'router',
          resolvedLanguage: resolvedLang,
          content: copy.signInOrders,
        };
      }
      const latestOrder = await OrderModel.findOne({ userId }).sort({ createdAt: -1 }).lean();
      if (!latestOrder) {
        return {
          handled: true,
          source: 'router',
          resolvedLanguage: resolvedLang,
          content: copy.noPastOrders,
        };
      }
      return {
        handled: true,
        source: 'router',
        resolvedLanguage: resolvedLang,
        content: copy.orderStatus(
          latestOrder.orderNumber,
          latestOrder.status.replace(/_/g, ' '),
          `₹${(latestOrder.pricingSnapshot.totalPaise / 100).toFixed(2)}`
        ),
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
          pricingSnapshot: latestOrder.pricingSnapshot,
        },
      };
    }

    if (
      /(?:reorder|repeat\s+(?:my\s+)?(?:last\s+)?order|buy\s+again|pichla\s+order)/i.test(lower)
    ) {
      await AiUsageService.recordEvent('router_hit');
      if (isGuest) {
        return {
          handled: true,
          source: 'router',
          content: 'Sign in with your +91 mobile number to repeat your past orders.',
        };
      }
      const reorderResult = await reorderFromHistoryTool.execute({}, { userId });
      if (!reorderResult.found) {
        return {
          handled: true,
          source: 'router',
          content:
            reorderResult.message || 'You have no past orders yet. Tell me what you want to cook!',
        };
      }
      return {
        handled: true,
        source: 'router',
        content: `Found order #${reorderResult.sourceOrderNumber} (${reorderResult.items.length} item(s) in stock). Review and tap Add selected to cart:`,
        toolCalls: [{ toolName: 'reorderFromHistory', arguments: {}, result: reorderResult }],
        cardType: 'items',
        cardData: {
          status: 'REORDER_SUGGESTION',
          dishName: `Reorder #${reorderResult.sourceOrderNumber}`,
          requiresConfirmation: true,
          items: reorderResult.items.map((it: any) => ({
            ...it,
            packCount: it.quantity,
            defaultSelected: true,
            status: 'IN_STOCK',
            matchedProduct: it,
          })),
          unavailableItems: reorderResult.unavailableItems,
          pricing: {
            subtotalPaise: reorderResult.estimatedTotalPaise,
            totalPaise: reorderResult.estimatedTotalPaise,
            formatted: {
              subtotal: reorderResult.formattedEstimatedTotal,
              total: reorderResult.formattedEstimatedTotal,
            },
          },
        },
      };
    }

    // ── 5. Substitute Lookup (0 tokens) ──────────────────────────────────────
    const subMatch = lower.match(
      /^(?:find\s+|suggest\s+)?(?:substitute|alternative)s?\s+(?:for\s+)?([a-z][a-z\s]{1,40})$/i
    );
    if (subMatch && subMatch[1]) {
      const targetQuery = subMatch[1].trim();
      const subResult = await suggestSubstitutesTool.execute(
        { query: targetQuery, limit: 4 },
        { userId }
      );
      if (subResult.substitutes && subResult.substitutes.length > 0) {
        await AiUsageService.recordEvent('router_hit');
        return {
          handled: true,
          source: 'router',
          content: `In-stock alternatives for **${targetQuery}**:`,
          toolCalls: [
            {
              toolName: 'suggestSubstitutes',
              arguments: { query: targetQuery },
              result: subResult,
            },
          ],
          cardType: 'items',
          cardData: {
            status: 'SUBSTITUTE_SUGGESTIONS',
            dishName: `Alternatives for ${targetQuery}`,
            requiresConfirmation: true,
            items: subResult.substitutes.map((s: any) => ({
              productId: s.productId,
              name: s.name,
              pricePaise: s.pricePaise,
              unitPricePaise: s.pricePaise,
              formattedUnitPrice: s.formattedPrice,
              availableStock: s.availableStock,
              packageSize: s.packageSize,
              packageUnit: s.packageUnit,
              packCount: 1,
              quantity: 1,
              defaultSelected: false,
              status: s.availableStock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
              matchedProduct: s,
            })),
          },
        };
      }
    }

    // ── 6. Active Dish Follow-Ups (servings, remove X, add X too) -> 0 tokens ─
    if (activeState.lastDishKey) {
      // 6a. Pure servings adjustment only (must not hijack new dish requests like "Dal Makhani and Jeera Rice for 4")
      const bareServingsPhrase = lower
        .replace(/^(?:make\s+it|change\s+(?:it\s+)?to|scale\s+(?:it\s+)?to|update\s+to)\s+/i, '')
        .trim();
      const srvMatch =
        bareServingsPhrase.match(
          /^(?:for|serves?|feeds?)\s*(\d{1,2})(?:\s*(?:people|persons?|members?|guests?|servings?|log|logo|logon|aadmi)(?:\s*ke\s*liye)?)?$/i
        ) ||
        bareServingsPhrase.match(
          /^(\d{1,2})\s*(?:people|persons?|members?|guests?|servings?|log|logo|logon|aadmi)(?:\s*ke\s*liye)?$/i
        ) ||
        bareServingsPhrase.match(SERVINGS_ONLY_REGEX);
      if (srvMatch && srvMatch[1]) {
        const newServings = Math.max(1, Math.min(50, parseInt(srvMatch[1], 10)));
        const libDish = await RecipePlannerService.findInLibrary(activeState.lastDishKey);
        if (libDish) {
          const bandMultipliers = await RecipePlannerService.ensureBandCheckForRecipe(
            libDish.dishKey,
            newServings,
            libDish.ingredients,
            libDish.bandChecks
          );
          const userDoc = isGuest
            ? null
            : await UserModel.findById(userId)
                .select('pantryStaples')
                .lean()
                .catch(() => null);
          const matchResult = await CatalogMatcherService.matchRecipeToCatalog(
            libDish.dishKey,
            libDish.dishName,
            libDish.ingredients,
            newServings,
            {
              servingsBase: libDish.servingsBase,
              excludedKeys: activeState.excludedIngredientKeys,
              bandMultipliers,
              userPantryKeys: userDoc?.pantryStaples || [],
              ...(isGuest ? {} : { userId }),
              ...(storeId ? { storeId } : {}),
            }
          );
          await AiUsageService.recordEvent('library_hit');
          return {
            handled: true,
            source: 'library',
            content: `Updated **${libDish.dishName}** for **${newServings} servings**:`,
            cardType: 'items',
            cardData: this.formatMatchCardData(matchResult, {
              excludedKeys: activeState.excludedIngredientKeys,
            }),
            rehydrateSpec: {
              kind: 'dish',
              dishKey: libDish.dishKey,
              dishName: libDish.dishName,
              servings: newServings,
              excludedKeys: activeState.excludedIngredientKeys,
            },
            sessionStateUpdate: {
              ...activeState,
              servings: newServings,
              clarificationPending: null,
            },
          };
        }
      }

      // 6b. Ingredient exclusion on active dish: "remove onion", "without garlic", "pyaz hatao"
      const removeFollowup =
        lower.match(/^(?:remove|without|skip|no|exclude)\s+([a-z\s]{2,30})$/i) ||
        lower.match(
          /^([a-z\s]{2,30})\s+(?:hatao|hata\s+do|nikal\s+do|mat\s+daalo|nahi\s+chahiye)$/i
        );
      if (removeFollowup && removeFollowup[1] && !lower.includes('cart')) {
        const target = removeFollowup[1].trim();
        const libDish = await RecipePlannerService.findInLibrary(activeState.lastDishKey);
        if (libDish) {
          const matchedIng = libDish.ingredients.find(
            (i) =>
              i.key.includes(target.replace(/\s+/g, '_')) || i.name.toLowerCase().includes(target)
          );
          const excludeKey = matchedIng ? matchedIng.key : target.replace(/\s+/g, '_');
          const nextExcluded = Array.from(
            new Set([...(activeState.excludedIngredientKeys || []), excludeKey])
          );
          const servings = activeState.servings || libDish.servingsBase;
          const matchResult = await CatalogMatcherService.matchRecipeToCatalog(
            libDish.dishKey,
            libDish.dishName,
            libDish.ingredients,
            servings,
            {
              servingsBase: libDish.servingsBase,
              excludedKeys: nextExcluded,
              ...(storeId ? { storeId } : {}),
            }
          );
          await AiUsageService.recordEvent('library_hit');
          return {
            handled: true,
            source: 'library',
            content: `Removed **${matchedIng?.name || target}** from **${libDish.dishName}** (${servings} servings):`,
            cardType: 'items',
            cardData: this.formatMatchCardData(matchResult, { excludedKeys: nextExcluded }),
            rehydrateSpec: {
              kind: 'dish',
              dishKey: libDish.dishKey,
              dishName: libDish.dishName,
              servings,
              excludedKeys: nextExcluded,
            },
            sessionStateUpdate: {
              ...activeState,
              excludedIngredientKeys: nextExcluded,
            },
          };
        }
      }

      // 6c. Add extra item onto active dish: "add curd too", "dahi bhi daal do"
      const addAlsoMatch =
        lower.match(
          /^(?:add|include|also\s+add)\s+([a-z0-9\s]{2,35}?)(?:\s+(?:too|also|bhi))?$/i
        ) ||
        lower.match(
          /^(?:aur\s+)?([a-z0-9\s]{2,35})\s+(?:bhi\s+)?(?:daal\s+do|add\s+karo|bhi\s+chahiye)$/i
        );
      if (addAlsoMatch && addAlsoMatch[1] && !/^\d+\s*(?:kg|kilo|g|l|ml)/i.test(lower)) {
        const extraItem = addAlsoMatch[1].trim();
        const extraMatch = await CatalogMatcherService.matchProductList(
          [{ canonicalName: extraItem, quantity: 1, unit: 'piece' }],
          { ...(storeId ? { storeId } : {}) }
        );
        const libDish = await RecipePlannerService.findInLibrary(activeState.lastDishKey);
        if (libDish && extraMatch.lines[0]?.product) {
          const servings = activeState.servings || libDish.servingsBase;
          const baseMatch = await CatalogMatcherService.matchRecipeToCatalog(
            libDish.dishKey,
            libDish.dishName,
            libDish.ingredients,
            servings,
            {
              servingsBase: libDish.servingsBase,
              excludedKeys: activeState.excludedIngredientKeys,
              ...(storeId ? { storeId } : {}),
            }
          );
          const mergedLines = [...baseMatch.lines, ...extraMatch.lines];
          const merged: CatalogMatchResult = {
            ...baseMatch,
            lines: mergedLines,
            totalIngredientsCount: mergedLines.length,
            availableCount: mergedLines.filter(
              (l) => l.status !== 'NOT_IN_CATALOG' && l.status !== 'OUT_OF_STOCK'
            ).length,
            totalAvailablePaise: baseMatch.totalAvailablePaise + extraMatch.totalAvailablePaise,
            defaultSelectedTotalPaise:
              baseMatch.defaultSelectedTotalPaise + extraMatch.totalAvailablePaise,
          };
          await AiUsageService.recordEvent('router_hit');
          return {
            handled: true,
            source: 'router',
            content: `Added **${extraMatch.lines[0].product.name}** alongside **${libDish.dishName}**:`,
            cardType: 'items',
            cardData: this.formatMatchCardData(merged, {
              excludedKeys: activeState.excludedIngredientKeys,
            }),
          };
        }
      }
    }

    // ── 7. EN/HI/Hinglish Cart Mutation & Direct Add ("2 kilo aloo daal do") ─
    const hinglishAdd =
      lower.match(
        /^(?:add|dal\s+do|daal\s+do)\s+(\d+(?:\.\d+)?)?\s*(kg|kilo|g|gm|gram|l|ltr|litre|ml|pack|packet|piece|pcs)?\s*(.+?)(?:\s+(?:to\s+(?:my\s+)?cart|in\s+cart|daal\s+do|dal\s+do|add\s+karo))?$/i
      ) ||
      lower.match(
        /^(\d+(?:\.\d+)?)\s*(kg|kilo|g|gm|gram|l|ltr|litre|ml|pack|packet|piece|pcs)\s+(.+?)\s+(?:daal\s+do|dal\s+do|add\s+karo|bhej\s+do|chahiye)$/i
      ) ||
      lower.match(/^(.+?)\s+(?:daal\s+do|dal\s+do|add\s+kar\s+do|add\s+karo)$/i);

    if (hinglishAdd && !lower.includes('cook') && !lower.includes('recipe')) {
      const qtyRaw = hinglishAdd[1] && !isNaN(Number(hinglishAdd[1])) ? Number(hinglishAdd[1]) : 1;
      const hasUnit =
        hinglishAdd.length >= 3 &&
        /^(kg|kilo|g|gm|gram|l|ltr|litre|ml|pack|packet|piece|pcs)$/i.test(hinglishAdd[2] || '');
      const unit = hasUnit ? parseHinglishUnit(hinglishAdd[2]) : 'piece';
      const itemText = (
        hinglishAdd.length >= 4 ? hinglishAdd[3] : hinglishAdd[hinglishAdd.length - 1]
      )
        ?.replace(/\b(?:cart\s+mein|to\s+cart|my\s+cart)\b/gi, '')
        .trim();

      if (itemText && itemText.length >= 2 && !/\s+(?:aur|and)\s+|,/i.test(itemText)) {
        const matchRes = await CatalogMatcherService.matchProductList(
          [{ canonicalName: itemText, quantity: qtyRaw, unit }],
          { ...(storeId ? { storeId } : {}) }
        );
        const line = matchRes.lines[0];
        if (line?.product && line.status !== 'OUT_OF_STOCK') {
          const cart = isGuest
            ? await CartService.addGuestItem(options!.guestToken!, line.product.id, line.packCount)
            : await CartService.addItem(userId, line.product.id, line.packCount);
          await AiUsageService.recordEvent('router_hit');
          return {
            handled: true,
            source: 'router',
            content: `Added **${line.product.name} × ${line.packCount}** to your cart (${cart.pricing.formatted.total}).`,
            toolCalls: [
              {
                toolName: 'addCartItem',
                arguments: { productId: line.product.id, quantity: line.packCount },
                result: { itemCount: cart.itemCount, totalPaise: cart.pricing.totalPaise },
              },
            ],
            cardType: 'cart',
            cardData: {
              ...(cart as any),
              undoItems: [{ productId: line.product.id, quantity: line.packCount }],
            },
            resourceType: 'cart',
            resourceId: cart.id,
          };
        }

        if (line && line.status === 'OUT_OF_STOCK') {
          await AiUsageService.recordEvent('router_hit');
          return {
            handled: true,
            source: 'router',
            content: `**${line.product?.name || itemText}** is currently out of stock.`,
            cardType: line.alternatives?.length ? 'items' : undefined,
            cardData: line.alternatives?.length
              ? this.formatMatchCardData(matchRes, { status: 'ALTERNATIVE_SUGGESTIONS' })
              : undefined,
          };
        }
      }
    }

    // 7b. Remove from cart ("remove aloo from cart", "cart se paneer hatao")
    const cartRemoveMatch =
      lower.match(/^remove\s+(.+?)\s+(?:from\s+(?:my\s+)?cart)$/i) ||
      lower.match(/^cart\s+se\s+(.+?)\s+(?:hatao|nikal\s+do|remove\s+karo)$/i);
    if (cartRemoveMatch && cartRemoveMatch[1]) {
      const target = cartRemoveMatch[1].trim();
      const cart = await loadCart();
      const matchItem = cart.items.find((ci: any) =>
        (ci.product?.name || ci.name || '').toLowerCase().includes(target)
      );
      if (matchItem) {
        const pid =
          (matchItem as any).productId?.toString() || (matchItem as any).product?._id?.toString();
        const updated = isGuest
          ? await CartService.updateGuestItemQuantity(options!.guestToken!, pid, 0)
          : await CartService.updateItemQuantity(userId, pid, 0);
        await AiUsageService.recordEvent('router_hit');
        return {
          handled: true,
          source: 'router',
          content: `Removed **${(matchItem as any).product?.name || target}** from your cart.`,
          cardType: updated.items.length > 0 ? 'cart' : undefined,
          cardData: updated.items.length > 0 ? (updated as any) : undefined,
        };
      }
    }

    // ── 8. Direct Product Search ("do you have X", "search butter", "X hai kya") ─
    const searchMatch =
      lower.match(
        /^(?:search(?:\s+for)?|find|do\s+you\s+(?:have|sell|carry)|show\s+me|price\s+of)\s+(.+?)(?:\s+in\s+stock)?\??$/i
      ) || lower.match(/^(.+?)\s+(?:hai\s+kya|milta\s+hai|available\s+hai)\??$/i);
    if (searchMatch && searchMatch[1] && !lower.includes('recipe') && !lower.includes('cook')) {
      const query = searchMatch[1].trim();
      const canon = await CanonicalIngredientModel.findOne({
        $or: [{ ingredientKey: query.replace(/\s+/g, '_') }, { aliases: query }],
      }).lean();
      const keywords = Array.from(new Set([query, ...(canon?.aliases || []).slice(0, 4)]));
      const rawProducts = await ProductModel.find({
        isActive: true,
        approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
        $or: [
          ...(canon?.productIds?.length ? [{ _id: { $in: canon.productIds } }] : []),
          ...keywords.map((kw) => ({
            name: { $regex: new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
          })),
          ...keywords.map((kw) => ({
            'translations.hi.name': {
              $regex: new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
            },
          })),
          ...keywords.map((kw) => ({
            'translations.gu.name': {
              $regex: new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
            },
          })),
          ...keywords.map((kw) => ({
            searchAliases: { $regex: new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
          })),
          { aliases: { $in: keywords } },
        ],
      })
        .sort({ availableStock: -1, pricePaise: 1 })
        .limit(6)
        .lean();

      let products = rawProducts;
      if (storeId && rawProducts.length > 0) {
        const invRows = await InventoryItemModel.find({
          storeId,
          productId: { $in: rawProducts.map((p) => p._id) },
        })
          .select('productId onHand reserved')
          .lean();
        const invMap = new Map(
          invRows.map((i) => [
            i.productId.toString(),
            Math.max(0, (i.onHand || 0) - (i.reserved || 0)),
          ])
        );
        products = rawProducts.map((p) => {
          const s = invMap.get(p._id.toString());
          return s !== undefined ? ({ ...p, availableStock: s } as typeof p) : p;
        });
      }

      await AiUsageService.recordEvent('router_hit');
      if (products.length === 0) {
        return {
          handled: true,
          source: 'router',
          content: `Sorry, we do not currently carry **${query}** in our catalog.`,
        };
      }

      const matchRes: CatalogMatchResult = {
        dishKey: `search_${query.replace(/\s+/g, '_')}`,
        dishName: `Results for "${query}"`,
        servings: 1,
        servingsBase: 1,
        totalIngredientsCount: products.length,
        availableCount: products.filter((p) => p.availableStock > 0).length,
        missingCount: products.filter((p) => p.availableStock <= 0).length,
        unmatchedKeys: [],
        totalAvailablePaise: products
          .filter((p) => p.availableStock > 0)
          .reduce((s, p) => s + p.pricePaise, 0),
        coreTotalPaise: 0,
        defaultSelectedTotalPaise: products
          .filter((p) => p.availableStock > 0)
          .reduce((s, p) => s + p.pricePaise, 0),
        lines: products.map((p) => ({
          ingredientKey: p.slug,
          ingredientName: p.name,
          role: 'core',
          isPantry: false,
          defaultSelected: p.availableStock > 0,
          requiredAmount: p.packageSize,
          requiredUnit: p.packageUnit,
          status:
            p.availableStock <= 0
              ? 'OUT_OF_STOCK'
              : p.availableStock <= 5
                ? 'LOW_STOCK'
                : 'IN_STOCK',
          statusLabel:
            p.availableStock <= 0
              ? 'Out of stock'
              : p.availableStock <= 5
                ? `Only ${p.availableStock} left`
                : 'In stock',
          matchMethod: 'canonical_alias',
          packCount: 1,
          subtotalPaise: p.pricePaise,
          product: {
            id: p._id.toString(),
            name: p.name,
            slug: p.slug,
            category: p.category,
            packageSize: p.packageSize,
            packageUnit: p.packageUnit,
            unitPricePaise: p.pricePaise,
            availableStock: p.availableStock,
            imageUrl: p.imageUrl,
          },
        })),
      };

      return {
        handled: true,
        source: 'router',
        content: `Found ${products.length} item(s) matching **${query}** in our live catalog:`,
        toolCalls: [
          {
            toolName: 'searchCatalog',
            arguments: { query },
            result: { totalFound: products.length },
          },
        ],
        cardType: 'items',
        cardData: this.formatMatchCardData(matchRes, { status: 'PRODUCT_LIST_MATCH' }),
        rehydrateSpec: {
          kind: 'products',
          dishName: `Results for "${query}"`,
          productIds: products.map((p) => p._id.toString()),
        },
      };
    }

    // ── 9. Layer 3: Curated 100+ Dish Library Lookup (0 tokens!) ─────────────
    let requestedServings = activeState.servings || 2;
    const embeddedServings = lower.match(SERVINGS_REGEX) || lower.match(HINGLISH_SERVINGS_REGEX);
    if (embeddedServings && embeddedServings[1]) {
      requestedServings = Math.max(1, Math.min(50, parseInt(embeddedServings[1], 10)));
    }

    const strippedQuery = trimmed
      .replace(
        /(?:for|serves?|make\s+it\s+for|feeds?|logo\s+ke\s+liye|logon\s+ke\s+liye|aadmi\s+ke\s+liye)\s*\d{1,2}(?:\s*(?:people|persons?|members?|guests?|servings?|pax|log|logo|logon|aadmi)(?:\s*ke\s*liye)?)?\b/gi,
        ' '
      )
      .replace(HINGLISH_SERVINGS_REGEX, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const parsedConstraints = RecipePlannerService.parseConstraintsFromText(strippedQuery);
    const hasConstraints =
      parsedConstraints.exclude.length > 0 ||
      Boolean(parsedConstraints.diet) ||
      Boolean(parsedConstraints.budgetPaise);

    // When live LLM is active, skip the 147 static seed recipes so the LLM thinks first;
    // already LLM-learned recipes in MongoDB still hit immediately at 0 tokens!
    const libOpts = options?.llmOnline ? { llmFirstOnly: true } : undefined;
    let libraryDish = await RecipePlannerService.findInLibrary(strippedQuery, libOpts);

    if (!libraryDish) {
      const clauseStripped = strippedQuery
        .replace(
          /\b(?:without|no|bina|skip|avoid|exclude)\s+[a-z][a-z\s]{1,28}?(?=\s*(?:,|and|\+|with|for|under|below|pls|please|$))/gi,
          ' '
        )
        .replace(/(?:under|below|within|budget)\s*(?:₹|rs\.?|inr)?\s*\d{2,5}/gi, ' ')
        .replace(/\b(?:jain|vegan|non[\s-]?veg|pure\s+veg|veg(?:etarian)?)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const parts = clauseStripped
        .split(/\s*(?:,|\+|&|\band\b|\baur\b|\bwith\b)\s*/i)
        .map((p) => p.trim())
        .filter((p) => p.length >= 2);

      if (parts.length === 1 && hasConstraints) {
        libraryDish = await RecipePlannerService.findInLibrary(parts[0]!, libOpts);
      } else if (parts.length >= 2 && parts.length <= 4) {
        libraryDish = await RecipePlannerService.combineDishesFromLibrary(parts, libOpts);
      }
    }

    if (libraryDish) {
      try {
        const bandMultipliers = await RecipePlannerService.ensureBandCheckForRecipe(
          libraryDish.dishKey,
          requestedServings,
          libraryDish.ingredients,
          libraryDish.bandChecks
        );
        const [userDoc] = await Promise.all([
          isGuest
            ? Promise.resolve(null)
            : UserModel.findById(userId)
                .select('pantryStaples')
                .lean()
                .catch(() => null),
        ]);
        const effectiveExcludes = Array.from(
          new Set([
            ...parsedConstraints.exclude,
            ...(parsedConstraints.diet === 'jain' ? ['onion', 'garlic'] : []),
          ])
        );
        const matchResult = await CatalogMatcherService.matchRecipeToCatalog(
          libraryDish.dishKey,
          libraryDish.dishName,
          libraryDish.ingredients,
          requestedServings,
          {
            servingsBase: libraryDish.servingsBase,
            excludedKeys: effectiveExcludes,
            bandMultipliers,
            userPantryKeys: userDoc?.pantryStaples || [],
            ...(isGuest ? {} : { userId }),
            ...(storeId ? { storeId } : {}),
            lang: resolvedLang,
          }
        );

        const estTotalPaise =
          matchResult.defaultSelectedTotalPaise || matchResult.totalAvailablePaise;
        const budgetComparison = parsedConstraints.budgetPaise
          ? {
              statedBudgetPaise: parsedConstraints.budgetPaise,
              formattedStatedBudget: `₹${(parsedConstraints.budgetPaise / 100).toFixed(0)}`,
              isUnderBudget: estTotalPaise <= parsedConstraints.budgetPaise,
              diffPaise: parsedConstraints.budgetPaise - estTotalPaise,
            }
          : undefined;
        const allergenNotice =
          parsedConstraints.exclude.length > 0 ? copy.allergenNotice : undefined;

        await AiUsageService.recordEvent('library_hit');
        return {
          handled: true,
          source: 'library',
          modelUsed: libraryDish.sourceModel,
          resolvedLanguage: resolvedLang,
          content: copy.matchedDish(libraryDish.dishName, requestedServings, allergenNotice),
          toolCalls: [
            {
              toolName: 'resolveRecipe',
              arguments: { dishName: libraryDish.dishName, servings: requestedServings },
              result: {
                dishName: libraryDish.dishName,
                servings: requestedServings,
                totalIngredients: matchResult.totalIngredientsCount,
                availableCount: matchResult.availableCount,
              },
            },
          ],
          cardType: 'items',
          cardData: this.formatMatchCardData(matchResult, {
            excludedKeys: parsedConstraints.exclude,
            allergenNotice,
            budgetComparison,
          }),
          rehydrateSpec: {
            kind: 'dish',
            dishKey: libraryDish.dishKey,
            dishName: libraryDish.dishName,
            servings: requestedServings,
            excludedKeys: parsedConstraints.exclude,
          },
          sessionStateUpdate: {
            lastDish: libraryDish.dishName,
            lastDishKey: libraryDish.dishKey,
            servings: requestedServings,
            lastItemIds: matchResult.lines.map((l) => l.product?.id).filter(Boolean) as string[],
            excludedIngredientKeys: parsedConstraints.exclude,
            clarificationPending: null,
          },
        };
      } catch (err) {
        logger.warn({ err, dishKey: libraryDish.dishKey }, 'Error matching library dish');
      }
    }

    // ── Unresolved by Layers 1–3 -> Hand off to Layer 4 Cache / Layer 5 Gemini ─
    return { handled: false, source: 'router', content: '' };
  }
}
