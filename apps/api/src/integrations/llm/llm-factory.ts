import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.config.js';
import { LLMProvider } from './llm-provider.interface.js';
import { GeminiProvider } from './gemini.provider.js';
import { OpenAIProvider } from './openai.provider.js';
import { logger } from '../../common/logging/logger.js';
import { AppError } from '../../common/errors/app-error.js';
import {
  GeminiNluService,
  getConfiguredGeminiModels,
} from '../../modules/ai/gemini-nlu.service.js';

export class LLMFactory {
  private static instance: LLMProvider | null = null;
  private static runtimeGeminiKey: string | null = null;
  private static runtimeOpenAIKey: string | null = null;

  public static getProvider(): LLMProvider {
    if (this.instance) {
      return this.instance;
    }

    const providerType = env.AI_PROVIDER;
    const isOpenAI =
      providerType === 'openai' &&
      Boolean(
        this.runtimeOpenAIKey || (env.OPENAI_API_KEY && env.OPENAI_API_KEY.trim().length > 10)
      );

    if (isOpenAI) {
      logger.info('Initializing OpenAI LLM Provider');
      this.instance = new OpenAIProvider(
        this.runtimeOpenAIKey || env.OPENAI_API_KEY,
        env.OPENAI_MODEL
      );
      return this.instance;
    }

    const geminiKey = this.runtimeGeminiKey || env.GEMINI_API_KEY || '';
    if (!geminiKey && env.isProduction) {
      throw new AppError(
        'AI_CONFIGURATION_ERROR',
        'GEMINI_API_KEY must be configured in production',
        500
      );
    }

    logger.info('Initializing Gemini LLM Provider');
    this.instance = new GeminiProvider(geminiKey, env.GEMINI_MODEL);
    return this.instance;
  }

  public static setRuntimeKey(provider: 'gemini' | 'openai', apiKey: string): void {
    if (provider === 'gemini') {
      this.runtimeGeminiKey = apiKey;
      GeminiNluService.setRuntimeApiKey(apiKey);
      this.instance = new GeminiProvider(apiKey, env.GEMINI_MODEL);
    } else if (provider === 'openai') {
      this.runtimeOpenAIKey = apiKey;
      this.instance = new OpenAIProvider(apiKey, env.OPENAI_MODEL);
    }
  }

  public static setProvider(provider: LLMProvider): void {
    this.instance = provider;
  }

  public static resetProvider(): void {
    this.instance = null;
  }

  public static async testProvider(
    provider: 'gemini' | 'openai',
    apiKey: string
  ): Promise<{ success: boolean; message: string; latencyMs: number }> {
    const startTime = Date.now();
    try {
      if (provider === 'gemini') {
        const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
        const cascade = getConfiguredGeminiModels();
        const primaryModel = cascade[0] || 'gemini-3.5-flash-lite';
        const interaction = await ai.interactions.create(
          {
            model: primaryModel,
            input: 'Return {"intent":"out_of_scope"} as JSON',
            system_instruction: 'Strict JSON parser.',
            store: false,
            generation_config: {
              max_output_tokens: 40,
              ...(/^gemini-3/i.test(primaryModel) ? { thinking_level: 'minimal' as const } : {}),
            },
          },
          { timeout: 8000, maxRetries: 0 }
        );
        const latencyMs = Date.now() - startTime;
        const text = (interaction.output_text || '').trim();
        return {
          success: Boolean(text),
          message: text
            ? `Verified ${primaryModel} via @google/genai (${latencyMs}ms)`
            : 'Empty response',
          latencyMs,
        };
      }

      const testInstance = new OpenAIProvider(apiKey, env.OPENAI_MODEL);
      const res = await testInstance.generateResponse(
        [{ role: 'user', content: 'Say "CartPilot AI is online"' }],
        [],
        'Reply concisely.'
      );

      const latencyMs = Date.now() - startTime;
      if (res.text && !res.text.includes('⚠️')) {
        return { success: true, message: res.text.trim(), latencyMs };
      }
      return { success: false, message: res.text || 'Empty response from model', latencyMs };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Connection failed',
        latencyMs: Date.now() - startTime,
      };
    }
  }
}
