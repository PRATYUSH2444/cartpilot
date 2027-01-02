import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Shield,
  Key,
  MapPin,
  FileText,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Mail,
  Phone,
  Calendar,
  Bell,
  Lock,
  Camera,
  Globe,
  Check,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ACTIVE_LANGUAGES, SupportedLanguageCode } from '@cartpilot/shared/languages';
import { UserProfile, UserGender, INotificationPreferences } from '../../types';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { AvatarModal } from './AvatarModal';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { SmartCartCircularLoader } from '../loading';
import { formatShopperPhone, getShopperDisplayName } from '../../utils/shopperDisplay';
import { toFriendlyError } from '../../utils/friendlyError';

const safeErrorMessage = (data: any, fallback: string): string => toFriendlyError(data, fallback);

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string | null;
  onOpenAddresses?: () => void;
  onOpenOrders?: () => void;
  onOpenRules?: () => void;
  onLogout?: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  token,
  onOpenAddresses,
  onOpenOrders,
  onOpenRules,
  onLogout,
}) => {
  useScrollLock(isOpen, { onEscape: onClose });
  const {
    authFetch,
    setUserProfile,
    token: contextToken,
    user,
    sendEmailVerification,
    verifyEmail,
  } = useAuth();
  const { t } = useTranslation(['common']);
  const { language, setLanguage, isSaving: isSavingLanguage } = useLanguage();
  const activeToken = token || contextToken;
  const [activeTab, setActiveTab] = useState<'PROFILE' | 'SECURITY' | 'PREFERENCES'>('PROFILE');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Profile Form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState<UserGender>('PREFER_NOT_TO_SAY');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [dietaryPrefs, setDietaryPrefs] = useState<string[]>([]);
  const [avoidInput, setAvoidInput] = useState('');
  const [notifications, setNotifications] = useState<INotificationPreferences>({
    email: true,
    sms: true,
    push: true,
    inApp: true,
  });

  // Phone OTP Verification state
  const [isPhoneVerified, setIsPhoneVerified] = useState<boolean>(false);
  const [showOtpInput, setShowOtpInput] = useState<boolean>(false);
  const [otpCode, setOtpCode] = useState<string>('');
  const [isSendingOtp, setIsSendingOtp] = useState<boolean>(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState<boolean>(false);
  const [otpNotice, setOtpNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [simulatedCode, setSimulatedCode] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState<number>(0);

  // Email OTP Verification state
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(false);
  const [showEmailOtpInput, setShowEmailOtpInput] = useState<boolean>(false);
  const [emailOtpCode, setEmailOtpCode] = useState<string>('');
  const [isSendingEmailOtp, setIsSendingEmailOtp] = useState<boolean>(false);
  const [isVerifyingEmailOtp, setIsVerifyingEmailOtp] = useState<boolean>(false);
  const [emailOtpNotice, setEmailOtpNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [simulatedEmailCode, setSimulatedEmailCode] = useState<string | null>(null);
  const [emailResendCooldown, setEmailResendCooldown] = useState<number>(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (emailResendCooldown <= 0) return;
    const timer = setInterval(() => {
      setEmailResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [emailResendCooldown]);

  // Password Change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Avatar Modal state
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);

  const handleSaveAvatarFromModal = async (newAvatarUrl: string): Promise<boolean> => {
    try {
      if (setUserProfile) {
        (setUserProfile as any)({
          ...(profile || {}),
          avatarUrl: newAvatarUrl,
        });
      }

      const res = await authFetch(`${API_BASE}/users/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarUrl: newAvatarUrl }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setProfile((prev) => (prev ? { ...prev, avatarUrl: newAvatarUrl } : null));
        if (setUserProfile && data.data) {
          (setUserProfile as any)({
            ...(profile || {}),
            ...data.data,
            avatarUrl: data.data.avatarUrl || newAvatarUrl,
          });
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (!isOpen || !activeToken) return;

    const fetchProfile = async () => {
      setIsLoading(true);
      setStatusMessage(null);
      try {
        const res = await authFetch(`${API_BASE}/users/profile`);
        const data = await res.json();
        if (res.ok && data.success) {
          const u: UserProfile = data.data;
          setProfile(u);
          setName(getShopperDisplayName(u.name) || '');
          const loadedEmail = u.displayEmail || u.email || '';
          setEmail(loadedEmail);
          setIsEmailVerified(Boolean(u.isEmailVerified && loadedEmail.trim()));
          setShowEmailOtpInput(false);
          setEmailOtpCode('');
          setEmailOtpNotice(null);
          setSimulatedEmailCode(null);
          setPhone(u.phone || '');
          setIsPhoneVerified(Boolean(u.isPhoneVerified && u.phone));
          setGender(u.gender || 'PREFER_NOT_TO_SAY');
          setDateOfBirth(u.dateOfBirth ? u.dateOfBirth.split('T')[0] : '');
          setDietaryPrefs(u.dietaryPreferences || []);
          if (u.notificationPreferences) {
            setNotifications(u.notificationPreferences);
          }
        } else {
          if (res.status !== 401 || activeToken) {
            setStatusMessage({
              type: 'error',
              text: toFriendlyError(data, "Couldn't load your profile right now."),
            });
          }
        }
      } catch {
        setStatusMessage({
          type: 'error',
          text: "Couldn't connect right now. Please try again.",
        });
      } finally {
        setIsLoading(false);
      }
    };

    fetchProfile();
  }, [isOpen, activeToken]);

  const handleSendOtp = async () => {
    const rawPhone = phone.trim();
    if (!rawPhone) {
      setOtpNotice({ type: 'error', text: 'Please enter a valid mobile number first.' });
      return;
    }
    const cleanPhone = rawPhone.replace(/[\s\-()]/g, '');
    if (cleanPhone.length < 10) {
      setOtpNotice({ type: 'error', text: 'Please enter a valid 10-digit mobile number.' });
      return;
    }

    setIsSendingOtp(true);
    setOtpNotice(null);
    try {
      const res = await authFetch(`${API_BASE}/auth/phone/send-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ phone: cleanPhone, purpose: 'PHONE_VERIFY' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setShowOtpInput(true);
        setResendCooldown(data.data?.cooldownSeconds || 30);
        const simCode = data.data?.simulatedCode;
        if (simCode) {
          setSimulatedCode(simCode);
          setOtpCode(simCode);
          setOtpNotice({
            type: 'success',
            text: `Verification code sent! (Sandbox code: ${simCode})`,
          });
        } else {
          setSimulatedCode(null);
          setOtpNotice({
            type: 'success',
            text: data.data?.message || 'Verification code sent to your mobile number via SMS.',
          });
        }
      } else {
        const errMsg = safeErrorMessage(
          data,
          'Failed to send verification code. Please try again.'
        );
        setOtpNotice({ type: 'error', text: errMsg });
      }
    } catch {
      setOtpNotice({
        type: 'error',
        text: "Couldn't connect right now. Please check your internet and try again.",
      });
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    const rawCode = otpCode.trim();
    if (!/^\d{6}$/.test(rawCode)) {
      setOtpNotice({ type: 'error', text: 'Please enter the 6-digit verification code.' });
      return;
    }
    const cleanPhone = phone.trim().replace(/[\s\-()]/g, '');
    setIsVerifyingOtp(true);
    setOtpNotice(null);
    try {
      const res = await authFetch(`${API_BASE}/auth/phone/verify-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          phone: cleanPhone,
          code: rawCode,
          purpose: 'PHONE_VERIFY',
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsPhoneVerified(true);
        setShowOtpInput(false);
        setOtpCode('');
        setSimulatedCode(null);
        setOtpNotice({ type: 'success', text: 'Phone number verified successfully!' });
        if (setUserProfile) {
          (setUserProfile as any)({
            ...(profile || user || {}),
            phone: cleanPhone,
            isPhoneVerified: true,
            hasPhone: true,
          });
        }
        setProfile((prev) =>
          prev ? { ...prev, phone: cleanPhone, isPhoneVerified: true, hasPhone: true } : null
        );
      } else {
        const errMsg = safeErrorMessage(
          data,
          'Invalid or expired OTP code. Please check and try again.'
        );
        setOtpNotice({ type: 'error', text: errMsg });
      }
    } catch {
      setOtpNotice({
        type: 'error',
        text: "Couldn't connect right now. Please check your internet and try again.",
      });
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleSendEmailVerification = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEmailOtpNotice({ type: 'error', text: 'Please enter a valid email address first.' });
      return;
    }

    setIsSendingEmailOtp(true);
    setEmailOtpNotice(null);
    try {
      // Save email on profile first if edited / not yet linked on server
      if (cleanEmail !== (profile?.email || '').toLowerCase()) {
        const saveRes = await authFetch(`${API_BASE}/users/profile`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail }),
        });
        const saveData = await saveRes.json();
        if (!saveRes.ok || !saveData.success) {
          setEmailOtpNotice({
            type: 'error',
            text: safeErrorMessage(saveData, 'Could not link email to your profile.'),
          });
          setIsSendingEmailOtp(false);
          return;
        }
        const savedProfile = saveData.data;
        setProfile(savedProfile);
        setIsEmailVerified(false);
        if (setUserProfile) {
          (setUserProfile as any)({
            ...(user || {}),
            ...savedProfile,
            email: cleanEmail,
            displayEmail: cleanEmail,
            hasRealEmail: true,
            isEmailVerified: false,
          });
        }
      }

      const result = await sendEmailVerification();
      if (result.success) {
        setShowEmailOtpInput(true);
        setEmailResendCooldown(30);
        if (result.simulatedCode) {
          setSimulatedEmailCode(result.simulatedCode);
          setEmailOtpCode(result.simulatedCode);
          setEmailOtpNotice({
            type: 'success',
            text: `Verification code sent! (Sandbox code: ${result.simulatedCode})`,
          });
        } else {
          setSimulatedEmailCode(null);
          setEmailOtpNotice({
            type: 'success',
            text: result.message || `Verification code sent to ${cleanEmail}`,
          });
        }
      } else {
        setEmailOtpNotice({
          type: 'error',
          text: result.error || 'Failed to send verification code.',
        });
      }
    } catch {
      setEmailOtpNotice({
        type: 'error',
        text: 'Network error sending verification code. Please check your connection.',
      });
    } finally {
      setIsSendingEmailOtp(false);
    }
  };

  const handleVerifyEmailCode = async () => {
    const rawCode = emailOtpCode.trim();
    if (!/^\d{6}$/.test(rawCode)) {
      setEmailOtpNotice({ type: 'error', text: 'Please enter the 6-digit verification code.' });
      return;
    }

    setIsVerifyingEmailOtp(true);
    setEmailOtpNotice(null);
    try {
      const result = await verifyEmail(rawCode);
      if (result.success) {
        setIsEmailVerified(true);
        setShowEmailOtpInput(false);
        setEmailOtpCode('');
        setSimulatedEmailCode(null);
        setEmailOtpNotice({ type: 'success', text: 'Email address verified successfully!' });
        setProfile((prev) =>
          prev ? { ...prev, email: email.trim().toLowerCase(), isEmailVerified: true } : null
        );
      } else {
        setEmailOtpNotice({
          type: 'error',
          text: result.error || 'Invalid or expired verification code.',
        });
      }
    } catch {
      setEmailOtpNotice({
        type: 'error',
        text: 'Network error verifying email. Please try again.',
      });
    } finally {
      setIsVerifyingEmailOtp(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();

    setIsSaving(true);
    setStatusMessage(null);

    try {
      const payload: Record<string, any> = {
        ...(name.trim() ? { name: name.trim() } : {}),
        phone: phone.trim(),
        gender,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
        dietaryPreferences: dietaryPrefs,
        notificationPreferences: notifications,
      };

      if (
        email.trim() &&
        (!profile?.email || email.trim().toLowerCase() !== profile.email.toLowerCase())
      ) {
        payload.email = email.trim().toLowerCase();
      }

      const res = await authFetch(`${API_BASE}/users/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        const updated = data.data;
        setProfile(updated);
        const cleanUpdatedEmail = updated.displayEmail || updated.email || '';
        setEmail(cleanUpdatedEmail);
        setIsEmailVerified(Boolean(updated.isEmailVerified && cleanUpdatedEmail.trim()));
        if (setUserProfile) {
          (setUserProfile as any)({
            ...(profile || {}),
            ...updated,
            email: cleanUpdatedEmail,
            displayEmail: cleanUpdatedEmail,
            hasRealEmail: Boolean(cleanUpdatedEmail.trim()),
            hasPhone: Boolean(updated.phone && updated.phone.trim()),
          });
        }
        setStatusMessage({ type: 'success', text: 'Profile updated successfully!' });
      } else {
        setStatusMessage({
          type: 'error',
          text: toFriendlyError(data, "Couldn't update your profile right now."),
        });
      }
    } catch {
      setStatusMessage({ type: 'error', text: "Couldn't connect right now. Please try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();

    if (newPassword.length < 8) {
      setStatusMessage({ type: 'error', text: 'New password must be at least 8 characters long' });
      return;
    }

    if (newPassword !== confirmPassword) {
      setStatusMessage({ type: 'error', text: 'New passwords do not match' });
      return;
    }

    setIsChangingPassword(true);
    setStatusMessage(null);

    try {
      const res = await authFetch(`${API_BASE}/users/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setStatusMessage({
          type: 'success',
          text: 'Password changed successfully! You may need to sign in again on other devices.',
        });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setStatusMessage({
          type: 'error',
          text: toFriendlyError(data, "Couldn't update your password right now."),
        });
      }
    } catch {
      setStatusMessage({ type: 'error', text: "Couldn't connect right now. Please try again." });
    } finally {
      setIsChangingPassword(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="bg-white dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col text-stone-900 dark:text-zinc-100 animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--line)] bg-[var(--surface-2)]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center font-bold text-sm">
                {(getShopperDisplayName(profile?.name) || 'U')[0].toUpperCase()}
              </div>
              <div>
                <h2 id="profile-modal-title" className="text-sm font-bold text-[var(--ink)]">
                  {getShopperDisplayName(profile?.name) ||
                    formatShopperPhone(profile?.phone) ||
                    'Edit Profile'}
                </h2>
                <p className="text-xs text-[var(--mut)]">
                  {profile?.displayEmail || formatShopperPhone(profile?.phone) || 'Your profile'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Tab Navigation */}
          <div className="flex border-b border-stone-200 dark:border-zinc-800 px-6 bg-stone-50/40 dark:bg-zinc-900/40 gap-6">
            <button
              type="button"
              onClick={() => {
                setActiveTab('PROFILE');
                setStatusMessage(null);
              }}
              className={`py-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
                activeTab === 'PROFILE'
                  ? 'border-[var(--primary)] text-[var(--primary-text)]'
                  : 'border-transparent text-[var(--mut)] hover:text-[var(--ink)]'
              }`}
            >
              Personal Details
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('PREFERENCES');
                setStatusMessage(null);
              }}
              className={`py-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
                activeTab === 'PREFERENCES'
                  ? 'border-[var(--primary)] text-[var(--primary-text)]'
                  : 'border-transparent text-[var(--mut)] hover:text-[var(--ink)]'
              }`}
            >
              Preferences &amp; Alerts
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('SECURITY');
                setStatusMessage(null);
              }}
              className={`py-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
                activeTab === 'SECURITY'
                  ? 'border-[var(--primary)] text-[var(--primary-text)]'
                  : 'border-transparent text-[var(--mut)] hover:text-[var(--ink)]'
              }`}
            >
              Security & Login
            </button>
          </div>

          {/* Modal Content */}
          <div className="p-6 overflow-y-auto flex-1 space-y-6">
            {statusMessage && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  statusMessage.type === 'success'
                    ? 'bg-[var(--success-soft)] border-[var(--success)]/30 text-[var(--success)]'
                    : 'bg-[var(--error-soft)] border-[var(--error)]/30 text-[var(--error)]'
                }`}
              >
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{statusMessage.text}</span>
              </div>
            )}

            {isLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-400 dark:text-zinc-400">
                <SmartCartCircularLoader size="md" label="Loading profile data..." />
              </div>
            ) : activeTab === 'PROFILE' ? (
              <form onSubmit={handleSaveProfile} className="space-y-4">
                {/* Profile Avatar Card */}
                <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-stone-50 dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800">
                  <div className="relative w-14 h-14 rounded-full border-2 border-stone-200 dark:border-zinc-700 p-0.5 shrink-0 overflow-hidden">
                    {profile?.avatarUrl ? (
                      <img
                        src={profile.avatarUrl}
                        alt={name}
                        className="w-full h-full rounded-full object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : null}
                    {!profile?.avatarUrl && (
                      <div className="w-full h-full rounded-full bg-stone-900 dark:bg-zinc-800 text-white font-bold text-lg flex items-center justify-center">
                        {name ? name.charAt(0).toUpperCase() : 'P'}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-stone-900 dark:text-white">
                      Profile Photo
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                      Visible across your orders and account
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAvatarModalOpen(true)}
                      className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--primary-text)] hover:underline cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>{profile?.avatarUrl ? 'Change Photo' : 'Upload or Take Photo'}</span>
                    </button>
                  </div>
                </div>

                {/* Full Name */}
                <div>
                  <label className="block text-xs font-semibold text-stone-900 dark:text-white mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter your name"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl text-xs text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-hidden focus:border-[var(--primary)]"
                    />
                  </div>
                </div>

                {/* Email Address with Verification */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-stone-900 dark:text-white">
                      Email Address
                    </label>
                    {!email.trim() ? (
                      <span className="text-[10px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800 font-semibold">
                        Optional · For Order Invoices
                      </span>
                    ) : isEmailVerified ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--success)] bg-[var(--success-soft)] px-2 py-0.5 rounded-full border border-[var(--success)]/30">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                      </span>
                    ) : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? (
                      <button
                        type="button"
                        onClick={handleSendEmailVerification}
                        disabled={isSendingEmailOtp}
                        className="text-[11px] font-semibold text-[var(--info)] hover:underline flex items-center gap-1 disabled:opacity-50 cursor-pointer transition-colors"
                      >
                        {isSendingEmailOtp && <SmartCartCircularLoader size="sm" />}
                        Verify Email
                      </button>
                    ) : (
                      <span className="text-[10px] text-stone-400 dark:text-zinc-500 font-medium">
                        Unverified
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEmail(val);
                        if (val.trim().toLowerCase() !== (profile?.email || '').toLowerCase()) {
                          setIsEmailVerified(false);
                        } else {
                          setIsEmailVerified(Boolean(profile?.isEmailVerified && val.trim()));
                        }
                      }}
                      placeholder="Enter your email (e.g. name@example.com)"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl text-xs text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-hidden focus:border-[var(--primary)]"
                    />
                  </div>
                  {!profile?.email?.trim() && !emailOtpNotice && !showEmailOtpInput && (
                    <p className="mt-1.5 text-[11px] text-stone-500 dark:text-zinc-400">
                      Add and verify your email if you would like tax invoices and receipts sent to
                      your inbox.
                    </p>
                  )}

                  {emailOtpNotice && !showEmailOtpInput && (
                    <div
                      className={`mt-2 p-2.5 rounded-xl text-xs flex items-center gap-2 ${
                        emailOtpNotice.type === 'success'
                          ? 'bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/30'
                          : 'bg-[var(--error-soft)] text-[var(--error)] border border-[var(--error)]/30'
                      }`}
                    >
                      {emailOtpNotice.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--success)]" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 text-[var(--error)]" />
                      )}
                      <span className="flex-1 font-medium">{emailOtpNotice.text}</span>
                    </div>
                  )}

                  {showEmailOtpInput && (
                    <div className="mt-2.5 p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--info)]/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-semibold text-stone-900 dark:text-white flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[var(--info)]" />
                          Verify Email Address
                        </div>
                        {emailResendCooldown > 0 ? (
                          <span className="text-[10px] text-stone-400 dark:text-zinc-500 tabular-nums">
                            Resend in {emailResendCooldown}s
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={handleSendEmailVerification}
                            disabled={isSendingEmailOtp}
                            className="text-[11px] font-semibold text-[var(--info)] hover:underline disabled:opacity-50 cursor-pointer"
                          >
                            Resend Code
                          </button>
                        )}
                      </div>

                      <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                        Enter the 6-digit verification code sent to{' '}
                        <strong className="text-stone-800 dark:text-zinc-200">{email}</strong>:
                      </p>

                      {simulatedEmailCode && (
                        <div className="flex items-center justify-between p-2 rounded-lg bg-[var(--info-soft)] border border-[var(--info)]/30 text-xs">
                          <span className="text-[var(--ink)] font-medium">
                            Sandbox Code:{' '}
                            <strong className="tracking-wider font-bold tabular-nums">
                              {simulatedEmailCode}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => setEmailOtpCode(simulatedEmailCode)}
                            className="text-[10px] font-bold text-[var(--info)] bg-[var(--surface)] px-2 py-0.5 rounded cursor-pointer border border-[var(--line)]"
                          >
                            Auto-fill
                          </button>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={emailOtpCode}
                          onChange={(e) =>
                            setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="••••••"
                          className="w-36 px-3 py-2 text-center tracking-[0.25em] tabular-nums text-base font-bold bg-white dark:bg-zinc-950 border border-stone-300 dark:border-zinc-700 rounded-lg text-stone-900 dark:text-white focus:outline-hidden focus:border-[var(--primary)] focus:ring-1 focus:ring-[var(--primary)]"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyEmailCode}
                          disabled={isVerifyingEmailOtp || emailOtpCode.trim().length !== 6}
                          className="px-4 py-2 rounded-[var(--r-control)] bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--on-primary)] text-xs font-bold disabled:opacity-50 transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          {isVerifyingEmailOtp && (
                            <SmartCartCircularLoader size="sm" tone="onYellow" />
                          )}
                          Confirm & Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowEmailOtpInput(false);
                            setEmailOtpNotice(null);
                          }}
                          className="text-xs text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white px-2 py-1.5 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      {emailOtpNotice && (
                        <div
                          className={`text-[11px] p-2 rounded-lg flex items-center gap-1.5 ${
                            emailOtpNotice.type === 'success'
                              ? 'bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/30'
                              : 'bg-[var(--error-soft)] text-[var(--error)] border border-[var(--error)]/30'
                          }`}
                        >
                          {emailOtpNotice.type === 'success' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--success)]" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[var(--error)]" />
                          )}
                          <span>{emailOtpNotice.text}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Phone with Verification */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-stone-900 dark:text-white">
                      Phone Number
                    </label>
                    {isPhoneVerified ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--success)] bg-[var(--success-soft)] px-2 py-0.5 rounded-full border border-[var(--success)]/30">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                      </span>
                    ) : phone.trim().replace(/\D/g, '').length >= 10 ? (
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        disabled={isSendingOtp}
                        className="text-[11px] font-semibold text-[var(--info)] hover:underline flex items-center gap-1 disabled:opacity-50 cursor-pointer transition-colors"
                      >
                        {isSendingOtp && <SmartCartCircularLoader size="sm" />}
                        Verify via OTP
                      </button>
                    ) : (
                      <span className="text-[10px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800 font-semibold">
                        + Add 10-digit Phone
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPhone(val);
                        if (val.trim() !== (profile?.phone || '').trim()) {
                          setIsPhoneVerified(false);
                        }
                      }}
                      placeholder="+91 98765 43210"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl text-xs text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-hidden focus:border-[var(--primary)]"
                    />
                  </div>

                  {/* Inline Notice when OTP box is closed */}
                  {otpNotice && !showOtpInput && (
                    <div
                      className={`mt-2 p-2.5 rounded-xl text-xs flex items-center gap-2 ${
                        otpNotice.type === 'success'
                          ? 'bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/30'
                          : 'bg-[var(--error-soft)] text-[var(--error)] border border-[var(--error)]/30'
                      }`}
                    >
                      {otpNotice.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--success)]" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 text-[var(--error)]" />
                      )}
                      <span className="flex-1 font-medium">{otpNotice.text}</span>
                    </div>
                  )}

                  {/* OTP Verification Interactive Panel */}
                  {showOtpInput && (
                    <div className="mt-2.5 p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--info)]/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-semibold text-stone-900 dark:text-white flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[var(--info)]" />
                          Verify Mobile Number
                        </div>
                        {resendCooldown > 0 ? (
                          <span className="text-[10px] text-stone-400 dark:text-zinc-500 tabular-nums">
                            Resend in {resendCooldown}s
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={handleSendOtp}
                            disabled={isSendingOtp}
                            className="text-[11px] font-semibold text-[var(--info)] hover:underline disabled:opacity-50 cursor-pointer"
                          >
                            Resend OTP
                          </button>
                        )}
                      </div>

                      <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                        Enter the 6-digit verification code sent to{' '}
                        <strong className="text-stone-800 dark:text-zinc-200">{phone}</strong>:
                      </p>

                      {simulatedCode && (
                        <div className="flex items-center justify-between p-2 rounded-lg bg-[var(--info-soft)] border border-[var(--info)]/30 text-xs">
                          <span className="text-[var(--ink)] font-medium">
                            Sandbox Dev Code:{' '}
                            <strong className="tracking-wider font-bold tabular-nums">
                              {simulatedCode}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => setOtpCode(simulatedCode)}
                            className="text-[10px] font-bold text-[var(--info)] bg-[var(--surface)] px-2 py-0.5 rounded cursor-pointer border border-[var(--line)]"
                          >
                            Auto-fill
                          </button>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          value={otpCode}
                          onChange={(e) =>
                            setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="••••••"
                          className="w-36 px-3 py-2 text-center tracking-[0.25em] tabular-nums text-base font-bold bg-white dark:bg-zinc-950 border border-stone-300 dark:border-zinc-700 rounded-lg text-stone-900 dark:text-white focus:outline-hidden focus:border-[var(--primary)] focus:ring-1 focus:ring-[var(--primary)]"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyOtp}
                          disabled={isVerifyingOtp || otpCode.trim().length !== 6}
                          className="px-4 py-2 rounded-[var(--r-control)] bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--on-primary)] text-xs font-bold disabled:opacity-50 transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          {isVerifyingOtp && <SmartCartCircularLoader size="sm" tone="onYellow" />}
                          Confirm & Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowOtpInput(false);
                            setOtpNotice(null);
                          }}
                          className="text-xs text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white px-2 py-1.5 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      {otpNotice && (
                        <div
                          className={`text-[11px] p-2 rounded-lg flex items-center gap-1.5 ${
                            otpNotice.type === 'success'
                              ? 'bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/30'
                              : 'bg-[var(--error-soft)] text-[var(--error)] border border-[var(--error)]/30'
                          }`}
                        >
                          {otpNotice.type === 'success' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--success)]" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[var(--error)]" />
                          )}
                          <span>{otpNotice.text}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Gender and Date of Birth */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-900 dark:text-white mb-1">
                      Gender
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as UserGender)}
                      className="w-full px-3 py-2 bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl text-xs text-stone-900 dark:text-white focus:outline-hidden focus:border-[var(--primary)]"
                    >
                      <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                      <option value="FEMALE">Female</option>
                      <option value="MALE">Male</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-900 dark:text-white mb-1">
                      Date of Birth
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute left-3 top-2.5" />
                      <input
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl text-xs text-stone-900 dark:text-white focus:outline-hidden focus:border-[var(--primary)]"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-stone-200 dark:border-zinc-800 flex justify-end">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-5 py-2.5 rounded-[var(--r-control)] text-xs font-bold bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--on-primary)] transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {isSaving ? <SmartCartCircularLoader size="sm" tone="onYellow" /> : null}
                    Save Personal Details
                  </button>
                </div>
              </form>
            ) : activeTab === 'PREFERENCES' ? (
              <form onSubmit={handleSaveProfile} className="space-y-6">
                {/* Ingredients to Avoid / Allergies */}
                <div>
                  <label className="block text-xs font-semibold text-stone-900 dark:text-white mb-1">
                    Ingredients to Avoid / Allergies
                  </label>
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400 mb-3">
                    Optional free-text exclusions (e.g. mushroom, peanut, onion). You can also say
                    &quot;without onion&quot; directly in any chat request.
                  </p>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={avoidInput}
                      onChange={(e) => setAvoidInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const val = avoidInput.trim().toLowerCase();
                          if (val && !dietaryPrefs.includes(val)) {
                            setDietaryPrefs((prev) => [...prev, val]);
                          }
                          setAvoidInput('');
                        }
                      }}
                      placeholder="Add ingredient or allergen (e.g. peanut, mushroom)"
                      className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-[var(--primary)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = avoidInput.trim().toLowerCase();
                        if (val && !dietaryPrefs.includes(val)) {
                          setDietaryPrefs((prev) => [...prev, val]);
                        }
                        setAvoidInput('');
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>

                  {dietaryPrefs.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {dietaryPrefs.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-stone-100 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-stone-800 dark:text-zinc-200"
                        >
                          <span>{tag.toLowerCase().replace(/_/g, ' ')}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setDietaryPrefs((prev) => prev.filter((item) => item !== tag))
                            }
                            aria-label={`Remove ${tag}`}
                            className="text-stone-400 hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Interface Language */}
                <div className="pt-4 border-t border-stone-200 dark:border-zinc-800 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[var(--info)]" />
                    <h4 className="text-xs font-semibold text-stone-900 dark:text-white">
                      {t('common:language.label')}
                    </h4>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                    {t('common:language.changeAnytimeHint')}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {ACTIVE_LANGUAGES.map((lang) => {
                      const active = lang.code === language;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          disabled={isSavingLanguage}
                          data-testid={`profile-lang-${lang.code}`}
                          onClick={() =>
                            void setLanguage(lang.code as SupportedLanguageCode, { persist: true })
                          }
                          className={`px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-stone-900 dark:text-white'
                              : 'border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-900 text-stone-700 dark:text-zinc-300 hover:border-stone-300 dark:hover:border-zinc-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{lang.nativeName}</div>
                            <div className="text-[11px] text-stone-500 dark:text-zinc-400 truncate">
                              {lang.englishName}
                            </div>
                          </div>
                          {active && <Check className="w-3.5 h-3.5 text-[var(--ink)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Notification Preferences */}
                <div className="pt-4 border-t border-stone-200 dark:border-zinc-800 space-y-3">
                  <div className="flex items-center gap-2 mb-2">
                    <Bell className="w-4 h-4 text-[var(--info)]" />
                    <h4 className="text-xs font-semibold text-stone-900 dark:text-white">
                      Order & Assistant Notifications
                    </h4>
                  </div>

                  <label className="flex items-center justify-between p-2.5 rounded-xl border border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-900/60 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-stone-900 dark:text-white">
                        Email Notifications
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                        Order invoices, dispatch updates & policy audit reports
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={notifications.email}
                      onChange={(e) =>
                        setNotifications({ ...notifications, email: e.target.checked })
                      }
                      className="w-4 h-4 accent-[var(--primary)] rounded"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl border border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-900/60 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-stone-900 dark:text-white">
                        SMS Alerts
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                        Express delivery dispatch and driver arrival OTPs
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={notifications.sms}
                      onChange={(e) =>
                        setNotifications({ ...notifications, sms: e.target.checked })
                      }
                      className="w-4 h-4 accent-[var(--primary)] rounded"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl border border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-900/60 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-stone-900 dark:text-white">
                        Push Notifications
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                        Autonomous assistant approval requests and cart alerts
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={notifications.push}
                      onChange={(e) =>
                        setNotifications({ ...notifications, push: e.target.checked })
                      }
                      className="w-4 h-4 accent-[var(--primary)] rounded"
                    />
                  </label>
                </div>

                <div className="pt-3 border-t border-stone-200 dark:border-zinc-800 flex justify-end">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-5 py-2.5 rounded-[var(--r-control)] text-xs font-bold bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--on-primary)] transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {isSaving ? <SmartCartCircularLoader size="sm" tone="onYellow" /> : null}
                    Save Preferences
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <Lock className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <span>
                    Changing your password increments your account security version and safely
                    revokes all existing refresh tokens across other browsers.
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-900 dark:text-white mb-1">
                    Current Password
                  </label>
                  <div className="relative">
                    <Key className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current account password"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl text-xs text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-hidden focus:border-[var(--primary)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-900 dark:text-white mb-1">
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl text-xs text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-hidden focus:border-[var(--primary)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-900 dark:text-white mb-1">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-type new password"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl text-xs text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-hidden focus:border-[var(--primary)]"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-stone-200 dark:border-zinc-800 flex justify-end">
                  <button
                    type="submit"
                    disabled={isChangingPassword}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition-all flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isChangingPassword ? (
                      <SmartCartCircularLoader size="sm" tone="onDark" />
                    ) : null}
                    Change Password & Revoke Old Sessions
                  </button>
                </div>
              </form>
            )}

            {/* Quick Account Navigation Links */}
            <div className="pt-4 mt-6 border-t border-stone-200 dark:border-zinc-800">
              <h4 className="text-[11px] font-bold text-stone-400 dark:text-zinc-500 uppercase tracking-wider mb-2">
                Account Shortcuts
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {onOpenAddresses && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAddresses();
                    }}
                    className="p-2.5 rounded-xl border border-stone-200 dark:border-zinc-800 hover:border-[var(--info)]/50 hover:bg-[var(--info-soft)]/50 text-left flex items-center gap-2 text-xs text-stone-800 dark:text-zinc-200 transition-colors cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-[var(--info)]" />
                    <span>Addresses</span>
                  </button>
                )}
                {onOpenOrders && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOrders();
                    }}
                    className="p-2.5 rounded-xl border border-stone-200 dark:border-zinc-800 hover:border-[var(--info)]/50 hover:bg-[var(--info-soft)]/50 text-left flex items-center gap-2 text-xs text-stone-800 dark:text-zinc-200 transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[var(--info)]" />
                    <span>Past Orders</span>
                  </button>
                )}
                {onOpenRules && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenRules();
                    }}
                    className="p-2.5 rounded-xl border border-stone-200 dark:border-zinc-800 hover:border-[var(--info)]/50 hover:bg-[var(--info-soft)]/50 text-left flex items-center gap-2 text-xs text-stone-800 dark:text-zinc-200 transition-colors cursor-pointer"
                  >
                    <Shield className="w-4 h-4 text-[var(--info)]" />
                    <span>Rules</span>
                  </button>
                )}
              </div>

              {onLogout && (
                <div className="mt-4 pt-3 border-t border-stone-200/60 dark:border-zinc-800/60 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                    className="text-xs text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out of SMARTCART
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* ── Avatar Modal ── */}
      <AvatarModal
        isOpen={isAvatarModalOpen}
        onClose={() => setIsAvatarModalOpen(false)}
        currentAvatarUrl={profile?.avatarUrl || ''}
        userName={name || 'Shopper'}
        userInitial={name ? name.charAt(0).toUpperCase() : 'P'}
        onSaveAvatar={handleSaveAvatarFromModal}
      />
    </ModalPortal>
  );
};
