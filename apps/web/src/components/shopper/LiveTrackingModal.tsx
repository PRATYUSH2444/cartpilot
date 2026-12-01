import React, { useState } from 'react';
import {
  X,
  RefreshCw,
  Phone,
  Truck,
  Clock,
  Store,
  Home,
  Check,
  Receipt,
} from 'lucide-react';
import { OrderData } from '../../types';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { InvoiceModal } from './InvoiceModal';

interface LiveTrackingModalProps {
  order: OrderData | null;
  isOpen: boolean;
  onClose: () => void;
  onRefresh?: () => void;
}

export const LiveTrackingModal: React.FC<LiveTrackingModalProps> = ({
  order,
  isOpen,
  onClose,
  onRefresh,
}) => {
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  useScrollLock(Boolean(isOpen && order), {
    onEscape: () => {
      if (isInvoiceOpen) setIsInvoiceOpen(false);
      else onClose();
    },
  });

  if (!isOpen || !order) return null;

  const resolvedOrder: any = (order as any)?.order || order;
  const orderId = resolvedOrder._id || resolvedOrder.id || '';
  const orderNum =
    resolvedOrder.orderNumber ||
    (orderId ? `ORD-${String(orderId).slice(-6).toUpperCase()}` : 'ORD-CONFIRMED');
  const totalRupees = ((resolvedOrder.pricingSnapshot?.totalPaise || 0) / 100).toFixed(0);
  const itemsCount = resolvedOrder.items?.length || 0;
  const deliverySlotDisplay =
    resolvedOrder.deliverySlot || 'Next-Day Morning Shift (6:00 AM – 9:00 AM)';

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="w-full max-w-lg bg-[--surface] border border-[--line] rounded-3xl shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
        {/* Header */}
        <div className="p-4 border-b border-[--line] flex items-center justify-between">
          <div>
            <h2 className="font-heading font-bold text-base text-[--ink] flex items-center gap-2">
              <span>Order #{orderNum}</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[--brand-soft] text-[--brand] font-bold">
                Live Tracking
              </span>
            </h2>
            <p className="text-[10px] text-[--mut] font-medium">
              Scheduled Slot: {deliverySlotDisplay}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {onRefresh && (
              <button
                onClick={onRefresh}
                className="p-1.5 text-[--mut] hover:text-[--ink] rounded-full hover:bg-[--surface-2] cursor-pointer"
                title="Refresh Status"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-[--mut] hover:text-[--ink] rounded-full hover:bg-[--surface-2] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* ── Route Map Preview Graphic ─────────────────────────────────── */}
          <div className="relative h-44 rounded-2xl bg-gradient-to-b from-emerald-900/10 to-emerald-950/20 border border-emerald-500/20 overflow-hidden flex items-center justify-center p-4">
            {/* Background Grid Pattern */}
            <div
              className="absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 1px 1px, #08643D 1px, transparent 0)',
                backgroundSize: '16px 16px',
              }}
            />

            {/* Simulated Live Route Path SVG */}
            <svg
              className="w-full h-full absolute inset-0 text-[--brand]"
              viewBox="0 0 300 150"
              fill="none"
            >
              <path
                d="M 40 110 C 90 110, 110 50, 160 50 C 210 50, 230 90, 260 90"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="6 6"
                className="opacity-70 animate-pulse"
              />
            </svg>

            {/* Store Pin (Origin) */}
            <div className="absolute left-8 bottom-7 flex flex-col items-center">
              <div className="w-8 h-8 rounded-full bg-white text-emerald-800 border-2 border-emerald-600 flex items-center justify-center shadow-md">
                <Store className="w-4 h-4" />
              </div>
              <span className="text-[9px] font-bold text-white bg-black/60 px-1.5 py-0.5 rounded-full mt-1">
                Patna Hub
              </span>
            </div>

            {/* Scooter Rider Pin (In Transit) */}
            <div className="absolute left-[52%] top-[24%] -translate-x-1/2 flex flex-col items-center animate-bounce">
              <div className="w-9 h-9 rounded-full bg-[--brand] text-white flex items-center justify-center shadow-lg ring-4 ring-white/50">
                <Truck className="w-4 h-4" />
              </div>
              <span className="text-[9px] font-bold text-white bg-[--brand] px-1.5 py-0.2 rounded-full mt-1 shadow-xs">
                Express Fleet
              </span>
            </div>

            {/* Home Pin (Destination) */}
            <div className="absolute right-8 top-12 flex flex-col items-center">
              <div className="w-8 h-8 rounded-full bg-white text-rose-600 border-2 border-rose-600 flex items-center justify-center shadow-md">
                <Home className="w-4 h-4" />
              </div>
              <span className="text-[9px] font-bold text-white bg-black/60 px-1.5 py-0.5 rounded-full mt-1">
                Your Address
              </span>
            </div>
          </div>

          {/* ── Delivery Partner Info Card ─────────────────────────────────── */}
          <div className="p-3.5 rounded-2xl bg-[--surface-2] border border-[--line] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[--brand-soft] flex items-center justify-center text-[--brand] flex-shrink-0">
                <Truck className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-heading font-bold text-xs text-[--ink]">
                  Scheduled for {deliverySlotDisplay}
                </h4>
                <p className="text-[11px] text-[--mut] mt-0.5">Patna Central Farm Harvest Hub to doorstep</p>
                <p className="text-[10px] text-[--brand] font-semibold mt-0.5">
                  Dispatch: Patna Central Hub (BR 01)
                </p>
              </div>
            </div>

            <a
              href="tel:18002008080"
              className="w-10 h-10 rounded-full bg-[--brand] text-white flex items-center justify-center shadow-xs hover:opacity-90 transition-opacity cursor-pointer flex-shrink-0"
              title="Contact Support"
            >
              <Phone className="w-4 h-4" />
            </a>
          </div>

          {/* ── Real-Time Stepper ─────────────────────────────────────────── */}
          <div className="p-4 rounded-2xl bg-[--surface-2] border border-[--line] space-y-3">
            <h4 className="font-heading font-bold text-xs text-[--ink] uppercase tracking-wider">
              Order Timeline
            </h4>

            <div className="space-y-4 pl-2 relative border-l-2 border-[--line] ml-3">
              {/* Step 1: Confirmed */}
              <div className="relative pl-5">
                <div className="absolute -left-[19px] top-0.5 w-6 h-6 rounded-full bg-[--brand] text-white flex items-center justify-center shadow-xs">
                  <Check className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h5 className="font-heading font-bold text-xs text-[--ink]">Order Confirmed</h5>
                  <p className="text-[10px] text-[--mut]">Farm harvested harvest allocated</p>
                </div>
              </div>

              {/* Step 2: Packed */}
              <div className="relative pl-5">
                <div className="absolute -left-[19px] top-0.5 w-6 h-6 rounded-full bg-[--brand] text-white flex items-center justify-center shadow-xs">
                  <Check className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h5 className="font-heading font-bold text-xs text-[--ink]">Quality & Veg Verified</h5>
                  <p className="text-[10px] text-[--mut]">Packed securely at Patna Central Hub</p>
                </div>
              </div>

              {/* Step 3: Out for Delivery */}
              <div className="relative pl-5">
                <div className="absolute -left-[19px] top-0.5 w-6 h-6 rounded-full bg-[--brand] text-white flex items-center justify-center shadow-xs animate-pulse ring-4 ring-[--brand-soft]">
                  <Truck className="w-3 h-3" />
                </div>
                <div>
                  <h5 className="font-heading font-bold text-xs text-[--brand]">
                    Scheduled for Delivery
                  </h5>
                  <p className="text-[10px] text-[--mut]">
                    Out for delivery on {deliverySlotDisplay}
                  </p>
                </div>
              </div>

              {/* Step 4: Arriving */}
              <div className="relative pl-5 opacity-60">
                <div className="absolute -left-[19px] top-0.5 w-6 h-6 rounded-full bg-[--surface] border-2 border-[--line] text-[--mut] flex items-center justify-center">
                  <Clock className="w-3 h-3" />
                </div>
                <div>
                  <h5 className="font-heading font-semibold text-xs text-[--ink]">
                    Doorstep Delivery
                  </h5>
                  <p className="text-[10px] text-[--mut]">Direct handover to your doorstep</p>
                </div>
              </div>
            </div>
          </div>

          {/* ── Items Summary Card ────────────────────────────────────────── */}
          <div className="p-3.5 rounded-2xl bg-[--surface-2] border border-[--line] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[--ink]">
                {itemsCount} {itemsCount === 1 ? 'item' : 'items'} · ₹{totalRupees}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsInvoiceOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-xs font-bold hover:bg-emerald-600/20 transition-colors cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>View Bill</span>
              </button>
              <button
                onClick={onClose}
                className="text-xs font-bold text-[--brand] hover:underline cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <InvoiceModal
      isOpen={isInvoiceOpen}
      onClose={() => setIsInvoiceOpen(false)}
      order={resolvedOrder}
      viewerRole="CUSTOMER"
    />
    </ModalPortal>
  );
};
