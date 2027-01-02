import { SupportedLanguageCode } from '@cartpilot/shared/languages';
import { env } from '../../config/env.config.js';
import {
  GeminiNluOutcome,
  GeminiNluService,
  TinyPromptState,
  getConfiguredGeminiModels,
} from './gemini-nlu.service.js';

export interface LLMProvider {
  readonly name: string;
  isConfigured(): boolean;
  getModels(): string[];
  parseIntent(
    rawUserText: string,
    tinyState: TinyPromptState,
    userId: string,
    langHint?: SupportedLanguageCode
  ): Promise<GeminiNluOutcome>;
}

const geminiProvider: LLMProvider = {
  name: 'gemini',
  isConfigured: () => Boolean(GeminiNluService.getActiveApiKey()),
  getModels: () => getConfiguredGeminiModels(),
  parseIntent: (rawUserText, tinyState, userId, langHint = 'en') =>
    GeminiNluService.parseIntent(rawUserText, tinyState, userId, langHint),
};

export class LLMFactory {
  /**
   * Returns the active env-configured LLM provider (default: Gemini Flash-Lite cascade).
   */
  public static getProvider(): LLMProvider {
    const providerKey = String(process.env.AI_PROVIDER || 'gemini')
      .trim()
      .toLowerCase();
    switch (providerKey) {
      case 'gemini':
      default:
        return geminiProvider;
    }
  }

  public static getConfiguredModelSummary(): {
    provider: string;
    primaryModel: string;
    fallbackModels: string[];
    configured: boolean;
  } {
    const provider = this.getProvider();
    const models = provider.getModels();
    return {
      provider: provider.name,
      primaryModel: env.GEMINI_MODEL || models[0] || 'gemini-2.5-flash-lite',
      fallbackModels: models.slice(1),
      configured: provider.isConfigured(),
    };
  }
}
