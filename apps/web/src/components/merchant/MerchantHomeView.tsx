import React from 'react';
import {
  TrendingUp,
  TrendingDown,
  Package,
  AlertTriangle,
  ArrowRight,
  Coins,
  ShieldCheck,
  Bell,
  Layers,
} from 'lucide-react';
import { Product, MerchantStoreData, MerchantTab, MerchantStoreAnalytics } from './types';
import { useLiveClock } from '../../hooks/useLiveClock';
import { formatLocaleDate, formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface MerchantHomeViewProps {
  store: MerchantStoreData | null;
  analytics?: MerchantStoreAnalytics | null;
  products: Product[];
  user?: { name?: string; email?: string; role?: string } | null;
  onNavigate: (tab: MerchantTab) => void;
}

export const MerchantHomeView: React.FC<MerchantHomeViewProps> = ({
  store,
  analytics,
  products,
  user,
  onNavigate,
}) => {
  const clock = useLiveClock('Asia/Kolkata');
  const [chartPeriod, setChartPeriod] = React.useState<'7d' | '30d'>('7d');

  const ownerName = user?.name || store?.businessName || 'Supplier';
  const firstName = ownerName.split(' ')[0] || 'Supplier';

  const activeProductsCount = products.filter((p) => p.isActive).length;
  const totalUnitsInStore = products.reduce((sum, p) => sum + (p.availableStock || 0), 0);
  const lowStockCount =
    analytics?.lowStockCount ??
    products.filter((p) => p.availableStock <= 10 && p.availableStock > 0 && p.isActive).length;
  const outOfStockCount =
    analytics?.outOfStockCount ??
    products.filter((p) => p.availableStock === 0 && p.isActive).length;
  const todaySalesPaise = analytics?.todaySalesPaise ?? 0;
  const isGrowthPositive = !(analytics?.salesGrowthDisplay || '').startsWith('-');

  const activeChartData = React.useMemo(() => {
    if (chartPeriod === '30d' && analytics?.chart30d && analytics.chart30d.length > 0) {
      return analytics.chart30d;
    }
    if (analytics?.chart7d && analytics.chart7d.length > 0) {
      return analytics.chart7d;
    }
    const days: { date: string; label: string; salesPaise: number; orderCount: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      days.push({
        date: d.toISOString().slice(0, 10),
        label: `${d.getDate()} ${formatLocaleDate(d, { month: 'short' })}`,
        salesPaise: 0,
        orderCount: 0,
      });
    }
    return days;
  }, [chartPeriod, analytics]);

  const chartPoints = React.useMemo(() => {
    const dataLen = activeChartData.length;
    if (dataLen === 0) return [];
    const maxSales = Math.max(...activeChartData.map((d) => d.salesPaise), 50000);
    return activeChartData.map((item, idx) => {
      const x = Math.round(20 + (idx / Math.max(dataLen - 1, 1)) * 500);
      const y = Math.round(125 - (item.salesPaise / maxSales) * 100);
      return {
        x,
        y,
        val: `₹${(item.salesPaise / 100).toFixed(0)}`,
        label: item.label,
      };
    });
  }, [activeChartData]);

  const { pathD, fillD } = React.useMemo(() => {
    if (chartPoints.length === 0) return { pathD: '', fillD: '' };
    const first = chartPoints[0];
    const last = chartPoints[chartPoints.length - 1];
    let path = `M ${first.x} ${first.y}`;
    for (let i = 1; i < chartPoints.length; i++) {
      const pt = chartPoints[i];
      const prev = chartPoints[i - 1];
      const cx = (prev.x + pt.x) / 2;
      path += ` Q ${prev.x} ${prev.y}, ${cx} ${(prev.y + pt.y) / 2} T ${pt.x} ${pt.y}`;
    }
    return { pathD: path, fillD: `${path} L ${last.x} 130 L ${first.x} 130 Z` };
  }, [chartPoints]);

  return (
    <div className="space-y-6 pb-8 animate-in fade-in duration-200">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
          {clock.greeting}, {firstName}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
          Supplier Portal overview: inventory supplied to SMARTCART Dark Stores, stock health, and
          consignment statements.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#0F0F13] border border-slate-200/80 dark:border-zinc-800/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Consignment Sold Today
            </span>
            <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-1">
              {formatRupeesFromPaise(todaySalesPaise, 0)}
            </div>
            <div
              className={`mt-1 flex items-center gap-1 text-[11px] font-semibold ${
                isGrowthPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
              }`}
            >
              {isGrowthPositive ? (
                <TrendingUp className="w-3.5 h-3.5" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5" />
              )}
              <span>{analytics?.salesGrowthDisplay || '0% vs yesterday'}</span>
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Coins className="w-6 h-6" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('products')}
          className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between cursor-pointer hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
        >
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active SKUs
            </span>
            <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-1">
              {activeProductsCount}
            </div>
            <div className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
              {totalUnitsInStore} total units in hub
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Package className="w-6 h-6" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('fulfilment')}
          className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between cursor-pointer hover:border-amber-300 dark:hover:border-amber-700 transition-colors"
        >
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Low Stock SKUs
            </span>
            <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-1">
              {lowStockCount}
            </div>
            <div className="mt-1 text-[11px] text-amber-600 dark:text-amber-400 font-medium">
              {outOfStockCount} out of stock
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('shop')}
          className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between cursor-pointer hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
        >
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Commercial Model
            </span>
            <div className="text-lg font-bold text-slate-900 dark:text-white mt-1">Consignment</div>
            <div className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              Status: {store?.status || 'APPROVED'}
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-amber-500" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Replenishment &amp; Supply Actions
            </h3>
          </div>

          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-100/80 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center shrink-0">
                  <Package className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {lowStockCount > 0
                      ? `${lowStockCount} SKUs need dark-store replenishment`
                      : 'Inventory levels healthy'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    Submit catalog proposals or check dark store stock totals
                  </p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('products')}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <span>My Products</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Send Stock to Dark Store Hub
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    Track GRN inspection and batch acceptance with full transparency
                  </p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('fulfilment')}
                className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-semibold text-xs shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <span>Shipments</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-400">Consignment Offtake Trend</span>
                <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-white">
                  {formatRupeesFromPaise(todaySalesPaise, 0)}
                </div>
              </div>
              <select
                value={chartPeriod}
                onChange={(e) => setChartPeriod(e.target.value as '7d' | '30d')}
                className="px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
              </select>
            </div>

            <div className="mt-6 h-48 w-full relative">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 540 150">
                <defs>
                  <linearGradient id="homeSalesGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <line
                  x1="20"
                  y1="20"
                  x2="520"
                  y2="20"
                  stroke="currentColor"
                  className="text-slate-100 dark:text-slate-800"
                  strokeDasharray="3 3"
                />
                <line
                  x1="20"
                  y1="60"
                  x2="520"
                  y2="60"
                  stroke="currentColor"
                  className="text-slate-100 dark:text-slate-800"
                  strokeDasharray="3 3"
                />
                <line
                  x1="20"
                  y1="100"
                  x2="520"
                  y2="100"
                  stroke="currentColor"
                  className="text-slate-100 dark:text-slate-800"
                  strokeDasharray="3 3"
                />
                <line
                  x1="20"
                  y1="130"
                  x2="520"
                  y2="130"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-700"
                />
                {fillD && <path d={fillD} fill="url(#homeSalesGradient)" />}
                {pathD && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                )}
                {chartPoints.map((pt, i) => (
                  <g key={i}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="4.5"
                      className="fill-white dark:fill-slate-900 stroke-emerald-600 stroke-[3]"
                    />
                    <title>{`${pt.label}: ${pt.val}`}</title>
                  </g>
                ))}
              </svg>
            </div>

            <div className="flex justify-between pl-4 pr-4 mt-2 text-[10px] font-mono text-slate-400">
              {activeChartData.map((d) => (
                <span key={d.date} className="truncate max-w-[45px]">
                  {d.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
