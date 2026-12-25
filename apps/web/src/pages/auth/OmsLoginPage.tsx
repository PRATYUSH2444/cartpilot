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
import { Button } from '../../components/ui';
import { toFriendlyError } from '../../utils/friendlyError';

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
      const saved = localStorage.getItem('cartpilot_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return true;
    } catch {
      return true;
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
      setErrorMessage(toFriendlyError(result.error, "That email or password didn't match."));
    }
  };

  return (
    <div className="min-h-dvh w-full flex flex-col lg:flex-row bg-[--bg] text-[--ink]">
      <aside className="hidden lg:flex lg:w-[46%] xl:w-[44%] flex-col justify-between p-10 xl:p-12 border-r border-[--line] bg-[--surface]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[--r-md] bg-[--brand] text-[--on-brand] flex items-center justify-center">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-lg text-[--ink] block leading-none">
                CartPilot Order Hub
              </span>
              <span className="text-xs text-[--mut] mt-1 block">
                Store Dispatch &amp; Fulfilment
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsDark((p) => !p)}
            className="min-w-[44px] min-h-[44px] rounded-[--r-md] border border-[--line] hover:bg-[--surface-2] flex items-center justify-center cursor-pointer"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="my-auto space-y-6 py-8">
          <h1 className="text-3xl xl:text-4xl font-bold tracking-tight leading-tight text-[--ink]">
            Receive, pack &amp; dispatch orders clearly.
          </h1>
          <p className="text-sm text-[--mut] max-w-md leading-relaxed">
            Operations console for order coordinators with token queues, shelf picking, and live
            inventory sync.
          </p>

          <div className="grid grid-cols-2 gap-3 max-w-lg pt-2">
            <div className="p-4 rounded-[--r-lg] border border-[--line] bg-[--bg] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                <Clock className="w-4 h-4 text-[--brand]" />
                <span>Token queue</span>
              </div>
              <p className="text-xs text-[--mut]">Daily order tokens synced across portals.</p>
            </div>
            <div className="p-4 rounded-[--r-lg] border border-[--line] bg-[--bg] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                <Layers className="w-4 h-4 text-[--brand]" />
                <span>Bin picking</span>
              </div>
              <p className="text-xs text-[--mut]">Shelf routing and item substitutions.</p>
            </div>
            <div className="p-4 rounded-[--r-lg] border border-[--line] bg-[--bg] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                <Truck className="w-4 h-4 text-[--brand]" />
                <span>Dispatch staging</span>
              </div>
              <p className="text-xs text-[--mut]">Packing crates and runner manifests.</p>
            </div>
            <div className="p-4 rounded-[--r-lg] border border-[--line] bg-[--bg] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                <KeyRound className="w-4 h-4 text-[--brand]" />
                <span>Role access</span>
              </div>
              <p className="text-xs text-[--mut]">Dedicated access for warehouse operators.</p>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[--line] flex items-center justify-between text-xs text-[--mut]">
          <span>CartPilot Operations</span>
          <span>Live sync</span>
        </div>
      </aside>

      <main className="flex-1 flex flex-col justify-between items-center p-6 sm:p-10">
        <div className="w-full flex lg:hidden items-center justify-between pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[--r-md] bg-[--brand] text-[--on-brand] flex items-center justify-center">
              <PackageCheck className="w-4 h-4" />
            </div>
            <span className="font-bold text-base">Order Hub</span>
          </div>
          <button
            type="button"
            onClick={() => setIsDark((p) => !p)}
            className="min-w-[44px] min-h-[44px] rounded-[--r-md] border border-[--line] flex items-center justify-center cursor-pointer"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="w-full max-w-md my-auto space-y-6">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[--brand]">Operator login</span>
            <h2 className="text-2xl font-bold tracking-tight text-[--ink]">Sign in to Order Hub</h2>
            <p className="text-xs text-[--mut]">
              Enter your operator credentials to manage orders and dispatches.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">
                Operator email
              </label>
              <div className="flex items-center rounded-[--r-sm] bg-[--surface] border border-[--line] px-3.5 min-h-[44px] focus-within:border-[--brand]">
                <Mail className="w-4 h-4 text-[--mut] mr-2.5 shrink-0" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="oms@cartpilot.com"
                  className="w-full bg-transparent text-sm text-[--ink] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">Password</label>
              <div className="flex items-center rounded-[--r-sm] bg-[--surface] border border-[--line] px-3.5 min-h-[44px] focus-within:border-[--brand]">
                <Lock className="w-4 h-4 text-[--mut] mr-2.5 shrink-0" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-transparent text-sm text-[--ink] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" fullWidth disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Open Order Hub</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>

            {import.meta.env.DEV && (
              <Button
                type="button"
                variant="secondary"
                fullWidth
                size="sm"
                onClick={() => {
                  setEmail(DEMO_CREDENTIALS.OMS_OPERATOR.email);
                  setPassword(DEMO_CREDENTIALS.OMS_OPERATOR.password);
                  setErrorMessage(null);
                }}
              >
                <KeyRound className="w-3.5 h-3.5 text-[--brand]" />
                <span>Fill demo operator ({DEMO_CREDENTIALS.OMS_OPERATOR.email})</span>
              </Button>
            )}
          </form>
        </div>

        <div className="w-full pt-4 border-t border-[--line] flex items-center justify-between text-xs text-[--mut]">
          <Link
            to="/login"
            className="hover:text-[--ink] font-medium min-h-[36px] flex items-center"
          >
            ← Back to sign in
          </Link>
          <Link
            to="/admin/login"
            className="hover:text-[--ink] font-medium min-h-[36px] flex items-center"
          >
            Admin login →
          </Link>
        </div>
      </main>
    </div>
  );
};
