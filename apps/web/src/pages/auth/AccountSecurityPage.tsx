import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Smartphone,
  Laptop,
  Globe,
  Trash2,
  LogOut,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE, getRoleHomePath } from '../../config/api';
import { Button } from '../../components/ui';

interface SessionItem {
  id: string;
  deviceInfo: string;
  ipAddress: string;
  lastUsedAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export const AccountSecurityPage: React.FC = () => {
  const { user, token, logoutAll, authFetch } = useAuth();
  const navigate = useNavigate();

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);

  const fetchSessions = useCallback(async () => {
    if (!token) return;
    setIsLoadingSessions(true);
    setSessionError(null);
    try {
      const res = await authFetch(`${API_BASE}/auth/sessions`);
      const data = await res.json();
      if (res.ok && data.success) {
        setSessions(data.data);
      } else {
        setSessionError(data.error?.message || 'Failed to load active sessions');
      }
    } catch {
      setSessionError('Network error loading sessions');
    } finally {
      setIsLoadingSessions(false);
    }
  }, [authFetch, token]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const handleRevokeSession = async (sessionId: string) => {
    if (!token) return;
    try {
      const res = await authFetch(`${API_BASE}/auth/sessions/${sessionId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      }
    } catch {
      // Ignore
    }
  };

  const handleSignOutEverywhere = async () => {
    const role = user?.role;
    await logoutAll();
    navigate(
      role === 'OMS_OPERATOR' ? '/oms/login' : role === 'ADMIN' ? '/admin/login' : '/login',
      { replace: true }
    );
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);

    if (newPassword.length < 8) {
      setPasswordStatus({
        type: 'error',
        message: 'New password must be at least 8 characters long.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: 'error', message: 'New passwords do not match.' });
      return;
    }

    setIsSubmittingPassword(true);
    try {
      const endpoint = user?.mustChangePassword
        ? `${API_BASE}/auth/force-change-password`
        : `${API_BASE}/auth/change-password`;

      const body = user?.mustChangePassword ? { newPassword } : { currentPassword, newPassword };

      const res = await authFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setPasswordStatus({
          type: 'success',
          message: 'Password updated. Other sessions have been signed out.',
        });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        fetchSessions();
      } else {
        setPasswordStatus({
          type: 'error',
          message: data.error?.message || 'Failed to update password.',
        });
      }
    } catch {
      setPasswordStatus({
        type: 'error',
        message: 'Network error updating password.',
      });
    } finally {
      setIsSubmittingPassword(false);
    }
  };

  const workspaceRoute = getRoleHomePath(user?.role);

  return (
    <div className="min-h-dvh bg-[--bg] text-[--ink] p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between pb-4 border-b border-[--line]">
          <Link
            to={workspaceRoute}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[--mut] hover:text-[--ink] transition-colors min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to workspace</span>
          </Link>
          <span className="text-xs font-medium text-[--mut]">{user?.email || user?.phone}</span>
        </div>

        {user?.mustChangePassword && (
          <div className="p-4 rounded-[--r-lg] bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-[--warn] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <span className="font-bold text-[--ink] block text-sm">
                Action required: change your temporary password
              </span>
              <p className="text-[--mut]">
                This account was created with a temporary password. Choose a permanent password to
                continue.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Active Sessions */}
          <div className="bg-[--surface] border border-[--line] rounded-[--r-lg] p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] flex items-center justify-center text-[--brand]">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[--ink]">Active sessions</h3>
                  <p className="text-xs text-[--mut]">Signed-in devices</p>
                </div>
              </div>
              {confirmLogoutAll ? (
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="danger" onClick={() => void handleSignOutEverywhere()}>
                    Confirm
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setConfirmLogoutAll(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-[--danger]"
                  onClick={() => setConfirmLogoutAll(true)}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out all</span>
                </Button>
              )}
            </div>

            {sessionError && (
              <div className="p-3 rounded-[--r-sm] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{sessionError}</span>
              </div>
            )}

            {isLoadingSessions ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[--mut]">
                <Loader2 className="w-4 h-4 animate-spin text-[--brand]" />
                <span>Loading sessions...</span>
              </div>
            ) : sessions.length === 0 ? (
              <p className="text-xs text-[--mut] py-4 text-center">No active sessions found.</p>
            ) : (
              <div className="space-y-2.5">
                {sessions.map((s) => {
                  const isMobile =
                    s.deviceInfo.toLowerCase().includes('ios') ||
                    s.deviceInfo.toLowerCase().includes('android');
                  return (
                    <div
                      key={s.id}
                      className={`p-3 rounded-[--r-md] border flex items-center justify-between text-xs ${
                        s.isCurrent
                          ? 'bg-[--brand-soft] border-[--brand]/40'
                          : 'bg-[--bg] border-[--line]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-[--r-sm] flex items-center justify-center shrink-0 ${
                            s.isCurrent
                              ? 'bg-[--surface] text-[--brand]'
                              : 'bg-[--surface] text-[--mut]'
                          }`}
                        >
                          {isMobile ? (
                            <Smartphone className="w-4 h-4" />
                          ) : (
                            <Laptop className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[--ink] truncate">
                              {s.deviceInfo}
                            </span>
                            {s.isCurrent && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[--surface] text-[--brand] shrink-0">
                                Current
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-[--mut] block tabular-nums">
                            IP: {s.ipAddress}
                          </span>
                        </div>
                      </div>

                      {!s.isCurrent && (
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(s.id)}
                          aria-label="Revoke session"
                          className="min-w-[36px] min-h-[36px] rounded-full text-[--mut] hover:text-[--danger] hover:bg-[--surface] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Change Password */}
          <div className="bg-[--surface] border border-[--line] rounded-[--r-lg] p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] flex items-center justify-center text-[--brand]">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[--ink]">Change password</h3>
                <p className="text-xs text-[--mut]">Signs out other devices automatically</p>
              </div>
            </div>

            {passwordStatus && (
              <div
                className={`p-3 rounded-[--r-sm] text-xs flex items-center gap-2 ${
                  passwordStatus.type === 'success'
                    ? 'bg-[--brand-soft] text-[--brand]'
                    : 'bg-rose-500/10 border border-rose-500/30 text-[--danger]'
                }`}
              >
                {passwordStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{passwordStatus.message}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-3.5">
              {!user?.mustChangePassword && (
                <div>
                  <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                    Current password
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPassword ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] text-sm px-3.5 pr-11 rounded-[--r-sm] border border-[--line] bg-[--bg] text-[--ink] focus:outline-none focus:border-[--brand]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                      aria-label={showCurrentPassword ? 'Hide password' : 'Show password'}
                    >
                      {showCurrentPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                  New password (min 8 chars)
                </label>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] text-sm px-3.5 pr-11 rounded-[--r-sm] border border-[--line] bg-[--bg] text-[--ink] focus:outline-none focus:border-[--brand]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                  Confirm new password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] text-sm px-3.5 rounded-[--r-sm] border border-[--line] bg-[--bg] text-[--ink] focus:outline-none focus:border-[--brand]"
                />
              </div>

              <Button type="submit" fullWidth disabled={isSubmittingPassword}>
                {isSubmittingPassword ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Updating...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Save new password</span>
                  </>
                )}
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
