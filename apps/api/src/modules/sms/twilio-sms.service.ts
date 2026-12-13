import crypto from 'crypto';
import mongoose, { Schema, Document, Model } from 'mongoose';
import { env } from '../../config/env.config.js';
import { logger } from '../../common/logging/logger.js';
import { auditService } from '../audit/audit.service.js';
import { BadRequestError, UnauthorizedError } from '../../common/errors/app-error.js';
import { httpRequest } from '../../common/http/http-client.js';

interface ISmsDispatchWindow extends Document {
  phone: string;
  timestamps: Date[];
  expiresAt: Date;
}

const SmsDispatchWindowSchema = new Schema<ISmsDispatchWindow>(
  {
    phone: { type: String, required: true, unique: true },
    timestamps: { type: [Date], default: [] },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false }
);
SmsDispatchWindowSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const SmsDispatchWindowModel: Model<ISmsDispatchWindow> =
  mongoose.models.SmsDispatchWindow ||
  mongoose.model<ISmsDispatchWindow>('SmsDispatchWindow', SmsDispatchWindowSchema);

interface ISmsWebhookEvent extends Document {
  eventId: string;
  expiresAt: Date;
}

const SmsWebhookEventSchema = new Schema<ISmsWebhookEvent>(
  {
    eventId: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false }
);
SmsWebhookEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const SmsWebhookEventModel: Model<ISmsWebhookEvent> =
  mongoose.models.SmsWebhookEvent ||
  mongoose.model<ISmsWebhookEvent>('SmsWebhookEvent', SmsWebhookEventSchema);

export interface SendSmsParams {
  to: string;
  body: string;
  messageId?: string;
}

export interface SendSmsResult {
  success: boolean;
  sid?: string;
  error?: string;
  carrier?: string;
}

export class TwilioSmsService {
  private static readonly MAX_CACHE_ENTRIES = 2000;
  // Bounded anti-pumping fallback cache: phone -> Array of timestamps in ms
  private static dispatchHistory = new Map<string, number[]>();
  // Bounded processed webhook idempotency fallback cache: eventId -> timestamp
  private static processedEvents = new Map<string, number>();

  public static resetMemoryCachesForTest(): void {
    this.dispatchHistory.clear();
    this.processedEvents.clear();
  }

  private static pruneOldEntries(now: number): void {
    if (this.dispatchHistory.size >= this.MAX_CACHE_ENTRIES) {
      for (const [k, list] of this.dispatchHistory.entries()) {
        if (!list.some((t) => now - t < 3600000)) {
          this.dispatchHistory.delete(k);
        }
      }
      while (this.dispatchHistory.size >= this.MAX_CACHE_ENTRIES) {
        const oldest = this.dispatchHistory.keys().next().value;
        if (oldest === undefined) break;
        this.dispatchHistory.delete(oldest);
      }
    }
    if (this.processedEvents.size >= this.MAX_CACHE_ENTRIES) {
      const oneHourAgo = now - 3600000;
      for (const [id, time] of this.processedEvents.entries()) {
        if (time < oneHourAgo) this.processedEvents.delete(id);
      }
      while (this.processedEvents.size >= this.MAX_CACHE_ENTRIES) {
        const oldest = this.processedEvents.keys().next().value;
        if (oldest === undefined) break;
        this.processedEvents.delete(oldest);
      }
    }
  }

  /**
   * Normalizes an Indian (+91) or international mobile number to standard E.164.
   */
  public static normalizeE164(phone: string): string {
    const clean = phone.trim().replace(/[\s\-()]/g, '');
    if (/^\d{10}$/.test(clean)) {
      return `+91${clean}`;
    }
    if (/^\+91\d{10}$/.test(clean)) {
      return clean;
    }
    if (/^\+?[1-9]\d{7,14}$/.test(clean)) {
      return clean.startsWith('+') ? clean : `+${clean}`;
    }
    throw new BadRequestError(
      'Invalid mobile number format. Please provide a valid 10-digit Indian number (+91)'
    );
  }

  /**
   * Masks a mobile number for secure, privacy-compliant audit logs.
   * Example: +919876543210 -> +91******3210
   */
  public static maskPhone(phone: string): string {
    if (!phone || phone.length < 8) return '****';
    const clean = phone.trim();
    const prefix = clean.slice(0, 3);
    const suffix = clean.slice(-4);
    return `${prefix}******${suffix}`;
  }

