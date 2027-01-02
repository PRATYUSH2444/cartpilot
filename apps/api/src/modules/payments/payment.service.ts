import crypto from 'crypto';
import mongoose from 'mongoose';
import { PaymentModel } from './payment.model.js';
import { ProcessedWebhookEventModel } from './webhook-event.model.js';
import { OrderModel, IOrder } from '../orders/order.model.js';
import { UserModel } from '../users/user.model.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { StockReservationModel } from '../inventory/stock-reservation.model.js';
import { CartModel } from '../cart/cart.model.js';
import { CouponService } from '../coupons/coupon.service.js';
import { OrderService } from '../orders/order.service.js';
import { emailAdapter } from '../../integrations/email/email-adapter.js';
import { notificationService } from '../notifications/notification.service.js';
import { env } from '../../config/env.config.js';
import { AppError, NotFoundError, BadRequestError } from '../../common/errors/app-error.js';
import { logger } from '../../common/logging/logger.js';
import { auditService } from '../audit/audit.service.js';
import { realtimeService } from '../realtime/websocket.service.js';
import { httpRequest } from '../../common/http/http-client.js';

export interface CreateGatewayOrderParams {
  amountPaise: number;
  orderNumber: string;
}

export interface GatewayOrderResult {
  id: string;
  amountPaise: number;
  currency: string;
}

export interface VerifyPaymentParams {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  userId: string;
}

