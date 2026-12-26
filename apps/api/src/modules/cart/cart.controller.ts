import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { BadRequestError } from '../../common/errors/app-error.js';
import { CartService } from './cart.service.js';
import { AddCartItemInput, UpdateCartItemInput, UpdateDeliveryNoteInput } from './cart.schema.js';
import { realtimeService } from '../realtime/websocket.service.js';

const GUEST_TOKEN_REGEX = /^[a-zA-Z0-9_-]{12,96}$/;
const STORE_ID_REGEX = /^[a-zA-Z0-9_-]{3,64}$/;

export function extractStoreId(req: Request): string | undefined {
  const raw =
    (typeof req.headers['x-store-id'] === 'string' && req.headers['x-store-id']) ||
    (typeof req.query?.storeId === 'string' && req.query.storeId) ||
    '';
  const trimmed = raw.trim();
  return STORE_ID_REGEX.test(trimmed) ? trimmed : undefined;
}

export function extractGuestToken(req: Request): string | undefined {
  const raw =
    (typeof req.headers['x-guest-token'] === 'string' && req.headers['x-guest-token']) ||
    (typeof req.body?.guestToken === 'string' && req.body.guestToken) ||
    (typeof req.query?.guestToken === 'string' && req.query.guestToken) ||
    '';
  const trimmed = raw.trim();
  return GUEST_TOKEN_REGEX.test(trimmed) ? trimmed : undefined;
}

function requireGuestToken(req: Request): string {
  const token = extractGuestToken(req);
  if (!token) {
    throw new BadRequestError('Valid x-guest-token header is required');
  }
  return token;
}

export class CartController {
  public static async getCart(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const storeId = extractStoreId(req);
      const cart = await CartService.getOrCreateActiveCart(userId, storeId);
      res.status(200).json({
        success: true,
        data: cart,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async addItem(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const storeId = extractStoreId(req);
      const { productId, quantity } = req.body as AddCartItemInput;
      const cart = await CartService.addItem(userId, productId, quantity, storeId);
      realtimeService.emitCartUpdated(userId, cart);
      res.status(200).json({
        success: true,
        message: 'Item added to cart',
        data: cart,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateItemQuantity(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const storeId = extractStoreId(req);
      const productId = req.params.productId as string;
      const { quantity } = req.body as UpdateCartItemInput;
      const cart = await CartService.updateItemQuantity(userId, productId, quantity, storeId);
      realtimeService.emitCartUpdated(userId, cart);
      res.status(200).json({
        success: true,
        message: quantity === 0 ? 'Item removed from cart' : 'Item quantity updated',
        data: cart,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async removeItem(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const storeId = extractStoreId(req);
      const productId = req.params.productId as string;
      const cart = await CartService.removeItem(userId, productId, storeId);
      realtimeService.emitCartUpdated(userId, cart);
      res.status(200).json({
        success: true,
        message: 'Item removed from cart',
        data: cart,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async clearCart(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const storeId = extractStoreId(req);
      const cart = await CartService.clearCart(userId, storeId);
      realtimeService.emitCartUpdated(userId, cart);
      res.status(200).json({
        success: true,
        message: 'Cart cleared successfully',
        data: cart,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateDeliveryNote(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const storeId = extractStoreId(req);
      const { deliveryNote } = req.body as UpdateDeliveryNoteInput;
      const cart = await CartService.updateDeliveryNote(userId, deliveryNote || '', storeId);
      realtimeService.emitCartUpdated(userId, cart);
      res.status(200).json({
        success: true,
        message: 'Delivery note updated',
        data: cart,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getGuestCart(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const guestToken = requireGuestToken(req);
      const storeId = extractStoreId(req);
      const cart = await CartService.getOrCreateGuestCart(guestToken, storeId);
      res.status(200).json({ success: true, data: cart });
    } catch (err) {
      next(err);
    }
  }

  public static async addGuestItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const guestToken = requireGuestToken(req);
      const storeId = extractStoreId(req);
      const { productId, quantity } = req.body as AddCartItemInput;
      const cart = await CartService.addGuestItem(guestToken, productId, quantity, storeId);
      res.status(200).json({ success: true, message: 'Item added to cart', data: cart });
    } catch (err) {
      next(err);
    }
  }

  public static async updateGuestItemQuantity(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const guestToken = requireGuestToken(req);
      const storeId = extractStoreId(req);
      const productId = req.params.productId as string;
      const { quantity } = req.body as UpdateCartItemInput;
      const cart = await CartService.updateGuestItemQuantity(
        guestToken,
        productId,
        quantity,
        storeId
      );
      res.status(200).json({
        success: true,
        message: quantity === 0 ? 'Item removed from cart' : 'Item quantity updated',
        data: cart,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async removeGuestItem(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const guestToken = requireGuestToken(req);
      const storeId = extractStoreId(req);
      const productId = req.params.productId as string;
      const cart = await CartService.removeGuestItem(guestToken, productId, storeId);
      res.status(200).json({ success: true, message: 'Item removed from cart', data: cart });
    } catch (err) {
      next(err);
    }
  }

  public static async clearGuestCart(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const guestToken = requireGuestToken(req);
      const storeId = extractStoreId(req);
      const cart = await CartService.clearGuestCart(guestToken, storeId);
      res.status(200).json({ success: true, message: 'Cart cleared successfully', data: cart });
    } catch (err) {
      next(err);
    }
  }
}
