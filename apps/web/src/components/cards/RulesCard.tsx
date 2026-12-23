import React, { useState, useEffect } from 'react';
import { Shield, CheckCircle2, AlertTriangle, Sliders, Play, Zap, Users } from 'lucide-react';
import { MandateRules, PolicyEvaluation } from '../../types';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface RulesCardProps {
  rules: MandateRules;
  currentCartTotalPaise?: number;
  onSelectPreset?: (presetKey: string) => Promise<void>;
  activePresetKey?: string;
  onApplyRemedy?: (action: string, requiredCapPaise?: number) => Promise<void>;
}

const PRESET_OPTIONS = [
  {
    key: 'careful',
    name: 'Careful',
    Icon: Shield,
    tagline: '₹300 / ₹1k / ₹1.5k',
    desc: 'Asks before placing almost every basket',
  },
  {
    key: 'everyday',
    name: 'Everyday',
    Icon: Zap,
    tagline: '₹800 / ₹2k / ₹3k',
    desc: 'Balanced for daily essentials',
  },
  {
    key: 'family',
    name: 'Family',
    Icon: Users,
    tagline: '₹1.5k / ₹4k / ₹5k',
    desc: 'Higher headroom for weekly bulk shops',
  },
];

export const RulesCard: React.FC<RulesCardProps> = ({
  rules,
  currentCartTotalPaise = 0,
  onSelectPreset,
  activePresetKey = 'careful',
  onApplyRemedy,
}) => {
  const { authFetch } = useAuth();
  const autoApprovePaise = rules.autoApproveUpToPaise || 30000;
  const perOrderCapPaise = rules.perOrderCapPaise || rules.maxOrderAmountPaise || 100000;
  const dailyCapPaise = rules.dailyCapPaise || rules.dailyBudgetPaise || 150000;

  const percentUsed = Math.min(100, Math.round((currentCartTotalPaise / autoApprovePaise) * 100));

  const [showPlayground, setShowPlayground] = useState(false);
  const [simAmountRupees, setSimAmountRupees] = useState<number>(500);
  const [simResult, setSimResult] = useState<PolicyEvaluation | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isApplyingPreset, setIsApplyingPreset] = useState<string | null>(null);

  const runSimulation = React.useCallback(
    async (rupees: number) => {
      setIsSimulating(true);
      try {
        const res = await authFetch(`${API_BASE}/policy/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amountPaise: Math.round(rupees * 100) }),
        });
        if (res.ok) {
          const body = await res.json();
          setSimResult(body.data);
        }
      } catch {
        const amountPaise = rupees * 100;
        let outcome: PolicyEvaluation['outcome'] = 'ALLOW';
        let reasonCode = 'WITHIN_LIMIT';
        let explanation = `₹${rupees.toFixed(2)} is within your auto-approve limit.`;

        if (amountPaise > rules.dailyBudgetPaise) {
          outcome = 'DENY';
          reasonCode = 'DAILY_BUDGET_EXCEEDED';
          explanation = `Exceeds daily limit of ${formatRupeesFromPaise(rules.dailyBudgetPaise, 2)}`;
        } else if (amountPaise > (rules.perOrderCapPaise || 100000)) {
          outcome = 'DENY';
          reasonCode = 'ABOVE_ORDER_CAP';
          explanation = `Exceeds per-order limit of ${formatRupeesFromPaise(rules.perOrderCapPaise || 100000, 2)}`;
        } else if (amountPaise > rules.maxOrderAmountPaise) {
          outcome = 'NEEDS_APPROVAL';
          reasonCode = 'THRESHOLD_EXCEEDED';
          explanation = `Exceeds auto-approve limit of ${formatRupeesFromPaise(rules.maxOrderAmountPaise, 2)}`;
        }

        setSimResult({
          outcome,
          reasonCode,
          explanation,
          dailyBudgetPaise: rules.dailyBudgetPaise,
          todaySpentPaise: 0,
          cartTotalPaise: amountPaise,
          maxOrderAmountPaise: rules.maxOrderAmountPaise,
          requiresApproval: outcome === 'NEEDS_APPROVAL',
        });
      } finally {
        setIsSimulating(false);
      }
    },
    [authFetch, rules.dailyBudgetPaise, rules.perOrderCapPaise, rules.maxOrderAmountPaise]
  );

  useEffect(() => {
    if (showPlayground) {
      runSimulation(simAmountRupees);
    }
  }, [showPlayground, simAmountRupees, runSimulation]);

  const handlePresetClick = async (key: string) => {
    if (!onSelectPreset || isApplyingPreset) return;
    setIsApplyingPreset(key);
    try {
      await onSelectPreset(key);
    } finally {
      setIsApplyingPreset(null);
    }
  };

  return (
    <div className="w-full rounded-[--r-lg] border border-[--line] bg-[--surface] p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-[--line] gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center">
            <Shield className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[--ink]">Spending limits</h3>
            <p className="text-xs text-[--mut]">Active controls for AI orders</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowPlayground(!showPlayground)}
          className={`min-h-[36px] px-3 rounded-[--r-sm] text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer ${
            showPlayground
              ? 'bg-[--brand] text-[--on-brand] border-[--brand]'
              : 'border-[--line] bg-[--bg] text-[--ink] hover:border-[--mut]'
          }`}
        >
          <Play className="w-3 h-3" />
          {showPlayground ? 'Hide test' : 'Test limit'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {PRESET_OPTIONS.map((p) => {
          const isActive =
            activePresetKey === p.key || (p.key === 'family' && activePresetKey === 'family_week');
          const isPending = isApplyingPreset === p.key;
          const Icon = p.Icon;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => handlePresetClick(p.key)}
              disabled={isPending}
              className={`p-3 rounded-[--r-md] border text-left transition-colors cursor-pointer ${
                isActive
                  ? 'border-[--brand] bg-[--brand-soft]'
                  : 'border-[--line] bg-[--bg] hover:border-[--mut]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5 font-semibold text-xs text-[--ink]">
                  <Icon className="w-3.5 h-3.5 text-[--brand]" />
                  <span>{p.name}</span>
                </div>
                {isActive && <span className="w-2 h-2 rounded-full bg-[--brand]" />}
              </div>
              <div className="text-xs font-semibold text-[--brand] tabular-nums">{p.tagline}</div>
              <div className="text-xs text-[--mut] line-clamp-1 mt-0.5">{p.desc}</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 tabular-nums">
        <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg]">
          <span className="text-xs text-[--mut]">Auto-approve</span>
          <div className="text-base font-bold text-[--ink] mt-0.5">
            {formatRupeesFromPaise(autoApprovePaise, 2)}
          </div>
          <p className="text-xs text-[--mut] mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-[--brand] shrink-0" /> Under this limit
          </p>
        </div>

        <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg]">
          <span className="text-xs text-[--mut]">Per-order max</span>
          <div className="text-base font-bold text-[--ink] mt-0.5">
            {formatRupeesFromPaise(perOrderCapPaise, 2)}
          </div>
          <p className="text-xs text-[--mut] mt-1 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 text-[--warn] shrink-0" /> Single order cap
          </p>
        </div>

        <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg]">
          <span className="text-xs text-[--mut]">Daily limit</span>
          <div className="text-base font-bold text-[--ink] mt-0.5">
            {formatRupeesFromPaise(dailyCapPaise, 2)}
          </div>
          <p className="text-xs text-[--mut] mt-1 flex items-center gap-1">
            <Shield className="w-3 h-3 text-[--brand] shrink-0" /> 24-hour cap
          </p>
        </div>
      </div>

      <div className="p-3 rounded-[--r-md] border border-[--line] bg-[--bg] tabular-nums">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="text-[--mut] font-medium flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5" /> Auto-approve usage
          </span>
          <span className="font-semibold text-[--ink]">
            {formatRupeesFromPaise(currentCartTotalPaise, 2)} /{' '}
            {formatRupeesFromPaise(autoApprovePaise, 2)} ({percentUsed}%)
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-[--line] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              percentUsed > 100
                ? 'bg-[--danger]'
                : percentUsed > 80
                  ? 'bg-[--warn]'
                  : 'bg-[--brand]'
            }`}
            style={{ width: `${Math.min(100, percentUsed)}%` }}
          />
        </div>
      </div>

      {showPlayground && (
        <div className="p-3.5 rounded-[--r-md] border border-[--line] bg-[--bg] space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[--ink]">Check order amount</span>
            <span className="text-[--mut]">{isSimulating ? 'Checking...' : 'Simulator'}</span>
          </div>

          <div className="space-y-1 tabular-nums">
            <div className="flex justify-between text-xs">
              <span className="text-[--mut]">₹100</span>
              <span className="font-bold text-[--ink] text-sm">₹{simAmountRupees.toFixed(0)}</span>
              <span className="text-[--mut]">₹4,000</span>
            </div>
            <input
              type="range"
              min={100}
              max={4000}
              step={50}
              value={simAmountRupees}
              onChange={(e) => setSimAmountRupees(Number(e.target.value))}
              className="w-full h-1.5 bg-[--line] rounded-lg cursor-pointer accent-[--brand]"
            />
          </div>

          {simResult && (
            <div className="p-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[--ink]">
                  {simResult.outcome === 'ALLOW'
                    ? 'Auto-approved'
                    : simResult.outcome === 'NEEDS_APPROVAL'
                      ? 'Asks confirmation'
                      : 'Blocked'}
                </span>
              </div>
              <p className="text-[--ink-2]">{simResult.explanation}</p>

              {simResult.outcome === 'DENY' && onApplyRemedy && (
                <Button
                  size="sm"
                  onClick={() =>
                    onApplyRemedy(
                      'RAISE_CAP',
                      Math.max(simAmountRupees * 100, rules.maxOrderAmountPaise + 20000)
                    )
                  }
                >
                  Raise cap to ₹{simAmountRupees.toFixed(0)}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
