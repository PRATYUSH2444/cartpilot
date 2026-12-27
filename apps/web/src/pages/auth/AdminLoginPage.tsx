import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  ShieldAlert,
  ShieldCheck,
  Lock,
  Mail,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Copy,
  CheckCircle2,
  KeyRound,
} from 'lucide-react';
import { Button, OtpInput } from '../../components/ui';
import { toFriendlyError } from '../../utils/friendlyError';

const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

export const AdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, token, setSession } = useAuth() as any;

  const [step, setStep] = useState<'CREDENTIALS' | 'MFA'>('CREDENTIALS');
  const [email, setEmail] = useState(() => (import.meta.env.DEV ? 'admin@cartpilot.com' : ''));
  const [mfaSentToEmail, setMfaSentToEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [simulatedMfaCode, setSimulatedMfaCode] = useState<string | null>(null);
  const [copiedPill, setCopiedPill] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaCooldown, setMfaCooldown] = useState(300);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (token && user && user.role === 'ADMIN') {
      navigate('/admin', { replace: true });
    }
  }, [token, user, navigate]);

  useEffect(() => {
    if (step !== 'MFA' || mfaCooldown <= 0) return;
    const timer = setInterval(() => {
      setMfaCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, mfaCooldown]);

  useEffect(() => {
    if (step !== 'MFA' || resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, resendCooldown]);

  const requestAdminChallenge = async () => {
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const cleanEmail = email.trim();
      const res = await fetch(`${API_BASE}/auth/admin/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password: password.trim() }),
      });

      const data = await res.json();
      setIsLoading(false);

      if (!res.ok || !data.success) {
        setErrorMessage(toFriendlyError(data, "That email or password didn't match."));
        return;
      }

      if (data.data?.mfaRequired && data.data?.mfaToken) {
        setMfaToken(data.data.mfaToken);
        setMfaSentToEmail(data.data.user?.email || cleanEmail);
        if (data.data.simulatedMfaCode) {
          setSimulatedMfaCode(data.data.simulatedMfaCode);
        }
        setStep('MFA');
        setMfaCooldown(data.data.expiresInSeconds || 300);
        setResendCooldown(30);
        setMfaCode('');
      } else {
        setErrorMessage("Couldn't complete sign-in right now. Please try again.");
      }
    } catch {
      setIsLoading(false);
      setErrorMessage(toFriendlyError('Cannot reach backend server.'));
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestAdminChallenge();
  };

  const handleMfaSubmit = async (codeToVerify?: string) => {
    const code = codeToVerify || mfaCode;
    if (!mfaToken || code.length !== 6) {
      setErrorMessage('Enter the 6-digit verification code');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch(`${API_BASE}/auth/admin/mfa/verify`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mfaToken, code }),
      });

      const data = await res.json();
      setIsLoading(false);

      if (!res.ok || !data.success) {
        setErrorMessage(
          toFriendlyError(data, "That code didn't work or has expired. Please try again.")
        );
        setMfaCode('');
        return;
      }

      if (data.data?.accessToken && data.data?.user) {
        if (typeof setSession === 'function') {
          setSession(data.data.accessToken, data.data.user, data.data.refreshToken);
        } else {
          localStorage.setItem('cartpilot_token', data.data.accessToken);
          localStorage.setItem('cartpilot_user', JSON.stringify(data.data.user));
          window.location.href = '/admin';
          return;
        }
        navigate('/admin', { replace: true });
      }
    } catch {
      setIsLoading(false);
      setErrorMessage('Verification request failed. Please try again.');
    }
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-dvh w-full flex flex-col justify-center items-center px-4 py-8 bg-[--bg] text-[--ink]">
      <div className="w-full max-w-[440px] bg-[--surface] border border-[--line] rounded-[--r-xl] shadow-[--shadow-lg] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center mb-1">
            {step === 'CREDENTIALS' ? (
              <ShieldAlert className="w-6 h-6" />
            ) : (
              <KeyRound className="w-6 h-6" />
            )}
          </div>
          <span className="text-xs font-semibold text-[--brand]">Admin sign in</span>
          <h1 className="font-bold text-2xl tracking-tight text-[--ink]">CartPilot Admin</h1>
          <p className="text-xs text-[--mut] max-w-xs">
            {step === 'CREDENTIALS' ? (
              'Sign in with your administrator email and password'
            ) : (
              <>
                Enter the 6-digit verification code sent to{' '}
                <strong className="text-[--ink]">{mfaSentToEmail || email}</strong>
              </>
            )}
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

        {step === 'CREDENTIALS' ? (
          <form onSubmit={handleCredentialsSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">
                Admin email
              </label>
              <div className="flex items-center rounded-[--r-sm] bg-[--bg] border border-[--line] px-3.5 min-h-[44px] focus-within:border-[--brand]">
                <Mail className="w-4 h-4 text-[--mut] mr-2.5 shrink-0" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your-admin-email@gmail.com"
                  required
                  className="w-full bg-transparent text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">Password</label>
              <div className="flex items-center rounded-[--r-sm] bg-[--bg] border border-[--line] px-3.5 min-h-[44px] focus-within:border-[--brand]">
                <Lock className="w-4 h-4 text-[--mut] mr-2.5 shrink-0" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  className="w-full bg-transparent text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" fullWidth disabled={isLoading || !password}>
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending verification code...</span>
                </>
              ) : (
                <>
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setStep('CREDENTIALS');
                  setErrorMessage(null);
                  setMfaCode('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[--mut] hover:text-[--ink] cursor-pointer min-h-[36px]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <span className="text-xs font-semibold text-[--brand] tabular-nums">
                Expires in {formatTimer(mfaCooldown)}
              </span>
            </div>

            {simulatedMfaCode && (
              <button
                type="button"
                onClick={() => {
                  setMfaCode(simulatedMfaCode);
                  setCopiedPill(true);
                  setTimeout(() => setCopiedPill(false), 2000);
                  handleMfaSubmit(simulatedMfaCode);
                }}
                className="w-full p-2.5 px-3.5 rounded-[--r-md] bg-[--bg] border border-[--line] flex items-center justify-between cursor-pointer text-xs tabular-nums"
              >
                <span className="text-[--mut]">
                  Dev code: <strong className="text-[--brand]">{simulatedMfaCode}</strong>
                </span>
                <span className="flex items-center gap-1 font-semibold text-[--brand]">
                  {copiedPill ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Filled</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Auto-fill</span>
                    </>
                  )}
                </span>
              </button>
            )}

            <OtpInput
              length={6}
              value={mfaCode}
              onChange={setMfaCode}
              onComplete={handleMfaSubmit}
              disabled={isLoading}
            />

            <Button
              fullWidth
              onClick={() => handleMfaSubmit()}
              disabled={mfaCode.length < 6 || isLoading}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Verify &amp; open admin</span>
                </>
              )}
            </Button>

            <div className="flex items-center justify-center">
              <button
                type="button"
                disabled={resendCooldown > 0 || isLoading}
                onClick={() => void requestAdminChallenge()}
                className="text-xs font-semibold text-[--brand] hover:underline disabled:text-[--mut] disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
              >
                {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
              </button>
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-[--line] text-center text-xs text-[--mut]">
          Protected by two-factor verification
        </div>
      </div>
    </div>
  );
};
