import { z } from 'zod';

const objectIdString = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid ObjectId format');

export const OmsOrderIdParamSchema = z.object({
  id: objectIdString,
});

export const SubstitutionReqIdParamSchema = z.object({
  reqId: objectIdString,
});

export const ProposeSubstitutionBodySchema = z.object({
  originalProductId: objectIdString,
  substituteProductId: objectIdString,
  substituteQty: z.coerce.number().int().min(1).max(100).optional(),
  reason: z.string().trim().max(300).optional(),
});

export const RespondSubstitutionBodySchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
});

const pickItemEntry = z.object({
  productId: objectIdString,
  isPicked: z.boolean(),
  pickedQuantity: z.coerce.number().int().min(0).max(500).optional(),
  batchNumber: z.string().trim().max(100).optional(),
  binLocation: z.string().trim().max(100).optional(),
});

export const PickOrderItemsBodySchema = z.object({
  items: z.array(pickItemEntry).min(1).optional(),
  picks: z.array(pickItemEntry).min(1).optional(),
  pickerName: z.string().trim().max(120).optional(),
});

export const ShortPickBodySchema = z.object({
  productId: objectIdString,
  action: z.enum(['SUBSTITUTE', 'PARTIAL_REFUND', 'CANCEL']),
  substituteProductId: objectIdString.optional(),
  availableQuantity: z.coerce.number().int().min(0).max(500).optional(),
  reason: z.string().trim().min(2).max(300),
});
