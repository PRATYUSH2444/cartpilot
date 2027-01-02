import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ShoppingBag,
  MapPin,
  Heart,
  Bell,
  Wallet,
  Shield,
  Sun,
  Moon,
  HelpCircle,
  LogOut,
  Camera,
  Edit2,
  Copy,
  Check,
  Send,
  Globe,
} from 'lucide-react';
import {
  ACTIVE_LANGUAGES,
  SupportedLanguageCode,
  getLanguageConfig,
} from '@cartpilot/shared/languages';
import { OrderData, UserAddress } from '../../types';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { AvatarModal } from './AvatarModal';
import { BottomSheet, Button, Card, ListRow } from '../ui';
import {
  formatRupeesFromPaise,
  formatShopperPhone,
  getShopperDisplayName,
} from '../../utils/shopperDisplay';
import { toFriendlyError } from '../../utils/friendlyError';

interface AccountScreenProps {
  user: {
    id?: string;
    name?: string;
    email?: string;
    phone?: string;
    role?: string;
    avatarUrl?: string;
    isEmailVerified?: boolean;
    isPhoneVerified?: boolean;
    hasRealEmail?: boolean;
    displayEmail?: string;
    hasPhone?: boolean;
    experienceRating?: number;
  } | null;
  orders: OrderData[];
  selectedAddress?: UserAddress | null;
  walletBalance?: number;
  favoritesCount?: number;
  onOpenOrders: () => void;
  onOpenAddresses: () => void;
  onOpenRules: () => void;
  onOpenProfileModal: () => void;
  onOpenWishlist?: () => void;
  onOpenWallet?: () => void;
  onOpenNotifications?: () => void;
  unreadNotificationsCount?: number;
  onOpenCoupons?: () => void;
  onOpenLogin?: () => void;
  onLogout: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onReplayTour?: () => void;
}