  /**
   * Validates rate limits to prevent OTP pumping and SMS toll fraud (persisted across instances in MongoDB).
   * Max 1 request per 60 seconds; max 5 requests per hour per phone.
   */
  private static async checkRateLimit(phone: string): Promise<void> {
    const now = Date.now();
    this.pruneOldEntries(now);

    let history: number[];
    if (mongoose.connection.readyState === 1) {
      const existing = await SmsDispatchWindowModel.findOne({ phone }).lean();
      history = (existing?.timestamps || []).map((d) => new Date(d).getTime());
    } else {
      history = this.dispatchHistory.get(phone) || [];
    }

    const lastHour = history.filter((t) => now - t < 3600000);

    if (lastHour.length > 0) {
      const mostRecent = lastHour[lastHour.length - 1];
      if (mostRecent !== undefined && now - mostRecent < 60000) {
        const waitSec = Math.ceil((60000 - (now - mostRecent)) / 1000);
        throw new BadRequestError(
          `Please wait ${waitSec} second(s) before requesting a new SMS OTP`
        );
      }
    }

    if (lastHour.length >= 5) {
      throw new BadRequestError(
        'Too many SMS verification requests for this number. Please try again after 1 hour.'
      );
    }

    lastHour.push(now);
    this.dispatchHistory.set(phone, lastHour);

    if (mongoose.connection.readyState === 1) {
      await SmsDispatchWindowModel.findOneAndUpdate(
        { phone },
        {
          $set: {
            phone,
            timestamps: lastHour.map((t) => new Date(t)),
            expiresAt: new Date(now + 3600000),
          },
        },
        { upsert: true }
      );
    }
  }

  /**
   * Helper to parse Twilio error responses into clear, actionable human explanations.
   */
  public static parseTwilioError(responseText: string, phone: string): string {
    try {
      const parsed = JSON.parse(responseText);
      const code = parsed.code;
      const msg = parsed.message || '';

      if (code === 21608) {
        return `Twilio Trial Account: ${phone} is unverified. Trial accounts can only send SMS to numbers registered under 'Verified Caller IDs' in Twilio Console (twilio.com/console/phone-numbers/verified). Add your phone number there or upgrade your Twilio account.`;
      }
      if (code === 20003) {
        return 'Twilio Authentication Failed: Invalid Account SID or Auth Token. Please check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN on Render.';
      }
      if (code === 21408) {
        return 'Twilio Geo-Permission Disabled: SMS dispatch to India (+91) is disabled in your Twilio account. Enable it in Twilio Console -> Messaging -> Settings -> Geo Permissions -> Check "India".';
      }
      if (code === 21211) {
        return `Invalid Phone Number format: Twilio rejected ${phone}. Ensure it is an active mobile number.`;
      }
      if (code === 21606) {
        return 'The "From" number configured in TWILIO_PHONE_NUMBER is not a valid SMS-capable number in your Twilio account.';
      }
      return msg || responseText;
    } catch {
      return responseText;
    }
  }

  /**
   * Checks whether real Twilio credentials have been provided in the environment.
   */
  public static isTwilioConfigured(): boolean {
    return Boolean(
      env.TWILIO_ACCOUNT_SID &&
      env.TWILIO_AUTH_TOKEN &&
      (env.TWILIO_PHONE_NUMBER || env.TWILIO_MESSAGING_SERVICE_SID || env.TWILIO_VERIFY_SERVICE_SID)
    );
  }

  /**
   * Checks whether Twilio Verify Service is configured (where Twilio generates & validates the OTP).
   */
  public static isVerifyServiceActive(): boolean {
    return Boolean(
      env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID
    );
  }

