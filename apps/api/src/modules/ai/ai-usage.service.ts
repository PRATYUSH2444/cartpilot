import mongoose from 'mongoose';
import { AiUsageModel, AiUserDailyUsageModel, AiModelHealthModel } from './ai-usage.model.js';
import { logger } from '../../common/logging/logger.js';
import { env } from '../../config/env.config.js';

export type UsageEventKind =
  | 'guard_blocked'
  | 'out_of_scope'
  | 'router_hit'
  | 'library_hit'
  | 'cache_hit'
  | 'gemini_success'
  | 'gemini_error'
  | 'rate_limit_429'
  | 'degraded_fallback';

/**
 * Returns YYYY-MM-DD in Pacific Time (used by Google Gemini free-tier daily quota reset).
 */
export function getPacificDateKey(date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Computes the next midnight in America/Los_Angeles (Pacific Time).
 */
export function getNextPacificMidnight(from = new Date()): Date {
  // Iterate up to 26 hours ahead until PT date key flips
  const currentPt = getPacificDateKey(from);
  const probe = new Date(from.getTime());
  probe.setUTCMinutes(0, 0, 0);
  for (let i = 1; i <= 26; i++) {
    const candidate = new Date(probe.getTime() + i * 3600_000);
    if (getPacificDateKey(candidate) !== currentPt) {
      return candidate;
    }
  }
  return new Date(from.getTime() + 24 * 3600_000);
}

export class AiUsageService {
  private static isDbReady(): boolean {
    return mongoose.connection.readyState === 1;
  }

  public static async recordEvent(
    kind: UsageEventKind,
    opts?: {
      model?: string;
      inputTokens?: number;
      outputTokens?: number;
      cachedTokens?: number;
      totalTokens?: number;
      errorMessage?: string;
    }
  ): Promise<void> {
    if (!this.isDbReady()) return;
    const dateKey = getPacificDateKey();

    const incFields: Record<string, number> = { callsTotal: 1 };
    if (kind === 'guard_blocked') incFields.guardBlocked = 1;
    if (kind === 'out_of_scope') incFields.outOfScopeBlocked = 1;
    if (kind === 'router_hit') incFields.routerHits = 1;
    if (kind === 'library_hit') incFields.libraryHits = 1;
    if (kind === 'cache_hit') incFields.cacheHits = 1;
    if (kind === 'gemini_success') incFields.geminiCalls = 1;
    if (kind === 'degraded_fallback') incFields.degradedFallbacks = 1;
    if (kind === 'gemini_error') {
      incFields.geminiCalls = 1;
      incFields.errorsTotal = 1;
    }
    if (kind === 'rate_limit_429') {
      incFields.rateLimit429Count = 1;
      incFields.errorsTotal = 1;
    }

    const inTok = Math.max(0, Number(opts?.inputTokens) || 0);
    const outTok = Math.max(0, Number(opts?.outputTokens) || 0);
    const cachedTok = Math.max(0, Number(opts?.cachedTokens) || 0);
    const totTok = Math.max(0, Number(opts?.totalTokens) || inTok + outTok);

    if (inTok > 0) incFields.inputTokens = inTok;
    if (outTok > 0) incFields.outputTokens = outTok;
    if (cachedTok > 0) incFields.cachedTokens = cachedTok;
    if (totTok > 0) incFields.totalTokens = totTok;

    const safeModel = opts?.model ? opts.model.replace(/[^\w.-]/g, '_') : undefined;
    if (safeModel) {
      incFields[`byModel.${safeModel}.calls`] = 1;
      if (kind === 'gemini_success') incFields[`byModel.${safeModel}.successes`] = 1;
      if (kind === 'gemini_error') incFields[`byModel.${safeModel}.errors`] = 1;
      if (kind === 'rate_limit_429') incFields[`byModel.${safeModel}.rateLimit429`] = 1;
      if (inTok > 0) incFields[`byModel.${safeModel}.inputTokens`] = inTok;
      if (outTok > 0) incFields[`byModel.${safeModel}.outputTokens`] = outTok;
      if (cachedTok > 0) incFields[`byModel.${safeModel}.cachedTokens`] = cachedTok;
      if (totTok > 0) incFields[`byModel.${safeModel}.totalTokens`] = totTok;
    }

    const setFields: Record<string, any> = {};
    if (safeModel && opts?.errorMessage) {
      setFields[`byModel.${safeModel}.lastError`] = opts.errorMessage.slice(0, 240);
      setFields[`byModel.${safeModel}.lastErrorAt`] = new Date();
    }

    try {
      await AiUsageModel.findOneAndUpdate(
        { dateKey },
        {
          $inc: incFields,
          ...(Object.keys(setFields).length > 0 ? { $set: setFields } : {}),
        },
        { upsert: true }
      );
    } catch (err) {
      logger.warn({ err, kind }, 'Failed to record AI usage telemetry');
    }
  }

  public static async checkUserDailyBudget(userId: string): Promise<{
    allowed: boolean;
    usedMessages: number;
    usedGeminiCalls: number;
    limit: number;
  }> {
    const limit = Math.max(5, env.AI_USER_DAILY_CALL_LIMIT || 40);
    if (!this.isDbReady() || !mongoose.Types.ObjectId.isValid(userId)) {
      return { allowed: true, usedMessages: 0, usedGeminiCalls: 0, limit };
    }

    const dateKey = getPacificDateKey();
    const expiresAt = new Date(Date.now() + 48 * 3600_000);
    const doc = await AiUserDailyUsageModel.findOneAndUpdate(
      { userId: new mongoose.Types.ObjectId(userId), dateKey },
      {
        $inc: { messagesToday: 1 },
        $setOnInsert: { geminiCallsToday: 0, expiresAt },
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();

    const usedMessages = doc?.messagesToday || 1;
    const usedGeminiCalls = doc?.geminiCallsToday || 0;
    return {
      allowed: usedMessages <= limit * 3 && usedGeminiCalls < limit,
      usedMessages,
      usedGeminiCalls,
      limit,
    };
  }

  public static async incrementUserGeminiCall(userId: string): Promise<void> {
    if (!this.isDbReady() || !mongoose.Types.ObjectId.isValid(userId)) return;
    const dateKey = getPacificDateKey();
    await AiUserDailyUsageModel.updateOne(
      { userId: new mongoose.Types.ObjectId(userId), dateKey },
      {
        $inc: { geminiCallsToday: 1 },
        $setOnInsert: { expiresAt: new Date(Date.now() + 48 * 3600_000) },
      },
      { upsert: true }
    ).catch(() => {});
  }

  public static async isGlobalBudgetAvailable(): Promise<boolean> {
    if (!this.isDbReady()) return true;
    const dateKey = getPacificDateKey();
    const doc = await AiUsageModel.findOne({ dateKey }).select('geminiCalls').lean();
    const budget = Math.max(10, env.AI_GLOBAL_DAILY_CALL_BUDGET || 1200);
    return (doc?.geminiCalls || 0) < budget;
  }

  public static async getAdminUsageSummary(days = 7) {
    if (!this.isDbReady()) {
      return { today: null, history: [], modelHealth: [] };
    }
    const todayKey = getPacificDateKey();
    const [history, modelHealth] = await Promise.all([
      AiUsageModel.find().sort({ dateKey: -1 }).limit(days).lean(),
      AiModelHealthModel.find().sort({ modelName: 1 }).lean(),
    ]);
    const today = history.find((h) => h.dateKey === todayKey) || null;
    return {
      todayKey,
      globalDailyBudget: env.AI_GLOBAL_DAILY_CALL_BUDGET,
      userDailyLimit: env.AI_USER_DAILY_CALL_LIMIT,
      today,
      history,
      modelHealth,
    };
  }
}