export const AccountScreen: React.FC<AccountScreenProps> = ({
  user,
  orders,
  walletBalance = 0,
  favoritesCount = 0,
  onOpenOrders,
  onOpenAddresses,
  onOpenRules,
  onOpenProfileModal,
  onOpenWishlist,
  onOpenWallet,
  onOpenNotifications,
  unreadNotificationsCount = 0,
  onOpenLogin,
  onLogout,
  isDark,
  onToggleTheme,
}) => {
  const { authFetch, setUserProfile } = useAuth();
  const { t } = useTranslation(['common']);
  const { language, setLanguage, isSaving: isSavingLanguage } = useLanguage();
  const currentLanguageMeta = getLanguageConfig(language);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [isLanguageSheetOpen, setIsLanguageSheetOpen] = useState(false);
  const [langError, setLangError] = useState<string | null>(null);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [supportCategory, setSupportCategory] = useState('Order & Delivery');
  const [supportMessage, setSupportMessage] = useState('');
  const [isSubmittingSupport, setIsSubmittingSupport] = useState(false);
  const [supportTicketId, setSupportTicketId] = useState<string | null>(null);
  const [supportError, setSupportError] = useState<string | null>(null);
  const [emailCopied, setEmailCopied] = useState(false);

  const supportEmail = (() => {
    const raw = (import.meta.env.VITE_PUBLIC_SUPPORT_EMAIL as string | undefined)?.trim();
    if (
      !raw ||
      raw.includes('@gmail.') ||
      raw.includes('@yahoo.') ||
      raw.includes('@outlook.') ||
      raw.includes('@hotmail.') ||
      raw.includes('@icloud.') ||
      raw.includes('.local')
    ) {
      return 'support@smartcart.in';
    }
    return raw;
  })();

  const realName = getShopperDisplayName(user?.name);
  const formattedPhone = formatShopperPhone(user?.phone);
  const primaryIdentity = realName || formattedPhone || 'Shopper account';
  const avatarInitial = realName ? realName.charAt(0).toUpperCase() : 'U';
  const hasRealEmail = Boolean(user?.email && !user.email.endsWith('.local'));
  const formattedWallet = formatRupeesFromPaise(Math.round(walletBalance * 100));

  const handleSaveAvatar = async (newAvatarUrl: string): Promise<boolean> => {
    try {
      const res = await authFetch(`${API_BASE}/users/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarUrl: newAvatarUrl }),
      });
      const data = await res.json();
      if (res.ok && data.success && user && setUserProfile) {
        setUserProfile({
          id: user.id || 'usr_current',
          email: user.email || '',
          name: user.name || '',
          role: 'CUSTOMER',
          ...user,
          ...(data.data || {}),
          avatarUrl: data.data?.avatarUrl || newAvatarUrl,
        });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportMessage.trim() || isSubmittingSupport) return;
    setIsSubmittingSupport(true);
    setSupportError(null);

    try {
      const res = await authFetch(`${API_BASE}/support`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: supportCategory,
          message: supportMessage.trim(),
          name: realName || formattedPhone || 'Shopper',
          email: hasRealEmail ? user?.email : undefined,
          phone: user?.phone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || data?.message || 'Unable to send message.');
      }
      setSupportTicketId(data?.data?.ticketId || 'Received');
      setSupportMessage('');
    } catch (err: unknown) {
      setSupportError(
        toFriendlyError(err, "Couldn't send your message right now. Please try again.")
      );
    } finally {
      setIsSubmittingSupport(false);
    }
  };

  const requireAuthAction = (authedAction?: () => void) => {
    if (!user && onOpenLogin) {
      onOpenLogin();
      return;
    }
    authedAction?.();
  };

  return (
    <div className="flex-1 w-full bg-[var(--bg)] text-[var(--ink)] pb-6">
      <div className="sticky top-0 md:static z-20 bg-[var(--surface)] border-b border-[var(--line)]">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between">
          <h1 className="text-lg font-bold tracking-tight">Account</h1>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        {/* Compact Profile Header */}
        <Card padding="md">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => requireAuthAction(() => setIsAvatarModalOpen(true))}
                aria-label={user ? 'Change profile photo' : 'Sign in to set photo'}
                className="relative w-14 h-14 rounded-full bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={primaryIdentity}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-lg font-semibold text-[var(--ink)]">{avatarInitial}</span>
                )}
                {user && (
                  <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center">
                    <Camera className="w-3 h-3 text-[var(--mut)]" />
                  </span>
                )}
              </button>

              <div className="min-w-0">
                <h2 className="text-base font-semibold leading-snug truncate">
                  {user ? primaryIdentity : 'Guest shopper'}
                </h2>
                {!user && onOpenLogin ? (
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="text-xs font-semibold text-[var(--brand)] hover:underline cursor-pointer mt-0.5 inline-block"
                  >
                    Sign in with +91 mobile &rarr;
                  </button>
                ) : realName ? (
                  formattedPhone && (
                    <p className="text-xs text-[var(--mut)] mt-0.5 tabular-nums">
                      {formattedPhone}
                    </p>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={onOpenProfileModal}
                    className="text-xs font-semibold text-[var(--brand)] hover:underline cursor-pointer mt-0.5 inline-block"
                  >
                    Add name
                  </button>
                )}
              </div>
            </div>

            {user && (
              <button
                type="button"
                onClick={onOpenProfileModal}
                aria-label="Edit profile"
                className="min-w-[44px] min-h-[44px] rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink)] flex items-center justify-center hover:bg-[var(--line)] cursor-pointer transition-colors shrink-0"
              >
                <Edit2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </Card>

        {/* Compact Wallet Summary Card */}
        <Card padding="md">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => requireAuthAction(onOpenWallet)}
              className="flex items-center gap-3 min-w-0 text-left cursor-pointer flex-1"
            >
              <span className="w-10 h-10 rounded-[var(--r-md)] bg-[var(--savings-soft)] text-[var(--savings)] flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-[var(--mut)]">
                  {user ? 'Wallet balance' : 'SMARTCART Wallet'}
                </p>
                <p className="text-lg font-bold tabular-nums leading-tight">
                  {user ? formattedWallet : 'Sign in to view'}
                </p>
              </div>
            </button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => requireAuthAction(onOpenWallet)}
              data-testid="account-add-money-btn"
            >
              {user ? 'Add money' : 'Sign in'}
            </Button>
          </div>
        </Card>

        {/* Primary Grouped Actions */}
        <Card padding="none" className="divide-y divide-[var(--line)] overflow-hidden">
          <ListRow
            title="Orders"
            value={user && orders.length > 0 ? String(orders.length) : undefined}
            leftIcon={<ShoppingBag className="w-4 h-4" />}
            onClick={() => requireAuthAction(onOpenOrders)}
            testId="account-row-orders"
          />
          <ListRow
            title="Addresses"
            leftIcon={<MapPin className="w-4 h-4" />}
            onClick={onOpenAddresses}
            testId="account-row-addresses"
          />
          {onOpenWishlist && (
            <ListRow
              title="Wishlist"
              value={favoritesCount > 0 ? String(favoritesCount) : undefined}
              leftIcon={<Heart className="w-4 h-4" />}
              onClick={() => requireAuthAction(onOpenWishlist)}
              testId="account-row-wishlist"
            />
          )}
          {onOpenWallet && (
            <ListRow
              title="Wallet"
              subtitle="Passbook & top-ups"
              leftIcon={<Wallet className="w-4 h-4" />}
              onClick={() => requireAuthAction(onOpenWallet)}
              testId="account-row-wallet"
            />
          )}
          <ListRow
            title="Spending limits"
            leftIcon={<Shield className="w-4 h-4" />}
            onClick={() => requireAuthAction(onOpenRules)}
            testId="account-row-limits"
          />
        </Card>

        {/* Preferences & Support */}
        <Card padding="none" className="divide-y divide-[var(--line)] overflow-hidden">
          {onOpenNotifications && (
            <ListRow
              title="Notifications"
              value={
                user && unreadNotificationsCount > 0 ? `${unreadNotificationsCount} new` : undefined
              }
              leftIcon={<Bell className="w-4 h-4" />}
              onClick={() => requireAuthAction(onOpenNotifications)}
              testId="account-row-notifications"
            />
          )}
          <ListRow
            title={t('common:language.label')}
            subtitle={currentLanguageMeta.nativeName}
            value={
              currentLanguageMeta.englishName !== currentLanguageMeta.nativeName
                ? currentLanguageMeta.englishName
                : undefined
            }
            leftIcon={<Globe className="w-4 h-4" />}
            onClick={() => {
              setLangError(null);
              setIsLanguageSheetOpen(true);
            }}
            testId="account-row-language"
          />
          <ListRow
            title={t('common:theme.appearance')}
            subtitle={isDark ? t('common:theme.dark') : t('common:theme.light')}
            leftIcon={isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            onClick={onToggleTheme}
            showChevron={false}
            testId="account-row-appearance"
            rightSlot={
              <span
                aria-hidden="true"
                className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                  isDark ? 'bg-[var(--brand-btn-bg)] justify-end' : 'bg-[var(--line)] justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
              </span>
            }
          />
          <ListRow
            title="Help"
            leftIcon={<HelpCircle className="w-4 h-4" />}
            onClick={() => {
              setSupportTicketId(null);
              setSupportError(null);
              setIsHelpOpen(true);
            }}
            testId="account-row-help"
          />
        </Card>

        {/* Sign in / Log out */}
        <Card padding="none" className="overflow-hidden">
          {!user && onOpenLogin ? (
            <ListRow
              title="Sign in with +91 mobile"
              leftIcon={<LogOut className="w-4 h-4" />}
              onClick={onOpenLogin}
              showChevron={false}
              testId="account-row-login"
            />
          ) : (
            <ListRow
              title="Log out"
              danger
              leftIcon={<LogOut className="w-4 h-4" />}
              onClick={onLogout}
              showChevron={false}
              testId="account-row-logout"
            />
          )}
        </Card>
      </div>

      {/* Help & Support Sheet */}
      <BottomSheet
        open={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
        title="Help & Support"
        subtitle="We respond as quickly as possible"
      >
        <div className="space-y-4">
          <div className="p-3 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-[var(--mut)]">Support email</p>
              <p className="text-sm font-medium truncate">{supportEmail}</p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                navigator.clipboard?.writeText(supportEmail);
                setEmailCopied(true);
                setTimeout(() => setEmailCopied(false), 2000);
              }}
              leftIcon={emailCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            >
              {emailCopied ? 'Copied' : 'Copy'}
            </Button>
          </div>

          {!user ? (
            <div className="p-4 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] space-y-3">
              <p className="text-xs text-[var(--mut)]">
                Sign in with your +91 mobile number to submit an in-app support ticket, or email us
                at {supportEmail}.
              </p>
              {onOpenLogin && (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  fullWidth
                  onClick={() => {
                    setIsHelpOpen(false);
                    onOpenLogin();
                  }}
                >
                  Sign in with +91 mobile
                </Button>
              )}
            </div>
          ) : supportTicketId ? (
            <div className="p-4 rounded-[var(--r-md)] bg-[var(--brand-soft)] text-[var(--brand)] space-y-2">
              <p className="text-sm font-semibold">Message received ({supportTicketId})</p>
              <p className="text-xs">Our team will get back to you shortly.</p>
              <Button variant="secondary" size="sm" onClick={() => setSupportTicketId(null)}>
                Send another message
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSupportSubmit} className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="support-topic" className="block text-sm font-medium">
                  Topic
                </label>
                <select
                  id="support-topic"
                  value={supportCategory}
                  onChange={(e) => setSupportCategory(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-[var(--r-md)] bg-[var(--surface)] border border-[var(--line)] text-sm text-[var(--ink)]"
                >
                  <option value="Order & Delivery">Order &amp; Delivery</option>
                  <option value="Payment & Wallet">Payment &amp; Wallet</option>
                  <option value="Item Quality">Item Quality</option>
                  <option value="General Question">General Question</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="support-msg" className="block text-sm font-medium">
                  Message
                </label>
                <textarea
                  id="support-msg"
                  rows={3}
                  value={supportMessage}
                  onChange={(e) => setSupportMessage(e.target.value)}
                  placeholder="Describe what you need help with..."
                  className="w-full p-3 rounded-[var(--r-md)] bg-[var(--surface)] border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--mut)]"
                />
              </div>

              {supportError && (
                <p role="alert" className="text-xs font-medium text-[var(--danger)]">
                  {supportError}
                </p>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={isSubmittingSupport}
                disabled={!supportMessage.trim()}
                leftIcon={<Send className="w-4 h-4" />}
              >
                Send message
              </Button>
            </form>
          )}
        </div>
      </BottomSheet>

      <BottomSheet
        open={isLanguageSheetOpen}
        onClose={() => setIsLanguageSheetOpen(false)}
        title={t('common:language.chooseTitle')}
        subtitle={t('common:language.chooseSubtitle')}
      >
        <div className="space-y-3">
          {langError && (
            <p role="alert" className="text-xs font-medium text-[var(--danger)]">
              {langError}
            </p>
          )}
          <div className="grid grid-cols-1 gap-2">
            {ACTIVE_LANGUAGES.map((lang) => {
              const selected = lang.code === language;
              return (
                <button
                  key={lang.code}
                  type="button"
                  disabled={isSavingLanguage}
                  data-testid={`account-lang-option-${lang.code}`}
                  onClick={async () => {
                    setLangError(null);
                    const ok = await setLanguage(lang.code as SupportedLanguageCode, {
                      persist: true,
                    });
                    if (!ok) {
                      setLangError(t('common:language.saveFailed'));
                      return;
                    }
                    setIsLanguageSheetOpen(false);
                  }}
                  className={`w-full text-left px-3.5 py-3 rounded-[var(--r-card)] border flex items-center justify-between gap-3 cursor-pointer transition-colors min-h-[52px] ${
                    selected
                      ? 'border-[var(--brand-btn-bg)] bg-[var(--brand-btn-bg)]/10'
                      : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--ink)]">{lang.nativeName}</div>
                    <div className="text-xs text-[var(--mut)]">{lang.englishName}</div>
                  </div>
                  {selected && (
                    <span className="w-6 h-6 rounded-full bg-[var(--brand-btn-bg)] text-[var(--on-primary)] flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--mut)]">{t('common:language.changeAnytimeHint')}</p>
        </div>
      </BottomSheet>

      <AvatarModal
        isOpen={isAvatarModalOpen}
        onClose={() => setIsAvatarModalOpen(false)}
        currentAvatarUrl={user?.avatarUrl}
        userName={primaryIdentity}
        userInitial={avatarInitial}
        onSaveAvatar={handleSaveAvatar}
      />
    </div>
  );
};