  /**
   * Validates an OTP code against Twilio Verify Service's VerificationCheck endpoint.
   */
  public static async verifyCode(
    phone: string,
    code: string
  ): Promise<{ valid: boolean; status?: string; error?: string }> {
    if (!this.isVerifyServiceActive()) {
      return { valid: false, error: 'Twilio Verify Service is not configured' };
    }

    const normalizedPhone = this.normalizeE164(phone);
    const masked = this.maskPhone(normalizedPhone);
    const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString(
      'base64'
    );
    const checkUrl = `https://verify.twilio.com/v2/Services/${env.TWILIO_VERIFY_SERVICE_SID}/VerificationCheck`;

    try {
      const bodyParams = new URLSearchParams();
      bodyParams.append('To', normalizedPhone);
      bodyParams.append('Code', code.trim());

      const res = await httpRequest(checkUrl, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: bodyParams.toString(),
        timeoutMs: 8000,
        serviceName: 'twilio-verify-check',
      });

      const responseText = await res.text();
      if (res.ok) {
        const json = JSON.parse(responseText);
        if (json.status === 'approved') {
          logger.info({ phone: masked, sid: json.sid }, '✅ Twilio Verify OTP approved');
          return { valid: true, status: json.status };
        }
        logger.warn({ phone: masked, status: json.status }, '⚠️ Twilio Verify OTP not approved');
        return { valid: false, status: json.status, error: 'Invalid or expired OTP code.' };
      }

      const friendly = this.parseTwilioError(responseText, normalizedPhone);
      logger.warn({ phone: masked, error: friendly }, '⚠️ Twilio Verify check failed');
      return { valid: false, error: friendly };
    } catch (err: any) {
      logger.error(
        { phone: masked, err: err?.message },
        '❌ Network error verifying code with Twilio Verify'
      );
      return { valid: false, error: 'Unable to verify OTP with SMS carrier. Please try again.' };
    }
  }

  /**
   * Delivers an SMS message to the carrier via Twilio Programmable Messaging or Twilio Verify.
   */
  public static async sendSms(params: SendSmsParams): Promise<SendSmsResult> {
    const normalizedPhone = this.normalizeE164(params.to);
    const masked = this.maskPhone(normalizedPhone);

    await this.checkRateLimit(normalizedPhone);

    const hasTwilioCredentials = this.isTwilioConfigured();

    if (!hasTwilioCredentials) {
      logger.info(
        { phone: masked, messageLength: params.body.length },
        '📱 [DEV/TEST] Twilio credentials not fully configured; SMS dispatch simulated cleanly.'
      );
      return {
        success: true,
        sid: `sim_${crypto.randomBytes(8).toString('hex')}`,
        carrier: 'SIMULATED',
      };
    }

    try {
      const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString(
        'base64'
      );

      // Mode A: Twilio Verify Service API (if TWILIO_VERIFY_SERVICE_SID is set)
      if (env.TWILIO_VERIFY_SERVICE_SID) {
        const verifyUrl = `https://verify.twilio.com/v2/Services/${env.TWILIO_VERIFY_SERVICE_SID}/Verifications`;
        const bodyParams = new URLSearchParams();
        bodyParams.append('To', normalizedPhone);
        bodyParams.append('Channel', 'sms');

        const res = await httpRequest(verifyUrl, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: bodyParams.toString(),
          timeoutMs: 8000,
          serviceName: 'twilio-verify-start',
        });

        const responseText = await res.text();
        if (res.ok) {
          const json = JSON.parse(responseText);
          logger.info(
            { phone: masked, sid: json.sid },
            '✅ Real OTP dispatched via Twilio Verify API'
          );
          return { success: true, sid: json.sid, carrier: 'TWILIO_VERIFY' };
        } else {
          const friendly = this.parseTwilioError(responseText, normalizedPhone);
          logger.error(
            { phone: masked, error: friendly },
            '❌ Twilio Verify rejected dispatch request'
          );
          return { success: false, error: friendly };
        }
      }

      // Mode B: Twilio Programmable Messaging API
      const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;
      const bodyParams = new URLSearchParams();
      bodyParams.append('To', normalizedPhone);
      bodyParams.append('Body', params.body);

      if (env.TWILIO_MESSAGING_SERVICE_SID) {
        bodyParams.append('MessagingServiceSid', env.TWILIO_MESSAGING_SERVICE_SID);
      } else if (env.TWILIO_PHONE_NUMBER) {
        bodyParams.append('From', env.TWILIO_PHONE_NUMBER);
      }

      const res = await httpRequest(twilioUrl, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: bodyParams.toString(),
        timeoutMs: 8000,
        serviceName: 'twilio-sms',
      });

      const responseText = await res.text();

      if (res.ok) {
        let sid: string | undefined;
        try {
          const json = JSON.parse(responseText);
          sid = json.sid;
        } catch {
          // Ignore non-JSON body fallback
        }

        logger.info(
          { phone: masked, sid },
          '✅ Real SMS OTP dispatched to carrier via Twilio Programmable Messaging'
        );

        await auditService.recordEvent({
          eventType: 'SMS_DISPATCHED',
          actorId: 'TWILIO_SMS_SERVICE',
          actorRole: 'SYSTEM',
          resourceId: normalizedPhone,
          resourceType: 'USER',
          payload: {
            maskedPhone: masked,
            sid,
            carrier: 'TWILIO',
          },
        });

        return { success: true, sid, carrier: 'TWILIO' };
      } else {
        const friendly = this.parseTwilioError(responseText, normalizedPhone);
        logger.error(
          { phone: masked, error: friendly },
          '❌ Twilio carrier rejected SMS dispatch request'
        );

        await auditService.recordEvent({
          eventType: 'SMS_DELIVERY_FAILED',
          actorId: 'TWILIO_SMS_SERVICE',
          actorRole: 'SYSTEM',
          resourceId: normalizedPhone,
          resourceType: 'USER',
          payload: {
            maskedPhone: masked,
            error: friendly,
          },
        });

        return { success: false, error: friendly };
      }
    } catch (err: any) {
      logger.error(
        { phone: masked, err: err?.message || err },
        '❌ Network error communicating with Twilio API'
      );
      return { success: false, error: err?.message || 'Network error communicating with Twilio' };
    }
  }

  /**
   * Diagnostic test tool to verify Twilio connectivity live.
   */
  public static async testConnection(targetPhone = '+919999999999'): Promise<{
    configured: boolean;
    success: boolean;
    message: string;
    sid?: string;
    details?: any;
  }> {
    if (!this.isTwilioConfigured()) {
      return {
        configured: false,
        success: false,
        message:
          'Twilio credentials not found in environment. Please set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER.',
      };
    }

    const testResult = await this.sendSms({
      to: targetPhone,
      body: 'CartPilot Diagnostic: Your Twilio SMS integration is working live and active!',
    });

    return {
      configured: true,
      success: testResult.success,
      message: testResult.success
        ? `Test SMS dispatched successfully to ${this.maskPhone(targetPhone)}`
        : testResult.error || 'Failed to dispatch test SMS',
      sid: testResult.sid,
    };
  }

  /**
   * Handles Clerk custom SMS delivery webhook (`sms.created`).
   * Clerk generates and verifies the OTP code; this webhook delivers it through Twilio.
   */
  public static async handleClerkSmsWebhook(
    payload: string,
    headers: Record<string, string>
  ): Promise<{ received: boolean; dispatched: boolean }> {
    const webhookSecret = env.CLERK_SMS_WEBHOOK_SECRET || env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      logger.error(
        'Clerk SMS webhook rejected: CLERK_SMS_WEBHOOK_SECRET / CLERK_WEBHOOK_SECRET is not configured'
      );
      throw new UnauthorizedError('Clerk SMS webhook secret is not configured');
    }

    let event: any;
    try {
      const { Webhook } = await import('svix');
      const wh = new Webhook(webhookSecret);
      const verified = wh.verify(payload, headers) as any;
      event = verified && typeof verified === 'object' ? verified : JSON.parse(payload);
    } catch {
      throw new UnauthorizedError('Invalid Clerk SMS webhook Svix signature');
    }

    if (event.type !== 'sms.created') {
      logger.warn({ type: event.type }, 'Ignoring non-SMS Clerk webhook event');
      return { received: true, dispatched: false };
    }

    const data = event.data;
    const eventId = event.data?.id || (event as any).id;

    // Distributed idempotency check: don't dispatch duplicate SMS if Clerk retries webhook across instances
    if (eventId) {
      if (mongoose.connection.readyState === 1) {
        try {
          await SmsWebhookEventModel.create({
            eventId,
            expiresAt: new Date(Date.now() + 3600000),
          });
        } catch (err: any) {
          if (err?.code === 11000) {
            logger.info(
              { eventId },
              'Duplicate Clerk sms.created webhook received; skipping dispatch.'
            );
            return { received: true, dispatched: false };
          }
          throw err;
        }
      } else {
        if (this.processedEvents.has(eventId)) {
          logger.info(
            { eventId },
            'Duplicate Clerk sms.created webhook received; skipping dispatch.'
          );
          return { received: true, dispatched: false };
        }
      }
      this.pruneOldEntries(Date.now());
      this.processedEvents.set(eventId, Date.now());
    }

    const toPhone = data.to_phone_number;
    const message = data.message;

    if (!toPhone || !message) {
      logger.error({ data }, 'Clerk sms.created payload missing to_phone_number or message');
      throw new BadRequestError('Invalid Clerk SMS payload: missing to_phone_number or message');
    }

    const result = await this.sendSms({
      to: toPhone,
      body: message,
      messageId: eventId,
    });

    return { received: true, dispatched: result.success };
  }
}
