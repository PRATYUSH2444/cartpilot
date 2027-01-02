import mongoose from 'mongoose';
import { ProductModel } from '../../modules/catalog/product.model.js';
import { syncDefaultCategories } from '../../modules/catalog/category.model.js';
import {
  PRODUCT_TRANSLATIONS_BY_SLUG,
  buildFallbackTranslationsForProduct,
} from '../product-translations.data.js';
import { logger } from '../../common/logging/logger.js';

export interface TranslationBackfillReport {
  categoriesSynced: number;
  productsScanned: number;
  productsUpdated: number;
}

/**
 * Idempotent catalog localization migration:
 * - Syncs default multilingual categories without clobbering Admin edits.
 * - Populates missing `translations.{en,hi,gu}` and `searchAliases[]` across existing products.
 * - Preserves any existing human-edited translations safely.
 */
export async function backfillCatalogTranslations(): Promise<TranslationBackfillReport> {
  const categoriesSynced = await syncDefaultCategories();
  const products = await ProductModel.find({});
  let productsUpdated = 0;

  for (const prod of products) {
    const existingTranslations = (prod.translations || {}) as Record<string, any>;
    const curated = prod.slug ? PRODUCT_TRANSLATIONS_BY_SLUG[prod.slug] : undefined;
    const generated = buildFallbackTranslationsForProduct({
      slug: prod.slug,
      name: prod.name,
      description: prod.description,
      packageUnit: prod.packageUnit,
      aliases: prod.aliases,
    });

    let dirty = false;
    const nextTranslations: Record<string, any> = { ...existingTranslations };

    for (const lang of ['en', 'hi', 'gu'] as const) {
      const current = nextTranslations[lang];
      const candidate = generated.translations[lang];
      if (!current || !current.name) {
        nextTranslations[lang] = candidate;
        dirty = true;
      } else if (curated && current.source === 'AI_DRAFT' && candidate?.source === 'SEED') {
        nextTranslations[lang] = candidate;
        dirty = true;
      }
    }

    const existingSearchAliases = Array.isArray(prod.searchAliases) ? prod.searchAliases : [];
    const mergedAliases = Array.from(
      new Set(
        [...existingSearchAliases, ...generated.searchAliases]
          .map((s) => s.toLowerCase().trim())
          .filter(Boolean)
      )
    );

    if (mergedAliases.length !== existingSearchAliases.length) {
      prod.searchAliases = mergedAliases;
      dirty = true;
    }

    if (dirty) {
      prod.translations = nextTranslations;
      prod.markModified('translations');
      await prod.save();
      productsUpdated++;
    }
  }

  logger.info(
    { categoriesSynced, productsScanned: products.length, productsUpdated },
    'Completed idempotent catalog translation backfill'
  );

  return {
    categoriesSynced,
    productsScanned: products.length,
    productsUpdated,
  };
}

// Standalone CLI execution (`npx tsx src/database/migrations/backfill-product-translations.ts`)
if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].includes('backfill-product-translations')
) {
  import('../connection.js')
    .then(async ({ connectDatabase, disconnectDatabase }) => {
      await connectDatabase();
      const report = await backfillCatalogTranslations();
      logger.info(report, 'Standalone backfill-product-translations finished');
      await disconnectDatabase();
      process.exit(0);
    })
    .catch((err) => {
      logger.error({ err }, 'Standalone backfill-product-translations failed');
      mongoose.disconnect().catch(() => {});
      process.exit(1);
    });
}
