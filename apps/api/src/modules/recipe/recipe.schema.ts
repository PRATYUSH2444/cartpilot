import { z } from 'zod';

export const ResolveRecipeSchema = z.object({
  dishName: z.string().min(1, 'Dish name or recipe query is required').trim(),
  servings: z.coerce.number().int().positive().max(50).default(2),
  ingredients: z.array(z.string().trim().min(1)).optional(),
});

export type ResolveRecipeInput = z.infer<typeof ResolveRecipeSchema>;

export const PublicRecipePreviewQuerySchema = z.object({
  dish: z.string().trim().min(2, 'Dish name must be at least 2 characters').max(80),
  servings: z.coerce.number().int().min(1).max(8).default(2),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, 'Valid 6-digit Indian pincode is required')
    .optional(),
  storeId: z.string().trim().max(64).optional(),
});

export type PublicRecipePreviewQuery = z.infer<typeof PublicRecipePreviewQuerySchema>;
