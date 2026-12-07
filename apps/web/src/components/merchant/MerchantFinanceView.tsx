import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Calendar,
  Download,
  RefreshCw,
  Loader2,
  Wallet,
} from 'lucide-react';
import { OrderData, MerchantStoreData } from './types';
import { useAuth } from '../../context/AuthContext';
import { API_BASE } from '../../config/api';

interface MerchantFinanceViewProps {
  orders?: OrderData[];
  store?: MerchantStoreData | null;
}

interface FinanceTransaction {
  id: string;
  date: string;
  transactionId: string;
  orderNumber: string;
  type: string;
  grossAmountPaise: number;
  commissionPaise: number;
  gatewayFeePaise: number;
  netAmountPaise: number;
  isCredit: boolean;
  paymentMethod: string;
  settlementStatus: string;
}

interface FinanceLedgerResponse {
  summary: {
    grossSalesPaise: number;
    refundedPaise: number;
    platformCommissionPaise: number;
    gatewayFeePaise: number;
    netPayablePaise: number;
    settledPaise: number;
    pendingSettlementPaise: number;
    orderCount: number;
  };
  transactions: FinanceTransaction[];
}

export const MerchantFinanceView: React.FC<MerchantFinanceViewProps> = ({
  orders = [],
  store,
}) => {
  const { authFetch, token } = useAuth();
  const [dateRange, setDateRange] = useState<'this_week' | 'this_month' | 'last_quarter' | 'all_time'>('this_month');
  const [ledgerData, setLedgerData] = useState<FinanceLedgerResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadFinanceLedger = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const res = await authFetch(`${API_BASE}/merchants/my-store/finance?range=${dateRange}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setLedgerData(json.data);
        }
      }
    } catch {
      // Fallback to client-side derived summary below if offline
    } finally {
      setIsLoading(false);
    }
  }, [authFetch, token, dateRange]);

  useEffect(() => {
    loadFinanceLedger();
  }, [loadFinanceLedger]);

  // Fallback computation strictly from live orders if API has not resolved
  const fallbackData = useMemo<FinanceLedgerResponse>(() => {
    let grossSalesPaise = 0;
    let refundedPaise = 0;
    let platformCommissionPaise = 0;
    let gatewayFeePaise = 0;
    let settledPaise = 0;
    let pendingSettlementPaise = 0;

    const transactions: FinanceTransaction[] = orders.map((o) => {
      const gross = o.pricingSnapshot?.totalPaise || 0;
      const isCancelled = ['CANCELLED', 'REJECTED', 'FAILED', 'REFUNDED'].includes(o.status);
      const isDelivered = o.status === 'DELIVERED';
      const isPending = o.status === 'PENDING_PAYMENT';
      const comm = isCancelled || isPending ? 0 : Math.round(gross * 0.1);
      const gw = isCancelled || isPending ? 0 : Math.round(gross * 0.02);
      const net = isCancelled || isPending ? 0 : Math.max(0, gross - comm - gw);

      if (!isCancelled && !isPending) {
        grossSalesPaise += gross;
        platformCommissionPaise += comm;
        gatewayFeePaise += gw;
        if (isDelivered) settledPaise += net;
        else pendingSettlementPaise += net;
      } else if (isCancelled) {
        refundedPaise += gross;
      }

      return {
        id: o._id,
        date: o.placedAt || o.createdAt || '',
        transactionId: o.paymentDetails?.razorpayPaymentId || `pay_${o._id.slice(-8)}`,
        orderNumber: o.orderNumber || o._id.slice(-6).toUpperCase(),
        type: isCancelled ? 'Refund / Reversal' : 'Order Payout',
        grossAmountPaise: gross,
        commissionPaise: comm,
        gatewayFeePaise: gw,
        netAmountPaise: isCancelled ? -gross : net,
        isCredit: !isCancelled,
        paymentMethod: o.paymentMethod || o.paymentDetails?.method || 'RAZORPAY',
        settlementStatus: isCancelled ? 'Reversed' : isDelivered ? 'Settled' : 'In Escrow',
      };
    });

    return {
      summary: {
        grossSalesPaise,
        refundedPaise,
        platformCommissionPaise,
        gatewayFeePaise,
        netPayablePaise: Math.max(0, grossSalesPaise - platformCommissionPaise - gatewayFeePaise),
        settledPaise,
        pendingSettlementPaise,
        orderCount: orders.length,
      },
      transactions,
    };
  }, [orders]);

  const activeLedger = ledgerData || fallbackData;
  const { summary, transactions } = activeLedger;

  const handleDownloadStatement = () => {
    const csv =
      'Date,Transaction ID,Order Number,Type,Gross (INR),Commission (INR),Gateway Fee (INR),Net Payout (INR),Settlement Status\n' +
      transactions
        .map((t) => {
          const d = t.date ? new Date(t.date).toLocaleString('en-IN') : 'Recent';
          return `"${d}","${t.transactionId}","${t.orderNumber}","${t.type}",${(
            t.grossAmountPaise / 100
          ).toFixed(2)},${(t.commissionPaise / 100).toFixed(2)},${(
            t.gatewayFeePaise / 100
          ).toFixed(2)},${(t.netAmountPaise / 100).toFixed(2)},"${t.settlementStatus}"`;
        })
        .join('\n');
    const encoded = encodeURI('data:text/csv;charset=utf-8,' + csv);
    const a = document.createElement('a');
    a.href = encoded;
    a.download = `merchant-finance-ledger-${dateRange}-${Date.now()}.csv`;
    a.click();
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            Finance &amp; Payout Ledger
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Live database commission accounting, refunds, escrow balances &amp; store settlements
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as any)}
              className="bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="this_week">This Week</option>
              <option value="this_month">This Month</option>
              <option value="last_quarter">Last 90 Days</option>
              <option value="all_time">All Time</option>
            </select>
          </div>

          <button
            type="button"
            onClick={loadFinanceLedger}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
          >
            {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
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

      {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Gross Sales</span>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            ₹{(summary.grossSalesPaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 inline-block">
            {summary.orderCount} orders • ₹{(summary.refundedPaise / 100).toFixed(0)} reversed
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Platform Commission</span>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            ₹{(summary.platformCommissionPaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 inline-block">Order-level take rate</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Gateway Fees</span>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            ₹{(summary.gatewayFeePaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 inline-block">2% Razorpay/UPI clearing</span>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 shadow-2xs">
          <span className="text-emerald-700 dark:text-emerald-300 text-xs font-semibold">Net Payable</span>
          <div className="mt-2 text-2xl font-bold font-mono text-emerald-700 dark:text-emerald-300">
            ₹{(summary.netPayablePaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 inline-block font-medium">
            ₹{(summary.settledPaise / 100).toFixed(0)} settled • ₹{(summary.pendingSettlementPaise / 100).toFixed(0)} escrow
          </span>
        </div>
      </div>

      {/* Store Settlement Info (Derived from live store profile) */}
      {store && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-600 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                Settlement Entity: {store.businessName}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Payout notifications &amp; reconciliation statements sent to <span className="font-mono text-slate-700 dark:text-slate-300">{store.email}</span>
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 self-start sm:self-center">
            T+1 Verified Hub Settlement
          </span>
        </div>
      )}

      {/* Transaction Ledger Table */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Live Settlement Ledger</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 font-medium">
                <th className="pb-3 font-normal">Date &amp; Time</th>
                <th className="pb-3 font-normal">Order #</th>
                <th className="pb-3 font-normal">Type</th>
                <th className="pb-3 font-normal text-right">Gross</th>
                <th className="pb-3 font-normal text-right">Fees</th>
                <th className="pb-3 font-normal text-right">Net Payout</th>
                <th className="pb-3 font-normal text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {transactions.map((tx) => {
                const totalFeesPaise = (tx.commissionPaise || 0) + (tx.gatewayFeePaise || 0);
                const formattedDate = tx.date
                  ? new Date(tx.date).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Recent';

                return (
                  <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 text-slate-500 font-mono text-[11px]">{formattedDate}</td>
                    <td className="py-3 font-semibold text-emerald-600 dark:text-emerald-400 font-mono">
                      {tx.orderNumber}
                    </td>
                    <td className="py-3 text-slate-600 dark:text-slate-400">{tx.type}</td>
                    <td className="py-3 font-mono text-right text-slate-600 dark:text-slate-300">
                      ₹{(tx.grossAmountPaise / 100).toFixed(2)}
                    </td>
                    <td className="py-3 font-mono text-right text-slate-400">
                      -₹{(totalFeesPaise / 100).toFixed(2)}
                    </td>
                    <td
                      className={`py-3 font-mono font-bold text-right ${
                        tx.netAmountPaise < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {tx.netAmountPaise < 0 ? '-' : ''}₹{(Math.abs(tx.netAmountPaise) / 100).toFixed(2)}
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          tx.settlementStatus === 'Reversed'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : tx.settlementStatus === 'Settled'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        {tx.settlementStatus}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                    No transactions recorded for this date range yet.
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
