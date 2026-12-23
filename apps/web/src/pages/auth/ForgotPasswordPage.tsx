import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Mail, ArrowLeft, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { API_BASE } from '../../config/api';
import { Button } from '../../components/ui';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devResetLink, setDevResetLink] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`${API_BASE}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error?.message || 'Failed to send reset link.');
      }

      setIsSubmitted(true);
      if (data.data?.devResetLink) {
        setDevResetLink(data.data.devResetLink);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center items-center px-4 py-8 bg-[--bg] text-[--ink]">
      <div className="w-full max-w-md bg-[--surface] border border-[--line] rounded-[--r-xl] shadow-[--shadow-lg] p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center mb-3">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="font-bold text-2xl text-[--ink]">Reset password</h1>
          <p className="text-xs text-[--mut] mt-1">
            Enter your account email to receive password reset instructions
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {isSubmitted ? (
          <div className="text-center py-4 space-y-4">
            <div className="w-12 h-12 rounded-full bg-[--brand-soft] text-[--brand] mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-[--ink] mb-1">Reset link sent</h3>
              <p className="text-xs text-[--mut]">
                If an account exists for <strong className="text-[--ink]">{email}</strong>, a
                password reset link has been sent.
              </p>
            </div>

            {devResetLink && import.meta.env.DEV && (
              <div className="mt-4 p-3 rounded-[--r-md] bg-amber-500/10 border border-amber-500/30 text-[--warn] text-left text-xs space-y-1">
                <span className="font-semibold block">Dev Reset Link:</span>
                <Link
                  to={devResetLink}
                  className="text-xs text-[--brand] underline break-all block"
                >
                  {window.location.origin + devResetLink}
                </Link>
              </div>
            )}

            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs text-[--brand] font-semibold hover:underline min-h-[40px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to sign in</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[--mut] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  required
                  disabled={isLoading}
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-[--r-sm] border border-[--line] bg-[--bg] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                />
              </div>
            </div>

            <Button type="submit" fullWidth disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending...</span>
                </>
              ) : (
                <span>Send reset link</span>
              )}
            </Button>

            <div className="text-center pt-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs text-[--mut] hover:text-[--ink] font-semibold min-h-[40px]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to sign in</span>
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
