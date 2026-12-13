import mongoose from 'mongoose';
import { ProductModel } from '../catalog/product.model.js';
import { InventoryItemModel } from './inventory-item.model.js';
import { InventoryBatchModel } from './inventory-batch.model.js';
import { InventoryLedgerModel } from './inventory-ledger.model.js';
import { InventoryService } from './inventory.service.js';
import { LLMFactory } from '../../integrations/llm/llm-factory.js';

export interface RestockRecommendation {
  productId: string;
  name: string;
  storeId: string;
  onHand: number;
  available: number;
  soldLast7Days: number;
  dailyVelocity: number;
  daysOfCover: number | null;
  recommendedReorderQty: number;
  urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  supplierName: string;
}

export interface ExpiryRiskItem {
  batchId: string;
  batchNumber: string;
  storeId: string;
  productName: string;
  binLocation: string;
  qtyRemaining: number;
  expiryDate: string;
  daysLeft: number;
  valueAtRiskPaise: number;
}

export interface OpsIntelligenceReport {
  generatedAt: string;
  storeId: string;
  summary: {
    totalTrackedSkus: number;
    outOfStockSkus: number;
    lowStockSkus: number;
    totalUnitsSold7d: number;
    batchesExpiringSoonCount: number;
    unitsExpiringSoon: number;
    valueAtRiskPaise: number;
  };
  restockRecommendations: RestockRecommendation[];
  expiryRisks: ExpiryRiskItem[];
  narrativeSummary: string;
  generatedBy: 'deterministic+llm' | 'deterministic';
}

export class OpsIntelligenceService {
  /**
   * Computes deterministic Dark Store restock velocity & expiry risks from MongoDB,
   * optionally enriching the executive narrative via LLM without ever letting the LLM alter numbers.
   */
  public static async generateReport(
    storeId?: string,
    includeLlmNarrative = true
  ): Promise<OpsIntelligenceReport> {
    const resolvedStoreId = storeId || (await InventoryService.getOrResolveDefaultStoreId());
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const next7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [invItems, soldLedger, nearExpiryBatches] = await Promise.all([
      InventoryItemModel.find({ storeId: resolvedStoreId })
        .populate(
          'productId',
          'name lowStockThreshold supplyPricePaise pricePaise isActive approvalStatus'
        )
        .populate('supplierId', 'businessName')
        .lean(),
      InventoryLedgerModel.find({
        storeId: resolvedStoreId,
        type: 'SOLD',
        createdAt: { $gte: sevenDaysAgo },
      })
        .select('productId quantityDelta reservedDelta')
        .lean(),
      InventoryBatchModel.find({
        storeId: resolvedStoreId,
        status: 'ACTIVE',
        qtyRemaining: { $gt: 0 },
        expiryDate: { $lte: next7Days },
      })
        .populate('productId', 'name supplyPricePaise pricePaise')
        .sort({ expiryDate: 1 })
        .lean(),
    ]);

    const soldMap = new Map<string, number>();
    let totalUnitsSold7d = 0;
    for (const le of soldLedger) {
      const pid = le.productId.toString();
      const qty = Math.abs(le.quantityDelta || le.reservedDelta || 0);
      soldMap.set(pid, (soldMap.get(pid) || 0) + qty);
      totalUnitsSold7d += qty;
    }

    const restockRecommendations: RestockRecommendation[] = [];
    let outOfStockSkus = 0;
    let lowStockSkus = 0;

    for (const item of invItems as any[]) {
      const prod = item.productId;
      if (!prod || prod.approvalStatus === 'REJECTED') continue;
      const pid = prod._id.toString();
      const onHand = Math.max(0, item.onHand || 0);
      const available = Math.max(0, onHand - (item.reserved || 0));
      const threshold = prod.lowStockThreshold ?? 10;
      const sold7 = soldMap.get(pid) || 0;
      const dailyVelocity = Number((sold7 / 7).toFixed(2));
      const daysOfCover = dailyVelocity > 0 ? Number((available / dailyVelocity).toFixed(1)) : null;

      if (available === 0) outOfStockSkus++;
      else if (available <= threshold) lowStockSkus++;

      const needsRestock = available <= threshold || (daysOfCover !== null && daysOfCover <= 4);
      if (needsRestock) {
        const targetCoverUnits = Math.max(threshold * 3, Math.ceil(dailyVelocity * 10));
        const recommendedReorderQty = Math.max(10, targetCoverUnits - available);
        const urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM' =
          available === 0 || (daysOfCover !== null && daysOfCover <= 1.5)
            ? 'CRITICAL'
            : available <= Math.floor(threshold / 2)
              ? 'HIGH'
              : 'MEDIUM';

        restockRecommendations.push({
          productId: pid,
          name: prod.name,
          storeId: resolvedStoreId,
          onHand,
          available,
          soldLast7Days: sold7,
          dailyVelocity,
          daysOfCover,
          recommendedReorderQty,
          urgency,
          supplierName: item.supplierId?.businessName || 'Assigned Supplier',
        });
      }
    }

    // Sort by urgency then lowest daysOfCover
    const urgencyRank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
    restockRecommendations.sort((a, b) => {
      if (urgencyRank[a.urgency] !== urgencyRank[b.urgency]) {
        return urgencyRank[a.urgency] - urgencyRank[b.urgency];
      }
      return a.available - b.available;
    });

    const expiryRisks: ExpiryRiskItem[] = [];
    let unitsExpiringSoon = 0;
    let valueAtRiskPaise = 0;

    for (const b of nearExpiryBatches as any[]) {
      const expMs = b.expiryDate ? new Date(b.expiryDate).getTime() : now.getTime();
      const daysLeft = Math.ceil((expMs - now.getTime()) / (24 * 60 * 60 * 1000));
      const unitRate =
        b.unitSupplyPricePaise ?? b.productId?.supplyPricePaise ?? b.productId?.pricePaise ?? 0;
      const riskVal = unitRate * (b.qtyRemaining || 0);
      unitsExpiringSoon += b.qtyRemaining || 0;
      valueAtRiskPaise += riskVal;

      expiryRisks.push({
        batchId: b._id.toString(),
        batchNumber: b.batchNumber,
        storeId: resolvedStoreId,
        productName: b.productId?.name || 'SKU',
        binLocation: b.binLocation || 'A1-01',
        qtyRemaining: b.qtyRemaining || 0,
        expiryDate: new Date(expMs).toISOString(),
        daysLeft,
        valueAtRiskPaise: riskVal,
      });
    }

    const summary = {
      totalTrackedSkus: invItems.length,
      outOfStockSkus,
      lowStockSkus,
      totalUnitsSold7d,
      batchesExpiringSoonCount: expiryRisks.length,
      unitsExpiringSoon,
      valueAtRiskPaise,
    };

    const deterministicSummary =
      `Hub ${resolvedStoreId}: ${summary.outOfStockSkus} out-of-stock & ${summary.lowStockSkus} low-stock SKUs out of ${summary.totalTrackedSkus} tracked items (${summary.totalUnitsSold7d} units sold in last 7 days). ` +
      `${summary.batchesExpiringSoonCount} active FEFO batch(es) totaling ${summary.unitsExpiringSoon} units (₹${(summary.valueAtRiskPaise / 100).toFixed(0)} consignment value) expire within 7 days.`;

    let narrativeSummary = deterministicSummary;
    let generatedBy: 'deterministic+llm' | 'deterministic' = 'deterministic';

    if (includeLlmNarrative && process.env.NODE_ENV !== 'test') {
      try {
        const provider = LLMFactory.getProvider();
        const topRestock = restockRecommendations
          .slice(0, 5)
          .map(
            (r) =>
              `${r.name} (avail=${r.available}, vel=${r.dailyVelocity}/day, order=${r.recommendedReorderQty})`
          )
          .join('; ');
        const llmRes = await provider.generateResponse(
          [
            {
              role: 'user',
              content: `Summarize these exact Dark Store metrics concisely for the operations manager in 2 sentences without altering any number:\nStats: ${deterministicSummary}\nTop Restock: ${topRestock || 'None'}`,
            },
          ],
          [],
          'You are a Dark Store Operations Analyst. Never invent or change numbers.'
        );
        if (llmRes.text && llmRes.text.trim().length > 20) {
          narrativeSummary = llmRes.text.trim();
          generatedBy = 'deterministic+llm';
        }
      } catch {
        // Fallback strictly preserves deterministic metrics
      }
    }

    return {
      generatedAt: now.toISOString(),
      storeId: resolvedStoreId,
      summary,
      restockRecommendations: restockRecommendations.slice(0, 25),
      expiryRisks: expiryRisks.slice(0, 25),
      narrativeSummary,
      generatedBy,
    };
  }
}

