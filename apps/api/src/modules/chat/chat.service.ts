import mongoose from 'mongoose';
import { ChatSessionModel, IChatSession } from './chat-session.model.js';
import { ChatMessageModel, IChatMessage, ICardRehydrateSpec } from './chat-message.model.js';
import { AiOrchestratorService, AiProgressStage } from '../ai/ai-orchestrator.service.js';
import { ChatRouterService } from './chat-router.service.js';
import { RecipePlannerService } from '../recipe/recipe-planner.service.js';
import { RecipePlanModel } from '../recipe/recipe-plan.model.js';
import { PlanModel } from '../recipe/plan.model.js';
import { CatalogMatcherService } from '../recipe/catalog-matcher.service.js';
import { ProductModel } from '../catalog/product.model.js';
import { UserModel } from '../users/user.model.js';
import { RealtimeService } from '../realtime/websocket.service.js';
import {
  RecalculateCardInput,
  AddCardToCartInput,
  PantryHaveInput,
  ReportRecipeInput,
  SelectChatAddressInput,
  ProceedAddressInput,
  GuestRecalculateCardInput,
  GuestAddCardToCartInput,
} from './chat.schema.js';
import { AddressService } from '../users/address.service.js';
import { MapsService } from '../location/maps.service.js';
import { MandateModel } from '../mandates/mandate.model.js';
import { OrderModel } from '../orders/order.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { ApprovalModel } from '../approvals/approval.model.js';
import { CartModel } from '../cart/cart.model.js';
import { CartService } from '../cart/cart.service.js';
import {
  AppError,
  NotFoundError,
  BadRequestError,
  ForbiddenError,
} from '../../common/errors/app-error.js';
import { logger } from '../../common/logging/logger.js';

export interface ChatSessionDetails {
  session: IChatSession;
  messages: IChatMessage[];
}

export interface SendMessageResponse {
  userMessage: IChatMessage;
  agentMessage: IChatMessage;
}

export class ChatService {
  private static assertOwner(session: IChatSession, userId: string): void {
    if (!session.userId || session.userId.toString() !== userId) {
      throw new ForbiddenError('You do not have access to this chat session');
    }
  }

  private static assertGuestOwner(session: IChatSession, guestToken: string): void {
    if (!session.guestToken || session.guestToken !== guestToken) {
      throw new ForbiddenError('You do not have access to this guest chat session');
    }
  }

  /**
   * Creates a new conversational shopping session for the user.
   */
  public static async createSession(userId: string, title?: string): Promise<IChatSession> {
    const userObjectId = new mongoose.Types.ObjectId(userId);

    const session = await ChatSessionModel.create({
      userId: userObjectId,
      title: title || 'New Grocery Shopping Session',
    });

    // Read user's real mandate configuration for welcome rules card
    const mandate = await MandateModel.findOne({ userId: userObjectId, isActive: true });

    // Create initial welcome message with actual mandate limits
    await ChatMessageModel.create({
      sessionId: session._id,
      userId: userObjectId,
      sender: 'AGENT',
      content:
        "I'm CartPilot. Tell me what you're cooking or what groceries you need, and I'll build your cart. Nothing is ordered until you approve.",
      cardType: 'rules',
      cardData: {
        autoApproveUpToPaise: mandate ? mandate.autoApproveUpToPaise : 30000,
        maxOrderAmountPaise: mandate ? mandate.maxOrderAmountPaise : 100000,
        perOrderCapPaise: mandate
          ? mandate.perOrderCapPaise || mandate.maxOrderAmountPaise
          : 100000,
        dailyBudgetPaise: mandate ? mandate.dailyBudgetPaise : 150000,
        dailyCapPaise: mandate ? mandate.dailyCapPaise || mandate.dailyBudgetPaise : 150000,
        requireExplicitApproval: mandate ? mandate.requireExplicitApproval : false,
      },
    });

    return session;
  }

  /**
   * Retrieves all chat sessions belonging to the user.
   */
  public static async getUserSessions(
    userId: string,
    includeArchived = false
  ): Promise<IChatSession[]> {
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const filter: any = { userId: userObjectId };
    if (!includeArchived) {
      filter.isArchived = { $ne: true };
    }
    const sessions = await ChatSessionModel.find(filter).sort({ updatedAt: -1 });
    return sessions;
  }

