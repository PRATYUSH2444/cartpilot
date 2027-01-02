import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../../config/env.config.js';
import { logger } from '../../common/logging/logger.js';
import { GeminiNluService } from '../ai/gemini-nlu.service.js';
import { IProductTranslation, ProductModel } from './product.model.js';
import { CategoryModel } from './category.model.js';
import { buildFallbackTranslationsForProduct } from '../../database/product-translations.data.js';
import { localizeUnit } from '@cartpilot/shared/catalog';
import { BadRequestError, NotFoundError } from '../../common/errors/app-error.js';

export type IncomingTranslationsInput = Record<
  string,
  {
    name?: string;
    description?: string;
    unit?: string;
    needsApproval?: boolean;
    source?: 'SEED' | 'HUMAN' | 'AI_DRAFT';
  }
>;

export function mergeProductTranslationsPatch(params: {
  existing?: Record<string, IProductTranslation | undefined>;
  incoming?: IncomingTranslationsInput;
  fallbackName: string;
  fallbackDescription?: string;
  fallbackUnit?: string;
  actorId?: string;
  actorRole: 'MERCHANT' | 'ADMIN';
}): Record<string, IProductTranslation> {
  const result: Record<string, IProductTranslation> = { ...(params.existing || {}) } as Record<
    string,
    IProductTranslation
  >;

  if (!result.en) {
    result.en = {
      name: params.fallbackName,
      description: params.fallbackDescription || params.fallbackName,
      unit: localizeUnit(params.fallbackUnit || 'PIECE', 'en'),
      needsApproval: false,
      source: 'HUMAN',
    };
  }

  if (params.incoming) {
    for (const [rawLang, entry] of Object.entries(params.incoming)) {
      const lang = rawLang.trim().toLowerCase();
      if (!['en', 'hi', 'gu'].includes(lang) || !entry) continue;
      const cleanName = entry.name?.trim() || result[lang]?.name;
      if (!cleanName) continue;

      const isAiDraft = entry.source === 'AI_DRAFT';
      const approvedNow =
        entry.needsApproval === false ||
        (!isAiDraft && entry.source === 'HUMAN') ||
        (params.actorRole === 'ADMIN' && entry.needsApproval !== true);

      result[lang] = {
        name: cleanName,
        description:
          entry.description !== undefined
            ? entry.description.trim()
            : result[lang]?.description || cleanName,
        unit:
          entry.unit !== undefined
            ? entry.unit.trim()
            : result[lang]?.unit || localizeUnit(params.fallbackUnit || 'PIECE', lang),
        needsApproval: isAiDraft ? (entry.needsApproval ?? true) : !approvedNow,
        source:
          entry.source ||
          (params.actorRole === 'ADMIN' ? 'HUMAN' : result[lang]?.source || 'HUMAN'),
        ...(approvedNow && params.actorId
          ? { approvedBy: params.actorId, approvedAt: new Date() }
          : {}),
      };
    }
  }

  return result;
}

const DraftLangEntrySchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(600),
  unit: z.string().trim().max(32).optional(),
});

const DraftResponseSchema = z.object({
  hi: DraftLangEntrySchema,
  gu: DraftLangEntrySchema,
  searchAliases: z.array(z.string().trim().min(1).max(80)).max(24).optional().default([]),
});

export type TranslationDraftRunner = (params: {
  apiKey: string;
  model: string;
  name: string;
  description: string;
  packageUnit: string;
}) => Promise<string>;

const defaultDraftRunner: TranslationDraftRunner = async ({
  apiKey,
  model,
  name,
  description,
  packageUnit,
}) => {
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: `Translate this Indian grocery SKU into natural Hindi (Devanagari) and Gujarati (Gujarati script) plus common Hindi/Gujarati/Hinglish/Gujlish search keywords.\nProduct Name: ${name}\nDescription: ${description}\nUnit: ${packageUnit}`,
    config: {
      systemInstruction:
        'You are an Indian grocery catalog translator. Return strict JSON: {"hi":{"name":"...","description":"...","unit":"..."},"gu":{"name":"...","description":"...","unit":"..."},"searchAliases":["..."]}. Preserve brand names naturally.',
      responseMimeType: 'application/json',
      maxOutputTokens: 350,
    },
  });
  return (response.text || '').trim();
};

export class CatalogTranslationService {
  private static customRunner: TranslationDraftRunner | null = null;

  public static setRunnerForTests(runner?: TranslationDraftRunner | null): void {
    this.customRunner = runner || null;
  }

