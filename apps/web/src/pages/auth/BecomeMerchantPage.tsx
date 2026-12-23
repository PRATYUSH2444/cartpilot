import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  Store,
  User,
  Mail,
  Lock,
  Phone,
  MapPin,
  AlertCircle,
  Loader2,
  ArrowRight,
  Eye,
  EyeOff,
  Building,
  ShieldCheck,
  CheckCircle2,
  Leaf,
  Sun,
  Moon,
  TrendingUp,
  CreditCard,
  ArrowLeft,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { Button } from '../../components/ui';

export const BecomeMerchantPage: React.FC = () => {
  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('Patna');
  const [state, setState] = useState('Bihar');
  const [postalCode, setPostalCode] = useState('');
  const [pincodesInput, setPincodesInput] = useState('800001, 800013');
  const [vegetarianDeclaration, setVegetarianDeclaration] = useState(false);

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

  const toggleTheme = () => setIsDark((prev) => !prev);

  const { setSession } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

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

    if (!vegetarianDeclaration) {
      setErrorMessage('Please confirm the 100% vegetarian product declaration to continue.');
      return;
    }

    const pincodes = pincodesInput
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    if (pincodes.length === 0 || !pincodes.every((p) => /^[1-9][0-9]{5}$/.test(p))) {
      setErrorMessage('Please enter valid 6-digit PIN codes separated by commas.');
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(`${API_BASE}/merchants/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          storeName: storeName.trim(),
          ownerName: ownerName.trim(),
          email: email.trim(),
          password,
          phone: phone.trim(),
          street: street.trim(),
          city: city.trim(),
          state: state.trim(),
          postalCode: postalCode.trim(),
          serviceAreaPincodes: pincodes,
          vegetarianDeclaration: true,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to submit application.');
      }

      setSession(
        data.data.accessToken,
        {
          id: data.data.user.id || data.data.user.userId,
          email: data.data.user.email,
          name: data.data.user.name,
          role: data.data.user.role,
          merchantId: data.data.merchant._id || data.data.user.merchantId,
        },
        data.data.refreshToken
      );

      navigate('/merchant', { replace: true });
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Application submission failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full min-h-dvh flex flex-col lg:flex-row bg-[--bg] text-[--ink]">
      <aside className="hidden lg:flex lg:w-[40%] xl:w-[38%] shrink-0 flex-col justify-between p-8 xl:p-10 border-r border-[--line] bg-[--surface]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[--r-md] bg-[--brand] text-[--on-brand] flex items-center justify-center">
              <Leaf className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-xl text-[--ink]">CartPilot</span>
              <span className="block text-xs text-[--mut]">Merchant Network</span>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="min-w-[44px] min-h-[44px] rounded-[--r-md] bg-[--bg] border border-[--line] text-[--mut] hover:text-[--ink] flex items-center justify-center cursor-pointer"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="space-y-5 my-auto py-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[--brand-soft] text-[--brand] text-xs font-semibold">
            <Store className="w-3.5 h-3.5" />
            <span>Merchant Onboarding</span>
          </div>

          <h1 className="text-3xl xl:text-4xl font-bold tracking-tight leading-tight text-[--ink]">
            Grow your store with CartPilot.
          </h1>

          <p className="text-sm text-[--mut] leading-relaxed max-w-md">
            Supply local households through scheduled next-day morning and evening slots with
            automated order routing.
          </p>

          <div className="grid grid-cols-2 gap-3 max-w-lg">
            <div className="p-3.5 rounded-[--r-md] bg-[--bg] border border-[--line] space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                <CreditCard className="w-4 h-4 text-[--brand]" />
                <span>0% listing fee</span>
              </div>
              <p className="text-xs text-[--mut]">No onboarding fee to join.</p>
            </div>

            <div className="p-3.5 rounded-[--r-md] bg-[--bg] border border-[--line] space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                <TrendingUp className="w-4 h-4 text-[--brand]" />
                <span>Next-day payouts</span>
              </div>
              <p className="text-xs text-[--mut]">Transparent settlement ledger.</p>
            </div>

            <div className="p-3.5 rounded-[--r-md] bg-[--bg] border border-[--line] space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                <ShieldCheck className="w-4 h-4 text-[--brand]" />
                <span>100% pure veg</span>
              </div>
              <p className="text-xs text-[--mut]">Verified vegetarian marketplace.</p>
            </div>

            <div className="p-3.5 rounded-[--r-md] bg-[--bg] border border-[--line] space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[--ink]">
                <Store className="w-4 h-4 text-[--brand]" />
                <span>Live inventory</span>
              </div>
              <p className="text-xs text-[--mut]">Real-time stock and dispatch sync.</p>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[--line] flex items-center justify-between text-xs text-[--mut]">
          <div className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[--brand]" />
            <span>Fast review</span>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1 text-[--brand] hover:underline font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to sign in</span>
          </Link>
        </div>
      </aside>

      <main className="flex-1 flex flex-col justify-between items-center px-4 py-4 sm:px-8 sm:py-6">
        <div className="w-full flex lg:hidden items-center justify-between pb-3">
          <Link
            to="/login"
            className="flex items-center gap-2 text-xs font-semibold text-[--mut] min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Sign in</span>
          </Link>

          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-[--r-sm] bg-[--brand] text-[--on-brand] flex items-center justify-center">
              <Store className="w-4 h-4" />
            </div>
            <span className="font-bold text-sm text-[--ink]">Merchant Partner</span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="min-w-[44px] min-h-[44px] rounded-[--r-md] bg-[--surface] border border-[--line] text-[--mut] flex items-center justify-center cursor-pointer"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="w-full max-w-xl my-auto space-y-4">
          <div>
            <h2 className="font-bold text-xl lg:text-2xl text-[--ink]">
              Partner store application
            </h2>
            <p className="text-xs text-[--mut] mt-0.5">
              Enter your store details to apply as a CartPilot supplier.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="flex-1 font-medium">{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                  Store name
                </label>
                <div className="relative">
                  <Store className="w-4 h-4 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Fresh Greens Organics"
                    required
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                  Owner name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Ramesh Patel"
                    required
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                  Business email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="partner@freshgreens.in"
                    required
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                  Contact phone
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210"
                    required
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand] tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, 1 uppercase, 1 digit"
                    required
                    className="w-full min-h-[44px] pl-9 pr-10 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[32px] min-h-[32px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                  Confirm password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    required
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                  Street address
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="100 Feet Rd, Boring Road"
                    required
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                  Service PIN codes
                </label>
                <div className="relative">
                  <Building className="w-4 h-4 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={pincodesInput}
                    onChange={(e) => setPincodesInput(e.target.value)}
                    placeholder="800001, 800013"
                    required
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand] tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Patna"
                  required
                  className="w-full min-h-[44px] px-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] focus:outline-none focus:border-[--brand]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">State</label>
                <input
                  type="text"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  placeholder="Bihar"
                  required
                  className="w-full min-h-[44px] px-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] focus:outline-none focus:border-[--brand]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[--ink-2] mb-1">PIN code</label>
                <input
                  type="text"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder="800001"
                  maxLength={6}
                  required
                  className="w-full min-h-[44px] px-3 rounded-[--r-sm] border border-[--line] bg-[--surface] text-sm text-[--ink] focus:outline-none focus:border-[--brand] tabular-nums"
                />
              </div>
            </div>

            <div className="p-3 rounded-[--r-md] bg-[--brand-soft]">
              <label
                htmlFor="vegetarianDeclaration"
                className="flex items-start gap-2.5 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  id="vegetarianDeclaration"
                  checked={vegetarianDeclaration}
                  onChange={(e) => setVegetarianDeclaration(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-[--brand] cursor-pointer"
                  required
                />
                <span className="text-xs text-[--ink] leading-snug">
                  <strong>100% Vegetarian Pledge:</strong> I confirm all products listed by my store
                  contain no meat, poultry, fish, seafood, or animal byproducts.
                </span>
              </label>
            </div>

            <Button type="submit" fullWidth disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <span>Submit application</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>
          </form>

          <div className="pt-2 text-center text-xs text-[--mut]">
            <span>Already registered? </span>
            <Link to="/login" className="text-[--brand] font-semibold hover:underline">
              Sign in
            </Link>
          </div>
        </div>

        <div className="w-full pt-3 mt-4 flex items-center justify-between text-xs text-[--mut] border-t border-[--line]">
          <span>© 2026 CartPilot</span>
          <div className="flex items-center gap-3">
            <Link to="/privacy" className="hover:underline">
              Privacy
            </Link>
            <span>·</span>
            <Link to="/terms" className="hover:underline">
              Terms
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};
