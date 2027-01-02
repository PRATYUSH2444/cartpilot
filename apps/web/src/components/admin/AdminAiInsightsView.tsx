import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
  BookOpen,
  Sparkles,
  Check,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { API_BASE } from '../../config/api';

interface AdminAiInsightsViewProps {
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  showBanner: (type: 'success' | 'error', message: string) => void;
}

interface AiOverviewData {
  today: {
    dateKey: string;
    callsTotal: number;
    routerHits: number;
    libraryHits: number;
    cacheHits: number;
    geminiCalls: number;
    degradedFallbacks?: number;
    outOfScopeBlocked?: number;
    rateLimit429Count: number;
    errorsTotal?: number;
    guardBlocked?: number;
    inputTokens: number;
    outputTokens: number;
  } | null;
  globalDailyBudget?: number;
  budgetDaily?: number;
  configuredModels: string[];
  geminiConfigured: boolean;
  rates: {
    cacheHitRatePct: number;
    zeroTokenRatePct: number;
  };
  catalogStats: {
    totalRecipes: number;
    needsReviewCount: number;
    reviewedCount: number;
    canonicalCount: number;
    activeCacheEntries: number;
  };
  modelHealth: Array<{
    modelName: string;
    consecutiveFailures: number;
    circuitOpenUntil?: string;
    exhaustedUntil?: string;
    lastError?: string;
    updatedAt?: string;
  }>;
}

interface AdminRecipeItem {
  _id: string;
  dishKey: string;
  dishName: string;
  cuisine: string;
  servingsBase: number;
  sourceModel: string;
  needsReview: boolean;
  hits: number;
  ingredients: Array<{
    key: string;
    name: string;
    qtyPerServing: number;
    unit: string;
    role: string;
  }>;
}