  public static async draftProductTranslations(input: {
    slug?: string;
    name: string;
    description?: string;
    packageUnit?: string;
    aliases?: string[];
  }): Promise<{
    translations: Record<'en' | 'hi' | 'gu', IProductTranslation>;
    searchAliases: string[];
    generatedBy: 'ai' | 'glossary_fallback';
  }> {
    const cleanName = input.name.trim();
    const cleanDesc = (input.description || cleanName).trim();
    const unit = input.packageUnit || 'PIECE';

    const enEntry: IProductTranslation = {
      name: cleanName,
      description: cleanDesc,
      unit: localizeUnit(unit, 'en'),
      needsApproval: false,
      source: 'HUMAN',
    };

    const apiKey = GeminiNluService.getActiveApiKey();
    const runner = this.customRunner || (apiKey ? defaultDraftRunner : null);

    if (runner) {
      const model = (env.GEMINI_MODEL || 'gemini-2.5-flash-lite').trim();
      try {
        const raw = await runner({
          apiKey,
          model,
          name: cleanName,
          description: cleanDesc,
          packageUnit: unit,
        });
        const parsed = DraftResponseSchema.safeParse(JSON.parse(raw));
        if (parsed.success) {
          const mergedAliases = Array.from(
            new Set(
              [...(input.aliases || []), ...parsed.data.searchAliases]
                .map((s) => s.toLowerCase().trim())
                .filter(Boolean)
            )
          );
          return {
            translations: {
              en: enEntry,
              hi: {
                name: parsed.data.hi.name,
                description: parsed.data.hi.description,
                unit: parsed.data.hi.unit || localizeUnit(unit, 'hi'),
                needsApproval: true,
                source: 'AI_DRAFT',
              },
              gu: {
                name: parsed.data.gu.name,
                description: parsed.data.gu.description,
                unit: parsed.data.gu.unit || localizeUnit(unit, 'gu'),
                needsApproval: true,
                source: 'AI_DRAFT',
              },
            },
            searchAliases: mergedAliases,
            generatedBy: 'ai',
          };
        }
      } catch (err) {
        logger.warn({ err, name: cleanName }, 'AI catalog draft failed; using glossary fallback');
      }
    }

    const fallback = buildFallbackTranslationsForProduct({
      slug: input.slug,
      name: cleanName,
      description: cleanDesc,
      packageUnit: unit,
      aliases: input.aliases,
    });

    return {
      translations: {
        en: enEntry,
        hi: {
          ...fallback.translations.hi,
          unit: fallback.translations.hi.unit || localizeUnit(unit, 'hi'),
          needsApproval: true,
          source: 'AI_DRAFT',
        },
        gu: {
          ...fallback.translations.gu,
          unit: fallback.translations.gu.unit || localizeUnit(unit, 'gu'),
          needsApproval: true,
          source: 'AI_DRAFT',
        },
      },
      searchAliases: fallback.searchAliases,
      generatedBy: 'glossary_fallback',
    };
  }

  public static async approveOrUpdateProductTranslations(
    productId: string,
    adminUserId: string,
    input: {
      translations?: IncomingTranslationsInput;
      searchAliases?: string[];
      approveDrafts?: boolean;
    }
  ) {
    const product = await ProductModel.findById(productId);
    if (!product) {
      throw new NotFoundError('Product not found', 'PRODUCT_NOT_FOUND');
    }

    const next = mergeProductTranslationsPatch({
      existing: product.translations as Record<string, IProductTranslation | undefined>,
      incoming: input.translations,
      fallbackName: product.name,
      fallbackDescription: product.description,
      fallbackUnit: product.packageUnit,
      actorId: adminUserId,
      actorRole: 'ADMIN',
    });

    if (input.approveDrafts) {
      const now = new Date();
      for (const lang of Object.keys(next)) {
        if (next[lang]) {
          next[lang].needsApproval = false;
          next[lang].approvedBy = adminUserId;
          next[lang].approvedAt = now;
          if (next[lang].source === 'AI_DRAFT') {
            next[lang].source = 'HUMAN';
          }
        }
      }
    }

    product.translations = next;
    product.markModified('translations');

    if (input.searchAliases !== undefined) {
      product.searchAliases = Array.from(
        new Set(input.searchAliases.map((s) => s.toLowerCase().trim()).filter(Boolean))
      );
    }

    await product.save();
    return product;
  }

  public static async updateCategoryTranslations(
    code: string,
    adminUserId: string,
    input: {
      en?: string;
      hi?: string;
      gu?: string;
      needsApproval?: boolean;
    }
  ) {
    const normalizedCode = code.trim().toUpperCase();
    if (!normalizedCode) {
      throw new BadRequestError('Category code is required');
    }

    const existing = await CategoryModel.findOne({ code: normalizedCode });
    if (!existing) {
      throw new NotFoundError(`Category '${normalizedCode}' not found`, 'CATEGORY_NOT_FOUND');
    }

    existing.translations = {
      en: input.en?.trim() || existing.translations.en,
      hi: input.hi?.trim() || existing.translations.hi,
      gu: input.gu?.trim() || existing.translations.gu,
    };
    existing.needsApproval = Boolean(input.needsApproval ?? false);
    if (!existing.needsApproval) {
      existing.approvedBy = adminUserId;
      existing.approvedAt = new Date();
    }
    await existing.save();
    return existing;
  }
}
