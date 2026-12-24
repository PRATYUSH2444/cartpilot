import { describe, it, expect, vi, afterEach } from 'vitest';
import { validateEnvConfig, env } from '../config/env.config.js';
import { httpRequest } from '../common/http/http-client.js';
import { verifyLlmModelsOnBoot } from '../integrations/llm/model-verifier.js';

const BASE_PROD_ENV = {
  NODE_ENV: 'production',
  PORT: '10000',
  LOG_LEVEL: 'info',
  CORS_ORIGIN: 'https://cartpilot.app',
  CLIENT_ORIGIN: 'https://cartpilot.app',
  MONGODB_URI: 'mongodb://db-host.cartpilot.internal:27017/cartpilot',
  JWT_ACCESS_SECRET: 'prod_access_secret_key_that_is_at_least_32_characters_long',
  JWT_REFRESH_SECRET: 'prod_refresh_secret_key_that_is_at_least_32_characters_long',
  RAZORPAY_KEY_ID: 'rzp_live_TestModeId123456',
  RAZORPAY_KEY_SECRET: 'rzp_live_TestModeSecret123456',
  RAZORPAY_WEBHOOK_SECRET: 'rzp_webhook_ci_valid_secret_123456',
  AI_PROVIDER: 'gemini',
  GEMINI_API_KEY: 'gemini_ci_valid_test_key_1234567890',
  GEMINI_MODEL: 'gemini-2.5-flash',
  SUPPORT_TO_EMAIL: 'ops-team@cartpilot.app',
  SUPPORT_FROM_EMAIL: 'CartPilot Support <support@cartpilot.app>',
};

describe('Phase 0 Configuration & Outbound HTTP Hardening', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('accepts a complete valid production configuration', () => {
    const result = validateEnvConfig(BASE_PROD_ENV);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.GEMINI_MODEL).toBe('gemini-2.5-flash');
      expect(result.data.JWT_ACCESS_EXPIRES_IN).toBe('15m');
    }
  });

  it('rejects production config with placeholder Razorpay secrets', () => {
    const result = validateEnvConfig({
      ...BASE_PROD_ENV,
      RAZORPAY_KEY_ID: 'rzp_test_placeholder',
      RAZORPAY_KEY_SECRET: 'your_secret_here',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('RAZORPAY_KEY_ID');
    }
  });

  it('rejects production config when Gemini API key is missing or placeholder', () => {
    const result = validateEnvConfig({
      ...BASE_PROD_ENV,
      GEMINI_API_KEY: '',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('GEMINI_API_KEY');
    }
  });

  it('rejects production config using AI_PROVIDER=mock', () => {
    const result = validateEnvConfig({
      ...BASE_PROD_ENV,
      AI_PROVIDER: 'mock',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('AI_PROVIDER');
    }
  });

  it('rejects production config using hardcoded personal email or insecure dev JWT secrets', () => {
    const result = validateEnvConfig({
      ...BASE_PROD_ENV,
      SUPPORT_TO_EMAIL: 'prakash.extra20@gmail.com',
      JWT_ACCESS_SECRET: 'dev_jwt_access_secret_32_characters_long_key!',
      CORS_ORIGIN: 'http://localhost:5173',
      CLIENT_ORIGIN: undefined,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('SUPPORT_TO_EMAIL');
      expect(paths).toContain('JWT_ACCESS_SECRET');
      expect(paths).toContain('CORS_ORIGIN');
    }
  });

  it('enforces AbortSignal.timeout in centralized httpRequest', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      return new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) {
          reject(new DOMException('The operation timed out.', 'TimeoutError'));
          return;
        }
        signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation timed out.', 'TimeoutError'));
        });
      });
    });

    await expect(
      httpRequest('https://example.invalid/slow-endpoint', {
        timeoutMs: 30,
        retries: 0,
        serviceName: 'timeout-test',
      })
    ).rejects.toThrow(/timed out/i);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const callInit = fetchSpy.mock.calls[0]?.[1];
    expect(callInit?.signal).toBeDefined();
  });

  it('verifyLlmModelsOnBoot passes when configured Gemini model exists and rejects missing model in strict mode', async () => {
    const prevNodeEnv = env.NODE_ENV;
    const prevProvider = env.AI_PROVIDER;
    const prevGeminiKey = env.GEMINI_API_KEY;
    const prevGeminiModel = env.GEMINI_MODEL;

    try {
      env.NODE_ENV = 'production';
      env.AI_PROVIDER = 'gemini';
      env.GEMINI_API_KEY = 'gemini_unit_test_boot_key_123';
      env.GEMINI_MODEL = 'gemini-2.5-flash';

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            models: [{ name: 'models/gemini-2.5-flash' }, { name: 'models/gemini-2.0-flash' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const okRes = await verifyLlmModelsOnBoot(true);
      expect(okRes.verified).toBe(true);
      expect(okRes.primaryModel).toBe('gemini-2.5-flash');

      // Now simulate upstream returning only unrelated models -> strict mode must throw loudly
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            models: [{ name: 'models/gemini-1.5-pro' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      await expect(verifyLlmModelsOnBoot(true)).rejects.toThrow(/gemini-2\.5-flash/);
    } finally {
      env.NODE_ENV = prevNodeEnv;
      env.AI_PROVIDER = prevProvider;
      env.GEMINI_API_KEY = prevGeminiKey;
      env.GEMINI_MODEL = prevGeminiModel;
    }
  });
});
