import { Router } from 'express';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { validateBody } from '../../common/middleware/validate.js';
import { CheckoutController } from './checkout.controller.js';
import { InitiateCheckoutSchema } from './checkout.schema.js';

export const checkoutRouter = Router();

checkoutRouter.use(requireAuth, requireRole('CUSTOMER'));

// POST /api/v1/checkout/initiate (Customer only)
// GET /api/v1/checkout/quote
checkoutRouter.get('/quote', CheckoutController.quote);
checkoutRouter.post('/quote', CheckoutController.quote);

// POST /api/v1/checkout/initiate (Customer only)
checkoutRouter.post('/initiate', validateBody(InitiateCheckoutSchema), CheckoutController.initiate);
