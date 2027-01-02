import { logger } from '../../common/logging/logger.js';
import {
  emailAdapter,
  OrderEmailDetails,
  InvoiceEmailDetails,
  MerchantAlertDetails,
} from '../../integrations/email/email-adapter.js';
import { realtimeService } from '../realtime/websocket.service.js';
import { NotificationModel } from './notification.model.js';
import { UserModel } from '../users/user.model.js';
import {
  formatNotificationTemplate,
  formatServerRupees,
  resolveServerLang,
} from '../../common/i18n/server-messages.js';
import { getIntlLocale } from '@cartpilot/shared/languages';
import mongoose from 'mongoose';

export interface InAppNotificationPayload {
  id: string;
  code?: string;
  params?: Record<string, string | number>;
  title: string;
  message: string;
  category: 'ORDER' | 'WALLET' | 'SECURITY' | 'STORE' | 'ADMIN' | 'MERCHANT';
  tag: string;
  timestamp: string;
  metadata?: Record<string, any>;
}

export class NotificationService {
  private static instance: NotificationService;

  // 7-day cooldown for low wallet balance emails: userId -> timestamp ms
  private lowBalanceEmailCooldowns = new Map<string, number>();

  // Daily non-critical email volume control: email -> { count, dateKey }
  private dailyEmailCounters = new Map<string, { count: number; dateKey: string }>();

  // Event deduplication cache: eventKey -> timestamp ms (5-minute suppression window)
  private eventDeduplicationCache = new Map<string, number>();

  private readonly SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  private readonly FIVE_MINUTES_MS = 5 * 60 * 1000;
  private readonly MAX_DAILY_NON_CRITICAL_EMAILS = 3;

  private constructor() {
    // Periodic garbage collection every 12 hours
    const cleanupTimer = setInterval(() => this.cleanupCache(), 12 * 60 * 60 * 1000);
    cleanupTimer.unref();
  }

  public static getInstance(): NotificationService {
    if (!NotificationService.instance) {
      NotificationService.instance = new NotificationService();
    }
    return NotificationService.instance;
  }

  private cleanupCache(): void {
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    for (const [key, ts] of this.eventDeduplicationCache.entries()) {
      if (now - ts > this.FIVE_MINUTES_MS) {
        this.eventDeduplicationCache.delete(key);
      }
    }
    for (const [userId, ts] of this.lowBalanceEmailCooldowns.entries()) {
      if (now - ts > this.SEVEN_DAYS_MS) {
        this.lowBalanceEmailCooldowns.delete(userId);
      }
    }
    for (const [email, entry] of this.dailyEmailCounters.entries()) {
      if (entry.dateKey !== today) {
        this.dailyEmailCounters.delete(email);
      }
    }
  }

  private canSendNonCriticalEmail(email: string): boolean {
    const today = new Date().toISOString().slice(0, 10);
    const existing = this.dailyEmailCounters.get(email);
    if (!existing || existing.dateKey !== today) {
      this.dailyEmailCounters.set(email, { count: 1, dateKey: today });
      return true;
    }
    if (existing.count >= this.MAX_DAILY_NON_CRITICAL_EMAILS) {
      logger.info(
        { email, count: existing.count },
        'ℹ️ Non-critical email suppressed: Daily rate limit reached (anti-fatigue)'
      );
      return false;
    }
    existing.count += 1;
    return true;
  }

  private isDuplicateEvent(eventKey: string): boolean {
    const now = Date.now();
    const prev = this.eventDeduplicationCache.get(eventKey);
    if (prev && now - prev < this.FIVE_MINUTES_MS) {
      logger.debug({ eventKey }, 'Suppressed duplicate event within 5-minute window');
      return true;
    }
    this.eventDeduplicationCache.set(eventKey, now);
    return false;
  }

  private async getUserLang(userId?: string): Promise<string> {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return 'en';
    const doc = await UserModel.findById(userId)
      .select('preferredLanguage')
      .lean()
      .catch(() => null);
    return resolveServerLang(doc?.preferredLanguage);
  }

