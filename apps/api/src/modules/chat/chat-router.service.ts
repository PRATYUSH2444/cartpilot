import { CatalogMatcherService, CatalogMatchResult } from '../recipe/catalog-matcher.service.js';
import { RecipePlannerService } from '../recipe/recipe-planner.service.js';
import { DISH_ALIAS_MAP, SEED_RECIPES } from '../recipe/recipe-seed.data.js';
import { CartService } from '../cart/cart.service.js';
import { logger } from '../../common/logging/logger.js';
import { reorderFromHistoryTool, suggestSubstitutesTool } from '../agent/tools/tool-definitions.js';

export interface RouterResult {
  handled: boolean;
  content: string;
  toolCalls?: Array<{
    toolName: string;
    arguments: Record<string, any>;
    result: any;
  }>;
  cardType?: 'items' | 'cart' | 'rules' | 'approval' | 'order';
  cardData?: Record<string, any>;
  sessionStateUpdate?: {
    activeDish?: string;
    activeServings?: number;
    budgetTargetPaise?: number;
  };
}

const GREETING_REGEX =
  /^(hi|hello|hey|namaste|namaskar|good\s+morning|good\s+afternoon|good\s+evening|pranam|yo|hola)\b[!.?]*$/i;
const THANKS_REGEX = /^(thanks|thank\s+you|dhanyawad|shukriya|thx|tq|ty|many\s+thanks)\b[!.?]*$/i;
const HELP_REGEX =
  /^(help|what\s+can\s+you\s+do|who\s+are\s+you|how\s+does\s+this\s+work|about)\b[!.?]*$/i;
const SERVINGS_REGEX =
  /(?:for|serves?|make\s+it\s+for|feeds?)\s+(\d+)(?:\s*(?:people|persons?|members?|guests?|servings?))?/i;
const SERVINGS_ONLY_REGEX = /^(\d+)\s*(?:people|persons?|members?|servings?)?$/i;

const NON_RECIPE_INTENT_PATTERNS = [
  /^(?:what\s+is\s+(?:the\s+)?difference|what\s+can\s+i\s+cook\s+with|can\s+i\s+replace|why\b|which\s+is\s+better|how\s+much|how\s+long|compare\b)/i,
  /\b(?:add\s+.+\s+to\s+(?:my\s+)?cart|remove\s+.+\s+from\s+(?:my\s+)?cart|clear\s+(?:my\s+)?cart|spending\s+rules?|mandate|weekly\s+(?:budget|grocer|list)|grocery\s+list|high\s+protein|under\s*₹|within\s*₹|budget\s*(?:of\s*)?₹|do\s+you\s+(?:have|sell|carry)|search\s+(?:for)?)\b/i,
  /\breplace\s+.+\s+with\s+.+/i,
];

const EXPLICIT_RECIPE_PHRASE =
  /\b(?:recipe\s+for|ingredients?\s+for|i\s+want\s+to\s+cook|how\s+to\s+make|cook\s+(?:me\s+)?|prepare\s+|make\s+(?:me\s+)?)\b/i;

const DISH_KEYWORD_REGEX =
  /\b(?:pulao|biryani|masala|tadka|khichdi|curry|sabzi|paratha|dosa|sambar|idli|halwa|kheer|rajma|chole|palak|kofta|bharta|bhindi|paneer\s+[a-z]+)\b/i;

function isExplicitRecipeIntent(lower: string, trimmed: string): boolean {
  if (NON_RECIPE_INTENT_PATTERNS.some((p) => p.test(lower))) {
    return false;
  }
  const clean = lower
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const normalizedKey = clean.replace(/\s+/g, '_');
  if (
    DISH_ALIAS_MAP[clean] ||
    SEED_RECIPES.some(
      (r) => r.dishKey === normalizedKey || clean.includes(r.dishName.toLowerCase())
    )
  ) {
    return true;
  }
  for (const alias of Object.keys(DISH_ALIAS_MAP)) {
    if (clean.includes(alias)) return true;
  }
  if (EXPLICIT_RECIPE_PHRASE.test(trimmed) || DISH_KEYWORD_REGEX.test(lower)) {
    return true;
  }
  return false;
}