export async function findCategorySubstitutesHelper(params: {
  productId?: string;
  query?: string;
  limit?: number;
}) {
  let sourceProd: any = null;
  if (params.productId && mongoose.Types.ObjectId.isValid(params.productId)) {
    sourceProd = await ProductModel.findById(params.productId).lean();
  }

  const filter: Record<string, any> = {
    isActive: true,
    approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
    availableStock: { $gt: 0 },
  };
  if (sourceProd) {
    filter._id = { $ne: sourceProd._id };
    filter.category = sourceProd.category;
  } else if (params.query) {
    const qRegex = new RegExp(params.query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const matched = await ProductModel.findOne({
      $or: [{ name: qRegex }, { aliases: qRegex }],
    }).lean();
    if (matched) {
      sourceProd = matched;
      filter._id = { $ne: matched._id };
      filter.category = matched.category;
    }
  }

  const candidates = await ProductModel.find(filter)
    .sort({ availableStock: -1 })
    .limit(params.limit || 5)
    .lean();

  return {
    requiresConfirmation: true,
    sourceProduct: sourceProd
      ? { id: sourceProd._id.toString(), name: sourceProd.name, category: sourceProd.category }
      : null,
    substitutes: candidates.map((c) => ({
      productId: c._id.toString(),
      name: c.name,
      category: c.category,
      pricePaise: c.pricePaise,
      formattedPrice: `₹${(c.pricePaise / 100).toFixed(2)}`,
      packageSize: c.packageSize,
      packageUnit: c.packageUnit,
      availableStock: c.availableStock,
    })),
  };
}
