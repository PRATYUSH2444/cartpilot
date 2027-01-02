import { Request, Response, NextFunction } from 'express';
import { CatalogService } from './catalog.service.js';
import { productSearchSchema } from './catalog.schema.js';

function pickRequestLanguage(req: Request): string | undefined {
  const queryLang = typeof req.query.lang === 'string' ? req.query.lang.trim() : undefined;
  const userLang = (req as Request & { user?: { preferredLanguage?: string } }).user
    ?.preferredLanguage;
  const headerLang =
    typeof req.headers['accept-language'] === 'string' ? req.headers['accept-language'] : undefined;
  return queryLang || userLang || headerLang;
}

export async function searchCatalog(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const validatedParams = productSearchSchema.parse({
      ...req.query,
      lang: pickRequestLanguage(req),
    });
    const result = await CatalogService.searchCatalog(validatedParams);

    res.status(200).json({
      success: true,
      data: result.products,
      meta: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        language: result.language,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getProduct(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const rawStoreId = typeof req.query.storeId === 'string' ? req.query.storeId.trim() : undefined;
    const product = await CatalogService.getProductById(
      id as string,
      rawStoreId || undefined,
      pickRequestLanguage(req)
    );

    res.status(200).json({
      success: true,
      data: product,
    });
  } catch (error) {
    next(error);
  }
}

export async function getCategories(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const lang = pickRequestLanguage(req);
    const categories = await CatalogService.getCategories(lang);

    res.status(200).json({
      success: true,
      data: categories,
      meta: { total: categories.length, language: CatalogService.resolveLanguage(lang) },
    });
  } catch (error) {
    next(error);
  }
}
