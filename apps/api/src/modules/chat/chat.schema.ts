import { z } from 'zod';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const SessionIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid chat session ID format'),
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
    .min(1, 'Message content cannot be empty')
    .max(4000, 'Message cannot exceed 4000 characters')
    .trim(),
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
export type AppendCardInput = z.infer<typeof AppendCardSchema>;
