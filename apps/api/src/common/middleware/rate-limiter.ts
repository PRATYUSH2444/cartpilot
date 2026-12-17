import { Request, Response, NextFunction } from 'express';
import mongoose, { Schema, Document, Model } from 'mongoose';
import { tryNormalizeIndianPhone } from '@cartpilot/shared/phone';
import { AppError } from '../errors/app-error.js';
import { logger } from '../logging/logger.js';

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

interface IRateLimitEntry extends Document {
  key: string;
  count: number;
  resetAt: Date;
}

const RateLimitEntrySchema = new Schema<IRateLimitEntry>(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, required: true, default: 1 },
    resetAt: { type: Date, required: true },
  },
  { timestamps: false }
);
RateLimitEntrySchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

const RateLimitEntryModel: Model<IRateLimitEntry> =
  mongoose.models.RateLimitEntry ||
  mongoose.model<IRateLimitEntry>('RateLimitEntry', RateLimitEntrySchema);

const MAX_MEMORY_ENTRIES = 5000;
const memoryStore = new Map<string, RateLimitRecord>();

function pruneMemoryStore(now: number): void {
  if (memoryStore.size < MAX_MEMORY_ENTRIES) return;
  for (const [k, rec] of memoryStore.entries()) {
    if (now > rec.resetAt) {
      memoryStore.delete(k);
    }
  }
  while (memoryStore.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey === undefined) break;
    memoryStore.delete(oldestKey);
  }
}

async function consumeRateLimitWindow(
  key: string,
  windowMs: number,
  now: number
): Promise<RateLimitRecord> {
  if (mongoose.connection.readyState === 1) {
    try {
      const nowDate = new Date(now);
      let doc = await RateLimitEntryModel.findOneAndUpdate(
        { key, resetAt: { $gt: nowDate } },
        { $inc: { count: 1 } },
        { returnDocument: 'after' }
      ).lean();

      if (!doc) {
        try {
          doc = await RateLimitEntryModel.findOneAndUpdate(
            { key, $or: [{ resetAt: { $lte: nowDate } }, { resetAt: { $exists: false } }] },
            { $set: { key, count: 1, resetAt: new Date(now + windowMs) } },
            { upsert: true, returnDocument: 'after' }
          ).lean();
        } catch (err: any) {
          if (err?.code === 11000) {
            doc = await RateLimitEntryModel.findOneAndUpdate(
              { key, resetAt: { $gt: nowDate } },
              { $inc: { count: 1 } },
              { returnDocument: 'after' }
            ).lean();
          } else {
            throw err;
          }
        }
      }

      if (doc) {
        return {
          count: doc.count,
          resetAt: new Date(doc.resetAt).getTime(),
        };
      }
    } catch (err) {
      logger.warn({ err, key }, 'Rate limiter DB persistence fallback to bounded memory store');
    }
  }

  let record = memoryStore.get(key);
  if (!record || now > record.resetAt) {
    pruneMemoryStore(now);
    record = {
      count: 1,
      resetAt: now + windowMs,
    };
    memoryStore.set(key, record);
  } else {
    record.count += 1;
  }
  return record;
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  keyGenerator?: (req: Request) => string;
  message?: string;
  errorCode?: string;
}

/**
 * Creates a distributed (MongoDB TTL) + bounded in-memory sliding-window rate limiting middleware.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const {
    windowMs,
    max,
    keyGenerator = (req: Request) => req.ip || req.socket.remoteAddress || 'unknown-client',
    message = 'Too many requests. Please try again later.',
    errorCode = 'RATE_LIMIT_EXCEEDED',
  } = options;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // In test environment, allow bypassing unless specifically testing rate limits
    if (process.env.NODE_ENV === 'test' && !req.headers['x-test-rate-limit']) {
      return next();
    }

    try {
      const key = keyGenerator(req);
      const now = Date.now();
      const record = await consumeRateLimitWindow(key, windowMs, now);

      const remaining = Math.max(0, max - record.count);
      const retryAfterSeconds = Math.max(1, Math.ceil((record.resetAt - now) / 1000));

      res.setHeader('X-RateLimit-Limit', max);
      res.setHeader('X-RateLimit-Remaining', remaining);
      res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetAt / 1000));

      if (record.count > max) {
        res.setHeader('Retry-After', retryAfterSeconds);
        logger.warn({ key, count: record.count, max }, 'Rate limit exceeded');
        return next(
          new AppError(errorCode, message, 429, {
            retryAfterSeconds,
          })
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Strict Rate Limiter for Authentication endpoints (/auth/login, /auth/register, /auth/forgot-password).
 * Max 5 attempts per IP/Email within a 1-minute window.
 */
export const authRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 5,
  keyGenerator: (req) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
    return `auth:${ip}:${email}`;
  },
  message: 'Too many authentication attempts. Please try again after 1 minute.',
  errorCode: 'AUTH_RATE_LIMIT_EXCEEDED',
});

/**
 * Hourly IP Rate Limiter for OTP endpoints.
 * Max 20 requests per hour per client IP.
 */
export const otpIpHourlyRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    return `otp:ip:${ip}`;
  },
  message: 'Too many OTP requests from your network. Please try again in an hour.',
  errorCode: 'OTP_IP_RATE_LIMIT_EXCEEDED',
});

/**
 * Hourly Normalized-Phone Rate Limiter for OTP dispatch (/auth/phone/send-otp).
 * Max 5 OTP sends per hour per +91 mobile number.
 */
export const otpPhoneRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => {
    const normalized =
      typeof req.body?.phone === 'string' ? tryNormalizeIndianPhone(req.body.phone) : null;
    if (normalized) {
      return `otp:phone:${normalized}`;
    }
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    return `otp:phone:raw:${ip}`;
  },
  message:
    'Maximum 5 OTP requests per hour reached for this mobile number. Please try again later.',
  errorCode: 'OTP_PHONE_RATE_LIMIT_EXCEEDED',
});

/**
 * Rate Limiter for Customer Support Tickets (/api/v1/support).
 * Max 5 tickets per hour per user/IP.
 */
export const supportRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  keyGenerator: (req) => {
    const authUser = (req as any).user;
    const userId = authUser?.userId || authUser?.id;
    if (userId) return `support:user:${userId}`;
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    return `support:ip:${ip}`;
  },
  message:
    'Support ticket limit reached (5 requests per hour). If urgent, please email us directly.',
  errorCode: 'SUPPORT_RATE_LIMIT_EXCEEDED',
});

/**
 * Public Location API Rate Limiter (/api/v1/location/*).
 * Max 60 requests per minute per client IP.
 */
export const locationRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    return `loc:${ip}`;
  },
  message: 'Too many location lookup requests. Please wait a moment and try again.',
  errorCode: 'LOCATION_RATE_LIMIT_EXCEEDED',
});

/**
 * Reset rate-limit windows (memory cache synchronously, and persisted DB entries unless memoryOnly is true).
 */
export async function resetRateLimits(options?: { memoryOnly?: boolean }): Promise<void> {
  memoryStore.clear();
  if (!options?.memoryOnly && mongoose.connection.readyState === 1) {
    const { OtpLockoutModel } = await import('../../modules/auth/otp.model.js');
    await Promise.all([RateLimitEntryModel.deleteMany({}), OtpLockoutModel.deleteMany({})]);
  }
}
