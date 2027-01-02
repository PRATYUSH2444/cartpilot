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
  lang: z.string().trim().max(16).optional(),
  sessionId: z.string().regex(OBJECT_ID_REGEX, 'Invalid chat session ID format').optional(),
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

export const SelectChatAddressSchema = z.object({
  addressId: z.string().regex(OBJECT_ID_REGEX, 'Invalid addressId format').optional(),
  deliverySlot: z.string().trim().max(80).optional(),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, 'Valid 6-digit PIN required')
    .optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  newAddress: z
    .object({
      fullName: z.string().trim().max(120).optional(),
      phone: z.string().trim().max(24).optional(),
      houseFlat: z.string().trim().min(1).max(120),
      apartmentStreet: z.string().trim().min(2).max(160),
      areaLocality: z.string().trim().min(2).max(160),
      landmark: z.string().trim().max(120).optional(),
      city: z.string().trim().min(2).max(120),
      state: z.string().trim().min(2).max(120),
      pincode: z
        .string()
        .trim()
        .regex(/^[1-9][0-9]{5}$/, 'Valid 6-digit PIN required'),
      addressType: z.enum(['HOME', 'WORK', 'OTHER']).optional().default('HOME'),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
    })
    .optional(),
  messageId: z.string().regex(OBJECT_ID_REGEX).optional(),
});

export const ProceedAddressSchema = z.object({
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/)
    .optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const GuestRecalculateCardSchema = RecalculateCardSchema.extend({
  sessionId: z.string().regex(OBJECT_ID_REGEX).optional(),
});

export const GuestAddCardToCartSchema = AddCardToCartSchema.extend({
  sessionId: z.string().regex(OBJECT_ID_REGEX).optional(),
});

export const ProceedReviewSchema = z.object({
  addressId: z.string().regex(OBJECT_ID_REGEX, 'Invalid addressId format').optional(),
  deliverySlot: z.string().trim().max(80).optional(),
  couponCode: z.string().trim().max(40).optional(),
  messageId: z.string().regex(OBJECT_ID_REGEX).optional(),
  expectedTotalPaise: z.coerce.number().int().min(0).optional(),
  expectedItemPrices: z.record(z.string(), z.coerce.number().int().min(0)).optional(),
});

export const ChatCheckoutSchema = z.object({
  addressId: z.string().regex(OBJECT_ID_REGEX, 'Invalid addressId format').optional(),
  deliverySlot: z.string().trim().max(80).optional(),
  paymentMethod: z.enum(['RAZORPAY', 'WALLET', 'COD']).default('RAZORPAY'),
  couponCode: z.string().trim().max(40).optional(),
  deliveryNote: z.string().trim().max(500).optional(),
  expectedTotalPaise: z.coerce.number().int().min(0).optional(),
  confirmMandateOverride: z.boolean().optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
  messageId: z.string().regex(OBJECT_ID_REGEX).optional(),
});

export const ChatVerifyPaymentSchema = z.object({
  orderId: z.string().regex(OBJECT_ID_REGEX, 'Invalid orderId format'),
  razorpayOrderId: z.string().trim().min(1, 'Payment reference is required'),
  razorpayPaymentId: z.string().trim().min(1, 'Payment ID is required'),
  razorpaySignature: z.string().trim().min(1, 'Payment signature is required'),
  messageId: z.string().regex(OBJECT_ID_REGEX).optional(),
});

export const ChatOrderStatusParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid chat session ID format'),
  orderId: z.string().regex(OBJECT_ID_REGEX, 'Invalid orderId format'),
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
export type SelectChatAddressInput = z.infer<typeof SelectChatAddressSchema>;
export type ProceedReviewInput = z.infer<typeof ProceedReviewSchema>;
export type ChatCheckoutInput = z.infer<typeof ChatCheckoutSchema>;
export type ChatVerifyPaymentInput = z.infer<typeof ChatVerifyPaymentSchema>;
export type ProceedAddressInput = z.infer<typeof ProceedAddressSchema>;
export type GuestRecalculateCardInput = z.infer<typeof GuestRecalculateCardSchema>;
export type GuestAddCardToCartInput = z.infer<typeof GuestAddCardToCartSchema>;
