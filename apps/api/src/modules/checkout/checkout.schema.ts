import { z } from 'zod';

export const InitiateCheckoutSchema = z.object({
  shippingAddress: z
    .object({
      name: z.string().max(120).optional(),
      phone: z.string().max(30).optional(),
      email: z.string().email().optional(),
      street: z.string().min(3, 'Street must be at least 3 characters'),
      city: z.string().min(2, 'City is required'),
      state: z.string().min(2, 'State is required'),
      postalCode: z.string().regex(/^\d{6}$/, 'Postal code must be a 6-digit Indian PIN code'),
    })
    .optional(),
  deliveryNote: z.string().max(500, 'Delivery note cannot exceed 500 characters').optional(),
  deliverySlot: z.string().max(100).optional(),
  paymentMethod: z.string().optional(),
  couponCode: z.string().trim().max(40).optional(),
  idempotencyKey: z.string().optional(),
  notes: z.string().max(500).optional(),
});

export type InitiateCheckoutInput = z.infer<typeof InitiateCheckoutSchema>;
