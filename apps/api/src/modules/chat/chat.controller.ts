import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { BadRequestError } from '../../common/errors/app-error.js';
import { extractGuestToken, extractStoreId } from '../cart/cart.controller.js';
import { isSupportedLanguage, normalizeLanguageCode } from '@cartpilot/shared/languages';
import { ChatService } from './chat.service.js';

function extractRequestLanguage(req: Request): string | undefined {
  const rawBodyLang = typeof req.body?.lang === 'string' ? req.body.lang : undefined;
  const rawHeaderLang =
    (typeof req.headers['x-lang'] === 'string' ? req.headers['x-lang'] : undefined) ||
    (typeof req.headers['accept-language'] === 'string'
      ? req.headers['accept-language'].split(',')[0]
      : undefined);
  const candidate = rawBodyLang || rawHeaderLang;
  if (!candidate) return undefined;
  const firstToken = candidate.trim().toLowerCase().split(/[-_]/)[0];
  return firstToken && isSupportedLanguage(firstToken)
    ? normalizeLanguageCode(firstToken)
    : undefined;
}
import {
  CreateSessionInput,
  UpdateSessionInput,
  SendMessageInput,
  RecalculateCardInput,
  AddCardToCartInput,
  MessageFeedbackInput,
  PantryHaveInput,
  ReportRecipeInput,
  SelectChatAddressInput,
  ProceedAddressInput,
  ProceedReviewInput,
  ChatCheckoutInput,
  ChatVerifyPaymentInput,
  GuestRecalculateCardInput,
  GuestAddCardToCartInput,
} from './chat.schema.js';

export class ChatController {
  public async createSession(req: AuthenticatedRequest, res: Response): Promise<void> {
    const { title } = (req.body || {}) as CreateSessionInput;
    const session = await ChatService.createSession(req.user!.id, title);

    res.status(201).json({
      success: true,
      data: session,
    });
  }

  public async getSessions(req: AuthenticatedRequest, res: Response): Promise<void> {
    const includeArchived = req.query.includeArchived === 'true';
    const sessions = await ChatService.getUserSessions(req.user!.id, includeArchived);

    res.status(200).json({
      success: true,
      data: sessions,
    });
  }

  public async getSession(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const storeId = extractStoreId(req);
    const result = await ChatService.getSessionWithMessages(sessionId, req.user!.id, storeId);

    res.status(200).json({
      success: true,
      data: result,
    });
  }

  public async updateSession(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const { title, isArchived } = req.body as UpdateSessionInput;

    const updated = await ChatService.updateSession(sessionId, req.user!.id, { title, isArchived });

    res.status(200).json({
      success: true,
      data: updated,
    });
  }

  public async deleteSession(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    await ChatService.deleteSession(sessionId, req.user!.id);

    res.status(200).json({
      success: true,
      message: 'Chat session deleted successfully',
    });
  }

