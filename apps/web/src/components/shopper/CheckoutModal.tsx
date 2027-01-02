import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '../../context/LanguageContext';
import {
  X,
  ArrowLeft,
  MapPin,
  ArrowRight,
  Wallet,
  AlertCircle,
  Clock,
  FileText,
  ChevronDown,
  ChevronUp,
  ShoppingBag,
  Banknote,
  Zap,
  Sun,
  Moon,
  Check,
} from 'lucide-react';
import { CartData, UserAddress, OrderData } from '../../types';
import { API_BASE, isRealRazorpayKey, loadRazorpayCheckoutScript } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import {
  DELIVERY_SLOTS,
  formatFullDeliverySlot,
  getLocalizedSlotDefinition,
  getNextDayDeliveryDate,
  SlotId,
} from '../../config/deliverySlots';
import { formatRupeesAmount } from '../../utils/shopperDisplay';
import { PRICING_CONFIG, computePricing, CartItemData } from '../../config/pricingConfig';
import { toFriendlyError } from '../../utils/friendlyError';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import {
  SmartCartButtonLoader,
  SmartCartCheckoutLoader,
  SmartCartCircularLoader,
} from '../loading';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartData | null;
  selectedAddress: UserAddress | null;
  onOpenAddressSelector: () => void;
  onOrderSuccess: (order: OrderData) => void;
  onRemoveUnavailableItems?: (productIds: string[]) => Promise<void> | void;
  onAdjustItemQuantity?: (productId: string, quantity: number) => void;
  onRefreshCart?: () => Promise<void> | void;
  token: string | null;
  walletBalance?: number;
  onDeductWallet?: (amountRupees: number) => void;
  initialDeliverySlot?: SlotId;
  appliedCoupon?: { code: string; discountPaise: number } | null;
}

