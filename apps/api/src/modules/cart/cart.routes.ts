import { Router } from 'express';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { validateBody, validateParams } from '../../common/middleware/validate.js';
import { CartController } from './cart.controller.js';
import {
  AddCartItemSchema,
  UpdateCartItemSchema,
  ProductIdParamSchema,
  UpdateDeliveryNoteSchema,
} from './cart.schema.js';

export const cartRouter = Router();

// Pre-login guest cart endpoints (strictly scoped via validated x-guest-token)
cartRouter.get('/guest', CartController.getGuestCart);
cartRouter.post('/guest/items', validateBody(AddCartItemSchema), CartController.addGuestItem);
cartRouter.patch(
  '/guest/items/:productId',
  validateParams(ProductIdParamSchema),
  validateBody(UpdateCartItemSchema),
  CartController.updateGuestItemQuantity
);
cartRouter.delete(
  '/guest/items/:productId',
  validateParams(ProductIdParamSchema),
  CartController.removeGuestItem
);
cartRouter.delete('/guest', CartController.clearGuestCart);

// All standard cart operations require authenticated CUSTOMER role
cartRouter.use(requireAuth, requireRole('CUSTOMER'));

cartRouter.get('/', CartController.getCart);
cartRouter.patch(
  '/delivery-note',
  validateBody(UpdateDeliveryNoteSchema),
  CartController.updateDeliveryNote
);
cartRouter.post('/items', validateBody(AddCartItemSchema), CartController.addItem);
cartRouter.patch(
  '/items/:productId',
  validateParams(ProductIdParamSchema),
  validateBody(UpdateCartItemSchema),
  CartController.updateItemQuantity
);
cartRouter.delete(
  '/items/:productId',
  validateParams(ProductIdParamSchema),
  CartController.removeItem
);
cartRouter.delete('/', CartController.clearCart);
