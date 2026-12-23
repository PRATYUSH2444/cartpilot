import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock, ArrowLeft, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { API_BASE } from '../../config/api';
import { Button } from '../../components/ui';

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`${API_BASE}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error?.message || 'Failed to reset password.');
      }

      setIsSuccess(true);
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
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="font-bold text-2xl text-[--ink]">Create new password</h1>
          <p className="text-xs text-[--mut] mt-1">
            Use at least 8 characters with an uppercase letter and a number
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!token && (
          <div className="mb-4 p-3 rounded-[--r-md] bg-amber-500/10 border border-amber-500/30 text-[--warn] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Reset token missing from URL. Please request a new reset link.</span>
          </div>
        )}

        {isSuccess ? (
          <div className="text-center py-4 space-y-4">
            <div className="w-12 h-12 rounded-full bg-[--brand-soft] text-[--brand] mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-[--ink] mb-1">Password updated</h3>
              <p className="text-xs text-[--mut]">
                Your password has been updated and other active sessions signed out.
              </p>
            </div>
            <Link
              to="/login"
              className="inline-flex items-center justify-center w-full min-h-[44px] px-4 rounded-[--r-md] bg-[--brand] text-[--on-brand] font-semibold text-sm gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Go to sign in</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">
                New password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[--mut] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  disabled={isLoading || !token}
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-[--r-sm] border border-[--line] bg-[--bg] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">
                Confirm password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[--mut] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  disabled={isLoading || !token}
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-[--r-sm] border border-[--line] bg-[--bg] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                />
              </div>
            </div>

            <Button type="submit" fullWidth disabled={isLoading || !token}>
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Updating...</span>
                </>
              ) : (
                <span>Update password</span>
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
