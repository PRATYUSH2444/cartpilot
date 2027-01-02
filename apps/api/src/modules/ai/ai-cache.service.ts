import crypto from 'crypto';
import mongoose from 'mongoose';
import { AiCacheModel, ParsedAiIntent } from './ai-cache.model.js';
import { env } from '../../config/env.config.js';
import { logger } from '../../common/logging/logger.js';

export const AI_CACHE_SCHEMA_VERSION = 2;

export function normalizeCacheText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s₹]/gu, ' ')
    .replace(
      /\b(?:please|pls|plz|bhai|yaar|bro|sir|mam|ji|karo|do|de|batao|banao|krdo|aapjo|nakho|mukho)\b/giu,
      ' '
    )
    .replace(/(?:कृपया|प्लीज़|भाई|जी|કૃપા\s*કરીને|પ્લીઝ|ભાઈ)/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export class AiCacheService {
  public static buildCacheKey(
    message: string,
    stateContext?: {
      lastDishKey?: string;
      servings?: number;
      lang?: string;
      storeId?: string;
    }
  ): { normalizedMessage: string; cacheKey: string } {
    const normalizedMessage = normalizeCacheText(message);
    const langTag = stateContext?.lang ? String(stateContext.lang).toLowerCase() : 'en';
    const storeTag = stateContext?.storeId ? String(stateContext.storeId) : 'default';
    const stateTag = stateContext?.lastDishKey
      ? `d:${stateContext.lastDishKey}|s:${stateContext.servings || 4}`
      : 'd:none';
    const hash = crypto
      .createHash('sha256')
      .update(
        `v${AI_CACHE_SCHEMA_VERSION}|l:${langTag}|st:${storeTag}|${stateTag}|${normalizedMessage}`
      )
      .digest('hex')
      .slice(0, 32);

    return {
      normalizedMessage,
      cacheKey: `v${AI_CACHE_SCHEMA_VERSION}:${hash}`,
    };
  }

  public static async getCachedIntent(
    message: string,
    stateContext?: {
      lastDishKey?: string;
      servings?: number;
      lang?: string;
      storeId?: string;
    }
  ): Promise<{ hit: true; parsedIntent: ParsedAiIntent; modelUsed: string } | { hit: false }> {
    if (mongoose.connection.readyState !== 1) return { hit: false };
    const { cacheKey } = this.buildCacheKey(message, stateContext);
    const { cacheKey: globalCacheKey } = this.buildCacheKey(message, {
      lang: stateContext?.lang,
      storeId: stateContext?.storeId,
    });

    try {
      const keysToCheck = cacheKey === globalCacheKey ? [cacheKey] : [cacheKey, globalCacheKey];
      const doc = await AiCacheModel.findOne({
        cacheKey: { $in: keysToCheck },
        schemaVersion: AI_CACHE_SCHEMA_VERSION,
        expiresAt: { $gt: new Date() },
      });

      if (!doc) return { hit: false };

      doc.hits += 1;
      await doc.save().catch(() => {});

      return {
        hit: true,
        parsedIntent: doc.parsedIntent,
        modelUsed: doc.modelUsed,
      };
    } catch (err) {
      logger.warn({ err }, 'AiCache lookup failed');
      return { hit: false };
    }
  }

  public static async setCachedIntent(
    message: string,
    parsedIntent: ParsedAiIntent,
    modelUsed: string,
    stateContext?: {
      lastDishKey?: string;
      servings?: number;
      lang?: string;
      storeId?: string;
    }
  ): Promise<void> {
    if (mongoose.connection.readyState !== 1) return;
    // Never cache unclear errors or transient clarifications from empty input
    if (!message.trim() || parsedIntent.intent === 'unclear') return;

    // If query is self-contained (explicit dish or product list or order/out_of_scope), store under dish-context-free key too
    const isSelfContained =
      parsedIntent.intent === 'product_list' ||
      parsedIntent.intent === 'out_of_scope' ||
      parsedIntent.intent === 'order_help' ||
      Boolean(
        parsedIntent.dish &&
        message.toLowerCase().includes(parsedIntent.dish.toLowerCase().split(' ')[0] || '')
      );

    const { cacheKey, normalizedMessage } = this.buildCacheKey(
      message,
      isSelfContained ? { lang: stateContext?.lang, storeId: stateContext?.storeId } : stateContext
    );
    const ttlHours = Math.max(1, env.AI_CACHE_TTL_HOURS || 168);
    const expiresAt = new Date(Date.now() + ttlHours * 3600_000);

    try {
      await AiCacheModel.findOneAndUpdate(
        { cacheKey },
        {
          $set: {
            schemaVersion: AI_CACHE_SCHEMA_VERSION,
            normalizedMessage,
            parsedIntent,
            modelUsed,
            expiresAt,
          },
          $setOnInsert: { hits: 1 },
        },
        { upsert: true, setDefaultsOnInsert: false }
      );
    } catch (err) {
      logger.warn({ err }, 'AiCache write failed');
    }
  }
}