  public async sendMessage(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const storeId = extractStoreId(req);
    const lang = extractRequestLanguage(req);
    const { content } = req.body as SendMessageInput;

    const result = await ChatService.sendMessage(
      sessionId,
      req.user!.id,
      content,
      undefined,
      storeId,
      lang
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }

  public async streamMessage(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const storeId = extractStoreId(req);
    const lang = extractRequestLanguage(req);
    const { content } = req.body as SendMessageInput;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    const writeEvent = (event: string, data: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await ChatService.sendMessage(
        sessionId,
        req.user!.id,
        content,
        (stage, label) => {
          writeEvent('progress', { stage, label });
        },
        storeId,
        lang
      );
      writeEvent('done', { success: true, data: result });
    } catch (err: any) {
      writeEvent('error', {
        success: false,
        error: {
          code: err?.code || 'AI_STREAM_ERROR',
          message: err?.message || 'Unable to process message right now',
        },
      });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  }

  public async recalculateCard(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const storeId = extractStoreId(req);
    const input = req.body as RecalculateCardInput;

    const result = await ChatService.recalculateCard(sessionId, req.user!.id, input, storeId);

    res.status(200).json({
      success: true,
      data: result,
    });
  }

  public async addCardToCart(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const storeId = extractStoreId(req);
    const input = req.body as AddCardToCartInput;

    const result = await ChatService.addCardItemsToCart(sessionId, req.user!.id, input, storeId);

    res.status(200).json({
      success: true,
      data: result,
    });
  }

  public async setPantryHave(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const input = req.body as PantryHaveInput;

    const result = await ChatService.setUserPantryHave(sessionId, req.user!.id, input);

    res.status(200).json({
      success: true,
      data: result,
    });
  }

  public async reportRecipe(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const input = req.body as ReportRecipeInput;

    const result = await ChatService.reportRecipeFromSession(sessionId, req.user!.id, input);

    res.status(200).json({
      success: true,
      data: result,
    });
  }

  public async openAddressStep(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const input = (req.body || {}) as ProceedAddressInput;
    const result = await ChatService.openAddressStep(sessionId, req.user!.id, input);
    res.status(200).json({ success: true, data: result });
  }

  public async selectChatAddress(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const input = req.body as SelectChatAddressInput;
    const result = await ChatService.selectChatAddress(sessionId, req.user!.id, input);
    res.status(200).json({ success: true, data: result });
  }

  public async openReviewStep(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const input = (req.body || {}) as ProceedReviewInput;
    const result = await ChatService.openReviewStep(sessionId, req.user!.id, input);
    res.status(200).json({ success: true, data: result });
  }

  public async initiateChatCheckout(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const input = req.body as ChatCheckoutInput;
    const result = await ChatService.initiateChatCheckout(sessionId, req.user!.id, input);
    res.status(200).json({ success: true, data: result });
  }

  public async verifyChatPayment(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const input = req.body as ChatVerifyPaymentInput;
    const result = await ChatService.verifyChatPayment(sessionId, req.user!.id, input);
    res.status(200).json({ success: true, data: result });
  }

  public async getChatOrderStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const orderId = req.params.orderId as string;
    const result = await ChatService.reconcileChatOrderStatus(sessionId, orderId, req.user!.id);
    res.status(200).json({ success: true, data: result });
  }

  public async getGuestSession(req: Request, res: Response): Promise<void> {
    const guestToken = extractGuestToken(req);
    const storeId = extractStoreId(req);
    if (!guestToken) throw new BadRequestError('Valid x-guest-token header is required');
    const result = await ChatService.getOrCreateGuestSession(guestToken, storeId);
    res.status(200).json({ success: true, data: result });
  }

  public async sendGuestMessage(req: Request, res: Response): Promise<void> {
    const guestToken = extractGuestToken(req);
    const storeId = extractStoreId(req);
    const lang = extractRequestLanguage(req);
    if (!guestToken) throw new BadRequestError('Valid x-guest-token header is required');
    const { content } = req.body as SendMessageInput;
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined;
    const result = await ChatService.sendGuestMessage(
      guestToken,
      content,
      sessionId,
      storeId,
      lang
    );
    res.status(200).json({ success: true, data: result });
  }

  public async recalculateGuestCard(req: Request, res: Response): Promise<void> {
    const guestToken = extractGuestToken(req);
    const storeId = extractStoreId(req);
    if (!guestToken) throw new BadRequestError('Valid x-guest-token header is required');
    const input = req.body as GuestRecalculateCardInput;
    const result = await ChatService.recalculateGuestCard(guestToken, input, storeId);
    res.status(200).json({ success: true, data: result });
  }

  public async addGuestCardToCart(req: Request, res: Response): Promise<void> {
    const guestToken = extractGuestToken(req);
    const storeId = extractStoreId(req);
    if (!guestToken) throw new BadRequestError('Valid x-guest-token header is required');
    const input = req.body as GuestAddCardToCartInput;
    const result = await ChatService.addGuestCardItemsToCart(guestToken, input, storeId);
    res.status(200).json({ success: true, data: result });
  }

  public async clearMessages(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    await ChatService.clearSessionMessages(sessionId, req.user!.id);

    res.status(200).json({
      success: true,
      message: 'Chat history cleared',
    });
  }

  public async submitFeedback(req: AuthenticatedRequest, res: Response): Promise<void> {
    const messageId = req.params.messageId as string;
    const { rating, comment } = req.body as MessageFeedbackInput;

    const updated = await ChatService.submitMessageFeedback(
      messageId,
      req.user!.id,
      rating,
      comment
    );

    res.status(200).json({
      success: true,
      data: updated,
    });
  }

  public async appendCard(req: AuthenticatedRequest, res: Response): Promise<void> {
    const sessionId = req.params.id as string;
    const { type, cardType, resourceId, cardData, content } = req.body || {};

    const targetType = type || cardType;
    const targetResourceId =
      resourceId ||
      cardData?.orderId ||
      cardData?._id ||
      cardData?.paymentId ||
      cardData?.approvalId ||
      cardData?.cartId ||
      cardData?.mandateId;

    // Never trust client-supplied sender (prevents spoofing sender: 'SYSTEM')
    const safeSender = 'AGENT';

    const message = await ChatService.appendCardMessage(
      sessionId,
      req.user!.id,
      targetType,
      targetResourceId,
      safeSender,
      content
    );

    res.status(201).json({
      success: true,
      data: message,
    });
  }
}

export const chatController = new ChatController();