  /**
   * Updates a session's title or archived status, enforcing user ownership.
   */
  public static async updateSession(
    sessionId: string,
    userId: string,
    updates: { title?: string; isArchived?: boolean }
  ): Promise<IChatSession> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }

    const session = await ChatSessionModel.findById(sessionId);
    if (!session) {
      throw new NotFoundError('Chat session not found');
    }

    this.assertOwner(session, userId);

    if (updates.title !== undefined) {
      session.title = updates.title.trim();
    }
    if (updates.isArchived !== undefined) {
      session.isArchived = updates.isArchived;
    }

    session.updatedAt = new Date();
    await session.save();
    return session;
  }

  /**
   * Deletes a chat session and cascades deletion of its messages, enforcing user ownership.
   */
  public static async deleteSession(sessionId: string, userId: string): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }

    const session = await ChatSessionModel.findById(sessionId);
    if (!session) {
      throw new NotFoundError('Chat session not found');
    }

    this.assertOwner(session, userId);

    await ChatMessageModel.deleteMany({ sessionId: session._id });
    await ChatSessionModel.findByIdAndDelete(session._id);
  }

  /**
   * Retrieves a specific session and its full message history, enforcing ownership.
   */
  public static async getSessionWithMessages(
    sessionId: string,
    userId: string
  ): Promise<ChatSessionDetails> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }

    const session = await ChatSessionModel.findById(sessionId);
    if (!session) {
      throw new NotFoundError('Chat session not found');
    }

    this.assertOwner(session, userId);

    const messages = await ChatMessageModel.find({ sessionId: session._id })
      .sort({ createdAt: 1 })
      .lean();

    // Authoritatively rehydrate server-owned card data from real database resources
    for (const msg of messages) {
      if (msg.resourceType && msg.resourceId) {
        try {
          if (msg.resourceType === 'order') {
            const order = await OrderModel.findById(msg.resourceId).lean();
            if (order) {
              msg.cardData = {
                orderId: order._id,
                orderNumber: order.orderNumber,
                status: order.status,
                totalPaise: order.pricingSnapshot.totalPaise,
                itemsCount: order.items.length,
                placedAt: order.placedAt,
                items: order.items,
                pricingSnapshot: order.pricingSnapshot,
                deliveryNote: order.deliveryNote,
                shippingAddressSnapshot: order.shippingAddressSnapshot,
                _id: order._id,
              };
            }
          } else if (msg.resourceType === 'payment') {
            const payment = await PaymentModel.findOne({
              $or: [{ _id: msg.resourceId }, { orderId: msg.resourceId }],
            }).lean();
            if (payment) {
              msg.cardData = {
                paymentId: payment._id,
                orderId: payment.orderId,
                gatewayOrderId: payment.gatewayOrderId,
                gatewayPaymentId: payment.gatewayPaymentId,
                amountPaise: payment.amountPaise,
                status: payment.status,
              };
            }
          } else if (msg.resourceType === 'approval') {
            const approval = await ApprovalModel.findById(msg.resourceId).lean();
            if (approval) {
              msg.cardData = {
                approvalId: approval._id,
                cartId: approval.cartId,
                status: approval.status,
                calculatedTotalPaise: approval.calculatedTotalPaise,
                approvalHash: approval.approvalHash,
              };
            }
          } else if (msg.resourceType === 'rules') {
            const mandate = await MandateModel.findById(msg.resourceId).lean();
            if (mandate) {
              msg.cardData = {
                mandateId: mandate._id,
                version: mandate.version,
                autoApproveUpToPaise: mandate.autoApproveUpToPaise,
                perOrderCapPaise: (mandate as any).perOrderCapPaise || mandate.maxOrderAmountPaise,
                dailyCapPaise: (mandate as any).dailyCapPaise || mandate.dailyBudgetPaise,
              };
            }
          } else if (msg.resourceType === 'cart') {
            const cart = await CartModel.findById(msg.resourceId);
            if (cart) {
              const builtCart = await CartService.buildCartResponse(cart);
              msg.cardData = {
                cartId: cart._id,
                version: builtCart.version,
                itemsCount: builtCart.itemCount,
                itemCount: builtCart.itemCount,
                items: builtCart.items,
                pricing: builtCart.pricing,
                totalPaise: builtCart.pricing.totalPaise,
                deliveryNote: builtCart.deliveryNote,
              };
            }
          }
        } catch (e) {
          logger.warn({ err: e, msgId: msg._id }, 'Error rehydrating card resource');
        }
      } else if (msg.cardType === 'items' && msg.rehydrateSpec) {
        // Rehydrate live catalog prices & stock from MongoDB (never serve stale cached price/stock)
        try {
          if (msg.rehydrateSpec.kind === 'dish' && msg.rehydrateSpec.dishKey) {
            const recipe = await RecipePlannerService.findInLibrary(msg.rehydrateSpec.dishKey);
            if (recipe) {
              const match = await CatalogMatcherService.matchRecipeToCatalog(
                recipe.dishKey,
                msg.rehydrateSpec.dishName || recipe.dishName,
                recipe.ingredients,
                msg.rehydrateSpec.servings || recipe.servingsBase || 4,
                {
                  servingsBase: recipe.servingsBase,
                  excludedKeys: msg.rehydrateSpec.excludedKeys || [],
                  overrides: msg.rehydrateSpec.overrides || {},
                  includePantryByDefault: Boolean(msg.rehydrateSpec.includePantry),
                }
              );
              msg.cardData = ChatRouterService.formatMatchCardData(match, {
                excludedKeys: msg.rehydrateSpec.excludedKeys || [],
                includePantry: Boolean(msg.rehydrateSpec.includePantry),
              });
            }
          } else if (
            msg.rehydrateSpec.kind === 'products' &&
            Array.isArray(msg.rehydrateSpec.productIds) &&
            msg.rehydrateSpec.productIds.length > 0
          ) {
            const liveProducts = await ProductModel.find({
              _id: { $in: msg.rehydrateSpec.productIds },
              isActive: true,
              approvalStatus: 'APPROVED',
            }).lean();
            const liveMap = new Map(liveProducts.map((p) => [p._id.toString(), p]));
            const qtyMap = msg.rehydrateSpec.quantities || {};
            const refreshedLines = msg.rehydrateSpec.productIds
              .map((pid) => {
                const p = liveMap.get(pid);
                if (!p) return null;
                const packCount = Math.max(1, Number(qtyMap[pid] || 1));
                const subtotalPaise = p.pricePaise * (p.availableStock > 0 ? packCount : 0);
                return {
                  ingredientKey: pid,
                  ingredientName: p.name,
                  role: 'core' as const,
                  isPantry: false,
                  defaultSelected: p.availableStock > 0,
                  requiredAmount: packCount,
                  requiredUnit: 'piece',
                  status:
                    p.availableStock <= 0
                      ? ('OUT_OF_STOCK' as const)
                      : p.availableStock <= 5
                        ? ('LOW_STOCK' as const)
                        : ('IN_STOCK' as const),
                  statusLabel:
                    p.availableStock <= 0
                      ? 'Out of stock'
                      : p.availableStock <= 5
                        ? `Only ${p.availableStock} left`
                        : 'In stock',
                  matchMethod: 'canonical_alias' as const,
                  packCount,
                  subtotalPaise,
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
                };
              })
              .filter((x): x is NonNullable<typeof x> => Boolean(x));

            const totalAvailablePaise = refreshedLines.reduce(
              (acc, l) => acc + (l.status !== 'OUT_OF_STOCK' ? l.subtotalPaise : 0),
              0
            );
            msg.cardData = ChatRouterService.formatMatchCardData({
              dishKey: msg.rehydrateSpec.dishKey || 'catalog_items',
              dishName: msg.rehydrateSpec.dishName || 'Grocery Items',
              servings: 1,
              servingsBase: 1,
              totalIngredientsCount: refreshedLines.length,
              availableCount: refreshedLines.filter((l) => l.status !== 'OUT_OF_STOCK').length,
              missingCount: refreshedLines.filter((l) => l.status === 'OUT_OF_STOCK').length,
              lines: refreshedLines,
              unmatchedKeys: [],
              totalAvailablePaise,
              coreTotalPaise: totalAvailablePaise,
              defaultSelectedTotalPaise: totalAvailablePaise,
            });
          }
        } catch (e) {
          logger.warn({ err: e, msgId: msg._id }, 'Error rehydrating AI dish/product card');
        }
      }
    }

    if (session.activeState?.stage === 'ADDRESS') {
      const addressCard = await ChatRouterService.buildAddressCardData({
        userId,
        selectedAddressId: session.activeState.selectedAddressId,
        selectedDeliverySlot: session.activeState.selectedDeliverySlot,
      }).catch(() => null);
      if (addressCard) {
        for (let idx = messages.length - 1; idx >= 0; idx--) {
          if (messages[idx]?.cardType === 'address') {
            messages[idx]!.cardData = {
              ...(messages[idx]!.cardData || {}),
              ...addressCard,
            };
            break;
          }
        }
      }
    }

    return {
      session,
      messages: messages as any,
    };
  }

  /**
   * Opens or gets the active guest chat session scoped strictly to guestToken.
   */
  public static async getOrCreateGuestSession(guestToken: string): Promise<ChatSessionDetails> {
    const cleanGuest = guestToken.trim();
    if (!cleanGuest || cleanGuest.length < 12) {
      throw new BadRequestError('Valid guestToken is required');
    }

    let session = await ChatSessionModel.findOne({ guestToken: cleanGuest }).sort({
      updatedAt: -1,
    });
    if (!session) {
      session = await ChatSessionModel.create({
        guestToken: cleanGuest,
        title: 'Guest Grocery Session',
      });
      await ChatMessageModel.create({
        sessionId: session._id,
        guestToken: cleanGuest,
        sender: 'AGENT',
        content:
          "I'm CartPilot. Tell me what you want to cook or need—plan freely and verify your phone when ready to order.",
        cardType: 'rules',
        cardData: {
          autoApproveUpToPaise: 30000,
          maxOrderAmountPaise: 100000,
          perOrderCapPaise: 100000,
          dailyBudgetPaise: 150000,
          dailyCapPaise: 150000,
          requireExplicitApproval: false,
        },
      });
    }

    const messages = await ChatMessageModel.find({ sessionId: session._id })
      .sort({ createdAt: 1 })
      .lean();
    return {
      session,
      messages: messages as any,
    };
  }

  /**
   * Sends a user message through the 6-layer grounded AI pipeline and persists both turns.
   */
  public static async sendMessage(
    sessionId: string,
    userId: string,
    content: string,
    onProgress?: (stage: AiProgressStage, label: string) => void
  ): Promise<SendMessageResponse> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }

    const session = await ChatSessionModel.findById(sessionId);
    if (!session) {
      throw new NotFoundError('Chat session not found');
    }

    this.assertOwner(session, userId);

    return this.executeMessageTurn(session, { userId }, content, onProgress);
  }

  public static async sendGuestMessage(
    guestToken: string,
    content: string,
    sessionId?: string
  ): Promise<SendMessageResponse & { sessionId: string }> {
    const cleanGuest = guestToken.trim();
    if (!cleanGuest || cleanGuest.length < 12) {
      throw new BadRequestError('Valid guestToken is required');
    }
    let session: IChatSession | null =
      sessionId && mongoose.Types.ObjectId.isValid(sessionId)
        ? await ChatSessionModel.findById(sessionId)
        : null;
    if (session) {
      this.assertGuestOwner(session, cleanGuest);
    } else {
      const details = await this.getOrCreateGuestSession(cleanGuest);
      session = details.session;
    }

    const res = await this.executeMessageTurn(session, { guestToken: cleanGuest }, content);
    return {
      ...res,
      sessionId: session._id.toString(),
    };
  }

  private static async executeMessageTurn(
    session: IChatSession,
    owner: { userId?: string; guestToken?: string },
    content: string,
    onProgress?: (stage: AiProgressStage, label: string) => void
  ): Promise<SendMessageResponse> {
    const isGuest = Boolean(owner.guestToken) || !owner.userId;
    const userObjectId = owner.userId ? new mongoose.Types.ObjectId(owner.userId) : undefined;
    const sessionId = session._id.toString();

    const userMessage = await ChatMessageModel.create({
      sessionId: session._id,
      ...(userObjectId ? { userId: userObjectId } : { guestToken: owner.guestToken }),
      sender: 'USER',
      content: content.trim(),
    });

    if (
      session.title === 'New Grocery Shopping Session' ||
      session.title === 'Guest Grocery Session'
    ) {
      const summaryTitle = content.length > 32 ? content.substring(0, 32) + '...' : content;
      session.title = summaryTitle;
    }

    const rawActiveState = session.activeState
      ? typeof (session.activeState as any).toObject === 'function'
        ? (session.activeState as any).toObject()
        : { ...(session.activeState as any) }
      : {};
    let baseState = { ...rawActiveState };
    if (!baseState.lastDish) {
      const lastCardMsg: any = await ChatMessageModel.findOne({
        sessionId: session._id,
        cardType: 'items',
      })
        .sort({ createdAt: -1, _id: -1 })
        .lean();
      if (lastCardMsg?.cardData?.dishName) {
        baseState = {
          ...baseState,
          lastDish: lastCardMsg.cardData.dishName,
          lastDishKey:
            lastCardMsg.cardData.dishKey ||
            String(lastCardMsg.cardData.dishName).toLowerCase().replace(/\s+/g, '_'),
          servings: lastCardMsg.cardData.servings,
        };
      }
    }

    const wsRealtime = RealtimeService.getInstance();
    const result = await AiOrchestratorService.processUserMessage({
      userId: owner.userId,
      guestToken: owner.guestToken,
      sessionId,
      text: content,
      sessionState: baseState,
      lastMessageHash: session.lastMessageHash,
      lastMessageAt: session.lastMessageAt,
      onProgress: (stage, label) => {
        onProgress?.(stage, label);
        if (!isGuest && owner.userId) {
          wsRealtime.emitToUser(owner.userId, 'ai:progress', { sessionId, stage, label });
        }
      },
    });

    if (result.sessionStateUpdate) {
      session.activeState = {
        ...baseState,
        ...result.sessionStateUpdate,
      };
      if (result.sessionStateUpdate.activePlanId) {
        session.activePlanId = result.sessionStateUpdate.activePlanId;
      }
      if (result.sessionStateUpdate.activePlanVersion) {
        session.activePlanVersion = result.sessionStateUpdate.activePlanVersion;
      }
    }
    if (result.source !== 'guard') {
      session.lastMessageHash = result.messageHash;
      session.lastMessageAt = new Date();
    }
    session.updatedAt = new Date();
    await session.save();

    const agentMessage = await ChatMessageModel.create({
      sessionId: session._id,
      ...(userObjectId ? { userId: userObjectId } : { guestToken: owner.guestToken }),
      sender: 'AGENT',
      content: result.content,
      source: result.source,
      modelUsed: result.modelUsed,
      toolCalls: result.toolCalls && result.toolCalls.length > 0 ? result.toolCalls : undefined,
      cardType: result.cardType,
      cardData: result.cardData,
      rehydrateSpec: result.rehydrateSpec,
      resourceType: result.resourceType,
      resourceId: result.resourceId ? new mongoose.Types.ObjectId(result.resourceId) : undefined,
    });

    if (!isGuest && owner.userId) {
      wsRealtime.emitToUser(owner.userId, 'chat:updated', {
        sessionId,
        messageId: agentMessage._id.toString(),
      });
    }

    return {
      userMessage,
      agentMessage,
    };
  }

  public static async recalculateCard(
    sessionId: string,
    userId: string,
    input: RecalculateCardInput
  ) {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }
    const session = await ChatSessionModel.findById(sessionId);
    if (!session) throw new NotFoundError('Chat session not found');
    this.assertOwner(session, userId);
    return this.executeRecalculateCard(session, { userId }, input);
  }

  public static async recalculateGuestCard(guestToken: string, input: GuestRecalculateCardInput) {
    const cleanGuest = guestToken.trim();
    if (!cleanGuest || cleanGuest.length < 12) {
      throw new BadRequestError('Valid guestToken is required');
    }
    const session =
      input.sessionId && mongoose.Types.ObjectId.isValid(input.sessionId)
        ? await ChatSessionModel.findById(input.sessionId)
        : await ChatSessionModel.findOne({ guestToken: cleanGuest }).sort({ updatedAt: -1 });
    if (!session) throw new NotFoundError('Guest chat session not found');
    this.assertGuestOwner(session, cleanGuest);
    return this.executeRecalculateCard(session, { guestToken: cleanGuest }, input);
  }

  /**
   * Authoritatively recalculates a recipe card (servings, pantry toggle, substitute override, exclusions)
   * directly against MongoDB recipes + catalog stock (0 LLM tokens).
   */
  private static async executeRecalculateCard(
    session: IChatSession,
    owner: { userId?: string; guestToken?: string },
    input: RecalculateCardInput
  ): Promise<{
    cardData: Record<string, any>;
    rehydrateSpec: ICardRehydrateSpec;
    messageId?: string;
  }> {
    const isGuest = Boolean(owner.guestToken) || !owner.userId;
    const sessionId = session._id.toString();

    const recipe = await RecipePlannerService.findInLibrary(input.dishKey);
    if (!recipe) {
      throw new NotFoundError(`Recipe not found for "${input.dishKey}"`);
    }

    const [bandMultipliers, userDoc] = await Promise.all([
      RecipePlannerService.ensureBandCheckForRecipe(
        recipe.dishKey,
        input.servings,
        recipe.ingredients,
        recipe.bandChecks
      ),
      isGuest
        ? Promise.resolve(null)
        : UserModel.findById(owner.userId)
            .select('pantryStaples')
            .lean()
            .catch(() => null),
    ]);

    const match = await CatalogMatcherService.matchRecipeToCatalog(
      recipe.dishKey,
      input.dishName || recipe.dishName,
      recipe.ingredients,
      input.servings,
      {
        servingsBase: recipe.servingsBase,
        excludedKeys: input.excludedKeys || [],
        overrides: input.overrides || {},
        includePantryByDefault: Boolean(input.includePantry),
        bandMultipliers,
        userPantryKeys: userDoc?.pantryStaples || [],
        ...(isGuest ? {} : { userId: owner.userId }),
      }
    );

    const planMeta = await RecipePlannerService.savePlanVersion({
      planId: session.activePlanId,
      sessionId,
      ...(isGuest ? { guestToken: owner.guestToken } : { userId: owner.userId }),
      stage: 'PLANNING',
      intent: 'modify',
      dishes: [recipe.dishName],
      servings: input.servings,
      constraints: { exclude: input.excludedKeys || [] },
      items: match.lines.map((l) => ({
        ingredientId: l.ingredientId,
        key: l.ingredientKey,
        name: l.ingredientName,
        dish: l.dish,
        scaledQty: l.requiredAmount,
        unit: l.requiredUnit,
        scaling: l.scaling || 'linear',
        role: l.role,
        section: l.section || (l.isPantry ? 'check_kitchen' : 'to_buy'),
        checked: l.defaultSelected,
        outlierFlag: l.outlierFlag,
        outlierNote: l.outlierNote,
        productId: l.product?.id,
        packCount: l.packCount,
        unitPricePaise: l.product?.unitPricePaise,
      })),
      outlierWarnings: match.outlierWarnings || [],
    }).catch(() => undefined);

    const cardData = ChatRouterService.formatMatchCardData(match, {
      excludedKeys: input.excludedKeys || [],
      includePantry: Boolean(input.includePantry),
      planId: planMeta?.planId,
      planVersion: planMeta?.version,
    });

    const rehydrateSpec: ICardRehydrateSpec = {
      kind: 'dish',
      dishKey: recipe.dishKey,
      dishName: recipe.dishName,
      servings: input.servings,
      excludedKeys: input.excludedKeys || [],
      includePantry: Boolean(input.includePantry),
      overrides: input.overrides || {},
    };

    if (planMeta) {
      session.activePlanId = planMeta.planId;
      session.activePlanVersion = planMeta.version;
    }
    session.activeState = {
      ...(session.activeState ? (session.activeState as any) : {}),
      lastDish: recipe.dishName,
      lastDishKey: recipe.dishKey,
      servings: input.servings,
      ...(planMeta ? { activePlanId: planMeta.planId, activePlanVersion: planMeta.version } : {}),
      excludedIngredientKeys: input.excludedKeys || [],
      clarificationPending: null,
    };
    session.updatedAt = new Date();
    await session.save();

    if (input.messageId && mongoose.Types.ObjectId.isValid(input.messageId)) {
      await ChatMessageModel.findOneAndUpdate(
        {
          _id: new mongoose.Types.ObjectId(input.messageId),
          sessionId: session._id,
          ...(isGuest
            ? { guestToken: owner.guestToken }
            : { userId: new mongoose.Types.ObjectId(owner.userId) }),
        },
        {
          $set: {
            cardData,
            rehydrateSpec,
            content: `${match.dishName} (${input.servings} servings) — ${match.availableCount} of ${match.totalIngredientsCount} items available in store.`,
          },
        }
      );
    }

    if (!isGuest && owner.userId) {
      RealtimeService.getInstance().emitToUser(owner.userId, 'chat:updated', { sessionId });
    }

    return {
      cardData,
      rehydrateSpec,
      messageId: input.messageId,
    };
  }

  public static async addCardItemsToCart(
    sessionId: string,
    userId: string,
    input: AddCardToCartInput
  ) {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }
    const session = await ChatSessionModel.findById(sessionId);
    if (!session) throw new NotFoundError('Chat session not found');
    this.assertOwner(session, userId);
    return this.executeAddCardItemsToCart(session, { userId }, input);
  }

  public static async addGuestCardItemsToCart(guestToken: string, input: GuestAddCardToCartInput) {
    const cleanGuest = guestToken.trim();
    if (!cleanGuest || cleanGuest.length < 12) {
      throw new BadRequestError('Valid guestToken is required');
    }
    let session: IChatSession | null =
      input.sessionId && mongoose.Types.ObjectId.isValid(input.sessionId)
        ? await ChatSessionModel.findById(input.sessionId)
        : await ChatSessionModel.findOne({ guestToken: cleanGuest }).sort({ updatedAt: -1 });
    if (!session) {
      const details = await this.getOrCreateGuestSession(cleanGuest);
      session = details.session;
    } else {
      this.assertGuestOwner(session, cleanGuest);
    }
    return this.executeAddCardItemsToCart(session, { guestToken: cleanGuest }, input);
  }

  /**
   * Adds selected card items to the active cart using transactional CartService.
   * Captures previousQuantities per product so the UI can cleanly Undo the bulk add.
   */
  private static async executeAddCardItemsToCart(
    session: IChatSession,
    owner: { userId?: string; guestToken?: string },
    input: AddCardToCartInput
  ): Promise<{
    cart: Awaited<ReturnType<typeof CartService.getOrCreateActiveCart>>;
    added: Array<{ productId: string; quantity: number; previousQty: number }>;
    skipped: Array<{ productId: string; reason: string }>;
    previousQuantities: Record<string, number>;
  }> {
    const isGuest = Boolean(owner.guestToken) || !owner.userId;

    if (
      input.planId &&
      input.planVersion &&
      session.activePlanId === input.planId &&
      session.activePlanVersion &&
      input.planVersion < session.activePlanVersion
    ) {
      const latestPlan = await PlanModel.findOne({
        planId: input.planId,
        version: session.activePlanVersion,
      }).lean();
      throw new AppError(
        `This recipe card (v${input.planVersion}) is outdated; please use v${session.activePlanVersion}.`,
        409,
        'STALE_PLAN_CARD',
        {
          planId: input.planId,
          submittedVersion: input.planVersion,
          latestVersion: session.activePlanVersion,
          latestPlan,
        }
      );
    }

    const initialCart = isGuest
      ? await CartService.getOrCreateGuestCart(owner.guestToken!)
      : await CartService.getOrCreateActiveCart(owner.userId!);
    const prevQtyMap = new Map<string, number>(
      initialCart.items.map((it) => [it.productId.toString(), it.quantity])
    );

    const added: Array<{ productId: string; quantity: number; previousQty: number }> = [];
    const skipped: Array<{ productId: string; reason: string }> = [];
    const previousQuantities: Record<string, number> = {};

    for (const item of input.items) {
      const prevQty = prevQtyMap.get(item.productId) || 0;
      previousQuantities[item.productId] = prevQty;
      try {
        if (isGuest) {
          await CartService.addGuestItem(owner.guestToken!, item.productId, item.quantity);
        } else {
          await CartService.addItem(owner.userId!, item.productId, item.quantity);
        }
        added.push({
          productId: item.productId,
          quantity: item.quantity,
          previousQty: prevQty,
        });
      } catch (err: any) {
        skipped.push({
          productId: item.productId,
          reason: err?.message || 'Unable to add item',
        });
      }
    }

    const finalCart = isGuest
      ? await CartService.getOrCreateGuestCart(owner.guestToken!)
      : await CartService.getOrCreateActiveCart(owner.userId!);
    if (!isGuest && owner.userId) {
      RealtimeService.getInstance().emitCartUpdated(owner.userId, finalCart);
    }

    if (added.length > 0) {
      session.activeState = {
        ...(session.activeState ? (session.activeState as any) : {}),
        stage: 'CART',
        lastItemIds: added.map((a) => a.productId),
      };
      session.updatedAt = new Date();
      await session.save();
      if (session.activePlanId && session.activePlanVersion) {
        await PlanModel.updateOne(
          { planId: session.activePlanId, version: session.activePlanVersion },
          { $set: { stage: 'CART' } }
        ).catch(() => {});
      }
    }

    return {
      cart: finalCart,
      added,
      skipped,
      previousQuantities,
    };
  }

  /**
   * Transitions the active chat session to the ADDRESS stage and appends an interactive address card.
   */
  public static async openAddressStep(
    sessionId: string,
    userId: string,
    input?: ProceedAddressInput
  ): Promise<{ message: IChatMessage; cardData: Record<string, any> }> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }
    const session = await ChatSessionModel.findById(sessionId);
    if (!session) throw new NotFoundError('Chat session not found');
    this.assertOwner(session, userId);

    const cart = await CartService.getOrCreateActiveCart(userId);
    if (cart.items.length === 0) {
      throw new BadRequestError(
        'Your cart is empty. Add items before selecting a delivery address.'
      );
    }

    const cardData = await ChatRouterService.buildAddressCardData({
      userId,
      pincodeQuery: input?.pincode,
      lat: input?.lat,
      lng: input?.lng,
      selectedAddressId: session.activeState?.selectedAddressId,
      selectedDeliverySlot: session.activeState?.selectedDeliverySlot,
    });

    session.activeState = {
      ...(session.activeState ? (session.activeState as any) : {}),
      stage: 'ADDRESS',
    };
    session.updatedAt = new Date();
    await session.save();

    if (session.activePlanId && session.activePlanVersion) {
      await PlanModel.updateOne(
        { planId: session.activePlanId, version: session.activePlanVersion },
        { $set: { stage: 'ADDRESS' } }
      ).catch(() => {});
    }

    const message = await ChatMessageModel.create({
      sessionId: session._id,
      userId: new mongoose.Types.ObjectId(userId),
      sender: 'AGENT',
      content: `Choose a delivery address and next-day delivery slot (${cart.itemCount} items, ${cart.pricing.formatted.total}):`,
      source: 'router',
      cardType: 'address',
      cardData,
    });

    RealtimeService.getInstance().emitToUser(userId, 'chat:updated', {
      sessionId,
      messageId: message._id.toString(),
    });

    return { message, cardData };
  }

  /**
   * Confirms or creates a serviceable delivery address & slot directly inside the active chat session.
   */
  public static async selectChatAddress(
    sessionId: string,
    userId: string,
    input: SelectChatAddressInput
  ): Promise<{
    address?: any;
    deliverySlot: string;
    cardData: Record<string, any>;
    stage: 'ADDRESS';
  }> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }
    const session = await ChatSessionModel.findById(sessionId);
    if (!session) throw new NotFoundError('Chat session not found');
    this.assertOwner(session, userId);

    let chosenAddress: any = undefined;
    if (input.newAddress) {
      const user = await UserModel.findById(userId).select('name phone').lean();
      chosenAddress = await AddressService.createAddress(userId, {
        fullName: input.newAddress.fullName || user?.name || 'CartPilot Shopper',
        phone: input.newAddress.phone || user?.phone || '',
        houseFlat: input.newAddress.houseFlat,
        apartmentStreet: input.newAddress.apartmentStreet,
        areaLocality: input.newAddress.areaLocality,
        landmark: input.newAddress.landmark,
        city: input.newAddress.city,
        state: input.newAddress.state,
        pincode: input.newAddress.pincode,
        addressType: input.newAddress.addressType || 'HOME',
        latitude: input.newAddress.latitude,
        longitude: input.newAddress.longitude,
        isDefault: true,
      });
    } else if (input.addressId) {
      chosenAddress = await AddressService.getAddressById(input.addressId, userId);
    }

    if (chosenAddress) {
      const check = await MapsService.checkServiceability(
        chosenAddress.latitude,
        chosenAddress.longitude,
        chosenAddress.pincode
      );
      if (!check.isServiceable) {
        throw new BadRequestError(
          check.message ||
            `Delivery is not available yet for PIN ${chosenAddress.pincode}. Please choose another address.`
        );
      }
    }

    const slotLabel =
      input.deliverySlot?.trim() ||
      session.activeState?.selectedDeliverySlot ||
      'Morning 6:00 AM - 10:00 AM';

    const cardData = await ChatRouterService.buildAddressCardData({
      userId,
      pincodeQuery: input.pincode,
      lat: input.lat,
      lng: input.lng,
      selectedAddressId: chosenAddress?._id?.toString() || session.activeState?.selectedAddressId,
      selectedDeliverySlot: slotLabel,
    });
    const finalCardData = {
      ...cardData,
      confirmed: Boolean(chosenAddress),
    };

    session.activeState = {
      ...(session.activeState ? (session.activeState as any) : {}),
      stage: 'ADDRESS',
      ...(chosenAddress?._id ? { selectedAddressId: chosenAddress._id.toString() } : {}),
      selectedDeliverySlot: slotLabel,
    };
    session.updatedAt = new Date();
    await session.save();

    if (session.activePlanId && session.activePlanVersion) {
      await PlanModel.updateOne(
        { planId: session.activePlanId, version: session.activePlanVersion },
        { $set: { stage: 'ADDRESS' } }
      ).catch(() => {});
    }

    if (input.messageId && mongoose.Types.ObjectId.isValid(input.messageId)) {
      await ChatMessageModel.findOneAndUpdate(
        {
          _id: new mongoose.Types.ObjectId(input.messageId),
          sessionId: session._id,
          userId: new mongoose.Types.ObjectId(userId),
        },
        { $set: { cardData: finalCardData } }
      ).catch(() => {});
    }

    RealtimeService.getInstance().emitToUser(userId, 'chat:updated', { sessionId });

    return {
      ...(chosenAddress ? { address: chosenAddress } : {}),
      deliverySlot: slotLabel,
      cardData: finalCardData,
      stage: 'ADDRESS',
    };
  }

  /**
   * Merges guest cart, guest plans, and guest chat sessions into an authenticated customer account.
   * Idempotent across repeated calls.
   */
  public static async mergeGuestContextToUser(
    guestToken: string,
    userId: string
  ): Promise<{
    mergedItemsCount: number;
    migratedSessionsCount: number;
    migratedPlansCount: number;
    cart: Awaited<ReturnType<typeof CartService.getOrCreateActiveCart>>;
  }> {
    const cleanGuest = guestToken?.trim();
    if (!cleanGuest || cleanGuest.length < 12) {
      return {
        mergedItemsCount: 0,
        migratedSessionsCount: 0,
        migratedPlansCount: 0,
        cart: await CartService.getOrCreateActiveCart(userId),
      };
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const [cartMerge, sessionsRes, _messagesRes, plansRes] = await Promise.all([
      CartService.mergeGuestCartToUser(cleanGuest, userId),
      ChatSessionModel.updateMany(
        { guestToken: cleanGuest },
        { $set: { userId: userObjectId }, $unset: { guestToken: 1 } }
      ),
      ChatMessageModel.updateMany(
        { guestToken: cleanGuest },
        { $set: { userId: userObjectId }, $unset: { guestToken: 1 } }
      ),
      PlanModel.updateMany(
        { guestToken: cleanGuest },
        { $set: { userId: userObjectId }, $unset: { guestToken: 1 } }
      ),
    ]);

    void _messagesRes;
    if (cartMerge.mergedItemsCount > 0) {
      RealtimeService.getInstance().emitCartUpdated(userId, cartMerge.cart);
    }

    return {
      mergedItemsCount: cartMerge.mergedItemsCount,
      migratedSessionsCount: sessionsRes.modifiedCount || 0,
      migratedPlansCount: plansRes.modifiedCount || 0,
      cart: cartMerge.cart,
    };
  }

  /**
   * Saves a consented shopper kitchen staple ("I already have this") and updates the active card message.
   */
  public static async setUserPantryHave(
    sessionId: string,
    userId: string,
    input: PantryHaveInput
  ): Promise<{ pantryStaples: string[]; updatedCardData?: Record<string, any> }> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }
    const session = await ChatSessionModel.findById(sessionId);
    if (!session) throw new NotFoundError('Chat session not found');
    this.assertOwner(session, userId);

    const cleanKey = input.ingredientKey.trim().toLowerCase().replace(/\s+/g, '_');
    const updatedUser = await UserModel.findByIdAndUpdate(
      userId,
      input.haveIt
        ? { $addToSet: { pantryStaples: cleanKey } }
        : { $pull: { pantryStaples: cleanKey } },
      { returnDocument: 'after' }
    )
      .select('pantryStaples')
      .lean();

    let updatedCardData: Record<string, any> | undefined;
    if (input.messageId && mongoose.Types.ObjectId.isValid(input.messageId)) {
      const msg = await ChatMessageModel.findOne({
        _id: new mongoose.Types.ObjectId(input.messageId),
        sessionId: session._id,
        userId: new mongoose.Types.ObjectId(userId),
      });
      if (msg?.cardData) {
        const patchLine = (line: any) => {
          if (String(line.ingredientKey || '').toLowerCase() !== cleanKey) return line;
          const nextHave = input.haveIt;
          return {
            ...line,
            alreadyInKitchen: nextHave,
            section: nextHave || line.isPantry ? 'check_kitchen' : 'to_buy',
            defaultSelected: nextHave ? false : !line.isPantry,
          };
        };
        const cd = { ...msg.cardData };
        if (Array.isArray(cd.lines)) cd.lines = cd.lines.map(patchLine);
        if (Array.isArray(cd.items)) cd.items = cd.items.map(patchLine);
        msg.cardData = cd;
        msg.markModified('cardData');
        await msg.save();
        updatedCardData = cd;
      }
    }

    return {
      pantryStaples: updatedUser?.pantryStaples || [],
      ...(updatedCardData ? { updatedCardData } : {}),
    };
  }

  /**
   * Records a shopper report ("too much" / "too little" / "wrong ingredient") on a dish.
   */
  public static async reportRecipeFromSession(
    sessionId: string,
    userId: string,
    input: ReportRecipeInput
  ): Promise<{ reportCount: number; status: string }> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }
    const session = await ChatSessionModel.findById(sessionId).select('userId').lean();
    if (!session) throw new NotFoundError('Chat session not found');
    this.assertOwner(session, userId);

    const res = await RecipePlannerService.reportRecipeIssue(
      input.dishKey.trim().toLowerCase(),
      input.reason,
      userId,
      input.note
    );
    if (!res) {
      throw new NotFoundError('Recipe not found in library');
    }
    return res;
  }

  /**
   * Clears all messages and resets active state inside a chat session while keeping the session intact.
   */
  public static async clearSessionMessages(sessionId: string, userId: string): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID format');
    }

    const session = await ChatSessionModel.findById(sessionId);
    if (!session) {
      throw new NotFoundError('Chat session not found');
    }
    this.assertOwner(session, userId);

    await ChatMessageModel.deleteMany({ sessionId: session._id });
    session.activeState = undefined;
    session.lastMessageHash = undefined;
    session.lastMessageAt = undefined;
    session.title = 'New Grocery Shopping Session';
    session.updatedAt = new Date();
    await session.save();

    RealtimeService.getInstance().emitToUser(userId, 'chat:updated', { sessionId });
  }

  /**
   * Stores thumbs-up / thumbs-down user feedback on an AI response and flags unreviewed Gemini recipes on downvote.
   */
  public static async submitMessageFeedback(
    messageId: string,
    userId: string,
    rating: 'up' | 'down',
    comment?: string
  ): Promise<IChatMessage> {
    if (!mongoose.Types.ObjectId.isValid(messageId)) {
      throw new BadRequestError('Invalid message ID format');
    }

    const msg = await ChatMessageModel.findById(messageId);
    if (!msg) {
      throw new NotFoundError('Chat message not found');
    }
    if (!msg.userId || msg.userId.toString() !== userId) {
      throw new ForbiddenError('You do not have access to this message');
    }

    msg.feedback = {
      rating,
      comment: comment?.trim() || undefined,
      updatedAt: new Date(),
    };
    await msg.save();

    if (rating === 'down' && msg.rehydrateSpec?.dishKey) {
      await RecipePlanModel.updateOne(
        { dishKey: msg.rehydrateSpec.dishKey },
        { $set: { needsReview: true } }
      ).catch(() => {});
    }

    return msg;
  }

  /**
   * Appends an authoritative server-owned card message to an active chat session.
   * Rejects spoofed card contents, enforces resource ownership and verification.
   */
  public static async appendCardMessage(
    sessionId: string,
    userId: string,
    type: string,
    resourceId: string,
    sender: 'AGENT' | 'SYSTEM' | 'USER' = 'AGENT',
    contentOverride?: string
  ): Promise<IChatMessage> {
    if (!sessionId || !mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid chat session ID format');
    }

    const ALLOWED_CARD_TYPES = ['order', 'payment', 'approval', 'rules', 'cart'] as const;
    type AllowedCardType = (typeof ALLOWED_CARD_TYPES)[number];

    if (!type || !ALLOWED_CARD_TYPES.includes(type as AllowedCardType)) {
      throw new BadRequestError(
        `Invalid card resource type: '${type}'. Allowed types are: ${ALLOWED_CARD_TYPES.join(', ')}`
      );
    }

    if (!resourceId || !mongoose.Types.ObjectId.isValid(resourceId)) {
      throw new BadRequestError('A valid resourceId ObjectId is required');
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const sessionObjectId = new mongoose.Types.ObjectId(sessionId);

    const session = await ChatSessionModel.findOne({ _id: sessionObjectId, userId: userObjectId });
    if (!session) {
      throw new NotFoundError('Chat session not found or does not belong to user');
    }

    let resourceVersion = 1;
    let cardData: Record<string, any> = {};
    let content = contentOverride;

    if (type === 'order') {
      const order = await OrderModel.findById(resourceId);
      if (!order) {
        throw new NotFoundError(`Order with ID ${resourceId} does not exist`);
      }
      if (order.userId.toString() !== userId) {
        throw new ForbiddenError("Access denied: card belongs to another user's order");
      }
      resourceVersion = 1;
      cardData = {
        orderId: order._id,
        orderNumber: order.orderNumber,
        status: order.status,
        totalPaise: order.pricingSnapshot.totalPaise,
        itemsCount: order.items.length,
        placedAt: order.placedAt,
        items: order.items,
        pricingSnapshot: order.pricingSnapshot,
        deliveryNote: order.deliveryNote,
        shippingAddressSnapshot: order.shippingAddressSnapshot,
        _id: order._id,
      };
      if (!content) {
        content = `Order #${order.orderNumber} confirmed (${order.items.length} items, ₹${(order.pricingSnapshot.totalPaise / 100).toFixed(2)})`;
      }
    } else if (type === 'payment') {
      let payment = await PaymentModel.findById(resourceId);
      if (!payment) {
        payment = await PaymentModel.findOne({ orderId: new mongoose.Types.ObjectId(resourceId) });
      }
      if (!payment) {
        throw new NotFoundError(`Payment with ID ${resourceId} does not exist`);
      }
      if (payment.userId.toString() !== userId) {
        throw new ForbiddenError("Access denied: card belongs to another user's payment");
      }
      if (payment.status !== 'PAID') {
        throw new BadRequestError(
          `Cannot save payment card: payment is not verified (status: ${payment.status})`
        );
      }
      resourceVersion = 1;
      cardData = {
        paymentId: payment._id,
        orderId: payment.orderId,
        gatewayOrderId: payment.gatewayOrderId,
        gatewayPaymentId: payment.gatewayPaymentId,
        amountPaise: payment.amountPaise,
        status: payment.status,
      };
      if (!content) {
        content = `Payment verified for Order (₹${(payment.amountPaise / 100).toFixed(2)})`;
      }
    } else if (type === 'approval') {
      const approval = await ApprovalModel.findById(resourceId);
      if (!approval) {
        throw new NotFoundError(`Approval with ID ${resourceId} does not exist`);
      }
      if (approval.userId.toString() !== userId) {
        throw new ForbiddenError("Access denied: card belongs to another user's approval");
      }
      resourceVersion = approval.cartVersion || 1;
      cardData = {
        approvalId: approval._id,
        cartId: approval.cartId,
        status: approval.status,
        calculatedTotalPaise: approval.calculatedTotalPaise,
        approvalHash: approval.approvalHash,
      };
      if (!content) {
        content = `Autonomous policy check: cart total requires human confirmation`;
      }
    } else if (type === 'rules') {
      const mandate = await MandateModel.findById(resourceId);
      if (!mandate) {
        throw new NotFoundError(`Mandate with ID ${resourceId} does not exist`);
      }
      if (mandate.userId.toString() !== userId) {
        throw new ForbiddenError("Access denied: card belongs to another user's mandate");
      }
      resourceVersion = mandate.version || 1;
      cardData = {
        mandateId: mandate._id,
        version: mandate.version,
        autoApproveUpToPaise: mandate.autoApproveUpToPaise,
        perOrderCapPaise: (mandate as any).perOrderCapPaise || mandate.maxOrderAmountPaise,
        dailyCapPaise: (mandate as any).dailyCapPaise || mandate.dailyBudgetPaise,
      };
      if (!content) {
        content = `Active autonomous shopping mandate rules`;
      }
    } else if (type === 'cart') {
      const cart = await CartModel.findById(resourceId);
      if (!cart) {
        throw new NotFoundError(`Cart with ID ${resourceId} does not exist`);
      }
      if (!cart.userId || cart.userId.toString() !== userId) {
        throw new ForbiddenError("Access denied: card belongs to another user's cart");
      }
      const builtCart = await CartService.buildCartResponse(cart);
      resourceVersion = builtCart.version || 1;
      cardData = {
        cartId: cart._id,
        version: builtCart.version,
        itemsCount: builtCart.itemCount,
        itemCount: builtCart.itemCount,
        items: builtCart.items,
        pricing: builtCart.pricing,
        totalPaise: builtCart.pricing.totalPaise,
        deliveryNote: builtCart.deliveryNote,
      };
      if (!content) {
        content = `Active shopping cart (${builtCart.itemCount} items, ${builtCart.pricing.formatted.total})`;
      }
    }

    const message = await ChatMessageModel.create({
      sessionId: session._id,
      userId: userObjectId,
      sender,
      content,
      cardType: type as any,
      resourceType: type as any,
      resourceId: new mongoose.Types.ObjectId(resourceId),
      resourceVersion,
      cardData,
    });

    session.updatedAt = new Date();
    await session.save();

    return message;
  }
}
