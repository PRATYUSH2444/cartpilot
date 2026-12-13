import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  CheckCircle2,
  Copy,
  Check,
  ShieldCheck,
  CreditCard,
  Mail,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { OrderData } from '../../types';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';

interface InvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: OrderData | null;
  orders?: OrderData[];
  viewerRole?: 'CUSTOMER' | 'MERCHANT' | 'ADMIN';
}

function buildFallbackInvoice(
  order: OrderData,
  viewerRole: 'CUSTOMER' | 'MERCHANT' | 'ADMIN',
  serverData?: any
) {
  if (serverData) return serverData;

  const isMerchant = viewerRole === 'MERCHANT';
  const subtotal = (order.pricingSnapshot?.subtotalPaise || 0) / 100;
  const deliveryFee = isMerchant ? 0 : (order.pricingSnapshot?.deliveryFeePaise || 0) / 100;
  const platformFee = isMerchant
    ? 0
    : ((order.pricingSnapshot as any)?.platformFeePaise || 0) / 100;
  const taxes = isMerchant ? 0 : (order.pricingSnapshot?.taxPaise || 0) / 100;
  const discount = isMerchant ? 0 : (order.pricingSnapshot?.discountPaise || 0) / 100;
  const total = isMerchant ? subtotal : (order.pricingSnapshot?.totalPaise || 0) / 100;

  const cgstAmount = Math.round((taxes / 2) * 100) / 100;
  const sgstAmount = Math.round((taxes - cgstAmount) * 100) / 100;

  const rawNum =
    order.orderNumber || (order._id ? String(order._id).slice(-6).toUpperCase() : 'ORDER');
  const invoiceNumber = (order as any).invoiceNumber || `INV-${rawNum.replace(/^CP-/, '')}`;

  const method =
    (order as any).paymentMethod ||
    order.paymentDetails?.method ||
    ((order as any).walletAmountPaidPaise > 0 ? 'WALLET' : 'RAZORPAY');

  const mode =
    method === 'WALLET'
      ? 'CartPilot Instant Wallet'
      : method === 'COD'
        ? 'Cash / UPI on Delivery'
        : 'Prepaid (Razorpay / UPI / Card)';

  const transactionId =
    (order.paymentDetails as any)?.gatewayPaymentId ||
    order.paymentDetails?.razorpayPaymentId ||
    order.paymentDetails?.razorpayOrderId ||
    (order.paymentId ? String(order.paymentId) : `TXN-${rawNum}`);

  const addr: any = order.shippingAddressSnapshot || {};

  return {
    documentType: isMerchant ? 'MERCHANT_DISPATCH_SLIP' : 'TAX_INVOICE',
    invoiceNumber,
    orderNumber: rawNum,
    orderId: order._id,
    status: order.status,
    placedAt: order.placedAt || order.createdAt,
    deliverySlot:
      (order as any).deliverySlotLabel ||
      (order.deliverySlot === 'EVENING'
        ? 'Evening Slot (5:00 PM – 9:00 PM)'
        : 'Morning Slot (6:00 AM – 10:00 AM)'),
    deliveryNote: order.deliveryNote,
    seller: {
      storeName: 'CartPilot Dark Store Hub',
      legalName: 'CartPilot Hyperlocal Retail Pvt. Ltd.',
      gstin: undefined as string | undefined,
      fssaiNumber: undefined as string | undefined,
      address: 'CartPilot Dark Store Facility',
    },
    customer: {
      name: isMerchant ? 'CartPilot Hub Customer' : addr.name || 'Valued Customer',
      phone: isMerchant ? '+91 ••••••••••' : addr.phone || '+91 ••••••••••',
      address: addr.street
        ? `${addr.street}, ${addr.city || ''}, ${addr.state || ''} - ${addr.postalCode || ''}`
        : 'India',
    },
    items: (order.items || []).map((item, idx) => ({
      srNo: idx + 1,
      name: item.name,
      packageSize: item.packageSize,
      packageUnit: item.packageUnit,
      quantity: item.quantity,
      unitPrice: (item.unitPricePaise || 0) / 100,
      subtotal: (item.subtotalPaise || (item.unitPricePaise || 0) * (item.quantity || 1)) / 100,
      hsnCode: '0709',
    })),
    pricing: {
      subtotal,
      deliveryFee,
      platformFee,
      taxes,
      cgstAmount,
      sgstAmount,
      discount,
      couponCode: (order as any).couponCode || undefined,
      total,
      totalInWords: '',
    },
    payment: {
      status:
        order.status === 'PENDING_PAYMENT'
          ? 'PENDING'
          : method === 'COD' && order.status !== 'DELIVERED'
            ? 'PAY ON DELIVERY'
            : 'PAID',
      method,
      mode,
      transactionId,
    },
  };
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  isOpen,
  onClose,
  order,
  orders,
  viewerRole = 'CUSTOMER',
}) => {
  const { authFetch } = useAuth();
  const [serverInvoices, setServerInvoices] = useState<Record<string, any>>({});
  const [copied, setCopied] = useState(false);
  const [emailState, setEmailState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [emailFeedback, setEmailFeedback] = useState<string | null>(null);

  useScrollLock(isOpen, { onEscape: onClose });

  const activeOrders = React.useMemo(() => {
    if (orders && orders.length > 0) return orders;
    if (order) return [order];
    return [];
  }, [order, orders]);

  useEffect(() => {
    if (!isOpen || activeOrders.length === 0) {
      setServerInvoices({});
      setEmailState('idle');
      setEmailFeedback(null);
      return;
    }

    let isMounted = true;
    const fetchInvoices = async () => {
      const results: Record<string, any> = {};
      await Promise.all(
        activeOrders.slice(0, 15).map(async (ord) => {
          if (!ord?._id) return;
          try {
            const res = await authFetch(`${API_BASE}/orders/${ord._id}/invoice`);
            if (res.ok) {
              const body = await res.json();
              if (body?.success && body.data) {
                results[ord._id] = body.data;
              }
            }
          } catch {
            // Silent fallback to local snapshot
          }
        })
      );
      if (isMounted && Object.keys(results).length > 0) {
        setServerInvoices(results);
      }
    };

    fetchInvoices();
    return () => {
      isMounted = false;
    };
  }, [isOpen, activeOrders, authFetch]);

  if (!isOpen || activeOrders.length === 0) return null;

  const isBatch = activeOrders.length > 1;
  const primaryInvoice = buildFallbackInvoice(
    activeOrders[0],
    viewerRole,
    serverInvoices[activeOrders[0]._id]
  );

  const handlePrint = () => {
    window.print();
  };

  const handleCopyInvoiceNumber = () => {
    try {
      navigator.clipboard.writeText(primaryInvoice.invoiceNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleEmailBill = async () => {
    if (!activeOrders[0]?._id || emailState === 'sending') return;
    setEmailState('sending');
    setEmailFeedback(null);
    try {
      const res = await authFetch(`${API_BASE}/orders/${activeOrders[0]._id}/invoice/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.success) {
        setEmailState('sent');
        setEmailFeedback(`Sent to ${body.data?.recipient || 'your email'}`);
        setTimeout(() => {
          setEmailState('idle');
        }, 4000);
      } else {
        setEmailState('error');
        setEmailFeedback(
          body?.error?.message || body?.message || 'Add verified email in Profile first'
        );
      }
    } catch {
      setEmailState('error');
      setEmailFeedback('Could not reach email service');
    }
  };

  return (
    <ModalPortal>
      {/* ── Print Isolation Style ── */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #cartpilot-white-bill, #cartpilot-white-bill * {
            visibility: visible;
          }
          #cartpilot-white-bill {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 16px;
            box-shadow: none !important;
            border: none !important;
            background: #ffffff !important;
          }
          .invoice-sheet-break {
            page-break-after: always;
          }
          .invoice-sheet-break:last-child {
            page-break-after: auto;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div
        className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto select-none"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="invoice-modal-title"
      >
        <div
          className="w-full max-w-2xl max-h-[92vh] flex flex-col my-auto relative animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Actions Floating Bar (Not printed) */}
          <div className="no-print flex items-center justify-between pb-3 px-1 text-white gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span
                id="invoice-modal-title"
                className="text-xs font-heading font-bold tracking-wide uppercase text-stone-200"
              >
                {isBatch
                  ? `Batch Retail Bills (${activeOrders.length})`
                  : viewerRole === 'MERCHANT'
                    ? 'Merchant Dispatch & Tax Bill'
                    : 'Official Retail Tax Invoice'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              {!isBatch && viewerRole !== 'MERCHANT' && (
                <button
                  type="button"
                  onClick={handleEmailBill}
                  disabled={emailState === 'sending'}
                  className="py-1.5 px-3 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-emerald-400/30 disabled:opacity-60"
                  title="Send white-labeled Tax Invoice to verified email"
                >
                  {emailState === 'sending' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : emailState === 'sent' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Mail className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {emailState === 'sending'
                      ? 'Sending...'
                      : emailState === 'sent'
                        ? 'Emailed!'
                        : 'Email Bill'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handlePrint}
                className="py-1.5 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-white/15"
                title="Print or Save as PDF"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / PDF</span>
              </button>

              {!isBatch && (
                <button
                  type="button"
                  onClick={handleCopyInvoiceNumber}
                  className="py-1.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-white/10"
                  title="Copy Invoice ID"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy No'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer border border-white/10"
                aria-label="Close bill"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Email Action Feedback Banner */}
          {emailFeedback && (
            <div
              className={`no-print mb-2 px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 ${
                emailState === 'error'
                  ? 'bg-rose-500/20 border border-rose-400/40 text-rose-100'
                  : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-100'
              }`}
            >
              {emailState === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{emailFeedback}</span>
            </div>
          )}

          {/* ── Authentic White Paper Invoice Sheet(s) ── */}
          <div id="cartpilot-white-bill" className="overflow-y-auto space-y-6 pr-0.5">
            {activeOrders.map((ord) => {
              const inv = buildFallbackInvoice(ord, viewerRole, serverInvoices[ord._id]);
              const placedDateStr = inv.placedAt
                ? new Date(inv.placedAt).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  })
                : new Date().toLocaleString('en-IN');

              return (
                <div
                  key={ord._id || inv.orderNumber}
                  data-testid="white-labeled-invoice"
                  className="invoice-sheet-break w-full bg-white text-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-stone-200 p-5 sm:p-7 space-y-4 sm:space-y-5 font-sans select-text"
                >
                  {/* 1. Header & Store Information */}
                  <div className="flex items-start justify-between border-b border-stone-200 pb-4 gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-emerald-700 text-white flex items-center justify-center font-black text-sm shrink-0">
                          CP
                        </div>
                        <h2 className="text-base sm:text-lg font-heading font-extrabold text-slate-900 tracking-tight leading-tight">
                          {inv.seller.storeName}
                        </h2>
                      </div>
                      <p className="text-[11px] text-stone-500 font-medium">{inv.seller.address}</p>
                      {(inv.seller.gstin || inv.seller.fssaiNumber) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-stone-600 font-mono pt-0.5">
                          {inv.seller.gstin && (
                            <span>
                              GSTIN: <strong>{inv.seller.gstin}</strong>
                            </span>
                          )}
                          {inv.seller.gstin && inv.seller.fssaiNumber && <span>•</span>}
                          {inv.seller.fssaiNumber && (
                            <span>
                              FSSAI Lic: <strong>{inv.seller.fssaiNumber}</strong>
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Tax Invoice Badge & Veg Stamp */}
                    <div className="text-right shrink-0 space-y-1">
                      <span className="inline-block px-2.5 py-1 rounded-md bg-stone-100 border border-stone-300 text-stone-800 text-[10px] font-mono font-bold uppercase tracking-wider">
                        {inv.documentType === 'MERCHANT_DISPATCH_SLIP'
                          ? 'Merchant Dispatch Bill'
                          : 'Tax Invoice'}
                      </span>
                      <div className="flex items-center justify-end gap-1 text-[10px] font-bold text-emerald-700">
                        <span className="w-2 h-2 rounded-full bg-emerald-600" />
                        <span>100% Pure Veg</span>
                      </div>
                    </div>
                  </div>

                  {/* 2. Order Metadata & Paid Status Banner */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono">
                    <div>
                      <span className="text-[10px] text-stone-400 block uppercase font-sans font-semibold">
                        Invoice No
                      </span>
                      <span className="font-bold text-slate-900 text-[11px]">
                        {inv.invoiceNumber}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 block uppercase font-sans font-semibold">
                        Order ID
                      </span>
                      <span className="font-bold text-slate-900 text-[11px]">
                        {inv.orderNumber}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 block uppercase font-sans font-semibold">
                        Date & Time
                      </span>
                      <span className="font-semibold text-slate-800 text-[11px]">
                        {placedDateStr}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 block uppercase font-sans font-semibold">
                        Status
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-700 text-[11px]">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{inv.payment.status}</span>
                      </span>
                    </div>
                  </div>

                  {/* 3. Customer & Delivery Destination */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-0.5 border-b border-stone-100 pb-3">
                    <div className="space-y-0.5">
                      <span className="text-[10px] uppercase font-bold text-stone-400 tracking-wider">
                        {inv.documentType === 'MERCHANT_DISPATCH_SLIP'
                          ? 'Fulfilment Hub Destination'
                          : 'Billed & Delivered To'}
                      </span>
                      <p className="font-bold text-slate-900">{inv.customer.name}</p>
                      <p className="text-stone-600 leading-snug">{inv.customer.address}</p>
                      {inv.customer.phone && (
                        <p className="text-stone-500 font-mono text-[11px]">{inv.customer.phone}</p>
                      )}
                    </div>

                    <div className="space-y-1 sm:text-right">
                      <span className="text-[10px] uppercase font-bold text-stone-400 tracking-wider">
                        Delivery Window
                      </span>
                      <div>
                        <span className="font-semibold text-emerald-800 bg-emerald-50 inline-block px-2 py-0.5 rounded border border-emerald-200 text-[11px]">
                          {inv.deliverySlot}
                        </span>
                      </div>
                      {inv.deliveryNote && (
                        <p className="text-[11px] text-amber-800 italic pt-0.5">
                          "{inv.deliveryNote}"
                        </p>
                      )}
                    </div>
                  </div>

                  {/* 4. Itemized Items Table */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] uppercase font-bold text-stone-400 tracking-wider">
                      Itemized Bill
                    </span>
                    <div className="rounded-xl border border-stone-200 overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-stone-100 border-b border-stone-200 text-stone-600 font-mono text-[10px] uppercase">
                          <tr>
                            <th className="py-2 px-2.5 sm:px-3 w-7">#</th>
                            <th className="py-2 px-2.5 sm:px-3">Item Description</th>
                            <th className="py-2 px-2 text-center w-12">Qty</th>
                            <th className="py-2 px-2.5 sm:px-3 text-right w-20">Rate</th>
                            <th className="py-2 px-2.5 sm:px-3 text-right w-20">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {inv.items.map((item: any, idx: number) => (
                            <tr key={idx} className="hover:bg-stone-50/50">
                              <td className="py-2.5 px-2.5 sm:px-3 text-stone-400 font-mono text-[11px]">
                                {item.srNo || idx + 1}
                              </td>
                              <td className="py-2.5 px-2.5 sm:px-3">
                                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                                  <span>{item.name}</span>
                                </div>
                                <span className="text-[10px] text-stone-500 font-mono block pl-3">
                                  {item.packageSize && item.packageUnit
                                    ? `${item.packageSize} ${item.packageUnit}`
                                    : ''}
                                  {item.hsnCode ? ` • HSN ${item.hsnCode}` : ''}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono font-medium">
                                {item.quantity}
                              </td>
                              <td className="py-2.5 px-2.5 sm:px-3 text-right font-mono text-stone-600">
                                ₹{Number(item.unitPrice || 0).toFixed(2)}
                              </td>
                              <td className="py-2.5 px-2.5 sm:px-3 text-right font-mono font-bold text-slate-900">
                                ₹{Number(item.subtotal || 0).toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* 5. Pricing Summary Breakdown */}
                  <div className="flex flex-col sm:flex-row items-start justify-between gap-4 pt-2 border-t border-stone-200">
                    <div className="space-y-1.5 text-xs text-stone-500 max-w-xs">
                      <div className="flex items-center gap-1 text-[11px] text-stone-700 font-medium">
                        <CreditCard className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span>
                          Payment Mode: <strong>{inv.payment.mode}</strong>
                        </span>
                      </div>
                      <p className="text-[10px] text-stone-500 break-all">
                        Transaction Ref:{' '}
                        <span className="font-mono text-slate-700">
                          {inv.payment.transactionId}
                        </span>
                      </p>
                      {inv.pricing.totalInWords && (
                        <p className="text-[10px] text-stone-600 font-medium italic pt-1">
                          Amount in words: {inv.pricing.totalInWords}
                        </p>
                      )}
                    </div>

                    {/* Totals Table */}
                    <div className="w-full sm:w-64 space-y-1 text-xs">
                      <div className="flex justify-between text-stone-600">
                        <span>Item Subtotal:</span>
                        <span className="font-mono">₹{inv.pricing.subtotal.toFixed(2)}</span>
                      </div>
                      {inv.documentType !== 'MERCHANT_DISPATCH_SLIP' && (
                        <div className="flex justify-between text-stone-600">
                          <span>Delivery Charge:</span>
                          <span className="font-mono">
                            {inv.pricing.deliveryFee === 0 ? (
                              <strong className="text-emerald-700 font-bold">FREE</strong>
                            ) : (
                              `₹${inv.pricing.deliveryFee.toFixed(2)}`
                            )}
                          </span>
                        </div>
                      )}
                      {inv.pricing.platformFee > 0 && (
                        <div className="flex justify-between text-stone-600">
                          <span>Platform Convenience Fee:</span>
                          <span className="font-mono">₹{inv.pricing.platformFee.toFixed(2)}</span>
                        </div>
                      )}
                      {inv.pricing.taxes > 0 && (
                        <>
                          <div className="flex justify-between text-stone-600">
                            <span>CGST (2.5%):</span>
                            <span className="font-mono">₹{inv.pricing.cgstAmount.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-stone-600">
                            <span>SGST (2.5%):</span>
                            <span className="font-mono">₹{inv.pricing.sgstAmount.toFixed(2)}</span>
                          </div>
                        </>
                      )}
                      {inv.pricing.discount > 0 && (
                        <div className="flex justify-between text-emerald-700 font-medium">
                          <span>
                            Discount Applied
                            {inv.pricing.couponCode ? ` (${inv.pricing.couponCode})` : ''}:
                          </span>
                          <span className="font-mono">-₹{inv.pricing.discount.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="border-t border-stone-300 pt-1.5 flex justify-between items-center text-sm font-bold text-slate-900">
                        <span className="font-heading">
                          {inv.documentType === 'MERCHANT_DISPATCH_SLIP'
                            ? 'Store Payout Value:'
                            : 'Total Paid:'}
                        </span>
                        <span className="font-mono text-base text-emerald-700">
                          ₹{inv.pricing.total.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 6. Footer: Authenticity Seal & Compliance Note */}
                  <div className="border-t border-stone-200 pt-3 flex flex-col sm:flex-row items-center justify-between text-[10px] text-stone-400 gap-2">
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Digitally Verified Retail Tax Invoice &bull; CartPilot Autonomous Commerce
                      </span>
                    </div>
                    <p className="font-mono text-[9px]">
                      Computer Generated &bull; No Physical Signature Required
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
