import { z } from 'zod';

const objectIdString = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid ObjectId format');

export const OrderIdParamSchema = z.object({
  id: objectIdString,
});

export const LotIdParamSchema = z.object({
  lotId: objectIdString,
});

export const FieldRunTokenParamSchema = z.object({
  token: z.string().regex(/^[a-fA-F0-9]{24,64}$/, 'Invalid field run token format'),
});
