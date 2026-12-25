import React, { useState, useEffect, useCallback } from 'react';
import {
  Wallet,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE } from '../../config/api';
import { BottomSheet, Button, EmptyState } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';
import { toFriendlyError } from '../../utils/friendlyError';

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  balance: number;
  onAddFunds: (amount: number) => void;
  token?: string | null;
}

interface WalletTransactionItem {
  id: string;
  type: string;
  direction: 'CREDIT' | 'DEBIT';
  amountPaise: number;
  balanceAfterPaise: number;
  description: string;
  status: string;
  createdAt: string;
}

interface WalletLimits {
  minTopupPaise: number;
  maxTopupPaise: number;
  maxBalancePaise: number;
  quickAddChipsRupees: number[];
}

export const WalletModal: React.FC<WalletModalProps> = ({
  isOpen,
  onClose,
  balance,
  onAddFunds,
  token,
}) => {
  const { authFetch, user } = useAuth();

  const [refreshing, setRefreshing] = useState(false);
  const [selectedTopup, setSelectedTopup] = useState<number>(100);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [liveBalancePaise, setLiveBalancePaise] = useState<number>(Math.round(balance * 100));
  const [limits, setLimits] = useState<WalletLimits>({
    minTopupPaise: 100,
    maxTopupPaise: 1000000,
    maxBalancePaise: 5000000,
    quickAddChipsRupees: [50, 100, 200, 500],
  });
  const [transactions, setTransactions] = useState<WalletTransactionItem[]>([]);
  const [activeTab, setActiveTab] = useState<'topup' | 'history'>('topup');

  const loadRazorpaySdk = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if ((window as any).Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const fetchWalletData = useCallback(async () => {
    if (!token) return;
    try {
      setRefreshing(true);
      const res = await authFetch(`${API_BASE}/wallet`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const w = json.data.wallet || json.data;
          if (w.balancePaise !== undefined) {
            setLiveBalancePaise(w.balancePaise);
          } else if (w.balanceRupees !== undefined) {
            setLiveBalancePaise(Math.round(w.balanceRupees * 100));
          }
          if (json.data.limits) {
            setLimits(json.data.limits);
          }
          if (Array.isArray(json.data.recentTransactions)) {
            setTransactions(json.data.recentTransactions);
          }
        }
      }
    } catch {
      // Fallback to initial prop balance
    } finally {
      setRefreshing(false);
    }
  }, [authFetch, token]);

  useEffect(() => {
    if (isOpen) {
      setLiveBalancePaise(Math.round(balance * 100));
      fetchWalletData();
    }
  }, [isOpen, balance, fetchWalletData]);

  const targetRupees = customAmount ? parseFloat(customAmount) || 0 : selectedTopup;

  const handleTopupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const amountToAdd = targetRupees;
    const minRupees = limits.minTopupPaise / 100;
    const maxRupees = limits.maxTopupPaise / 100;

    if (!amountToAdd || isNaN(amountToAdd) || amountToAdd < minRupees) {
      setErrorMessage(`Please enter an amount of at least ₹${minRupees}`);
      return;
    }
    if (amountToAdd > maxRupees) {
      setErrorMessage(`Maximum top-up per transaction is ₹${maxRupees.toLocaleString('en-IN')}`);
      return;
    }
    if (liveBalancePaise + amountToAdd * 100 > limits.maxBalancePaise) {
      setErrorMessage(
        `Adding ₹${amountToAdd} exceeds the wallet limit of ₹${(
          limits.maxBalancePaise / 100
        ).toLocaleString('en-IN')}`
      );
      return;
    }

    setIsProcessing(true);

    try {
      const res = await authFetch(`${API_BASE}/wallet/topup-intent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountRupees: amountToAdd }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || data.message || 'Could not start wallet top-up');
      }

      const intent = data.data;
      const { razorpayOrderId, amountPaise: serverPaise, keyId } = intent;

      const sdkReady = await loadRazorpaySdk();

      const proceedVerification = async (paymentResponse: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        const amountPaiseFinal = serverPaise || Math.round(amountToAdd * 100);
        const verifyRes = await authFetch(`${API_BASE}/wallet/topup-verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: paymentResponse.razorpay_order_id,
            paymentId: paymentResponse.razorpay_payment_id,
            signature: paymentResponse.razorpay_signature,
            amountPaise: amountPaiseFinal,
          }),
        });

        const verifyJson = await verifyRes.json();
        if (!verifyRes.ok) {
          throw new Error(
            verifyJson.error?.message || verifyJson.message || 'Payment verification failed'
          );
        }

        const newBalPaise =
          verifyJson.data?.wallet?.balancePaise ??
          (verifyJson.data?.newBalancePaise !== undefined
            ? verifyJson.data.newBalancePaise
            : verifyJson.data?.newBalanceRupees !== undefined
              ? Math.round(verifyJson.data.newBalanceRupees * 100)
              : liveBalancePaise + amountPaiseFinal);

        setLiveBalancePaise(newBalPaise);
        onAddFunds(amountToAdd);
        setIsSuccess(true);
        setSuccessMessage(`₹${amountToAdd.toLocaleString('en-IN')} added to your wallet.`);

        await fetchWalletData();

        setTimeout(() => {
          setIsSuccess(false);
          setCustomAmount('');
        }, 2200);
      };

      if (
        sdkReady &&
        keyId &&
        razorpayOrderId &&
        !razorpayOrderId.startsWith('wallet_topup_sim_')
      ) {
        const options = {
          key: keyId,
          amount: serverPaise || Math.round(amountToAdd * 100),
          currency: 'INR',
          name: 'CartPilot Wallet',
          description: `Add ₹${amountToAdd} to Wallet`,
          order_id: razorpayOrderId,
          prefill: {
            name: user?.name || '',
            email: user?.email || '',
            contact: user?.phone || '',
          },
          theme: {
            color: '#0B7A4B',
          },
          handler: async (response: any) => {
            try {
              await proceedVerification(response);
            } catch (vErr: any) {
              setErrorMessage(
                toFriendlyError(
                  vErr,
                  "We couldn't confirm this payment just yet. Please check your passbook in a moment."
                )
              );
            } finally {
              setIsProcessing(false);
            }
          },
          modal: {
            ondismiss: () => {
              setIsProcessing(false);
            },
          },
        };

        const rzp = new (window as any).Razorpay(options);
        rzp.on('payment.failed', (resp: any) => {
          setErrorMessage(
            toFriendlyError(
              resp.error?.description,
              'The payment did not go through. No amount was deducted.'
            )
          );
          setIsProcessing(false);
        });
        rzp.open();
      } else {
        const mockResponse = {
          razorpay_order_id: razorpayOrderId || `wallet_topup_${Date.now()}`,
          razorpay_payment_id: `pay_sim_${Date.now()}`,
          razorpay_signature: `sig_sim_${Date.now()}`,
        };

        await proceedVerification(mockResponse);
        setIsProcessing(false);
      }
    } catch (err: any) {
      setErrorMessage(toFriendlyError(err, "Couldn't add money right now. Please try again."));
      setIsProcessing(false);
    }
  };

  const formatTxDate = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoStr;
    }
  };

  return (
    <BottomSheet
      open={isOpen}
      onClose={onClose}
      title="CartPilot Wallet"
      subtitle="Pay in one tap with zero extra fees"
      maxWidthClass="sm:max-w-md"
    >
      <div className="space-y-4">
        {/* Balance Card */}
        <div className="rounded-[--r-lg] bg-[--bg] border border-[--line] p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-xs text-[--mut] block">Available balance</span>
            <span className="text-2xl font-bold text-[--ink] tabular-nums mt-0.5 block">
              {formatRupeesFromPaise(liveBalancePaise, 2)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={fetchWalletData}
              disabled={refreshing}
              className="min-h-[44px] min-w-[44px] rounded-full border border-[--line] bg-[--surface] text-[--mut] hover:text-[--ink] flex items-center justify-center cursor-pointer"
              aria-label="Refresh wallet"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[--brand]' : ''}`} />
            </button>
            <div className="w-11 h-11 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Segmented Tabs */}
        <div className="grid grid-cols-2 p-1 bg-[--bg] rounded-[--r-md] border border-[--line]">
          <button
            type="button"
            onClick={() => setActiveTab('topup')}
            className={`min-h-[40px] rounded-[--r-sm] text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'topup'
                ? 'bg-[--surface] text-[--ink] border border-[--line]'
                : 'text-[--mut] hover:text-[--ink]'
            }`}
          >
            Add money
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`min-h-[40px] rounded-[--r-sm] text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              activeTab === 'history'
                ? 'bg-[--surface] text-[--ink] border border-[--line]'
                : 'text-[--mut] hover:text-[--ink]'
            }`}
          >
            Transactions ({transactions.length})
          </button>
        </div>

        {errorMessage && (
          <div className="p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-medium">{errorMessage}</span>
          </div>
        )}

        {isSuccess && (
          <div className="p-4 rounded-[--r-md] bg-[--brand-soft] text-[--brand] text-center space-y-1">
            <CheckCircle2 className="w-7 h-7 mx-auto" />
            <h4 className="font-semibold text-sm text-[--ink]">Money added</h4>
            <p className="text-xs text-[--ink-2]">{successMessage}</p>
          </div>
        )}

        {activeTab === 'topup' ? (
          <form onSubmit={handleTopupSubmit} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-[--ink-2]">Select amount</label>
                <span className="text-xs text-[--mut] tabular-nums">
                  Min ₹{limits.minTopupPaise / 100}
                </span>
              </div>

              <div
                className={`grid gap-2 mb-3 ${
                  limits.quickAddChipsRupees.length >= 4 ? 'grid-cols-4' : 'grid-cols-3'
                }`}
              >
                {limits.quickAddChipsRupees.map((amt) => {
                  const isSelected = selectedTopup === amt && !customAmount;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        setSelectedTopup(amt);
                        setCustomAmount('');
                        setErrorMessage(null);
                      }}
                      className={`min-h-[44px] px-2 rounded-[--r-md] font-semibold text-xs border transition-colors cursor-pointer tabular-nums ${
                        isSelected
                          ? 'border-[--brand] bg-[--brand-soft] text-[--brand]'
                          : 'border-[--line] bg-[--bg] text-[--ink] hover:border-[--mut]'
                      }`}
                    >
                      +₹{amt}
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-semibold text-[--mut] text-sm">
                  ₹
                </span>
                <input
                  type="number"
                  min={limits.minTopupPaise / 100}
                  max={limits.maxTopupPaise / 100}
                  step="1"
                  value={customAmount}
                  onChange={(e) => {
                    setCustomAmount(e.target.value);
                    setSelectedTopup(0);
                    setErrorMessage(null);
                  }}
                  placeholder="Enter custom amount"
                  className="w-full min-h-[44px] pl-8 pr-4 rounded-[--r-sm] border border-[--line] bg-[--bg] text-sm font-semibold text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand] tabular-nums"
                />
              </div>
            </div>

            <Button
              type="submit"
              fullWidth
              disabled={isProcessing || targetRupees <= 0}
              className="w-full"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening payment...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Add ₹{targetRupees > 0 ? targetRupees.toLocaleString('en-IN') : '0'}</span>
                </>
              )}
            </Button>

            <p className="text-center text-xs text-[--mut]">Supports UPI, Cards, and NetBanking</p>
          </form>
        ) : (
          <div className="space-y-2">
            {transactions.length === 0 ? (
              <EmptyState
                icon={<Clock className="w-6 h-6" />}
                title="No transactions yet"
                description="Top up your wallet or place an order to view transactions here."
              />
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {transactions.map((tx) => {
                  const isCredit = tx.direction === 'CREDIT';
                  return (
                    <div
                      key={tx.id}
                      className="p-3 rounded-[--r-md] bg-[--bg] border border-[--line] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-[--r-sm] flex items-center justify-center shrink-0 ${
                            isCredit
                              ? 'bg-[--brand-soft] text-[--brand]'
                              : 'bg-rose-500/10 text-[--danger]'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[--ink] truncate">
                            {tx.description || tx.type}
                          </p>
                          <p className="text-xs text-[--mut] mt-0.5 tabular-nums">
                            {formatTxDate(tx.createdAt)}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <span
                          className={`font-semibold text-xs block ${
                            isCredit ? 'text-[--brand]' : 'text-[--ink]'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {formatRupeesFromPaise(tx.amountPaise, 2)}
                        </span>
                        <span className="text-xs text-[--mut] block">
                          Bal: {formatRupeesFromPaise(tx.balanceAfterPaise)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