export const AdminAiInsightsView: React.FC<AdminAiInsightsViewProps> = ({
  authFetch,
  showBanner,
}) => {
  const [overview, setOverview] = useState<AiOverviewData | null>(null);
  const [recipes, setRecipes] = useState<AdminRecipeItem[]>([]);
  const [filterNeedsReview, setFilterNeedsReview] = useState<'all' | 'review'>('review');
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingRecipes, setLoadingRecipes] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await authFetch(`${API_BASE}/admin/ai/overview`);
      if (res.ok) {
        const json = await res.json();
        setOverview(json.data);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingOverview(false);
    }
  }, [authFetch]);

  const loadRecipes = useCallback(async () => {
    setLoadingRecipes(true);
    try {
      const params = new URLSearchParams({ limit: '40' });
      if (filterNeedsReview === 'review') params.set('needsReview', 'true');
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      const res = await authFetch(`${API_BASE}/admin/ai/recipes?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setRecipes(json.data?.recipes || []);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingRecipes(false);
    }
  }, [authFetch, filterNeedsReview, searchQuery]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadRecipes();
  }, [loadRecipes]);

  const handleResetHealth = async () => {
    try {
      const res = await authFetch(`${API_BASE}/admin/ai/health/reset`, { method: 'POST' });
      if (res.ok) {
        showBanner('success', 'Reset Gemini circuit-breaker & model cooldown state');
        await loadOverview();
      } else {
        showBanner('error', 'Failed to reset model health');
      }
    } catch {
      showBanner('error', 'Network error resetting AI model health');
    }
  };

  const handleApproveRecipe = async (recipeId: string) => {
    setApprovingId(recipeId);
    try {
      const res = await authFetch(`${API_BASE}/admin/ai/recipes/${recipeId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ needsReview: false }),
      });
      if (res.ok) {
        showBanner('success', 'Recipe approved and marked reviewed');
        await Promise.all([loadRecipes(), loadOverview()]);
      } else {
        showBanner('error', 'Could not update recipe');
      }
    } catch {
      showBanner('error', 'Network error updating recipe');
    } finally {
      setApprovingId(null);
    }
  };

  const today = overview?.today;
  const dailyBudget = overview?.globalDailyBudget ?? overview?.budgetDaily ?? 1200;
  const budgetPct = overview
    ? Math.min(100, Math.round(((today?.geminiCalls || 0) / Math.max(1, dailyBudget)) * 100))
    : 0;

  return (
    <div className="p-6 bg-surface border border-line rounded-2xl shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-line">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-[var(--info-soft)] border border-[var(--info)]/20 text-[var(--info)] rounded-2xl">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-heading font-bold text-base text-ink">
              AI Assistant Telemetry & Grounded Dish Library
            </h3>
            <p className="text-xs text-mut">
              6-layer token-minimization metrics (Rule Router, 140+ Dish Library, ai_cache, Gemini
              Lite Cascade & Degraded Search)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleResetHealth}
            className="px-3 py-2 rounded-xl border border-line bg-surface-2 hover:bg-surface text-xs font-semibold text-ink cursor-pointer"
          >
            Reset Cooldowns
          </button>
          <button
            type="button"
            onClick={() => {
              loadOverview();
              loadRecipes();
            }}
            disabled={loadingOverview}
            className="px-3.5 py-2 rounded-xl border border-line bg-surface-2 hover:bg-surface text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics */}
      {overview && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3.5 rounded-xl bg-surface-2/60 border border-line">
              <div className="text-[11px] text-mut">Requests Today</div>
              <div className="text-lg font-bold text-ink tabular-nums mt-0.5">
                {today?.callsTotal || 0}
              </div>
              <div className="text-[10px] text-[var(--success)] font-medium mt-0.5">
                {overview.rates.zeroTokenRatePct}% 0-token
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-2/60 border border-line">
              <div className="text-[11px] text-mut">Gemini Calls / Budget</div>
              <div className="text-lg font-bold text-ink tabular-nums mt-0.5">
                {today?.geminiCalls || 0}{' '}
                <span className="text-xs font-normal text-mut">/ {dailyBudget}</span>
              </div>
              <div className="w-full h-1.5 bg-surface rounded-full mt-1.5 overflow-hidden">
                <div
                  className={`h-full rounded-full ${budgetPct > 85 ? 'bg-[var(--error)]' : 'bg-[var(--primary)]'}`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-2/60 border border-line">
              <div className="text-[11px] text-mut">Cache Hits</div>
              <div className="text-lg font-bold text-ink tabular-nums mt-0.5">
                {today?.cacheHits || 0}
              </div>
              <div className="text-[10px] text-mut mt-0.5">
                {overview.rates.cacheHitRatePct}% hit rate ·{' '}
                {overview.catalogStats.activeCacheEntries} cached
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-2/60 border border-line">
              <div className="text-[11px] text-mut">Tokens (In / Out)</div>
              <div className="text-sm font-bold text-ink tabular-nums mt-1">
                {today?.inputTokens || 0} / {today?.outputTokens || 0}
              </div>
              <div className="text-[10px] text-mut mt-0.5">Strict NLU JSON only</div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-2/60 border border-line">
              <div className="text-[11px] text-mut">Degraded / 429s / Err</div>
              <div className="text-sm font-bold text-ink tabular-nums mt-1">
                {today?.degradedFallbacks || 0} / {today?.rateLimit429Count || 0} /{' '}
                {today?.errorsTotal || 0}
              </div>
              <div className="text-[10px] text-mut mt-0.5">
                Blocked: {today?.guardBlocked || 0} · OOS: {today?.outOfScopeBlocked || 0}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-2/60 border border-line">
              <div className="text-[11px] text-mut">Seeded + Learned Dishes</div>
              <div className="text-lg font-bold text-ink tabular-nums mt-0.5">
                {overview.catalogStats.totalRecipes}
              </div>
              <div className="text-[10px] text-amber-600 dark:text-amber-400 font-medium mt-0.5">
                {overview.catalogStats.needsReviewCount} pending review
              </div>
            </div>
          </div>

          {/* Model Cascade Health */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-mut uppercase tracking-wider">
              Gemini Model Cascade & Circuit State
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {overview.configuredModels.map((modelName, i) => {
                const mh = overview.modelHealth.find((m) => m.modelName === modelName);
                const nowMs = Date.now();
                const isExhausted =
                  Boolean(mh?.exhaustedUntil) && new Date(mh!.exhaustedUntil!).getTime() > nowMs;
                const coolingDown =
                  Boolean(mh?.circuitOpenUntil) &&
                  new Date(mh!.circuitOpenUntil!).getTime() > nowMs;
                return (
                  <div
                    key={modelName}
                    className="p-3 rounded-xl border border-line bg-surface-2/40 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface border border-line text-mut">
                          #{i + 1}
                        </span>
                        <span className="text-xs font-bold text-ink truncate">{modelName}</span>
                      </div>
                      {mh?.lastError && (
                        <div className="text-[10px] text-[var(--error)] truncate mt-1">
                          {mh.lastError}
                        </div>
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0 ${
                        isExhausted
                          ? 'bg-[var(--error-soft)] text-[var(--error)]'
                          : coolingDown
                            ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                            : 'bg-[var(--success-soft)] text-[var(--success)]'
                      }`}
                    >
                      {isExhausted ? (
                        <>
                          <ShieldAlert className="w-3 h-3" /> Exhausted
                        </>
                      ) : coolingDown ? (
                        <>
                          <ShieldAlert className="w-3 h-3" /> Cooldown
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3 h-3" /> Healthy
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Recipe Review Queue */}
      <div className="pt-4 border-t border-line space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[var(--info)]" />
            <h4 className="font-heading font-bold text-sm text-ink">
              Dish Recipe Library & Review Queue
            </h4>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-mut absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dish..."
                className="pl-8 pr-3 py-1.5 text-xs bg-surface-2 border border-line rounded-lg text-ink placeholder:text-mut focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5">
              <button
                type="button"
                onClick={() => setFilterNeedsReview('review')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                  filterNeedsReview === 'review'
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-mut hover:text-ink'
                }`}
              >
                Needs Review
              </button>
              <button
                type="button"
                onClick={() => setFilterNeedsReview('all')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                  filterNeedsReview === 'all'
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-mut hover:text-ink'
                }`}
              >
                All Recipes
              </button>
            </div>
          </div>
        </div>

        {loadingRecipes ? (
          <div className="py-8 text-center text-xs text-mut">Loading dish library...</div>
        ) : recipes.length === 0 ? (
          <div className="py-8 text-center text-xs text-mut border border-dashed border-line rounded-xl">
            No matching dishes found in this view.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
            {recipes.map((r) => (
              <div
                key={r._id}
                className="p-3.5 rounded-xl border border-line bg-surface-2/40 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-ink">{r.dishName}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-line text-mut">
                          {r.sourceModel}
                        </span>
                      </div>
                      <p className="text-[11px] text-mut mt-0.5 tabular-nums">
                        Serves {r.servingsBase} · {r.ingredients.length} ingredients · {r.hits} hits
                      </p>
                    </div>

                    {r.needsReview ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold shrink-0 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Review
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--success-soft)] text-[var(--success)] font-semibold shrink-0 flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Verified
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1">
                    {r.ingredients.slice(0, 6).map((ing, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] px-2 py-0.5 rounded bg-surface border border-line text-ink/80"
                      >
                        {ing.name} ({Math.round(ing.qtyPerServing * r.servingsBase)}
                        {ing.unit})
                      </span>
                    ))}
                    {r.ingredients.length > 6 && (
                      <span className="text-[10px] text-mut px-1">
                        +{r.ingredients.length - 6} more
                      </span>
                    )}
                  </div>
                </div>

                {r.needsReview && (
                  <div className="flex justify-end pt-1 border-t border-line">
                    <button
                      type="button"
                      onClick={() => handleApproveRecipe(r._id)}
                      disabled={approvingId === r._id}
                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3 h-3" />
                      <span>{approvingId === r._id ? 'Approving...' : 'Mark Verified'}</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
