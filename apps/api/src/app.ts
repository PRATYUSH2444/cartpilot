import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { requestIdMiddleware } from './common/middleware/request-id.js';
import { csrfGuard, isAllowedOrigin } from './common/middleware/csrf-guard.js';
import { errorHandler } from './common/middleware/error-handler.js';
import { NotFoundError } from './common/errors/app-error.js';
import { healthRouter } from './modules/health/health.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { merchantRouter } from './modules/merchants/merchant.routes.js';
import { catalogRouter } from './modules/catalog/catalog.routes.js';
import { cartRouter } from './modules/cart/cart.routes.js';
import { checkoutRouter } from './modules/checkout/checkout.routes.js';
import { paymentRouter, webhookRouter } from './modules/payments/payment.routes.js';
import { orderRouter } from './modules/orders/order.routes.js';
import { mandateRouter } from './modules/mandates/mandate.routes.js';
import { policyRouter } from './modules/policy/policy.routes.js';
import { approvalRouter } from './modules/approvals/approval.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { recipeRouter } from './modules/recipe/recipe.routes.js';
import { chatRouter } from './modules/chat/chat.routes.js';
import { aiAdminRouter } from './modules/ai/ai-admin.routes.js';
import { addressRouter } from './modules/users/address.routes.js';
import { userRouter, meRouter } from './modules/users/user.routes.js';
import { locationRouter } from './modules/location/location.routes.js';
import { systemRouter } from './modules/system/system.routes.js';
import { supportRouter } from './modules/support/support.routes.js';
import { walletRouter } from './modules/wallet/wallet.routes.js';
import { couponRouter } from './modules/coupons/coupon.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { supplyRouter } from './modules/supply/supply.routes.js';
import { omsRouter } from './modules/oms/oms.routes.js';
import { notificationRouter } from './modules/notifications/notification.routes.js';

export function createApp(): Express {
  const app = express();

  // Trust first reverse-proxy hop (Render / Vercel / load balancers) for secure cookies & client IP
  app.set('trust proxy', 1);

  // CORS Configuration (registered before Helmet/CSRF so preflight OPTIONS always responds immediately)
  const corsOptions: cors.CorsOptions = {
    origin: (requestOrigin, callback) => {
      // Permit requests with no origin (e.g. mobile apps, curl, server-to-server) or verified origins
      if (!requestOrigin || isAllowedOrigin(requestOrigin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    optionsSuccessStatus: 204,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-request-id',
      'idempotency-key',
      'x-refresh-token',
      'x-session-id',
      'x-csrf-token',
      'x-location-session',
      'x-guest-token',
      'x-store-id',
      'X-Requested-With',
    ],
    exposedHeaders: [
      'x-request-id',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
    ],
  };

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  // Security Headers
  app.use(helmet());

  // Request ID Tracking
  app.use(requestIdMiddleware);

  // Cookie Parser for HttpOnly Refresh Tokens
  app.use(cookieParser());

  // CSRF Protection Middleware (Validates Origin/Referer for state-changing requests)
  app.use(csrfGuard);

  // Webhook raw-body handler (preserves unaltered buffer for HMAC verification)
  app.use(
    ['/api/v1/webhooks/razorpay', '/api/v1/wallet/webhook/razorpay'],
    express.raw({ type: 'application/json' }),
    (req: Request & { rawBody?: Buffer }, _res: Response, next: NextFunction) => {
      req.rawBody = req.body as Buffer;
      if (Buffer.isBuffer(req.body)) {
        try {
          req.body = JSON.parse(req.body.toString('utf8'));
        } catch {
          // Leave raw buffer if non-JSON; downstream HMAC check rejects invalid payloads cleanly
        }
      }
      next();
    }
  );

  // Standard JSON Body Parser with rawBody capture for Svix signature verification
  app.use(
    express.json({
      limit: '10mb',
      verify: (req: Request & { rawBody?: string }, _res: Response, buf: Buffer) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Root Diagnostic Aliases
  app.use(healthRouter);

  // API v1 Namespace Routing
  app.use('/api/v1', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/merchants', merchantRouter);
  app.use('/api/v1/catalog', catalogRouter);
  app.use('/api/v1/products', catalogRouter);
  app.use('/api/v1/cart', cartRouter);
  app.use('/api/v1/checkout', checkoutRouter);
  app.use('/api/v1/payments', paymentRouter);
  app.use('/api/v1/webhooks', webhookRouter);
  app.use('/api/v1/orders', orderRouter);
  app.use('/api/v1/mandate', mandateRouter);
  app.use('/api/v1/mandates', mandateRouter);
  app.use('/api/v1/policy', policyRouter);
  app.use('/api/v1/approvals', approvalRouter);
  app.use('/api/v1/audit', auditRouter);
  app.use('/api/v1/recipe', recipeRouter);
  app.use('/api/v1/chat', chatRouter);
  app.use('/api/v1/admin/ai', aiAdminRouter);
  app.use('/api/v1/addresses', addressRouter);
  app.use('/api/v1/users', userRouter);
  app.use('/api/v1/me', meRouter);
  app.use('/api/v1/location', locationRouter);
  app.use('/api/v1/system', systemRouter);
  app.use('/api/v1/support', supportRouter);
  app.use('/api/support', supportRouter);
  app.use('/api/v1/wallet', walletRouter);
  app.use('/api/v1/coupons', couponRouter);
  app.use('/api/v1/inventory', inventoryRouter);
  app.use('/api/v1/supply', supplyRouter);
  app.use('/api/v1/oms', omsRouter);
  app.use('/api/v1/notifications', notificationRouter);

  // 404 Catch-All Handler
  app.use((req: Request, _res: Response, next: NextFunction) => {
    next(new NotFoundError(`Resource not found: ${req.method} ${req.originalUrl}`));
  });

  // Centralized Error Handler
  app.use(errorHandler);

  return app;
}
