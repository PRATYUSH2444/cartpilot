import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../common/middleware/auth.js';
import { validate } from '../../common/middleware/validate.js';
import { AddressController } from './address.controller.js';

export const addressRouter = Router();

const addressBodyBase = {
  fullName: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(10).max(20),
  houseFlat: z.string().trim().min(1).max(200),
  apartmentStreet: z.string().trim().min(1).max(240),
  areaLocality: z.string().trim().min(1).max(160),
  landmark: z.string().trim().max(160).optional(),
  city: z.string().trim().min(1).max(120),
  state: z.string().trim().min(1).max(120),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, 'Valid 6-digit PIN code required'),
  addressType: z.enum(['HOME', 'WORK', 'OTHER']).optional(),
  deliveryInstructions: z.string().trim().max(300).optional(),
  latitude: z.number().finite().optional(),
  longitude: z.number().finite().optional(),
  isDefault: z.boolean().optional(),
};

const createAddressSchema = z.object(addressBodyBase).passthrough();
const updateAddressSchema = z.object(addressBodyBase).partial().passthrough();

// Public or authenticated check serviceability
addressRouter.get('/serviceability', AddressController.checkServiceability);
addressRouter.post('/serviceability', AddressController.checkServiceability);

// Authenticated customer address management
addressRouter.get('/', requireAuth, AddressController.listAddresses);
addressRouter.post(
  '/',
  requireAuth,
  validate(createAddressSchema),
  AddressController.createAddress
);
addressRouter.get('/:id', requireAuth, AddressController.getAddress);
addressRouter.put(
  '/:id',
  requireAuth,
  validate(updateAddressSchema),
  AddressController.updateAddress
);
addressRouter.delete('/:id', requireAuth, AddressController.deleteAddress);
addressRouter.post('/:id/default', requireAuth, AddressController.setDefaultAddress);