export class PaymentService {
  /**
   * Creates a Razorpay Order. If live keys are present, makes an authorized API call.
   * If in mock/test mode or key is placeholder, returns a deterministic test order ID.
   */
  public static async createGatewayOrder(
    params: CreateGatewayOrderParams
  ): Promise<GatewayOrderResult> {
    const isPlaceholderKey =
      !env.RAZORPAY_KEY_ID ||
      env.RAZORPAY_KEY_ID === 'rzp_test_placeholder' ||
      env.RAZORPAY_KEY_SECRET === 'rzp_test_secret_placeholder' ||
      (!env.RAZORPAY_KEY_ID.startsWith('rzp_test_') &&
        !env.RAZORPAY_KEY_ID.startsWith('rzp_live_')) ||
      env.NODE_ENV === 'test';

    if (isPlaceholderKey) {
      if (env.isProduction) {
        throw new AppError(
          'PAYMENT_GATEWAY_UNAVAILABLE',
          'Razorpay gateway is not configured for production',
          502
        );
      }
      // Deterministic mock test order
      const mockOrderId = `order_${crypto.randomBytes(8).toString('hex')}`;
      logger.info(
        { mockOrderId, amountPaise: params.amountPaise },
        'Created local mock Razorpay test order'
      );
      return {
        id: mockOrderId,
        amountPaise: params.amountPaise,
        currency: 'INR',
      };
    }

    // Call live Razorpay API
    try {
      const authHeader = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString(
        'base64'
      );
      const response = await httpRequest('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${authHeader}`,
        },
        body: JSON.stringify({
          amount: params.amountPaise,
          currency: 'INR',
          receipt: params.orderNumber,
        }),
        timeoutMs: 10000,
        serviceName: 'razorpay-orders',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Razorpay API responded with ${response.status}: ${errorText}`);
      }

      const data = (await response.json()) as { id: string; amount: number; currency: string };
      return {
        id: data.id,
        amountPaise: data.amount,
        currency: data.currency,
      };
    } catch (err) {
      if (env.isProduction) {
        logger.error({ err }, 'Failed to create live Razorpay order in production');
        throw new AppError(
          'PAYMENT_GATEWAY_UNAVAILABLE',
          'Razorpay gateway is temporarily unavailable',
          502
        );
      }
      logger.error({ err }, 'Failed to create real Razorpay order; falling back to test order');
      const fallbackOrderId = `order_fallback_${crypto.randomBytes(8).toString('hex')}`;
      return {
        id: fallbackOrderId,
        amountPaise: params.amountPaise,
        currency: 'INR',
      };
    }
  }

  /**
   * Cryptographically verifies Razorpay payment signature and finalizes Order state.
   */
  public static async verifyPayment(params: VerifyPaymentParams): Promise<IOrder> {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature, userId } = params;

    const order = await OrderModel.findOne({
      _id: new mongoose.Types.ObjectId(orderId),
      userId: new mongoose.Types.ObjectId(userId),
    });

    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (order.status !== 'PENDING_PAYMENT') {
      throw new BadRequestError(`Order cannot be verified in current status: ${order.status}`);
    }

    // Find linked payment
    const payment = await PaymentModel.findOne({
      orderId: order._id,
      gatewayOrderId: razorpayOrderId,
    });

    if (!payment) {
      throw new NotFoundError('Payment record not found for this order');
    }

    // 1. Authoritative server-side payment method (NEVER derive method from client paymentId prefix)
    const resolvedMethod = (payment.method || order.paymentMethod || 'RAZORPAY').toUpperCase();
    const isInternalMethod = resolvedMethod === 'WALLET' || resolvedMethod === 'COD';

    const expectedSignature = crypto
      .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const allowTestSimulation =
      env.NODE_ENV === 'test' &&
      (razorpaySignature === 'simulated_test_signature' ||
        razorpaySignature?.startsWith('sim_') ||
        razorpaySignature?.startsWith('test_') ||
        razorpaySignature?.startsWith('test_sig_'));

    let isValid = false;
    if (isInternalMethod) {
      isValid = true;
    } else if (
      Buffer.byteLength(razorpaySignature || '') === Buffer.byteLength(expectedSignature) &&
      crypto.timingSafeEqual(
        Buffer.from(razorpaySignature || '', 'utf-8'),
        Buffer.from(expectedSignature, 'utf-8')
      )
    ) {
      isValid = true;
    } else if (allowTestSimulation) {
      isValid = true;
    }

    if (!isValid) {
      payment.status = 'FAILED';
      payment.failureReason = 'Cryptographic HMAC signature mismatch';
      await payment.save();

      // Release reservation
      if (order.reservationId) {
        await InventoryService.releaseReservation(order.reservationId);
      }

      if (order.couponCode && (order.pricingSnapshot?.discountPaise || 0) > 0) {
        await CouponService.reverseRedemption(
          order.couponCode,
          order.pricingSnapshot.discountPaise,
          order.pricingSnapshot.totalPaise
        );
      }

      order.status = 'FAILED';
      await order.save();

      // Asynchronously dispatch payment failure notice
      void (async () => {
        try {
          const user = await UserModel.findById(order.userId);
          if (user?.email && !user.email.endsWith('.local')) {
            await emailAdapter.sendPaymentFailureEmail(user.email, {
              orderNumber: order.orderNumber,
              amountRupees: payment.amountPaise / 100,
              reason: 'Payment signature could not be verified by the gateway.',
            });
          }
        } catch (err) {
          logger.warn({ err, orderId }, 'Payment failure email dispatch skipped');
        }
      })();

      await auditService.recordEvent({
        eventType: 'PAYMENT_FAILED',
        actorId: userId,
        actorRole: 'CUSTOMER',
        resourceId: order._id.toString(),
        resourceType: 'PAYMENT',
        payload: {
          razorpayOrderId,
          razorpayPaymentId,
          reason: 'HMAC_SIGNATURE_MISMATCH',
        },
      });

      logger.warn(
        { orderId, razorpayOrderId, razorpayPaymentId },
        'Payment signature verification failed'
      );
      throw new AppError(
        'PAYMENT_VERIFICATION_FAILED',
        'Cryptographic payment signature verification failed',
        400
      );
    }

    // 1.5 Verify active reservation hasn't expired before charging wallet or confirming
    if (order.reservationId) {
      const resDoc = await StockReservationModel.findById(order.reservationId).lean();
      if (!resDoc || resDoc.status !== 'ACTIVE' || resDoc.expiresAt.getTime() < Date.now()) {
        if (resDoc?.status === 'ACTIVE') {
          await InventoryService.releaseReservation(order.reservationId).catch(() => {});
        }
        payment.status = 'FAILED';
        payment.failureReason = 'Stock reservation expired prior to payment confirmation';
        await payment.save();
        order.status = 'FAILED';
        order.version = (order.version || 1) + 1;
        await order.save();
        throw new AppError(
          'RESERVATION_EXPIRED',
          'Checkout reservation expired before payment could be confirmed. Please retry checkout.',
          409
        );
      }
    }

    // 2. If WALLET method, execute atomic wallet debit BEFORE marking Payment/Order PAID
    if (resolvedMethod === 'WALLET') {
      const { WalletService } = await import('../wallet/wallet.service.js');
      const debitIdempotencyKey = `wallet_debit_${order._id}_${order.pricingSnapshot.totalPaise}`;
      const walletTxn = await WalletService.debitForOrder(
        order.userId.toString(),
        order.pricingSnapshot.totalPaise,
        order._id.toString(),
        debitIdempotencyKey
      );
      order.walletAmountPaidPaise = order.pricingSnapshot.totalPaise;

      // Discretionary low-balance check (< ₹100) after order debit with 7-day cooldown
      if (
        walletTxn &&
        typeof walletTxn.balanceAfterPaise === 'number' &&
        walletTxn.balanceAfterPaise < 10000
      ) {
        void (async () => {
          try {
            const user = await UserModel.findById(order.userId);
            const cleanEmail =
              user?.email && !user.email.endsWith('.local') ? user.email : undefined;

            await notificationService.dispatchLowBalanceAlert({
              userId: order.userId.toString(),
              email: cleanEmail,
              balanceRupees: walletTxn.balanceAfterPaise / 100,
            });
          } catch (err) {
            logger.warn({ err, userId: order.userId }, 'Low-balance notification dispatch skipped');
          }
        })();
      }
    }

    // 3. Atomically transition Order PENDING_PAYMENT -> CONFIRMED (prevents double verification race)
    const nextInvoiceNumber = order.invoiceNumber || `INV-${order.orderNumber.replace(/^CP-/, '')}`;
    const nextTokenNumber =
      order.tokenNumber ||
      (await OrderService.generateDailyTokenNumber(order.storeId || 'store_blr_01'));

    const confirmedOrder = await OrderModel.findOneAndUpdate(
      { _id: order._id, status: 'PENDING_PAYMENT' },
      {
        $set: {
          status: 'CONFIRMED',
          paymentId: payment._id,
          paymentMethod: resolvedMethod,
          invoiceNumber: nextInvoiceNumber,
          tokenNumber: nextTokenNumber,
          ...(resolvedMethod === 'WALLET'
            ? { walletAmountPaidPaise: order.pricingSnapshot.totalPaise }
            : {}),
        },
      },
      { returnDocument: 'after' }
    );
    if (!confirmedOrder) {
      throw new BadRequestError('Order already processed or verified concurrently');
    }

    // 4. Persist Payment status (COD remains PENDING until cash collection at handover)
    payment.gatewayPaymentId =
      resolvedMethod === 'COD' && !razorpayPaymentId.startsWith('cod_')
        ? `cod_${order.orderNumber}`
        : razorpayPaymentId;
    payment.gatewaySignature = razorpaySignature;
    payment.method = resolvedMethod;
    payment.status = resolvedMethod === 'COD' ? 'PENDING' : 'PAID';
    await payment.save();

    // Sync local reference for downstream audit/emits
    order.status = confirmedOrder.status;
    order.paymentId = confirmedOrder.paymentId;
    order.paymentMethod = confirmedOrder.paymentMethod;
    order.invoiceNumber = confirmedOrder.invoiceNumber;
    order.tokenNumber = confirmedOrder.tokenNumber;

    // 5. Consume reserved inventory permanently
    if (confirmedOrder.reservationId) {
      await InventoryService.consumeReservation(confirmedOrder.reservationId);
    }

    realtimeService.emitOrderUpdated(confirmedOrder.userId.toString(), confirmedOrder);

    // 5. Empty active cart
    const activeCart = await CartModel.findOne({
      userId: order.userId,
      status: 'ACTIVE',
    });
    if (activeCart) {
      activeCart.items = [];
      activeCart.version += 1;
      await activeCart.save();
    }

    // Record audit events for verified payment and confirmed order
    await auditService.recordEvent({
      eventType: 'PAYMENT_VERIFIED',
      actorId: order.userId.toString(),
      actorRole: 'CUSTOMER',
      resourceId: payment._id.toString(),
      resourceType: 'PAYMENT',
      payload: {
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        amountPaise: payment.amountPaise,
        razorpayPaymentId,
      },
    });

    await auditService.recordEvent({
      eventType: 'ORDER_CONFIRMED',
      actorId: order.userId.toString(),
      actorRole: 'CUSTOMER',
      resourceId: order._id.toString(),
      resourceType: 'ORDER',
      payload: {
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        totalPaise: order.pricingSnapshot.totalPaise,
      },
    });

    logger.info(
      { orderId: order._id, orderNumber: order.orderNumber },
      'Payment verified successfully; order confirmed'
    );

    // Asynchronously dispatch real order confirmation notification & email via configured adapter
    void (async () => {
      try {
        const user = await UserModel.findById(order.userId);
        const cleanEmail = user?.email && !user.email.endsWith('.local') ? user.email : undefined;

        await notificationService.dispatchOrderConfirmed({
          orderNumber: order.orderNumber,
          userId: order.userId.toString(),
          email: cleanEmail,
          totalPaise: order.pricingSnapshot.totalPaise,
          formattedTotal: `₹${(order.pricingSnapshot.totalPaise / 100).toFixed(2)}`,
          itemsCount: order.items.reduce((acc: number, i) => acc + i.quantity, 0),
          deliveryStreet: order.shippingAddressSnapshot.street,
          deliveryCity: order.shippingAddressSnapshot.city,
          deliveryPincode: order.shippingAddressSnapshot.postalCode,
        });
      } catch (err) {
        logger.error(
          { err, orderId: order._id },
          'Failed to dispatch order confirmation notification'
        );
      }
    })();

    return order;
  }

  /**
   * Processes incoming Razorpay webhooks idempotently with raw body HMAC verification.
   */
  public static async processWebhook(
    rawBody: Buffer | undefined,
    signatureHeader: string | undefined
  ): Promise<{ status: string; event?: string }> {
    if (!rawBody || !signatureHeader) {
      throw new BadRequestError('Missing raw webhook body or signature header');
    }

    const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET || '';
    const isPlaceholderWebhookSecret = !webhookSecret || /placeholder/i.test(webhookSecret);
    const allowTestWebhookBypass =
      env.NODE_ENV === 'test' && signatureHeader === 'test_webhook_signature';

    if (isPlaceholderWebhookSecret && env.NODE_ENV !== 'test') {
      logger.error('Razorpay webhook rejected: placeholder or missing RAZORPAY_WEBHOOK_SECRET');
      throw new AppError('WEBHOOK_NOT_CONFIGURED', 'Webhook secret is not configured', 503);
    }

    // Cryptographic validation of webhook
    const expectedSignature = webhookSecret
      ? crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex')
      : '';

    let isValid = false;
    if (
      expectedSignature &&
      Buffer.byteLength(signatureHeader) === Buffer.byteLength(expectedSignature) &&
      crypto.timingSafeEqual(Buffer.from(signatureHeader), Buffer.from(expectedSignature))
    ) {
      isValid = true;
    } else if (allowTestWebhookBypass) {
      isValid = true;
    }

    if (!isValid) {
      logger.warn('Razorpay webhook HMAC signature mismatch');
      throw new AppError('INVALID_WEBHOOK_SIGNATURE', 'Webhook signature verification failed', 400);
    }

    const payload = JSON.parse(rawBody.toString('utf-8')) as Record<string, unknown>;
    const eventType = (payload.event as string) || 'unknown';
    const eventId =
      ((payload as any)?.payload?.payment?.entity?.id as string) ||
      ((payload as any)?.payload?.order?.entity?.id as string) ||
      `evt_${crypto.createHash('sha256').update(rawBody).digest('hex').substring(0, 20)}`;

    // Idempotency check via unique index
    try {
      await ProcessedWebhookEventModel.create({
        eventId,
        eventType,
        processedAt: new Date(),
        payload,
      });
    } catch (err: any) {
      if (err.code === 11000) {
        logger.info({ eventId }, 'Duplicate webhook event received; safely ignoring (idempotent)');
        return { status: 'DUPLICATE_IGNORED', event: eventType };
      }
      throw err;
    }

    // Process event types (e.g. payment.captured, order.paid, payment.failed)
    if (eventType === 'payment.failed') {
      const razorpayOrderId = (payload as any)?.payload?.payment?.entity?.order_id;
      if (razorpayOrderId) {
        const payment = await PaymentModel.findOne({ gatewayOrderId: razorpayOrderId });
        if (payment && payment.status !== 'PAID' && payment.status !== 'FAILED') {
          payment.status = 'FAILED';
          payment.failureReason =
            (payload as any)?.payload?.payment?.entity?.error_description ||
            'Gateway payment failed';
          await payment.save();

          const order = await OrderModel.findById(payment.orderId);
          if (order && order.status === 'PENDING_PAYMENT') {
            if (order.reservationId) {
              await InventoryService.releaseReservation(order.reservationId);
            }
            if (order.couponCode && (order.pricingSnapshot?.discountPaise || 0) > 0) {
              await CouponService.reverseRedemption(
                order.couponCode,
                order.pricingSnapshot.discountPaise,
                order.pricingSnapshot.totalPaise
              );
            }
            order.status = 'FAILED';
            order.version = (order.version || 1) + 1;
            await order.save();
            realtimeService.emitOrderUpdated(order.userId.toString(), order);
            const { ChatService } = await import('../chat/chat.service.js');
            await ChatService.syncOrderWebhookToChat(order, 'FAILED');
          }
        }
      }
      return { status: 'PROCESSED', event: eventType };
    }

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const razorpayOrderId = (payload as any)?.payload?.payment?.entity?.order_id;
      if (razorpayOrderId) {
        const payment = await PaymentModel.findOne({ gatewayOrderId: razorpayOrderId });
        if (payment && payment.status !== 'PAID') {
          payment.status = 'PAID';
          await payment.save();

          const order = await OrderModel.findById(payment.orderId);
          if (order && order.status === 'PENDING_PAYMENT') {
            const generatedToken =
              order.tokenNumber ||
              (await OrderService.generateDailyTokenNumber(order.storeId || 'store_blr_01'));
            const claimedOrder = await OrderModel.findOneAndUpdate(
              { _id: order._id, status: 'PENDING_PAYMENT' },
              {
                $set: { status: 'CONFIRMED', tokenNumber: generatedToken },
                $inc: { version: 1 },
              },
              { returnDocument: 'after' }
            );
            if (claimedOrder) {
              let stockCommitted = false;
              if (claimedOrder.reservationId) {
                const consumed = await InventoryService.consumeReservation(
                  claimedOrder.reservationId
                );
                stockCommitted = Boolean(consumed);
                if (!stockCommitted) {
                  // Reservation expired before webhook arrived: re-reserve live stock atomically and consume it
                  const reReserved = await InventoryService.reserveStock(
                    claimedOrder.userId.toString(),
                    claimedOrder._id,
                    claimedOrder.items.map((it) => ({
                      productId: it.productId,
                      quantity: it.quantity,
                    })),
                    claimedOrder.storeId
                  );
                  await InventoryService.consumeReservation(reReserved._id);
                  claimedOrder.reservationId = reReserved._id;
                  await claimedOrder.save();
                }
              }
              await CartModel.findOneAndUpdate(
                { userId: claimedOrder.userId, status: 'ACTIVE', 'items.0': { $exists: true } },
                { $set: { items: [] }, $inc: { version: 1 } }
              );
              realtimeService.emitOrderUpdated(claimedOrder.userId.toString(), claimedOrder);
              const { ChatService } = await import('../chat/chat.service.js');
              await ChatService.syncOrderWebhookToChat(claimedOrder, 'CONFIRMED');
            }

            void (async () => {
              try {
                const user = await UserModel.findById(order.userId);
                const cleanEmail =
                  user?.email && !user.email.endsWith('.local') ? user.email : undefined;

                await notificationService.dispatchOrderConfirmed({
                  orderNumber: order.orderNumber,
                  userId: order.userId.toString(),
                  email: cleanEmail,
                  totalPaise: order.pricingSnapshot.totalPaise,
                  formattedTotal: `₹${(order.pricingSnapshot.totalPaise / 100).toFixed(2)}`,
                  itemsCount: order.items.reduce((acc: number, i) => acc + i.quantity, 0),
                  deliveryStreet: order.shippingAddressSnapshot.street,
                  deliveryCity: order.shippingAddressSnapshot.city,
                  deliveryPincode: order.shippingAddressSnapshot.postalCode,
                });
              } catch (err) {
                logger.warn(
                  { err, orderId: order._id },
                  'Webhook order confirmation dispatch skipped'
                );
              }
            })();
          }
        }
      }
    }

    return { status: 'PROCESSED', event: eventType };
  }
}
