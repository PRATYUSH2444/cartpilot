import { z } from 'zod';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const SessionIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid chat session ID format'),
});

export const MessageIdParamSchema = z.object({
  messageId: z.string().regex(OBJECT_ID_REGEX, 'Invalid message ID format'),
});

export const CreateSessionSchema = z.object({
  title: z.string().trim().max(100).optional(),
});

export const UpdateSessionSchema = z.object({
  title: z.string().trim().min(1, 'Title cannot be empty').max(100).optional(),
  isArchived: z.boolean().optional(),
});

export const SendMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message content cannot be empty')
    .max(300, 'Please keep requests under 300 characters'),
});

export const RecalculateCardSchema = z.object({
  messageId: z.string().regex(OBJECT_ID_REGEX).optional(),
  dishKey: z.string().trim().min(1).max(100),
  dishName: z.string().trim().max(100).optional(),
  servings: z.coerce.number().int().min(1).max(50).default(2),
  excludedKeys: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
  includePantry: z.boolean().optional(),
  overrides: z.record(z.string(), z.string().regex(OBJECT_ID_REGEX)).optional(),
});

export const AddCardToCartSchema = z.object({
  messageId: z.string().regex(OBJECT_ID_REGEX).optional(),
  planId: z.string().trim().min(1).max(80).optional(),
  planVersion: z.coerce.number().int().min(1).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().regex(OBJECT_ID_REGEX, 'Invalid productId'),
        quantity: z.coerce.number().int().min(1).max(50),
      })
    )
    .min(1, 'At least one item is required')
    .max(30),
});

export const PantryHaveSchema = z.object({
  ingredientKey: z.string().trim().min(1).max(80),
  haveIt: z.boolean().default(true),
  messageId: z.string().regex(OBJECT_ID_REGEX).optional(),
});

export const ReportRecipeSchema = z.object({
  dishKey: z.string().trim().min(1).max(100),
  reason: z.enum(['too_much', 'too_little', 'wrong_ingredient', 'other']),
  note: z.string().trim().max(250).optional(),
});

export const MessageFeedbackSchema = z.object({
  rating: z.enum(['up', 'down']),
  comment: z.string().trim().max(500).optional(),
});

export const AppendCardSchema = z.object({
  type: z.string().trim().min(1).max(40).optional(),
  cardType: z.string().trim().min(1).max(40).optional(),
  resourceId: z.string().regex(OBJECT_ID_REGEX, 'Invalid resourceId format').optional(),
  cardData: z.record(z.string(), z.unknown()).optional(),
  sender: z.enum(['AGENT', 'SYSTEM', 'USER']).optional(),
  content: z.string().trim().max(1000).optional(),
});

export type CreateSessionInput = z.infer<typeof CreateSessionSchema>;
export type UpdateSessionInput = z.infer<typeof UpdateSessionSchema>;
export type SendMessageInput = z.infer<typeof SendMessageSchema>;
export type RecalculateCardInput = z.infer<typeof RecalculateCardSchema>;
export type AddCardToCartInput = z.infer<typeof AddCardToCartSchema>;
export type MessageFeedbackInput = z.infer<typeof MessageFeedbackSchema>;
export type AppendCardInput = z.infer<typeof AppendCardSchema>;
export type PantryHaveInput = z.infer<typeof PantryHaveSchema>;
export type ReportRecipeInput = z.infer<typeof ReportRecipeSchema>;