const QUICK_DELIVERY_INSTRUCTION_CHIPS = [
  'Ring the bell',
  "Don't ring the bell",
  'Leave with guard',
  'Call on arrival',
];

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  cart,
  selectedAddress,
  onOpenAddressSelector,
  onOrderSuccess,
  onRemoveUnavailableItems,
  onAdjustItemQuantity,
  onRefreshCart,
  token,
  walletBalance = 0,
  onDeductWallet,
  initialDeliverySlot = 'morning',
  appliedCoupon,
}) => {
  const { authFetch, user } = useAuth();
  const { t } = useTranslation(['shopper', 'common']);
  const { language } = useLanguage();
  const [selectedMethod, setSelectedMethod] = useState<'RAZORPAY' | 'WALLET' | 'COD'>('RAZORPAY');
  const [deliverySlot, setDeliverySlot] = useState<SlotId>(initialDeliverySlot);
  const [deliveryInstructions, setDeliveryInstructions] = useState(cart?.deliveryNote || '');
  const [isItemsExpanded, setIsItemsExpanded] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isFixingStock, setIsFixingStock] = useState(false);
  const [processingStep, setProcessingStep] = useState<'idle' | 'authorizing' | 'approved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [stockErrorAction, setStockErrorAction] = useState<{
    productId: string;
    productName: string;
    available: number;
  } | null>(null);
  const idempotencyKeyRef = React.useRef<string>('');
  const errorAlertRef = React.useRef<HTMLDivElement | null>(null);

  const createAttemptKey = () => `ord_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

  React.useEffect(() => {
    if (error && errorAlertRef.current) {
      errorAlertRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [error]);

  React.useEffect(() => {
    if (isOpen) {
      idempotencyKeyRef.current = createAttemptKey();
      setError(null);
      setStockErrorAction(null);
    } else {
      idempotencyKeyRef.current = '';
      setError(null);
      setStockErrorAction(null);
    }
  }, [
    isOpen,
    cart?.version,
    selectedMethod,
    deliverySlot,
    appliedCoupon?.code,
    selectedAddress?._id,
  ]);

  React.useEffect(() => {
    if (initialDeliverySlot) {
      setDeliverySlot(initialDeliverySlot);
    }
  }, [initialDeliverySlot]);

  useScrollLock(Boolean(isOpen && cart), {
    onEscape: () => {
      if (!isProcessing) onClose();
    },
  });

  if (!isOpen || !cart) return null;

  const items = cart.items || [];

  // Unified single source of truth pricing
  const pricingItems: CartItemData[] = items.map((item) => ({
    productId: item.productId,
    name: item.name,
    unitLabel: `${item.packageSize} ${item.packageUnit}`,
    price: (item.pricePaise || 0) / 100,
    mrp: item.pricePaise ? Math.round((item.pricePaise * 1.15) / 100) : undefined,
    qty: item.quantity,
    image: item.imageUrl || '',
  }));

  const couponDiscountRupees = appliedCoupon ? appliedCoupon.discountPaise / 100 : 0;
  const pricing = computePricing({
    items: pricingItems,
    couponDiscount: couponDiscountRupees,
    config: PRICING_CONFIG,
  });

  const proactiveStockIssues = items
    .filter(
      (it) =>
        typeof it.availableStock === 'number' &&
        (it.availableStock <= 0 || it.quantity > it.availableStock)
    )
    .map((it) => ({
      productId: it.productId,
      name: it.name,
      requested: it.quantity,
      available: Math.max(0, it.availableStock ?? 0),
    }));

  const handleAutoFixStockIssues = async () => {
    if (isFixingStock || proactiveStockIssues.length === 0) return;
    setIsFixingStock(true);
    try {
      const toRemove = proactiveStockIssues.filter((i) => i.available <= 0).map((i) => i.productId);
      const toAdjust = proactiveStockIssues.filter((i) => i.available > 0);
      if (toRemove.length > 0 && onRemoveUnavailableItems) {
        await onRemoveUnavailableItems(toRemove);
      }
      if (toAdjust.length > 0 && onAdjustItemQuantity) {
        for (const item of toAdjust) {
          onAdjustItemQuantity(item.productId, item.available);
        }
      }
      if (onRefreshCart) {
        await onRefreshCart();
      }
      setError(null);
      setStockErrorAction(null);
    } finally {
      setIsFixingStock(false);
    }
  };

  const isWalletSufficient = walletBalance >= pricing.total;
  const fullSlotString = formatFullDeliverySlot(deliverySlot);
  const { formattedDate } = getNextDayDeliveryDate();

  const handleChipClick = (chip: string) => {
    if (!deliveryInstructions) {
      setDeliveryInstructions(chip);
    } else if (!deliveryInstructions.includes(chip)) {
      setDeliveryInstructions(`${deliveryInstructions.trim()}, ${chip}`.slice(0, 200));
    }
  };

  const handlePlaceOrder = async () => {
    if (!token) {
      setError('Please sign in to complete your checkout');
      return;
    }

    if (!selectedAddress) {
      setError('Please select a delivery address before placing your order');
      onOpenAddressSelector();
      return;
    }

    if (selectedMethod === 'WALLET' && !isWalletSufficient) {
      setError(
        `Insufficient wallet balance (₹${walletBalance.toFixed(2)}). Please choose Razorpay or Cash on Delivery.`
      );
      return;
    }

    setIsProcessing(true);
    setError(null);
    let launchedExternalGateway = false;

    // Stable client-side idempotency key per checkout attempt prevents double orders on retry/double-tap
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createAttemptKey();
    }
    const idempotencyKey = idempotencyKeyRef.current;

    try {
      // 1. Initiate checkout on backend with verified address & slot
      const res = await authFetch(`${API_BASE}/checkout/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          shippingAddress: {
            name: selectedAddress.fullName || user?.name || undefined,
            phone: selectedAddress.phone || user?.phone || undefined,
            street:
              selectedAddress.areaLocality ||
              selectedAddress.apartmentStreet ||
              selectedAddress.houseFlat ||
              'Address',
            city: selectedAddress.city || '',
            state: selectedAddress.state || '',
            postalCode: selectedAddress.pincode || '',
          },
          deliveryNote: deliveryInstructions.trim() || undefined,
          deliverySlot: fullSlotString,
          notes:
            selectedMethod === 'WALLET'
              ? 'Paid via SMARTCART Wallet'
              : `Paid via ${selectedMethod}`,
          paymentMethod: selectedMethod,
          couponCode: appliedCoupon?.code || undefined,
          idempotencyKey,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const errCode = data?.error?.code;
        const details = data?.error?.details;
        if (errCode === 'INSUFFICIENT_STOCK' || res.status === 409) {
          if (details?.productId) {
            setStockErrorAction({
              productId: String(details.productId),
              productName: String(details.productName || 'Item'),
              available: Math.max(0, Number(details.available ?? details.availableStock ?? 0)),
            });
          }
          if (onRefreshCart) {
            void onRefreshCart();
          }
        }
        throw new Error(
          toFriendlyError(data, "Couldn't place your order right now. Please try again.")
        );
      }

      const { order, razorpay } = data.data;

      // 2. Complete payment verification / settlement
      const completeOrderVerification = async (
        orderId: string,
        rzpOrderId: string,
        rzpPaymentId: string,
        rzpSig: string
      ) => {
        setProcessingStep('authorizing');
        const verifyRes = await authFetch(`${API_BASE}/payments/verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            orderId,
            razorpayOrderId: rzpOrderId,
            razorpayPaymentId: rzpPaymentId,
            razorpaySignature: rzpSig,
          }),
        });

        const verifyData = await verifyRes.json();
        if (!verifyRes.ok) {
          idempotencyKeyRef.current = createAttemptKey();
          throw new Error(
            toFriendlyError(
              verifyData,
              "We couldn't confirm payment just yet. Please try again in a moment."
            )
          );
        }

        // Deduct from wallet if paid by wallet
        if (selectedMethod === 'WALLET' && onDeductWallet) {
          onDeductWallet(pricing.total);
        }

        // Show brief approved state before transition
        setProcessingStep('approved');
        await new Promise((r) => setTimeout(r, 600));

        // Order placed successfully
        const resolvedOrder = verifyData.data?.order || verifyData.data || order;
        if (resolvedOrder && order) {
          if (!resolvedOrder.orderNumber && order.orderNumber) {
            resolvedOrder.orderNumber = order.orderNumber;
          }
          if (!resolvedOrder._id && order._id) {
            resolvedOrder._id = order._id;
          }
          if (!resolvedOrder.deliverySlot && fullSlotString) {
            resolvedOrder.deliverySlot = fullSlotString;
          }
        }
        onOrderSuccess(resolvedOrder);
        setProcessingStep('idle');
        onClose();
      };

      const usesRealRazorpay = isRealRazorpayKey(razorpay?.keyId);

      if (selectedMethod === 'RAZORPAY') {
        if (usesRealRazorpay) {
          const sdkLoaded = await loadRazorpayCheckoutScript();
          if (!sdkLoaded || !(window as any).Razorpay) {
            idempotencyKeyRef.current = createAttemptKey();
            throw new Error(
              "Razorpay checkout window couldn't load. Please allow checkout.razorpay.com or use Wallet / Cash on Delivery."
            );
          }

          launchedExternalGateway = true;
          setProcessingStep('idle');

          const options = {
            key: razorpay.keyId,
            amount: razorpay.amountPaise || Math.round(pricing.total * 100),
            currency: razorpay.currency || 'INR',
            name: 'SMARTCART',
            description: `Order #${order?.orderNumber || (order?._id ? String(order._id).slice(-6).toUpperCase() : 'NEW')}`,
            order_id: razorpay.orderId,
            prefill: {
              name: user?.name || '',
              email: user?.email && !user.email.endsWith('.local') ? user.email : '',
              contact: user?.phone || '',
            },
            theme: {
              color: '#10B981',
            },
            handler: async (response: any) => {
              try {
                await completeOrderVerification(
                  order._id,
                  response.razorpay_order_id || razorpay.orderId,
                  response.razorpay_payment_id,
                  response.razorpay_signature
                );
              } catch (vErr: any) {
                idempotencyKeyRef.current = createAttemptKey();
                setError(
                  toFriendlyError(vErr, "We couldn't confirm payment just yet. Please try again.")
                );
                setProcessingStep('idle');
              } finally {
                setIsProcessing(false);
              }
            },
            modal: {
              ondismiss: () => {
                setIsProcessing(false);
                setProcessingStep('idle');
              },
            },
          };
          const rzp = new (window as any).Razorpay(options);
          rzp.on('payment.failed', (resp: any) => {
            idempotencyKeyRef.current = createAttemptKey();
            setError(
              toFriendlyError(
                resp?.error?.description,
                'Your payment did not go through. Please try again or pick another method.'
              )
            );
            setIsProcessing(false);
            setProcessingStep('idle');
          });
          rzp.open();
          return;
        }

        // Local dev / unit-test sandbox gateway (only when placeholder keys are in use)
        setProcessingStep('authorizing');
        await new Promise((r) => setTimeout(r, 1200));
        await completeOrderVerification(
          order._id,
          razorpay?.orderId || `order_${Date.now()}`,
          `pay_test_${Date.now()}`,
          'simulated_test_signature'
        );
        return;
      }

      // Wallet / COD flow
      if (selectedMethod === 'WALLET') {
        setProcessingStep('authorizing');
        await new Promise((r) => setTimeout(r, 600));
      }

      await completeOrderVerification(
        order._id,
        razorpay?.orderId || `sim_${Date.now()}`,
        selectedMethod === 'WALLET' ? `wallet_${Date.now()}` : `cod_${Date.now()}`,
        'simulated_test_signature'
      );
    } catch (err: any) {
      idempotencyKeyRef.current = createAttemptKey();
      setProcessingStep('idle');
      setError(toFriendlyError(err, "Couldn't complete your order right now. Please try again."));
    } finally {
      if (!launchedExternalGateway) {
        setIsProcessing(false);
      }
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Checkout"
        className="fixed inset-0 z-[1000] bg-black/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isProcessing) onClose();
        }}
      >
        <div
          className="w-full max-w-lg bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] rounded-t-[var(--r-xl)] sm:rounded-[var(--r-xl)] shadow-[var(--shadow-lg)] flex flex-col max-h-[90dvh] overflow-hidden relative"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Processing Payment Overlay (strictly opaque) */}
          {processingStep !== 'idle' && (
            <div className="absolute inset-0 z-50 bg-[var(--surface)] flex flex-col items-center justify-center p-6 text-center">
              {processingStep === 'authorizing' ? (
                <SmartCartCheckoutLoader
                  title="Processing your order..."
                  subtitle="Please do not close this window while we confirm payment."
                  onCancel={() => {
                    setProcessingStep('idle');
                    setIsProcessing(false);
                  }}
                />
              ) : (
                <div className="space-y-3 max-w-xs">
                  <div className="w-12 h-12 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] mx-auto flex items-center justify-center">
                    <Check className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold">Order placed</h3>
                    <p className="text-xs text-[var(--mut)]">Preparing order tracking…</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Header */}
          <div className="px-4 py-3.5 border-b border-[var(--line)] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isProcessing}
                className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-full text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
                aria-label="Back"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="text-base font-semibold">Checkout</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
              aria-label="Close checkout"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
            {proactiveStockIssues.length > 0 && (
              <div
                role="alert"
                className="p-3.5 rounded-[var(--r-md)] bg-[var(--danger-soft)] border border-[var(--danger)]/25 text-[var(--danger)] text-xs space-y-2.5"
              >
                <div className="flex items-start gap-2 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    {proactiveStockIssues.map((issue) => (
                      <p key={issue.productId}>
                        {issue.available <= 0
                          ? `${issue.name} is out of stock at your selected store. Buy it locally or remove to continue.`
                          : `Only ${issue.available} pack${issue.available === 1 ? '' : 's'} of ${issue.name} available at your selected store.`}
                      </p>
                    ))}
                  </div>
                </div>
                {(onRemoveUnavailableItems || onAdjustItemQuantity) && (
                  <button
                    type="button"
                    onClick={() => void handleAutoFixStockIssues()}
                    disabled={isFixingStock}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--danger)]/35 text-[var(--ink)] font-semibold text-xs inline-flex items-center gap-1.5 hover:bg-[var(--surface-2)] cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {isFixingStock && <SmartCartCircularLoader size="sm" />}
                    <span>
                      {proactiveStockIssues.every((i) => i.available <= 0)
                        ? 'Remove unavailable & continue'
                        : 'Update quantities & continue'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {error && (
              <div
                ref={errorAlertRef}
                role="alert"
                className="p-3 rounded-[var(--r-md)] bg-[var(--danger-soft)] text-[var(--danger)] text-xs font-medium space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
                {stockErrorAction &&
                  ((stockErrorAction.available <= 0 && onRemoveUnavailableItems) ||
                    (stockErrorAction.available > 0 && onAdjustItemQuantity)) && (
                    <button
                      type="button"
                      onClick={async () => {
                        setIsFixingStock(true);
                        try {
                          if (stockErrorAction.available <= 0 && onRemoveUnavailableItems) {
                            await onRemoveUnavailableItems([stockErrorAction.productId]);
                          } else if (stockErrorAction.available > 0 && onAdjustItemQuantity) {
                            onAdjustItemQuantity(
                              stockErrorAction.productId,
                              stockErrorAction.available
                            );
                          }
                          if (onRefreshCart) await onRefreshCart();
                          setError(null);
                          setStockErrorAction(null);
                        } finally {
                          setIsFixingStock(false);
                        }
                      }}
                      disabled={isFixingStock}
                      className="min-h-[36px] px-3 py-1 rounded-full bg-[var(--surface)] border border-[var(--danger)]/35 text-[var(--ink)] font-semibold text-xs inline-flex items-center gap-1.5 hover:bg-[var(--surface-2)] cursor-pointer"
                    >
                      {isFixingStock && <SmartCartCircularLoader size="sm" />}
                      <span>
                        {stockErrorAction.available <= 0
                          ? `Remove ${stockErrorAction.productName}`
                          : `Set ${stockErrorAction.productName} to ${stockErrorAction.available}`}
                      </span>
                    </button>
                  )}
              </div>
            )}

            {/* 1. Delivery Address */}
            <div className="p-3.5 rounded-[var(--r-lg)] bg-[var(--surface-2)] border border-[var(--line)] space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[var(--info)]" />
                  <span>{t('shopper:checkout.deliveringTo')}</span>
                </span>
                <button
                  type="button"
                  onClick={onOpenAddressSelector}
                  className="min-h-[36px] px-1 text-xs font-semibold text-[var(--info)] hover:underline cursor-pointer"
                >
                  {selectedAddress ? t('common:change') : t('shopper:checkout.deliveringTo')}
                </button>
              </div>
              {selectedAddress ? (
                <div className="space-y-1">
                  <p className="text-xs text-[var(--ink)] leading-relaxed">
                    {selectedAddress.houseFlat ? `${selectedAddress.houseFlat}, ` : ''}
                    {selectedAddress.apartmentStreet || selectedAddress.areaLocality},{' '}
                    {selectedAddress.city} — {selectedAddress.pincode}
                  </p>
                  {!selectedAddress.isServiceable && (
                    <p className="text-xs text-[var(--warn)]">Outside delivery area</p>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAddressSelector}
                  className="min-h-[44px] px-3 rounded-[var(--r-md)] bg-[var(--surface)] border border-[var(--line)] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5 text-[var(--info)]" />
                  <span>Choose delivery address</span>
                </button>
              )}
            </div>

            {/* 2. Next-Day Delivery Slot */}
            <div className="p-3.5 rounded-[var(--r-lg)] bg-[var(--surface-2)] border border-[var(--line)] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[var(--info)]" />
                  <span>
                    {t('shopper:checkout.chooseSlot')} ({formattedDate})
                  </span>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DELIVERY_SLOTS.map((slot) => {
                  const isSelected = deliverySlot === slot.id;
                  const Icon = slot.id === 'morning' ? Sun : Moon;
                  const localizedSlot = getLocalizedSlotDefinition(slot.id, language);

                  return (
                    <label
                      key={slot.id}
                      onClick={() => setDeliverySlot(slot.id)}
                      className={`min-h-[56px] flex items-center gap-2.5 p-3 rounded-[var(--r-md)] border cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-[var(--info)] bg-[var(--info-soft)]'
                          : 'border-[var(--line)] bg-[var(--surface)] hover:border-[var(--mut)]/50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="deliverySlot"
                        checked={isSelected}
                        onChange={() => setDeliverySlot(slot.id)}
                        className="accent-[var(--info)] cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Icon className="w-3.5 h-3.5 text-[var(--info)] shrink-0" />
                          <span className="text-xs font-semibold">{localizedSlot.label}</span>
                        </div>
                        <div className="text-xs text-[var(--mut)] tabular-nums mt-0.5">
                          {localizedSlot.timeRange}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* 3. Delivery Instructions */}
            <div className="p-3.5 rounded-[var(--r-lg)] bg-[var(--surface-2)] border border-[var(--line)] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[var(--brand)]" />
                  <span>{t('shopper:checkout.instructionsLabel')}</span>
                </span>
                <span className="text-xs text-[var(--mut)] tabular-nums">
                  {200 - deliveryInstructions.length}
                </span>
              </div>

              <textarea
                maxLength={200}
                rows={2}
                value={deliveryInstructions}
                onChange={(e) => setDeliveryInstructions(e.target.value)}
                placeholder={t('shopper:checkout.instructionsPlaceholder')}
                className="w-full p-2.5 rounded-[var(--r-md)] bg-[var(--surface)] border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--mut)] focus:border-[var(--brand)] focus:outline-none resize-none"
              />

              <div className="flex items-center gap-1.5 flex-wrap">
                {QUICK_DELIVERY_INSTRUCTION_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleChipClick(chip)}
                    className="min-h-[36px] px-3 rounded-full text-xs font-medium bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] hover:border-[var(--brand)] cursor-pointer transition-colors"
                  >
                    + {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Payment Method */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[var(--mut)] uppercase tracking-wider">
                {t('shopper:checkout.paymentMethod')}
              </h4>

              <label
                onClick={() => setSelectedMethod('WALLET')}
                className={`min-h-[56px] flex items-center justify-between p-3 rounded-[var(--r-lg)] border cursor-pointer transition-colors ${
                  selectedMethod === 'WALLET'
                    ? 'border-[var(--brand)] bg-[var(--brand-soft)]'
                    : 'border-[var(--line)] bg-[var(--surface)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-[var(--r-md)] bg-[var(--savings-soft)] text-[var(--savings)] flex items-center justify-center">
                    <Wallet className="w-4 h-4" />
                  </span>
                  <div>
                    <span className="text-sm font-semibold block">
                      {t('shopper:checkout.payViaWallet')}
                    </span>
                    <span
                      className={`text-xs tabular-nums ${
                        isWalletSufficient
                          ? 'text-[var(--mut)]'
                          : 'text-[var(--danger)] font-medium'
                      }`}
                    >
                      {formatRupeesAmount(walletBalance, 0)}
                      {!isWalletSufficient ? ` (${t('common:unavailable')})` : ''}
                    </span>
                  </div>
                </div>
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={selectedMethod === 'WALLET'}
                  onChange={() => setSelectedMethod('WALLET')}
                  className="accent-[var(--brand)] w-4 h-4 cursor-pointer"
                />
              </label>

              <label
                onClick={() => setSelectedMethod('RAZORPAY')}
                className={`min-h-[56px] flex items-center justify-between p-3 rounded-[var(--r-lg)] border cursor-pointer transition-colors ${
                  selectedMethod === 'RAZORPAY'
                    ? 'border-[var(--brand)] bg-[var(--brand-soft)]'
                    : 'border-[var(--line)] bg-[var(--surface)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-[var(--r-md)] bg-[var(--surface-2)] text-[var(--ink)] flex items-center justify-center">
                    <Zap className="w-4 h-4" />
                  </span>
                  <div>
                    <span className="text-sm font-semibold block">
                      {t('shopper:checkout.payViaRazorpay')}
                    </span>
                  </div>
                </div>
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={selectedMethod === 'RAZORPAY'}
                  onChange={() => setSelectedMethod('RAZORPAY')}
                  className="accent-[var(--brand)] w-4 h-4 cursor-pointer"
                />
              </label>

              <label
                onClick={() => setSelectedMethod('COD')}
                className={`min-h-[56px] flex items-center justify-between p-3 rounded-[var(--r-lg)] border cursor-pointer transition-colors ${
                  selectedMethod === 'COD'
                    ? 'border-[var(--brand)] bg-[var(--brand-soft)]'
                    : 'border-[var(--line)] bg-[var(--surface)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-[var(--r-md)] bg-[var(--surface-2)] text-[var(--ink)] flex items-center justify-center">
                    <Banknote className="w-4 h-4" />
                  </span>
                  <div>
                    <span className="text-sm font-semibold block">
                      {t('shopper:checkout.payViaCod')}
                    </span>
                  </div>
                </div>
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={selectedMethod === 'COD'}
                  onChange={() => setSelectedMethod('COD')}
                  className="accent-[var(--brand)] w-4 h-4 cursor-pointer"
                />
              </label>
            </div>

            {/* Order Summary */}
            <div className="p-3.5 rounded-[var(--r-lg)] bg-[var(--surface-2)] border border-[var(--line)] space-y-2">
              <button
                type="button"
                onClick={() => setIsItemsExpanded(!isItemsExpanded)}
                className="w-full min-h-[36px] flex items-center justify-between text-xs font-semibold cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <ShoppingBag className="w-4 h-4 text-[var(--brand)]" />
                  <span>Items ({pricing.itemCount})</span>
                </span>
                {isItemsExpanded ? (
                  <ChevronUp className="w-4 h-4 text-[var(--mut)]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[var(--mut)]" />
                )}
              </button>

              {isItemsExpanded && (
                <div className="space-y-1.5 pt-2 border-t border-[var(--line)] max-h-36 overflow-y-auto">
                  {items.map((i) => (
                    <div key={i.productId} className="flex items-center justify-between text-xs">
                      <span className="truncate text-[var(--mut)]">
                        {i.name} × {i.quantity}
                      </span>
                      <span className="font-semibold tabular-nums ml-2">
                        ₹{Math.round((i.itemTotalPaise || (i.pricePaise || 0) * i.quantity) / 100)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5 text-xs pt-2 border-t border-[var(--line)]">
                <div className="flex justify-between text-[var(--mut)]">
                  <span>{t('shopper:cart.itemsTotal')}</span>
                  <span className="font-medium text-[var(--ink)] tabular-nums">
                    {formatRupeesAmount(pricing.itemsTotal, 0)}
                  </span>
                </div>
                <div className="flex justify-between text-[var(--mut)]">
                  <span>{t('shopper:cart.deliveryFee')}</span>
                  <span
                    className={`font-medium tabular-nums ${
                      pricing.deliveryFee === 0
                        ? 'text-[var(--success)] font-semibold'
                        : 'text-[var(--ink)]'
                    }`}
                  >
                    {pricing.deliveryFee === 0
                      ? t('common:free')
                      : formatRupeesAmount(pricing.deliveryFee, 0)}
                  </span>
                </div>
                <div className="flex justify-between text-[var(--mut)]">
                  <span>{t('shopper:cart.handlingFee')}</span>
                  <span className="font-medium text-[var(--ink)] tabular-nums">
                    {formatRupeesAmount(pricing.platformFee, 0)}
                  </span>
                </div>
                {pricing.couponDiscount > 0 && (
                  <div className="flex justify-between text-[var(--offer)] font-medium">
                    <span>
                      {t('shopper:cart.couponDiscount')} ({appliedCoupon?.code})
                    </span>
                    <span className="tabular-nums">
                      -{formatRupeesAmount(pricing.couponDiscount, 0)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-[var(--line)] flex justify-between font-semibold text-sm">
                  <span>{t('shopper:cart.toPay')}</span>
                  <span className="text-base font-bold tabular-nums">
                    {formatRupeesAmount(pricing.total, 0)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Action Footer */}
          <div
            className="p-4 border-t border-[var(--line)] bg-[var(--surface)] shrink-0"
            style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }}
          >
            <button
              type="button"
              onClick={handlePlaceOrder}
              disabled={
                isProcessing ||
                isFixingStock ||
                proactiveStockIssues.length > 0 ||
                !selectedAddress ||
                (cart?.items?.length ?? 0) === 0 ||
                (selectedMethod === 'WALLET' && !isWalletSufficient)
              }
              className="w-full min-h-[48px] px-4 rounded-[var(--r-md)] font-semibold text-sm flex items-center justify-center gap-2 bg-[var(--brand-btn-bg)] hover:bg-[var(--brand-hover)] text-[var(--brand-btn-ink)] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isProcessing ? (
                <SmartCartButtonLoader label={t('shopper:checkout.processing')} tone="onYellow" />
              ) : (
                <>
                  <span>
                    {t('shopper:checkout.placeOrder', {
                      total: formatRupeesAmount(pricing.total, 0),
                    })}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
