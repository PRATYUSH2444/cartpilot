import { Router } from 'express';
import { authenticate, requireRole } from '../../common/middleware/auth.js';
import { createRateLimiter } from '../../common/middleware/rate-limiter.js';
import { validateBody, validateParams, validateRequest } from '../../common/middleware/validate.js';
import { chatController } from './chat.controller.js';
import {
  SessionIdParamSchema,
  MessageIdParamSchema,
  CreateSessionSchema,
  UpdateSessionSchema,
  SendMessageSchema,
  RecalculateCardSchema,
  AddCardToCartSchema,
  MessageFeedbackSchema,
  AppendCardSchema,
  PantryHaveSchema,
  ReportRecipeSchema,
  SelectChatAddressSchema,
  ProceedAddressSchema,
  ProceedReviewSchema,
  ChatCheckoutSchema,
  ChatVerifyPaymentSchema,
  ChatOrderStatusParamSchema,
  GuestRecalculateCardSchema,
  GuestAddCardToCartSchema,
} from './chat.schema.js';

export const chatRouter = Router();

const chatTurnRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req) => `chat:${(req as any).user?.id || req.ip || 'anon'}`,
  message: 'Too many assistant requests in a minute. Please wait a moment.',
  errorCode: 'CHAT_RATE_LIMITED',
});

const guestChatRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: (req) => `guest-chat:${String(req.headers['x-guest-token'] || req.ip || 'anon')}`,
  message: 'Too many assistant requests. Please sign in or wait a moment.',
  errorCode: 'CHAT_RATE_LIMITED',
});

chatRouter.get('/guest/session', (req, res, next) =>
  chatController.getGuestSession(req, res).catch(next)
);
chatRouter.post(
  '/guest/messages',
  guestChatRateLimiter,
  validateBody(SendMessageSchema),
  (req, res, next) => chatController.sendGuestMessage(req, res).catch(next)
);
chatRouter.post(
  '/guest/recalculate',
  guestChatRateLimiter,
  validateBody(GuestRecalculateCardSchema),
  (req, res, next) => chatController.recalculateGuestCard(req, res).catch(next)
);
chatRouter.post(
  '/guest/add-to-cart',
  guestChatRateLimiter,
  validateBody(GuestAddCardToCartSchema),
  (req, res, next) => chatController.addGuestCardToCart(req, res).catch(next)
);

chatRouter.post(
  '/sessions',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateRequest(CreateSessionSchema),
  (req, res, next) => chatController.createSession(req, res).catch(next)
);

chatRouter.get('/sessions', authenticate, requireRole('CUSTOMER', 'ADMIN'), (req, res, next) =>
  chatController.getSessions(req, res).catch(next)
);

chatRouter.get(
  '/sessions/:id',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SessionIdParamSchema),
  (req, res, next) => chatController.getSession(req, res).catch(next)
);

chatRouter.patch(
  '/sessions/:id',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SessionIdParamSchema),
  validateRequest(UpdateSessionSchema),
  (req, res, next) => chatController.updateSession(req, res).catch(next)
);

chatRouter.delete(
  '/sessions/:id',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SessionIdParamSchema),
  (req, res, next) => chatController.deleteSession(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/messages',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  chatTurnRateLimiter,
  validateParams(SessionIdParamSchema),
  validateRequest(SendMessageSchema),
  (req, res, next) => chatController.sendMessage(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/messages/stream',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  chatTurnRateLimiter,
  validateParams(SessionIdParamSchema),
  validateRequest(SendMessageSchema),
  (req, res, next) => chatController.streamMessage(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/recalculate',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  chatTurnRateLimiter,
  validateParams(SessionIdParamSchema),
  validateBody(RecalculateCardSchema),
  (req, res, next) => chatController.recalculateCard(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/add-to-cart',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  chatTurnRateLimiter,
  validateParams(SessionIdParamSchema),
  validateBody(AddCardToCartSchema),
  (req, res, next) => chatController.addCardToCart(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/pantry-have',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  chatTurnRateLimiter,
  validateParams(SessionIdParamSchema),
  validateBody(PantryHaveSchema),
  (req, res, next) => chatController.setPantryHave(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/report-recipe',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  chatTurnRateLimiter,
  validateParams(SessionIdParamSchema),
  validateBody(ReportRecipeSchema),
  (req, res, next) => chatController.reportRecipe(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/proceed-address',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SessionIdParamSchema),
  validateBody(ProceedAddressSchema),
  (req, res, next) => chatController.openAddressStep(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/address',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SessionIdParamSchema),
  validateBody(SelectChatAddressSchema),
  (req, res, next) => chatController.selectChatAddress(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/review',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SessionIdParamSchema),
  validateBody(ProceedReviewSchema),
  (req, res, next) => chatController.openReviewStep(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/checkout',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  chatTurnRateLimiter,
  validateParams(SessionIdParamSchema),
  validateBody(ChatCheckoutSchema),
  (req, res, next) => chatController.initiateChatCheckout(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/payment/verify',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SessionIdParamSchema),
  validateBody(ChatVerifyPaymentSchema),
  (req, res, next) => chatController.verifyChatPayment(req, res).catch(next)
);

chatRouter.get(
  '/sessions/:id/orders/:orderId/status',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(ChatOrderStatusParamSchema),
  (req, res, next) => chatController.getChatOrderStatus(req, res).catch(next)
);

chatRouter.delete(
  '/sessions/:id/messages',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SessionIdParamSchema),
  (req, res, next) => chatController.clearMessages(req, res).catch(next)
);

chatRouter.post(
  '/messages/:messageId/feedback',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(MessageIdParamSchema),
  validateBody(MessageFeedbackSchema),
  (req, res, next) => chatController.submitFeedback(req, res).catch(next)
);

chatRouter.post(
  '/sessions/:id/cards',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SessionIdParamSchema),
  validateBody(AppendCardSchema),
  (req, res, next) => chatController.appendCard(req, res).catch(next)
);
