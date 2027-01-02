import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { MerchantModel } from '../merchants/merchant.model.js';
import { MerchantUserModel } from '../merchants/merchant-user.model.js';
import { SupplyService } from './supply.service.js';
import { CatalogTranslationService } from '../catalog/catalog-translation.service.js';
import { ForbiddenError } from '../../common/errors/app-error.js';

async function resolveSupplierId(req: AuthenticatedRequest): Promise<string> {
  if (req.user?.merchantId) {
    return req.user.merchantId;
  }
  if (req.user?.id) {
    const staffMapping = await MerchantUserModel.findOne({ userId: req.user.id })
      .select('merchantId')
      .lean();
    if (staffMapping?.merchantId) {
      return staffMapping.merchantId.toString();
    }
    const merchant = await MerchantModel.findOne({ ownerUserId: req.user.id }).select('_id').lean();
    if (merchant) {
      return merchant._id.toString();
    }
  }
  throw new ForbiddenError('No supplier account linked to this user');
}

export class SupplyController {
  // ──────────────────────────────────────────────────────────────────────────
  // SUPPLIER ENDPOINTS (Role: MERCHANT / SUPPLIER)
  // ──────────────────────────────────────────────────────────────────────────

  public static async listActiveDarkStores(
    _req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const stores = await SupplyService.listActiveDarkStoresForSuppliers();
      res.status(200).json({ success: true, data: stores });
    } catch (err) {
      next(err);
    }
  }

  public static async listSupplierProducts(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const supplierId = await resolveSupplierId(req);
      const products = await SupplyService.listSupplierProducts(supplierId);
      res.status(200).json({ success: true, data: products });
    } catch (err) {
      next(err);
    }
  }

  public static async proposeProduct(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const supplierId = await resolveSupplierId(req);
      const product = await SupplyService.proposeProduct(supplierId, req.user!.id, req.body);
      res.status(201).json({
        success: true,
        message: 'Product proposal submitted for SMARTCART catalog review.',
        data: product,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateOrWithdrawProposal(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const supplierId = await resolveSupplierId(req);
      const productId = req.params.productId as string;
      const product = await SupplyService.withdrawOrUpdateProposal(
        supplierId,
        req.user!.id,
        productId,
        req.body
      );
      res.status(200).json({
        success: true,
        message: req.body?.withdraw ? 'Product proposal withdrawn.' : 'Product proposal updated.',
        data: product,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async listSupplierShipments(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const supplierId = await resolveSupplierId(req);
      const shipments = await SupplyService.listSupplierShipments(supplierId);
      res.status(200).json({ success: true, data: shipments });
    } catch (err) {
      next(err);
    }
  }

  public static async createShipment(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const supplierId = await resolveSupplierId(req);
      const shipment = await SupplyService.createShipment(supplierId, req.user!.id, req.body);
      res.status(201).json({
        success: true,
        message: `Shipment ${shipment.shipmentNumber} ${shipment.status === 'SENT' ? 'dispatched to Dark Store' : 'saved as draft'}.`,
        data: shipment,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateOrSendShipment(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const supplierId = await resolveSupplierId(req);
      const shipmentId = req.params.shipmentId as string;
      const shipment = await SupplyService.updateOrSendShipment(
        supplierId,
        req.user!.id,
        shipmentId,
        req.body
      );
      res.status(200).json({
        success: true,
        message: `Shipment ${shipment.shipmentNumber} updated (${shipment.status}).`,
        data: shipment,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getSupplierStockSummary(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const supplierId = await resolveSupplierId(req);
      const summary = await SupplyService.getSupplierStockSummary(supplierId);
      res.status(200).json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }

  public static async getConsignmentStatement(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const supplierId = await resolveSupplierId(req);
      const statement = await SupplyService.getConsignmentStatement(supplierId);
      res.status(200).json({ success: true, data: statement });
    } catch (err) {
      next(err);
    }
  }

  public static async getSupplierAlerts(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const supplierId = await resolveSupplierId(req);
      const alerts = await SupplyService.getSupplierAlerts(supplierId);
      res.status(200).json({ success: true, data: alerts });
    } catch (err) {
      next(err);
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // ADMIN / DARK STORE RECEIVING ENDPOINTS (Role: ADMIN)
  // ──────────────────────────────────────────────────────────────────────────

  public static async listCatalogForAdmin(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const items = await SupplyService.listCatalogForAdmin(status);
      res.status(200).json({ success: true, data: items });
    } catch (err) {
      next(err);
    }
  }

  public static async reviewProductProposal(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const productId = req.params.productId as string;
      const product = await SupplyService.reviewProductProposal(productId, req.user!.id, req.body);
      res.status(200).json({
        success: true,
        message: `Product "${product.name}" ${(product.approvalStatus || 'updated').toLowerCase()}.`,
        data: product,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async listAdminShipments(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const shipments = await SupplyService.listAdminShipments({
        storeId: typeof req.query.storeId === 'string' ? req.query.storeId : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
      });
      res.status(200).json({ success: true, data: shipments });
    } catch (err) {
      next(err);
    }
  }

  public static async startReceiving(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const shipmentId = req.params.shipmentId as string;
      const shipment = await SupplyService.startReceiving(shipmentId, req.user!.id);
      res.status(200).json({
        success: true,
        message: `Started receiving shipment ${shipment.shipmentNumber}.`,
        data: shipment,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async receiveShipmentGrn(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const shipmentId = req.params.shipmentId as string;
      const result = await SupplyService.receiveShipmentGrn(shipmentId, req.user!.id, req.body);
      res.status(200).json({
        success: true,
        message: `GRN ${result.grn.grnNumber} recorded (${result.grn.totalAccepted} accepted, ${result.grn.totalRejected} rejected).`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async listAdminStatements(
    _req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const statements = await SupplyService.listAdminStatementsAndRecordPayouts();
      res.status(200).json({ success: true, data: statements });
    } catch (err) {
      next(err);
    }
  }

  public static async draftProductTranslations(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const draft = await CatalogTranslationService.draftProductTranslations({
        name: req.body.name,
        description: req.body.description,
        packageUnit: req.body.packageUnit,
        aliases: req.body.aliases,
      });
      res.status(200).json({ success: true, data: draft });
    } catch (err) {
      next(err);
    }
  }

  public static async updateProductTranslations(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const productId = req.params.productId as string;
      const product = await CatalogTranslationService.approveOrUpdateProductTranslations(
        productId,
        req.user!.id,
        req.body
      );
      res.status(200).json({ success: true, data: product });
    } catch (err) {
      next(err);
    }
  }

  public static async updateCategoryTranslations(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const code = req.params.code as string;
      const category = await CatalogTranslationService.updateCategoryTranslations(
        code,
        req.user!.id,
        req.body
      );
      res.status(200).json({ success: true, data: category });
    } catch (err) {
      next(err);
    }
  }

  public static async recordSupplierPayout(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const payout = await SupplyService.recordSupplierPayout(req.user!.id, req.body);
      res.status(201).json({
        success: true,
        message: `Payout ${payout.referenceNumber} recorded cleanly.`,
        data: payout,
      });
    } catch (err) {
      next(err);
    }
  }
}
