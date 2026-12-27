import React, { useState, useEffect, useCallback } from 'react';
import { Download, RefreshCw, Wallet, CheckCircle2 } from 'lucide-react';
import { MerchantStoreData } from './types';
import { SmartCartCircularLoader } from '../loading';
import { useAuth } from '../../context/AuthContext';
import { API_BASE } from '../../config/api';

interface MerchantFinanceViewProps {
  store?: MerchantStoreData | null;
}

interface ConsignmentMovement {
  id: string;
  date: string;
  productName: string;
  type: 'SOLD' | 'RETURNED' | 'SENT_BACK';
  units: number;
  unitSupplyPricePaise: number;
  amountPaise: number;
  storeId: string;
  batchNumber?: string;
}

interface SupplierPayoutRecord {
  _id: string;
  payoutNumber: string;
  amountPaise: number;
  referenceNumber: string;
  periodLabel: string;
  paidAt: string;
  notes?: string;
}

interface ConsignmentStatementResponse {
  commercialModel: 'CONSIGNMENT';
  summary: {
    earnedSoldPaise: number;
    returnsDeductionPaise: number;
    netEarnedPaise: number;
    totalPaidPaise: number;
    amountOwedPaise: number;
    totalUnitsSold: number;
    totalUnitsReturned: number;
    totalUnitsOnHand: number;
  };
  movements: ConsignmentMovement[];
  payouts: SupplierPayoutRecord[];
}

export const MerchantFinanceView: React.FC<MerchantFinanceViewProps> = ({ store }) => {
  const { authFetch, token } = useAuth();
  const [statement, setStatement] = useState<ConsignmentStatementResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadConsignmentStatement = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const res = await authFetch(`${API_BASE}/supply/statement`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setStatement(json.data);
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, [authFetch, token]);

  useEffect(() => {
    loadConsignmentStatement();
  }, [loadConsignmentStatement]);

  const activeStatement: ConsignmentStatementResponse = statement || {
    commercialModel: 'CONSIGNMENT',
    summary: {
      earnedSoldPaise: 0,
      returnsDeductionPaise: 0,
      netEarnedPaise: 0,
      totalPaidPaise: 0,
      amountOwedPaise: 0,
      totalUnitsSold: 0,
      totalUnitsReturned: 0,
      totalUnitsOnHand: 0,
    },
    movements: [],
    payouts: [],
  };
  const { summary, movements, payouts } = activeStatement;

  const handleDownloadStatement = () => {
    const csv =
      'Date,Product,Movement Type,Units,Supply Rate (INR),Amount (INR),Hub,Batch\n' +
      movements
        .map((m) => {
          const d = m.date ? new Date(m.date).toLocaleString('en-IN') : '';
          return `"${d}","${m.productName}","${m.type}",${m.units},${(
            m.unitSupplyPricePaise / 100
          ).toFixed(
            2
          )},${(m.amountPaise / 100).toFixed(2)},"${m.storeId}","${m.batchNumber || ''}"`;
        })
        .join('\n');
    const encoded = encodeURI('data:text/csv;charset=utf-8,' + csv);
    const a = document.createElement('a');
    a.href = encoded;
    a.download = `consignment-statement-${Date.now()}.csv`;
    a.click();
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            Consignment Statements &amp; Payouts
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Live consignment accounting: sold units credited at wholesale supply rate minus verified
            returns &amp; recorded Admin payouts
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={loadConsignmentStatement}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
          >
            {isLoading ? (
              <SmartCartCircularLoader size="sm" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadStatement}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 shadow-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 4 Consignment Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">
            Earned on Sold Units
          </span>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            ₹{(summary.earnedSoldPaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 inline-block">
            {summary.totalUnitsSold} units sold across Dark Stores
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">
            Returns Deduction
          </span>
          <div className="mt-2 text-2xl font-bold font-mono text-rose-600 dark:text-rose-400">
            -₹
            {(summary.returnsDeductionPaise / 100).toLocaleString('en-IN', {
              maximumFractionDigits: 2,
            })}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 inline-block">
            {summary.totalUnitsReturned} unit(s) returned / sent back
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">
            Paid to Date
          </span>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            ₹{(summary.totalPaidPaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 inline-block">
            {payouts.length} payout transfer(s) recorded
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 shadow-2xs">
          <span className="text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
            Amount Owed (Receivable)
          </span>
          <div className="mt-2 text-2xl font-bold font-mono text-emerald-700 dark:text-emerald-300">
            ₹{(summary.amountOwedPaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 inline-block font-medium">
            Net Consignment Earned: ₹{(summary.netEarnedPaise / 100).toFixed(0)}
          </span>
        </div>
      </div>

      {/* Store Settlement Entity Info */}
      {store && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-600 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                Consignment Supplier: {store.businessName}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Reconciliation notices dispatched to{' '}
                <span className="font-mono text-slate-700 dark:text-slate-300">{store.email}</span>{' '}
                • Ownership remains yours until sold.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 self-start sm:self-center">
            Consignment Ledger Live
          </span>
        </div>
      )}

      {/* Recorded Admin Payouts */}
      {payouts.length > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Recorded Settlements &amp; Payouts
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 font-medium">
                  <th className="pb-2.5">Payout #</th>
                  <th className="pb-2.5">Period</th>
                  <th className="pb-2.5">Bank / UTR Reference</th>
                  <th className="pb-2.5">Paid On</th>
                  <th className="pb-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {payouts.map((p) => (
                  <tr key={p._id}>
                    <td className="py-2.5 font-mono font-bold text-emerald-600">
                      {p.payoutNumber}
                    </td>
                    <td className="py-2.5 text-slate-700 dark:text-slate-300">{p.periodLabel}</td>
                    <td className="py-2.5 font-mono text-slate-500">{p.referenceNumber}</td>
                    <td className="py-2.5 text-slate-500">
                      {new Date(p.paidAt).toLocaleDateString('en-IN')}
                    </td>
                    <td className="py-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />₹
                        {(p.amountPaise / 100).toFixed(2)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Consignment Movement Ledger Table */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Immutable Stock-to-Payout Movements
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 font-medium">
                <th className="pb-3 font-normal">Date</th>
                <th className="pb-3 font-normal">SKU</th>
                <th className="pb-3 font-normal">Dark Store / Batch</th>
                <th className="pb-3 font-normal">Event</th>
                <th className="pb-3 font-normal text-right">Units</th>
                <th className="pb-3 font-normal text-right">Supply Rate</th>
                <th className="pb-3 font-normal text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {movements.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 text-slate-500 font-mono text-[11px]">
                    {m.date
                      ? new Date(m.date).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                        })
                      : '—'}
                  </td>
                  <td className="py-3 font-semibold text-slate-900 dark:text-white">
                    {m.productName}
                  </td>
                  <td className="py-3 font-mono text-[11px] text-slate-500">
                    {m.storeId}
                    {m.batchNumber ? ` • ${m.batchNumber}` : ''}
                  </td>
                  <td className="py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        m.type === 'SOLD'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {m.type}
                    </span>
                  </td>
                  <td className="py-3 font-mono text-right">{m.units}</td>
                  <td className="py-3 font-mono text-right text-slate-500">
                    ₹{(m.unitSupplyPricePaise / 100).toFixed(2)}
                  </td>
                  <td
                    className={`py-3 font-mono font-bold text-right ${
                      m.amountPaise < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {m.amountPaise < 0 ? '-' : '+'}₹{(Math.abs(m.amountPaise) / 100).toFixed(2)}
                  </td>
                </tr>
              ))}
              {movements.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                    No consignment sales or return movements recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
