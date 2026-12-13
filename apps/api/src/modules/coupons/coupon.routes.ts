import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  requireAuth,
  requireRole,
  requireMerchantScope,
  AuthenticatedRequest,
} from '../../common/middleware/auth.js';
import { validateBody, validateParams } from '../../common/middleware/validate.js';
import { CouponService } from './coupon.service.js';
import { CartModel } from '../cart/cart.model.js';
import { ProductModel } from '../catalog/product.model.js';
import mongoose from 'mongoose';

export const couponRouter = Router();

const CouponIdParamSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid coupon ID format'),
});

const ValidateCouponBodySchema = z.object({
  code: z.string().trim().min(1, 'Coupon code is required').max(32),
  itemsTotalPaise: z.coerce.number().int().min(0).optional(),
  merchantIds: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/)).optional(),
});

const CreateCouponBodySchema = z.object({
  code: z.string().trim().min(3).max(24),
  title: z.string().trim().max(120).optional(),
  description: z.string().trim().max(300).optional(),
  discountType: z.enum(['FLAT', 'PERCENT']).optional(),
  discountValue: z.coerce.number().positive(),
  minOrderPaise: z.coerce.number().int().min(0).optional().default(0),
  maxDiscountPaise: z.coerce.number().int().min(0).optional(),
  firstOrderOnly: z.boolean().optional(),
  badge: z.string().trim().max(40).optional(),
  validUntil: z.string().nullable().optional(),
  usageLimit: z.coerce.number().int().positive().nullable().optional(),
  merchantId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/)
    .optional(),
});

const ToggleCouponBodySchema = z.object({
  isActive: z.boolean(),
});

// GET /api/v1/coupons - List available & eligible coupons for shopper
couponRouter.get(
  '/',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId;
      const queryTotal = Number(req.query.itemsTotalPaise || 0);
      const data = await CouponService.listShopperCoupons(
        userId,
        Number.isFinite(queryTotal) ? queryTotal : 0
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/coupons/validate - Validate a coupon against active cart or explicit total
couponRouter.post(
  '/validate',
  requireAuth,
  validateBody(ValidateCouponBodySchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const code = String(req.body?.code || '');
      let itemsTotalPaise = Number(req.body?.itemsTotalPaise || 0);
      let merchantIds: string[] = Array.isArray(req.body?.merchantIds) ? req.body.merchantIds : [];

      if (!itemsTotalPaise || merchantIds.length === 0) {
        const cart = await CartModel.findOne({
          userId: new mongoose.Types.ObjectId(userId),
          status: 'ACTIVE',
        });
        if (cart && cart.items.length > 0) {
          const products = await ProductModel.find({
            _id: { $in: cart.items.map((i) => i.productId) },
          }).lean();
          const productMap = new Map(products.map((p) => [p._id.toString(), p]));
          let computedTotal = 0;
          const mSet = new Set<string>();
          for (const item of cart.items) {
            const prod = productMap.get(item.productId.toString());
            if (prod && prod.isActive) {
              computedTotal += prod.pricePaise * item.quantity;
              if (prod.merchantId) mSet.add(prod.merchantId.toString());
            }
          }
          if (!itemsTotalPaise) itemsTotalPaise = computedTotal;
          if (merchantIds.length === 0) merchantIds = Array.from(mSet);
        }
      }

      const result = await CouponService.validateCoupon({
        code,
        userId,
        itemsTotalPaise,
        merchantIds,
      });

      res.status(200).json({
        success: result.isValid,
        data: result,
        ...(!result.isValid ? { error: { code: 'INVALID_COUPON', message: result.reason } } : {}),
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/coupons/merchant - Merchant & Admin marketing campaign console
couponRouter.get(
  '/merchant',
  requireAuth,
  requireRole('MERCHANT', 'ADMIN'),
  requireMerchantScope,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = await CouponService.getMerchantMarketingDashboard(
        req.user?.merchantId,
        req.user?.role
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/coupons - Create coupon in MongoDB
couponRouter.post(
  '/',
  requireAuth,
  requireRole('MERCHANT', 'ADMIN'),
  requireMerchantScope,
  validateBody(CreateCouponBodySchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const resolvedMerchantId =
        req.user?.role === 'ADMIN' ? req.body?.merchantId : req.user?.merchantId;
      const coupon = await CouponService.createCoupon({
        ...req.body,
        merchantId: resolvedMerchantId,
        role: req.user?.role,
      });
      res.status(201).json({ success: true, data: coupon });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/coupons/:id - Toggle coupon active/inactive
couponRouter.patch(
  '/:id',
  requireAuth,
  requireRole('MERCHANT', 'ADMIN'),
  requireMerchantScope,
  validateParams(CouponIdParamSchema),
  validateBody(ToggleCouponBodySchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const updated = await CouponService.toggleCoupon(
        String(req.params.id),
        Boolean(req.body?.isActive),
        {
          role: req.user?.role,
          merchantId: req.user?.merchantId,
        }
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/coupons/:id - Delete coupon
couponRouter.delete(
  '/:id',
  requireAuth,
  requireRole('MERCHANT', 'ADMIN'),
  requireMerchantScope,
  validateParams(CouponIdParamSchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await CouponService.deleteCoupon(String(req.params.id), {
        role: req.user?.role,
        merchantId: req.user?.merchantId,
      });
      res.status(200).json({ success: true, message: 'Coupon deleted' });
    } catch (err) {
      next(err);
    }
  }
);