  /**
   * Dispatches and persists an in-app real-time notification to a specific user.
   */
  public emitInAppNotification(userId: string, payload: InAppNotificationPayload): void {
    try {
      if (mongoose.Types.ObjectId.isValid(userId)) {
        void NotificationModel.findOneAndUpdate(
          { userId: new mongoose.Types.ObjectId(userId), notificationId: payload.id },
          {
            $setOnInsert: {
              userId: new mongoose.Types.ObjectId(userId),
              notificationId: payload.id,
              ...(payload.code ? { code: payload.code } : {}),
              ...(payload.params ? { params: payload.params } : {}),
              title: payload.title,
              message: payload.message,
              category: payload.category,
              tag: payload.tag,
              read: false,
              dismissed: false,
              metadata: payload.metadata,
            },
          },
          { upsert: true }
        ).catch(() => {});
      }
      realtimeService.emitNewNotification(userId, payload);
      logger.debug(
        { userId, notificationId: payload.id },
        'In-app notification persisted & emitted via WebSocket'
      );
    } catch (err) {
      logger.warn({ err, userId }, 'Failed to emit WebSocket notification');
    }
  }

  /**
   * Welcome Email for newly registered shoppers
   */
  public async dispatchShopperWelcome(user: {
    id?: string;
    _id?: string;
    email: string;
    name?: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    if (!user.email) return;
    const eventKey = `welcome_${user.email}`;
    if (this.isDuplicateEvent(eventKey)) return;

    const lang = resolveServerLang(user.preferredLanguage);
    const displayName = user.name || user.email.split('@')[0] || 'Friend';
    try {
      await emailAdapter.sendWelcomeEmail(user.email, displayName, lang);
    } catch (err) {
      logger.warn({ err, email: user.email }, 'Shopper welcome email dispatch failed');
    }
  }

  /**
   * Order Confirmation: Real-time In-App + Email Receipt
   */
  public async dispatchOrderConfirmed(params: {
    orderNumber: string;
    userId: string;
    email?: string;
    itemsCount: number;
    totalPaise: number;
    formattedTotal: string;
    deliveryStreet: string;
    deliveryCity: string;
    deliveryPincode: string;
  }): Promise<void> {
    const {
      orderNumber,
      userId,
      email,
      itemsCount,
      totalPaise,
      formattedTotal,
      deliveryStreet,
      deliveryCity,
      deliveryPincode,
    } = params;

    const lang = await this.getUserLang(userId);
    const localizedTotal = formatServerRupees(totalPaise, true, lang) || formattedTotal;
    const tmpl = formatNotificationTemplate('ORDER_CONFIRMED', { orderNumber }, lang);

    // 1. In-App Notification (vanishing lifecycle, deterministic ID)
    const inAppPayload: InAppNotificationPayload = {
      id: `order_${orderNumber}_confirmed`,
      code: tmpl.code,
      params: tmpl.params,
      title: tmpl.title,
      message: tmpl.message,
      category: 'ORDER',
      tag: tmpl.tag,
      timestamp: new Date().toISOString(),
      metadata: { orderNumber, code: tmpl.code, params: tmpl.params },
    };
    this.emitInAppNotification(userId, inAppPayload);

    // 2. Email Receipt (Critical - always dispatched)
    if (email) {
      const emailDetails: OrderEmailDetails = {
        orderNumber,
        totalPaise,
        formattedTotal: localizedTotal,
        itemsCount,
        deliveryStreet,
        deliveryCity,
        deliveryPincode,
        language: lang,
      };
      try {
        await emailAdapter.sendOrderConfirmationEmail(email, emailDetails);
      } catch (err) {
        logger.warn({ err, orderNumber, email }, 'Order confirmation email dispatch failed');
      }
    }
  }

  /**
   * Order Delivered: Real-time In-App + Final Invoice Email
   */
  public async dispatchOrderDelivered(params: {
    orderNumber: string;
    userId: string;
    email?: string;
    itemsCount: number;
    formattedTotal: string;
    deliveryStreet: string;
    deliveryCity: string;
    deliveryPincode: string;
  }): Promise<void> {
    const {
      orderNumber,
      userId,
      email,
      itemsCount,
      formattedTotal,
      deliveryStreet,
      deliveryCity,
      deliveryPincode,
    } = params;

    const lang = await this.getUserLang(userId);
    const tmpl = formatNotificationTemplate('ORDER_DELIVERED', { orderNumber }, lang);

    // 1. In-App Notification
    const inAppPayload: InAppNotificationPayload = {
      id: `order_${orderNumber}_delivered`,
      code: tmpl.code,
      params: tmpl.params,
      title: tmpl.title,
      message: tmpl.message,
      category: 'ORDER',
      tag: tmpl.tag,
      timestamp: new Date().toISOString(),
      metadata: { orderNumber, code: tmpl.code, params: tmpl.params },
    };
    this.emitInAppNotification(userId, inAppPayload);

    // 2. Invoice Email (Critical)
    if (email) {
      const invoiceDetails: InvoiceEmailDetails = {
        orderNumber,
        itemsCount,
        formattedTotal,
        deliveryStreet,
        deliveryCity,
        deliveryPincode,
        deliveredAt: new Date().toLocaleTimeString(getIntlLocale(lang as any), {
          hour: '2-digit',
          minute: '2-digit',
        }),
        language: lang,
      };
      try {
        await emailAdapter.sendOrderDeliveredInvoiceEmail(email, invoiceDetails);
      } catch (err) {
        logger.warn({ err, orderNumber, email }, 'Order delivered invoice email dispatch failed');
      }
    }
  }

  /**
   * Refund Credited: Real-time In-App + Email Confirmation
   */
  public async dispatchRefundCompleted(params: {
    orderNumber: string;
    userId: string;
    email?: string;
    refundRupees: number;
  }): Promise<void> {
    const { orderNumber, userId, email, refundRupees } = params;
    const lang = await this.getUserLang(userId);
    const tmpl = formatNotificationTemplate(
      'WALLET_REFUND_PROCESSED',
      { orderNumber, refundRupees },
      lang
    );

    // 1. In-App Notification
    const inAppPayload: InAppNotificationPayload = {
      id: `order_${orderNumber}_refund`,
      code: tmpl.code,
      params: tmpl.params,
      title: tmpl.title,
      message: tmpl.message,
      category: 'WALLET',
      tag: tmpl.tag,
      timestamp: new Date().toISOString(),
      metadata: { orderNumber, refundRupees, code: tmpl.code, params: tmpl.params },
    };
    this.emitInAppNotification(userId, inAppPayload);

    // 2. Email Confirmation (Critical)
    if (email) {
      try {
        await emailAdapter.sendRefundConfirmationEmail(email, orderNumber, refundRupees, lang);
      } catch (err) {
        logger.warn({ err, orderNumber, email }, 'Refund confirmation email dispatch failed');
      }
    }
  }

  /**
   * Low Balance Alert: Real-time In-App + 7-Day Cooldown Email
   */
  public async dispatchLowBalanceAlert(params: {
    userId: string;
    email?: string;
    balanceRupees: number;
  }): Promise<void> {
    const { userId, email, balanceRupees } = params;
    const lang = await this.getUserLang(userId);
    const tmpl = formatNotificationTemplate('WALLET_LOW_BALANCE', { balanceRupees }, lang);

    // 1. In-App Notification (Always visible in-app when balance is low)
    const inAppPayload: InAppNotificationPayload = {
      id: `wallet_low_balance_${userId}`,
      code: tmpl.code,
      params: tmpl.params,
      title: tmpl.title,
      message: tmpl.message,
      category: 'WALLET',
      tag: tmpl.tag,
      timestamp: new Date().toISOString(),
      metadata: { balanceRupees, code: tmpl.code, params: tmpl.params },
    };
    this.emitInAppNotification(userId, inAppPayload);

    // 2. Email with Strict 7-Day Cooldown (Prevents notification fatigue)
    if (email) {
      const now = Date.now();
      const lastSent = this.lowBalanceEmailCooldowns.get(userId) || 0;
      if (now - lastSent >= this.SEVEN_DAYS_MS) {
        if (this.canSendNonCriticalEmail(email)) {
          this.lowBalanceEmailCooldowns.set(userId, now);
          try {
            await emailAdapter.sendLowBalanceAlertEmail(email, balanceRupees);
            logger.info(
              { userId, email, balanceRupees },
              'Low balance alert email dispatched (7-day cooldown active)'
            );
          } catch (err) {
            logger.warn({ err, userId, email }, 'Low balance email dispatch failed');
          }
        }
      } else {
        logger.debug(
          {
            userId,
            remainingDays: ((this.SEVEN_DAYS_MS - (now - lastSent)) / (24 * 3600 * 1000)).toFixed(
              1
            ),
          },
          'Low balance email suppressed by 7-day cooldown'
        );
      }
    }
  }

  /**
   * Merchant Registration: In-App Status + Welcome Email + Admin Notice
   */
  public async dispatchMerchantApplicationReceived(params: {
    merchantId: string;
    userId: string;
    storeName: string;
    ownerEmail: string;
    phone: string;
    fssaiNumber: string;
    city: string;
  }): Promise<void> {
    const { merchantId, userId, storeName, ownerEmail, phone, fssaiNumber, city } = params;

    // 1. In-App to Merchant
    const inAppPayload: InAppNotificationPayload = {
      id: `merchant_app_${merchantId}`,
      title: `Store Application Submitted`,
      message: `Your store application for ${storeName} is under verification by our compliance team.`,
      category: 'STORE',
      tag: 'Under Review',
      timestamp: new Date().toISOString(),
    };
    this.emitInAppNotification(userId, inAppPayload);

    // 2. Welcome Email to Merchant Owner
    try {
      await emailAdapter.sendMerchantWelcomeEmail(ownerEmail, storeName);
    } catch (err) {
      logger.warn({ err, storeName }, 'Merchant welcome email dispatch failed');
    }

    // 3. Admin Alert Email & Realtime Alert
    const alertDetails: MerchantAlertDetails = {
      merchantId,
      storeName,
      ownerEmail,
      phone,
      fssaiNumber,
      city,
    };
    try {
      await emailAdapter.sendAdminNewMerchantAlertEmail(alertDetails);
      realtimeService.emitToAdmins('admin:merchant:application', {
        type: 'NEW_MERCHANT_APPLICATION',
        ...alertDetails,
      });
    } catch (err) {
      logger.warn({ err, merchantId }, 'Admin merchant alert dispatch failed');
    }
  }

  /**
   * Merchant Status Update: In-App + Status Email
   */
  public async dispatchMerchantStatusChanged(params: {
    merchantId: string;
    userId: string;
    email: string;
    storeName: string;
    status: 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'RESTORED';
    reason?: string;
  }): Promise<void> {
    const { merchantId, userId, email, storeName, status, reason } = params;

    const inAppPayload: InAppNotificationPayload = {
      id: `merchant_status_${merchantId}_${status.toLowerCase()}`,
      title: `Store Status: ${status}`,
      message: reason ? `Reason: ${reason}` : `Your store status has been updated to ${status}.`,
      category: 'STORE',
      tag: status,
      timestamp: new Date().toISOString(),
    };
    this.emitInAppNotification(userId, inAppPayload);

    try {
      await emailAdapter.sendMerchantStatusEmail(email, storeName, status, reason);
    } catch (err) {
      logger.warn({ err, email, status }, 'Merchant status email dispatch failed');
    }
  }
}

export const notificationService = NotificationService.getInstance();
