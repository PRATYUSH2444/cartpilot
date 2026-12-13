import React, { useState, useEffect } from 'react';
import { Link, useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getRoleHomePath } from '../../config/api';
import { DEMO_CREDENTIALS } from '../../config/demo-credentials';
import {
  PackageCheck,
  Mail,
  Lock,
  ArrowRight,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Clock,
  Layers,
  Truck,
  KeyRound,
} from 'lucide-react';

export const OmsLoginPage: React.FC = () => {
  const { login, isAuthenticated, user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cartpilot_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      if (isDark) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('cartpilot_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('cartpilot_theme', 'light');
      }
    } catch {}
  }, [isDark]);

  if (!authLoading && isAuthenticated && user) {
    if (user.role === 'OMS_OPERATOR' || user.role === 'ADMIN') {
      return <Navigate to="/oms" replace />;
    }
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);
    const result = await login(email.trim(), password);
    setIsLoading(false);

    if (result.success) {
      if (result.role === 'OMS_OPERATOR' || result.role === 'ADMIN') {
        navigate('/oms', { replace: true });
      } else {
        navigate(getRoleHomePath(result.role), { replace: true });
      }
    } else {
      setErrorMessage(result.error || 'Invalid Dark Store Hub credentials');
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-950 dark:text-zinc-100 transition-colors">
      {/* Left Monochrome Architectural Showcase */}
      <aside className="hidden lg:flex lg:w-[46%] xl:w-[44%] flex-col justify-between p-10 xl:p-12 border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0C0C0E] relative overflow-hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center shadow-xs">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="font-heading font-black text-lg tracking-tight block leading-none">
                CartPilot Order Hub
              </span>
              <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 mt-1 block">
                Dark Store Dispatch &amp; Fulfilment
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsDark((p) => !p)}
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            title="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="my-auto space-y-6 py-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono font-bold uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Standalone Dark Store Station</span>
          </div>

          <h1 className="text-3xl xl:text-4xl font-heading font-black tracking-tight leading-[1.12]">
            Receive, Pick, Pack <br />
            &amp; Dispatch with Zero Clutter.
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md leading-relaxed">
            Dedicated operations console for Dark Store order coordinators. Token-queued workflows,
            step-by-step progression, FEFO bin picking, and live inventory sync.
          </p>

          <div className="grid grid-cols-2 gap-3 max-w-lg pt-2">
            <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Clock className="w-4 h-4 text-emerald-500" />
                <span>Token Queueing</span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Sequential daily TKN-# queue synced to Shopper &amp; Admin.
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Layers className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
                <span>FEFO Bin Picking</span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Direct shelf-bin routing, item edits &amp; substitution approvals.
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Truck className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
                <span>Fulfilment Staging</span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Unified runner crates, packing bins, and delivery manifests.
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold">
                <KeyRound className="w-4 h-4 text-amber-500" />
                <span>Scoped Access</span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Isolated from Admin GRC &amp; keys—operators see orders only.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs text-zinc-500">
          <span>Dark Store Operations Terminal</span>
          <span className="font-mono">v2.5 • Live Sync</span>
        </div>
      </aside>

      {/* Right Login Card */}
      <main className="flex-1 flex flex-col justify-between items-center p-6 sm:p-10">
        <div className="w-full flex lg:hidden items-center justify-between pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center">
              <PackageCheck className="w-4 h-4" />
            </div>
            <span className="font-heading font-black text-base">CartPilot Order Hub</span>
          </div>
          <button
            type="button"
            onClick={() => setIsDark((p) => !p)}
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="w-full max-w-md my-auto space-y-6">
          <div className="space-y-1.5">
            <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 font-bold">
              Dark Store Hub Access
            </span>
            <h2 className="text-2xl font-heading font-black tracking-tight">
              Sign In to Order Hub
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Enter your Dark Store Operator credentials to manage live orders, picking bins, and
              dispatches.
            </p>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold mb-1.5">Operator Email</label>
              <div className="flex items-center rounded-xl bg-white dark:bg-[#121216] border border-zinc-300 dark:border-zinc-800 px-3.5 py-2.5 focus-within:border-zinc-950 dark:focus-within:border-white transition-colors">
                <Mail className="w-4 h-4 text-zinc-400 mr-2.5 shrink-0" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="oms@cartpilot.com"
                  className="w-full bg-transparent text-xs font-medium focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5">Password</label>
              <div className="flex items-center rounded-xl bg-white dark:bg-[#121216] border border-zinc-300 dark:border-zinc-800 px-3.5 py-2.5 focus-within:border-zinc-950 dark:focus-within:border-white transition-colors">
                <Lock className="w-4 h-4 text-zinc-400 mr-2.5 shrink-0" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-transparent text-xs font-medium focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 font-heading font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Authenticating Hub Session...</span>
                </>
              ) : (
                <>
                  <span>Enter Dark Store Order Hub</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {import.meta.env.DEV && (
              <button
                type="button"
                onClick={() => {
                  setEmail(DEMO_CREDENTIALS.OMS_OPERATOR.email);
                  setPassword(DEMO_CREDENTIALS.OMS_OPERATOR.password);
                  setErrorMessage(null);
                }}
                className="w-full py-2 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 hover:bg-zinc-100 dark:bg-zinc-900/60 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
                <span>Fill Demo Operator ({DEMO_CREDENTIALS.OMS_OPERATOR.email})</span>
              </button>
            )}
          </form>
        </div>

        <div className="w-full pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-[11px] text-zinc-500">
          <Link to="/login" className="hover:text-zinc-900 dark:hover:text-white font-medium">
            ← Shopper &amp; Merchant Login
          </Link>
          <Link to="/admin/login" className="hover:text-zinc-900 dark:hover:text-white font-medium">
            Master Admin Gate →
          </Link>
        </div>
      </main>
    </div>
  );
};
