import { env } from '../../config/env.config.js';
import { httpRequest } from '../../common/http/http-client.js';
import { logger } from '../../common/logging/logger.js';
import { getConfiguredGeminiModels } from '../../modules/ai/gemini-nlu.service.js';

export interface LlmModelVerificationResult {
  verified: boolean;
  provider: string;
  primaryModel: string;
  verifiedModels?: string[];
  missingModels?: string[];
  availableModelsCount: number;
  reason?: string;
}

/**
 * Queries the active LLM provider's model listing API at startup to confirm
 * that the configured primary & fallback models exist and credentials work.
 * Fails closed when `strict` / production mode is enabled.
 */
export async function verifyLlmModelsOnBoot(
  strict = env.isProduction
): Promise<LlmModelVerificationResult> {
  if (env.NODE_ENV === 'test') {
    return {
      verified: true,
      provider: env.AI_PROVIDER,
      primaryModel: env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL : env.GEMINI_MODEL,
      availableModelsCount: 0,
      reason: 'Skipped in test environment',
    };
  }

  if (env.AI_PROVIDER === 'openai') {
    const key = env.OPENAI_API_KEY?.trim();
    if (!key) {
      const msg = 'OPENAI_API_KEY is not configured';
      if (strict) throw new Error(msg);
      logger.warn(msg);
      return {
        verified: false,
        provider: 'openai',
        primaryModel: env.OPENAI_MODEL,
        availableModelsCount: 0,
        reason: msg,
      };
    }

    try {
      const res = await httpRequest('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${key}` },
        timeoutMs: 8000,
        retries: 1,
        serviceName: 'openai-boot-verify',
      });
      if (res.status === 401 || res.status === 403) {
        const msg = `OpenAI API credentials rejected with HTTP ${res.status}`;
        if (strict) throw new Error(msg);
        logger.warn(msg);
        return {
          verified: false,
          provider: 'openai',
          primaryModel: env.OPENAI_MODEL,
          availableModelsCount: 0,
          reason: msg,
        };
      }
      if (!res.ok) {
        const msg = `OpenAI model verification returned HTTP ${res.status}; continuing with degraded verification`;
        logger.warn(msg);
        return {
          verified: false,
          provider: 'openai',
          primaryModel: env.OPENAI_MODEL,
          availableModelsCount: 0,
          reason: msg,
        };
      }
      const payload = (await res.json()) as { data?: Array<{ id: string }> };
      const ids = (payload.data || []).map((m) => m.id);
      if (!ids.includes(env.OPENAI_MODEL)) {
        const msg = `Configured OPENAI_MODEL="${env.OPENAI_MODEL}" was not found in OpenAI account models`;
        if (strict) throw new Error(msg);
        logger.warn({ model: env.OPENAI_MODEL }, msg);
        return {
          verified: false,
          provider: 'openai',
          primaryModel: env.OPENAI_MODEL,
          availableModelsCount: ids.length,
          reason: msg,
        };
      }
      logger.info(
        { provider: 'openai', model: env.OPENAI_MODEL },
        '✅ Verified OpenAI model on boot'
      );
      return {
        verified: true,
        provider: 'openai',
        primaryModel: env.OPENAI_MODEL,
        availableModelsCount: ids.length,
      };
    } catch (err: any) {
      if (
        err?.message?.includes('credentials rejected') ||
        err?.message?.includes('Configured OPENAI_MODEL')
      ) {
        throw err;
      }
      logger.warn(
        { err: err?.message },
        'OpenAI boot verification transient error; continuing startup'
      );
      return {
        verified: false,
        provider: 'openai',
        primaryModel: env.OPENAI_MODEL,
        availableModelsCount: 0,
        reason: err?.message,
      };
    }
  }

  // Gemini provider verification across configured cascade
  const geminiKey = env.GEMINI_API_KEY?.trim();
  const configuredModels = getConfiguredGeminiModels();
  const primaryModel = configuredModels[0] || env.GEMINI_MODEL;

  if (!geminiKey) {
    const msg = 'GEMINI_API_KEY is not configured';
    if (strict) throw new Error(msg);
    logger.warn(msg);
    return {
      verified: false,
      provider: 'gemini',
      primaryModel,
      availableModelsCount: 0,
      reason: msg,
    };
  }

  try {
    const res = await httpRequest(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'GET',
        timeoutMs: 8000,
        retries: 1,
        serviceName: 'gemini-boot-verify',
      }
    );
    if (res.status === 401 || res.status === 403) {
      const msg = `Gemini API credentials rejected with HTTP ${res.status}`;
      if (strict) throw new Error(msg);
      logger.warn(msg);
      return {
        verified: false,
        provider: 'gemini',
        primaryModel,
        availableModelsCount: 0,
        reason: msg,
      };
    }
    if (!res.ok) {
      const msg = `Gemini model verification returned HTTP ${res.status}; continuing with degraded verification`;
      logger.warn(msg);
      return {
        verified: false,
        provider: 'gemini',
        primaryModel,
        availableModelsCount: 0,
        reason: msg,
      };
    }

    const payload = (await res.json()) as { models?: Array<{ name: string }> };
    const names = (payload.models || []).map((m) => m.name.replace(/^models\//, ''));
    const verifiedModels = configuredModels.filter((m) => names.includes(m));
    const missingModels = configuredModels.filter((m) => !names.includes(m));

    if (!names.includes(primaryModel) && verifiedModels.length === 0) {
      const msg = `Configured GEMINI_MODEL="${primaryModel}" (cascade: ${configuredModels.join(', ')}) was not returned by Gemini /v1beta/models`;
      if (strict) throw new Error(msg);
      logger.warn({ primaryModel, missingModels, sampleAvailable: names.slice(0, 8) }, msg);
      return {
        verified: false,
        provider: 'gemini',
        primaryModel,
        verifiedModels,
        missingModels,
        availableModelsCount: names.length,
        reason: msg,
      };
    }

    if (missingModels.length > 0) {
      logger.warn(
        { primaryModel, verifiedModels, missingModels },
        'Some Gemini cascade models were unavailable; keeping verified models active'
      );
    }

    logger.info(
      { provider: 'gemini', primaryModel, verifiedModels, count: names.length },
      '✅ Verified Gemini model on boot'
    );
    return {
      verified: true,
      provider: 'gemini',
      primaryModel: verifiedModels[0] || primaryModel,
      verifiedModels,
      missingModels,
      availableModelsCount: names.length,
    };
  } catch (err: any) {
    if (
      err?.message?.includes('credentials rejected') ||
      err?.message?.includes('Configured GEMINI_MODEL')
    ) {
      throw err;
    }
    logger.warn(
      { err: err?.message },
      'Gemini boot verification transient error; continuing startup'
    );
    return {
      verified: false,
      provider: 'gemini',
      primaryModel,
      availableModelsCount: 0,
      reason: err?.message,
    };
  }
}
