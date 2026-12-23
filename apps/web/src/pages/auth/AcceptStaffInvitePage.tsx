import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  Users,
  Lock,
  ArrowRight,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { Button } from '../../components/ui';

export const AcceptStaffInvitePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const { setSession } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!token) {
      setErrorMessage('Invitation token missing. Please open the full invitation link.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match');
      return;
    }

    if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      setErrorMessage(
        'Password must be at least 8 characters and include 1 uppercase letter and 1 number'
      );
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(`${API_BASE}/merchants/staff/accept-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ token, password }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to accept staff invitation.');
      }

      setSession(
        data.data.accessToken,
        {
          id: data.data.user.id || data.data.user.userId,
          email: data.data.user.email,
          name: data.data.user.name,
          role: data.data.user.role,
          merchantId: data.data.merchant._id || data.data.user.merchantId,
          isStaff: data.data.user.isStaff,
          staffPermissions: data.data.user.staffPermissions,
        },
        data.data.refreshToken
      );

      navigate('/merchant', { replace: true });
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Error accepting invitation.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center items-center px-4 py-8 bg-[--bg] text-[--ink]">
      <div className="w-full max-w-md bg-[--surface] border border-[--line] rounded-[--r-xl] shadow-[--shadow-lg] p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center mb-3">
            <Users className="w-6 h-6" />
          </div>
          <h1 className="font-bold text-2xl text-[--ink]">Accept staff invitation</h1>
          <p className="text-xs text-[--mut] mt-1">
            Set your password to join your store team on CartPilot
          </p>
        </div>

        {!token && (
          <div className="mb-4 p-3 rounded-[--r-md] bg-amber-500/10 border border-amber-500/30 text-[--warn] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Invitation token missing. Please open the full link sent by your manager.</span>
          </div>
        )}

        {errorMessage && (
          <div className="mb-4 p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">
              Create password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[--mut] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, 1 uppercase, 1 digit"
                required
                disabled={isLoading || !token}
                className="w-full min-h-[44px] pl-10 pr-11 rounded-[--r-sm] border border-[--line] bg-[--bg] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">
              Confirm password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[--mut] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                required
                disabled={isLoading || !token}
                className="w-full min-h-[44px] pl-10 pr-4 rounded-[--r-sm] border border-[--line] bg-[--bg] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
              />
            </div>
          </div>

          <div className="p-3 rounded-[--r-md] bg-[--brand-soft] text-[--brand] text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Single-use invitation valid for 7 days.</span>
          </div>

          <Button type="submit" fullWidth disabled={isLoading || !token}>
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Joining team...</span>
              </>
            ) : (
              <>
                <span>Accept &amp; join store</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </Button>
        </form>

        <div className="mt-5 pt-4 border-t border-[--line] text-center text-xs text-[--mut]">
          <span>Already have an account? </span>
          <Link to="/login" className="text-[--brand] font-semibold hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
};
