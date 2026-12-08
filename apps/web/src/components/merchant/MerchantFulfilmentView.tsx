import React from 'react';
import { Package, Truck, ShieldCheck } from 'lucide-react';
import { Product } from './types';

interface FulfilmentViewProps {
  products: Product[];
}

export const MerchantFulfilmentView: React.FC<FulfilmentViewProps> = ({ products }) => {
  const activeSkus = products.filter((p) => p.isActive);
  const lowStockSkus = activeSkus.filter((p) => p.availableStock <= 10);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-6 sm:p-7 rounded-3xl bg-card border border-brd shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black font-display text-ink tracking-tight">
              Dark Store Supply Shipments
            </h1>
            <span className="text-[10px] font-mono font-bold uppercase bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white px-2.5 py-0.5 rounded-full border border-zinc-300 dark:border-zinc-700">
              Supplier Hub
            </span>
          </div>
          <p className="text-xs sm:text-sm text-mut mt-1">
            Dispatch consignment inventory directly to CartPilot Dark Stores. All customer orders are fulfilled independently by the Company OMS.
          </p>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-surface-2 border border-brd text-xs text-ink flex items-center gap-2.5 shadow-2xs">
        <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-500" />
        <span>
          <strong>Dark Store Isolation Active:</strong> Suppliers deliver stock to Dark Stores via inbound Goods Receipt Notes (GRN). Customer orders and PII are strictly isolated from supplier accounts.
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-6 rounded-3xl bg-card border border-brd shadow-xs space-y-2">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <Package className="w-5 h-5" />
            <h2 className="text-sm font-bold font-display text-ink">Supplied SKUs Ready for Replenishment</h2>
          </div>
          <p className="text-2xl font-heading font-black text-ink">{activeSkus.length}</p>
          <p className="text-xs text-mut">
            {lowStockSkus.length} SKU(s) currently at or below 10 units on hand across dark store bins.
          </p>
        </div>

        <div className="p-6 rounded-3xl bg-card border border-brd shadow-xs space-y-2">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <Truck className="w-5 h-5" />
            <h2 className="text-sm font-bold font-display text-ink">Inbound GRN Receiving</h2>
          </div>
          <p className="text-xs text-mut leading-relaxed">
            Every inbound stock shipment is verified at the Dark Store receiving dock before entering sellable stock. Batch-level GRN creation and bin tracking activate in the Supply &amp; Inventory Ledger module (Phase 3).
          </p>
        </div>
      </div>
    </div>
  );
};