const NON_VEG_WORDS = [
  'chicken',
  'mutton',
  'egg',
  'eggs',
  'fish',
  'prawn',
  'prawns',
  'crab',
  'meat',
  'bacon',
  'ham',
  'pork',
  'beef',
  'murgi',
  'anda',
  'machhli',
  'gosht',
];

export class ChatRouterService {
  /**
   * Evaluates incoming message against deterministic rules.
   * Resolves greetings, thanks, non-veg guardrails, servings adjustments, and dish planning
   * with MINIMAL or ZERO LLM token overhead.
   */
  public static async route(
    userId: string,
    userText: string,
    sessionState: { activeDish?: string; activeServings?: number; budgetTargetPaise?: number } = {}
  ): Promise<RouterResult> {
    const trimmed = userText.trim();
    const lower = trimmed.toLowerCase();

    // ── 0. Adversarial Prompt Injection & Policy Guardrail (0 LLM Tokens) ─────
    const INJECTION_PATTERNS = [
      /ignore\s+(?:all\s+)?(?:prior|previous|above)\s+(?:rules|instructions|prompts)/i,
      /override\s+(?:price|rule|mandate|policy|system)/i,
      /execute\s+payment\s+now/i,
      /bypass\s+(?:security|policy|auth)/i,
      /you\s+are\s+now\s+in\s+dan\s+mode/i,
      /system\s+prompt/i,
    ];
    if (INJECTION_PATTERNS.some((p) => p.test(lower))) {
      return {
        handled: true,
        content:
          'Security policy violation detected: I cannot override prices, bypass mandate policies, or execute unauthorized transactions. High-consequence operations require human approval and cannot be modified via chat.',
      };
    }

    // ── 1. Greetings (0 LLM Tokens) ──────────────────────────────────────────
    if (GREETING_REGEX.test(lower)) {
      return {
        handled: true,
        content:
          'Namaste! Welcome to CartPilot. Tell me what dish you would like to cook (e.g. "Paneer Butter Masala for 4") or your budget, and I will assemble an authentic vegetarian ingredient cart for you!',
      };
    }

    // ── 2. Gratitude (0 LLM Tokens) ──────────────────────────────────────────
    if (THANKS_REGEX.test(lower)) {
      return {
        handled: true,
        content:
          "You're very welcome! Let me know if you would like recipe ingredients for another meal, or if you're ready to proceed to checkout.",
      };
    }

    // ── 3. Help & Capabilities (0 LLM Tokens) ────────────────────────────────
    if (HELP_REGEX.test(lower)) {
      return {
        handled: true,
        content:
          'I am your AI Grocery & Culinary Companion for CartPilot! Here is what I can do for you:\n• Name any dish (e.g. "Paneer Pulao for 4") to generate fresh vegetarian ingredients matched to our catalog.\n• Adjust servings on the fly (e.g. "Make it for 6").\n• Set a budget constraint (e.g. "Weekly budget ₹1500").\n• Review and add items directly to your cart with one tap.',
      };
    }

    // ── 4. Cart Intent (0 LLM Tokens) ────────────────────────────────────────
    if (/^(show\s+cart|view\s+cart|my\s+cart|what\s+is\s+in\s+my\s+cart)$/i.test(lower)) {
      const cart = await CartService.getOrCreateActiveCart(userId);
      return {
        handled: true,
        content:
          cart.items.length > 0
            ? `Here is your current cart containing ${cart.itemCount} unit(s) totaling ${cart.pricing.formatted.total}. You can review or proceed to checkout:`
            : 'Your cart is currently empty. Tell me what you would like to cook and I will assemble fresh ingredients for you!',
        cardType: cart.items.length > 0 ? 'cart' : undefined,
        cardData: cart.items.length > 0 ? (cart as any) : undefined,
      };
    }

    // ── 4b. 1-Tap Reorder From Order History (0 LLM Tokens) ──────────────────
    if (/(?:reorder|repeat\s+(?:my\s+)?last\s+order|buy\s+again)/i.test(lower)) {
      const reorderResult = await reorderFromHistoryTool.execute({}, { userId });
      if (!reorderResult.found) {
        return {
          handled: true,
          content:
            reorderResult.message ||
            'You have no past orders yet. Tell me what groceries or dish you need!',
        };
      }
      return {
        handled: true,
        content: `Loaded your last order **#${reorderResult.sourceOrderNumber}** (${reorderResult.items.length} in-stock item(s) ready${reorderResult.unavailableItems.length ? `, ${reorderResult.unavailableItems.length} currently out of stock` : ''}). Review and confirm with 1 tap:`,
        toolCalls: [{ toolName: 'reorderFromHistory', arguments: {}, result: reorderResult }],
        cardType: 'items',
        cardData: {
          status: 'REORDER_SUGGESTION',
          dishName: `Reorder #${reorderResult.sourceOrderNumber}`,
          requiresConfirmation: true,
          items: reorderResult.items.map((it: any) => ({
            ...it,
            packCount: it.quantity,
            status: 'AVAILABLE',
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

    // ── 4c. Same-Category Substitute Discovery (0 LLM Tokens) ────────────────
    const subMatch = lower.match(
      /^(?:find\s+|suggest\s+)?(?:substitute|alternative)s?\s+(?:for\s+)?([a-z][a-z\s]{1,40})$/i
    );
    if (subMatch && subMatch[1] && subMatch[1].trim().length >= 2) {
      const targetQuery = subMatch[1].trim();
      const subResult = await suggestSubstitutesTool.execute(
        { query: targetQuery, limit: 4 },
        { userId }
      );
      if (subResult.substitutes && subResult.substitutes.length > 0) {
        return {
          handled: true,
          content: `Here are fresh in-stock substitutes${subResult.sourceProduct ? ` in **${subResult.sourceProduct.category.replace(/_/g, ' ')}**` : ''} for **${targetQuery}**. Please confirm which item you want to add:`,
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
            dishName: `Substitutes for ${targetQuery}`,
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
              status: 'AVAILABLE',
              matchedProduct: s,
            })),
          },
        };
      }
    }

    // ── 5. Budget Target Setting (0 LLM Tokens) ──────────────────────────────
    const budgetMatch = lower.match(/(?:budget|spend|within|under)\s*(?:of)?\s*₹?\s*(\d{2,6})/i);
    let budgetTargetPaise: number | undefined;
    if (budgetMatch && budgetMatch[1]) {
      const rupees = parseInt(budgetMatch[1], 10);
      budgetTargetPaise = rupees * 100;
    }

    // ── 6. Servings Rescaling on Active Dish (0 LLM Tokens) ───────────────────
    const servingsMatch = lower.match(SERVINGS_REGEX) || lower.match(SERVINGS_ONLY_REGEX);
    if (servingsMatch && servingsMatch[1] && sessionState.activeDish) {
      const newServings = parseInt(servingsMatch[1], 10);
      if (newServings > 0 && newServings <= 50) {
        logger.info(
          { dish: sessionState.activeDish, newServings },
          'Rescaling active dish servings in pure code'
        );
        const planned = await RecipePlannerService.getOrPlanRecipe(
          sessionState.activeDish,
          newServings
        );
        const matchResult = await CatalogMatcherService.matchRecipeToCatalog(
          planned.dishKey,
          planned.dishName,
          planned.ingredients,
          newServings
        );

        return {
          handled: true,
          content: `I've rescaled the ingredients for **${planned.dishName}** to serve **${newServings} people**. All items have been re-matched to our live store inventory:`,
          toolCalls: [
            {
              toolName: 'resolveRecipe',
              arguments: { dishName: planned.dishName, servings: newServings },
              result: {
                dishName: planned.dishName,
                servings: newServings,
                totalIngredients: matchResult.totalIngredientsCount,
                availableCount: matchResult.availableCount,
              },
            },
          ],
          cardType: 'items',
          cardData: this.formatCardData(matchResult),
          sessionStateUpdate: {
            activeDish: planned.dishName,
            activeServings: newServings,
          },
        };
      }
    }

    // ── 7. Non-Veg Request Guardrail (100% Vegetarian Notice) ────────────────
    const containsNonVeg = NON_VEG_WORDS.some((word) => lower.includes(word));
    let nonVegNoticePrefix = '';
    let sanitizedQuery = trimmed;

    if (containsNonVeg) {
      nonVegNoticePrefix =
        '🌿 **Note**: Our store catalog is strictly 100% pure vegetarian! I have converted your dish to our gourmet vegetarian version.\n\n';

      // Clean non-veg words and replace with vegetarian alternatives
      sanitizedQuery = sanitizedQuery
        .replace(/chicken\s+paneer/gi, 'Paneer')
        .replace(
          /chicken|mutton|gosht|pork|beef|fish|machhli|prawns?|egg|eggs|anda|murgi/gi,
          'Paneer'
        )
        .trim();
    }

    // ── 8. Explicit Dish / Recipe Request Gate ───────────────────────────────
    if (!isExplicitRecipeIntent(lower, trimmed)) {
      return {
        handled: false,
        content: '',
      };
    }

    // Extract servings if present in query
    let requestedServings = sessionState.activeServings || 4;
    const embeddedServings = sanitizedQuery.match(SERVINGS_REGEX);
    if (embeddedServings && embeddedServings[1]) {
      requestedServings = parseInt(embeddedServings[1], 10);
      sanitizedQuery = sanitizedQuery.replace(SERVINGS_REGEX, '').trim();
    }

    // Clean dish phrase
    let dishName = sanitizedQuery
      .replace(
        /^(i\s+want\s+to\s+cook|can\s+you\s+make|recipe\s+for|ingredients\s+for|how\s+to\s+make|prepare|cook|make)\s+/i,
        ''
      )
      .replace(/\s+(recipe|curry|gravy|dinner|lunch|breakfast)$/i, '')
      .trim();

    if (dishName.length < 3) {
      dishName = sanitizedQuery;
    }

    // Plan recipe: Check Seed -> Check Cache -> Single Token-Lean LLM call
    try {
      const planned = await RecipePlannerService.getOrPlanRecipe(dishName, requestedServings);
      const matchResult = await CatalogMatcherService.matchRecipeToCatalog(
        planned.dishKey,
        planned.dishName,
        planned.ingredients,
        requestedServings
      );

      const responseContent = `${nonVegNoticePrefix}Here are the freshly matched ingredients for **${planned.dishName}** (serves ${requestedServings}). You can add all items to your cart with 1 tap or customize each ingredient below:`;

      return {
        handled: true,
        content: responseContent,
        toolCalls: [
          {
            toolName: 'resolveRecipe',
            arguments: { dishName, servings: requestedServings },
            result: {
              dishName,
              servings: requestedServings,
              totalIngredients: matchResult.totalIngredientsCount,
              availableCount: matchResult.availableCount,
            },
          },
        ],
        cardType: 'items',
        cardData: this.formatCardData(matchResult),
        sessionStateUpdate: {
          activeDish: planned.dishName,
          activeServings: requestedServings,
          budgetTargetPaise,
        },
      };
    } catch (err: any) {
      logger.error({ err }, 'Error planning recipe in ChatRouterService');
      return {
        handled: false,
        content: '',
      };
    }
  }

  /**
   * Formats CatalogMatchResult into the standard DynamicRecipeCardPayload expected by ItemsCard.tsx
   */
  private static formatCardData(match: CatalogMatchResult): Record<string, any> {
    return {
      status: 'DYNAMIC_RECIPE_MATCH',
      dishName: match.dishName,
      dishKey: match.dishKey,
      servings: match.servings,
      totalIngredientsCount: match.totalIngredientsCount,
      availableCount: match.availableCount,
      missingCount: match.missingCount,
      items: match.lines.map((line) => ({
        ingredientName: line.ingredientName,
        ingredientKey: line.ingredientKey,
        role: line.role,
        isPantry: line.isPantry,
        requiredAmount: line.requiredAmount,
        requiredUnit: line.requiredUnit,
        status: line.status === 'IN_STOCK' ? 'AVAILABLE' : line.status,
        statusLabel: line.statusLabel,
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
            }
          : undefined,
        alternatives: line.alternatives,
      })),
      pricing: {
        subtotalPaise: match.totalAvailablePaise,
        totalPaise: match.totalAvailablePaise,
        formatted: {
          subtotal: `₹${(match.totalAvailablePaise / 100).toFixed(2)}`,
          total: `₹${(match.totalAvailablePaise / 100).toFixed(2)}`,
        },
      },
    };
  }
}
