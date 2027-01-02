import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  LogOut,
  PackageCheck,
  ShieldAlert,
  X,
} from 'lucide-react';
import { SmartCartCircularLoader } from '../../components/loading';
import {
  OmsOrder,
  OmsPrintJob,
  formatCurrencyPaiseExact,
  formatHumanDuration,
  formatIstTimestamp,
  getDisplayCustomerName,
  getDisplayPhone,
  getDisplaySlot,
  getShortAddress,
  getStatusMeta,
} from './oms.types';

export const OmsStatusBadge: React.FC<{ status?: string; compact?: boolean }> = ({
  status,
  compact = false,
}) => {
  const meta = getStatusMeta(status);
  const styleMap: Record<string, string> = {
    ok: 'border-[var(--oms-ok)]/30 bg-[var(--oms-ok-bg)] text-[var(--oms-ok)]',
    warn: 'border-[var(--oms-warn)]/30 bg-[var(--oms-warn-bg)] text-[var(--oms-warn)]',
    late: 'border-[var(--oms-late)]/35 bg-[var(--oms-late-bg)] text-[var(--oms-late)]',
    info: 'border-[var(--oms-info)]/30 bg-[var(--oms-info-bg)] text-[var(--oms-info)]',
    neutral: 'border-[var(--oms-line)] bg-[var(--oms-surface-2)] text-[var(--oms-muted)]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-semibold uppercase tracking-wide whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${styleMap[meta.tone]}`}
    >
      {meta.label}
    </span>
  );
};

export const OmsSlaChip: React.FC<{ order: OmsOrder }> = ({ order }) => {
  const isClosed =
    order.status === 'DELIVERED' ||
    order.status === 'CANCELLED' ||
    order.status === 'REFUNDED' ||
    order.status === 'RETURNED';
  const duration = formatHumanDuration(order.placedAt || order.createdAt);

  if (isClosed) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--oms-muted)] oms-tabular">
        <Clock className="w-3 h-3 shrink-0" />
        <span>{duration}</span>
      </span>
    );
  }

  const sev = order.slaSeverity || 'on_track';
  const cls =
    sev === 'late'
      ? 'text-[var(--oms-late)] bg-[var(--oms-late-bg)] border-[var(--oms-late)]/30'
      : sev === 'warning'
        ? 'text-[var(--oms-warn)] bg-[var(--oms-warn-bg)] border-[var(--oms-warn)]/30'
        : 'text-[var(--oms-ok)] bg-[var(--oms-ok-bg)] border-[var(--oms-ok)]/25';

  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-semibold oms-tabular whitespace-nowrap ${cls}`}
      title={
        sev === 'late'
          ? `Overdue (${duration} since placement)`
          : sev === 'warning'
            ? `Approaching cutoff (${duration})`
            : `On track (${duration})`
      }
    >
      <Clock className="w-3 h-3 shrink-0" />
      <span>{sev === 'late' ? `Late ${duration}` : duration}</span>
    </span>
  );
};

export const OmsEmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, description, actionLabel, onAction }) => (
  <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] p-8 text-center flex flex-col items-center justify-center gap-2.5">
    <div className="w-10 h-10 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface-2)] flex items-center justify-center text-[var(--oms-muted)]">
      {icon || <PackageCheck className="w-5 h-5" />}
    </div>
    <h3 className="text-sm font-semibold text-[var(--oms-ink)]">{title}</h3>
    <p className="text-xs text-[var(--oms-muted)] max-w-md">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-1 px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-xs font-semibold text-[var(--oms-ink)] cursor-pointer transition-colors"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const OmsSkeletonRows: React.FC<{ rows?: number }> = ({ rows = 6 }) => (
  <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] overflow-hidden divide-y divide-[var(--oms-line)]">
    {Array.from({ length: rows }).map((_, idx) => (
      <div key={idx} className="px-4 py-3 flex items-center justify-between gap-4 animate-pulse">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="h-5 w-16 rounded bg-[var(--oms-surface-2)]" />
          <div className="h-4 w-32 rounded bg-[var(--oms-surface-2)]" />
          <div className="h-4 w-44 rounded bg-[var(--oms-surface-2)] hidden md:block" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-5 w-20 rounded bg-[var(--oms-surface-2)]" />
          <div className="h-7 w-24 rounded bg-[var(--oms-surface-2)]" />
        </div>
      </div>
    ))}
  </div>
);

export const OmsConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'neutral';
  requireReason?: boolean;
  reasonPlaceholder?: string;
  busy?: boolean;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'neutral',
  requireReason = false,
  reasonPlaceholder = 'Enter reason (required for audit log)...',
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  if (!open) return null;

  const canConfirm = !requireReason || reason.trim().length >= 3;

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 oms-no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="oms-confirm-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[var(--oms-line)] bg-[var(--oms-surface)] shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                tone === 'danger'
                  ? 'bg-[var(--oms-late-bg)] text-[var(--oms-late)]'
                  : 'bg-[var(--oms-surface-2)] text-[var(--oms-ink)]'
              }`}
            >
              {tone === 'danger' ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
            <h3 id="oms-confirm-title" className="text-sm font-semibold text-[var(--oms-ink)]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-md hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)] cursor-pointer"
            aria-label="Close confirmation dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[var(--oms-muted)] leading-relaxed">{description}</p>

        {requireReason && (
          <div>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              placeholder={reasonPlaceholder}
              className="w-full px-3 py-2 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs text-[var(--oms-ink)] placeholder:text-[var(--oms-muted)] focus:outline-none focus:border-[var(--oms-ink)]"
              autoFocus
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-surface-2)] text-xs font-medium text-[var(--oms-ink)] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={!canConfirm || busy}
            onClick={() => onConfirm(requireReason ? reason.trim() : undefined)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5 ${
              tone === 'danger'
                ? 'bg-[var(--oms-late)] text-white hover:opacity-90'
                : 'bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] hover:opacity-90'
            }`}
          >
            {busy && (
              <SmartCartCircularLoader size="sm" tone={tone === 'danger' ? 'onDark' : 'default'} />
            )}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const OmsLockScreen: React.FC<{
  operatorEmail: string;
  operatorName: string;
  verifyPassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
  onUnlocked: () => void;
  onSignOut: () => void;
}> = ({ operatorEmail, operatorName, verifyPassword, onUnlocked, onSignOut }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Enter your account password');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await verifyPassword(password);
    setBusy(false);
    if (res.ok) {
      setPassword('');
      onUnlocked();
    } else {
      setError(res.error || 'Incorrect password');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[200] bg-[var(--oms-canvas)]/95 backdrop-blur-md flex items-center justify-center p-4 oms-no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Terminal locked"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--oms-line)] bg-[var(--oms-surface)] shadow-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--oms-ink)]">
              Order Hub Terminal Locked
            </h2>
            <p className="text-xs text-[var(--oms-muted)] truncate">
              {operatorName} · {operatorEmail}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-[var(--oms-muted)] mb-1">
              Operator Account Password
            </label>
            <div className="relative">
              <KeyRound className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password to unlock..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] text-xs text-[var(--oms-ink)] focus:outline-none focus:border-[var(--oms-ink)]"
                autoFocus
              />
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg border border-[var(--oms-late)]/30 bg-[var(--oms-late-bg)] text-[var(--oms-late)] text-xs flex items-center gap-2">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy && <SmartCartCircularLoader size="sm" tone="onDark" />}
            <span>Unlock Workstation</span>
          </button>
        </form>

        <div className="pt-2 border-t border-[var(--oms-line)] flex items-center justify-between text-[11px] text-[var(--oms-muted)]">
          <span>Session protected</span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1 text-[var(--oms-late)] hover:underline font-medium cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const OmsPrintDocument: React.FC<{ job: OmsPrintJob | null }> = ({ job }) => {
  if (!job || !job.orders.length) return null;

  if (job.mode === 'RUN_SHEET') {
    return (
      <div className="oms-print-only p-4 font-sans text-black">
        <div className="border-b-2 border-black pb-3 mb-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold tracking-tight">
              CARTPILOT DARK STORE — RIDER RUN SHEET
            </h1>
            <p className="text-xs text-gray-600">
              Generated {formatIstTimestamp(new Date().toISOString())} · {job.orders.length} Stops
            </p>
          </div>
          <div className="text-right text-xs font-mono">
            <div>COLLECT TOTAL COD:</div>
            <div className="font-bold text-sm">
              {formatCurrencyPaiseExact(
                job.orders
                  .filter((o) => o.paymentMethod === 'COD' && o.paymentStatus !== 'PAID')
                  .reduce((s, o) => s + (o.pricingSnapshot?.totalPaise || 0), 0)
              )}
            </div>
          </div>
        </div>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1.5 pr-2">Token / Order</th>
              <th className="py-1.5 pr-2">Customer &amp; Phone</th>
              <th className="py-1.5 pr-2">Address</th>
              <th className="py-1.5 pr-2">Payment</th>
              <th className="py-1.5 pr-2">Rider</th>
              <th className="py-1.5 text-right">OTP / Sign</th>
            </tr>
          </thead>
          <tbody>
            {job.orders.map((o) => {
              const isCod = o.paymentMethod === 'COD' && o.paymentStatus !== 'PAID';
              return (
                <tr key={o._id} className="border-b border-gray-300 align-top">
                  <td className="py-2 pr-2 font-mono font-bold">
                    <div>{o.tokenNumber || '—'}</div>
                    <div className="text-[10px] font-normal">{o.orderNumber}</div>
                  </td>
                  <td className="py-2 pr-2">
                    <div className="font-semibold">{getDisplayCustomerName(o)}</div>
                    <div className="font-mono text-[10px]">{getDisplayPhone(o, true)}</div>
                  </td>
                  <td className="py-2 pr-2 max-w-[220px]">{getShortAddress(o)}</td>
                  <td className="py-2 pr-2 font-mono">
                    {isCod ? (
                      <strong>
                        COD: {formatCurrencyPaiseExact(o.pricingSnapshot?.totalPaise)}
                      </strong>
                    ) : (
                      <span>PAID ({o.paymentMethod || 'ONLINE'})</span>
                    )}
                  </td>
                  <td className="py-2 pr-2">{o.riderName || 'Unassigned'}</td>
                  <td className="py-2 text-right font-mono">[ ____ ]</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (job.mode === 'BAG_LABEL') {
    const order = job.orders[0];
    const totalBags = Math.max(1, job.bagCount || order.bagCount || 1);
    return (
      <div className="oms-print-only p-4 font-sans text-black">
        <div className="grid grid-cols-2 gap-4">
          {Array.from({ length: totalBags }).map((_, idx) => (
            <div
              key={idx}
              className="border-2 border-black p-4 rounded space-y-2 break-inside-avoid"
            >
              <div className="flex items-center justify-between border-b border-black pb-1.5">
                <span className="font-mono font-black text-base">
                  {order.tokenNumber || order.orderNumber}
                </span>
                <span className="font-mono font-bold text-xs border border-black px-2 py-0.5">
                  BAG {idx + 1} OF {totalBags}
                </span>
              </div>
              <div className="text-xs space-y-0.5">
                <div className="font-bold text-sm">{getDisplayCustomerName(order)}</div>
                <div>{getShortAddress(order)}</div>
                <div className="font-mono text-[11px]">
                  {order.orderNumber} · {getDisplaySlot(order.deliverySlot)}
                </div>
              </div>
              <div className="pt-1 border-t border-gray-300 flex items-center justify-between text-[11px] font-mono">
                <span>{order.storeName || 'SMARTCART Dark Store'}</span>
                <span>
                  {order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID'
                    ? `COD: ${formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}`
                    : 'PREPAID'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (job.mode === 'PACKING_SLIP_80MM') {
    const order = job.orders[0];
    return (
      <div className="oms-print-only oms-print-80mm p-2 font-mono text-black space-y-2">
        <div className="text-center border-b border-dashed border-black pb-2">
          <div className="font-bold text-sm">CARTPILOT DARK STORE</div>
          <div className="text-[10px]">{order.storeName || 'Fulfilment Hub'}</div>
          <div className="text-[10px]">{formatIstTimestamp(order.placedAt)}</div>
        </div>
        <div className="text-[11px] space-y-0.5 border-b border-dashed border-black pb-2">
          <div>
            <strong>TOKEN: {order.tokenNumber || '—'}</strong> · {order.orderNumber}
          </div>
          <div>TO: {getDisplayCustomerName(order)}</div>
          <div>TEL: {getDisplayPhone(order, false)}</div>
          <div>{getShortAddress(order)}</div>
        </div>
        <table className="w-full text-[10px] border-collapse">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1">ITEM (BIN)</th>
              <th className="py-1 text-right">QTY</th>
              <th className="py-1 text-right">AMT</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item, idx) => (
              <tr key={idx} className="border-b border-gray-300">
                <td className="py-1 pr-1">
                  {item.name}
                  {item.binLocation ? ` [${item.binLocation}]` : ''}
                </td>
                <td className="py-1 text-right">{item.quantity}</td>
                <td className="py-1 text-right">{formatCurrencyPaiseExact(item.subtotalPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t border-black pt-1.5 text-[11px] space-y-0.5">
          <div className="flex justify-between font-bold">
            <span>TOTAL</span>
            <span>{formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}</span>
          </div>
          <div className="flex justify-between text-[10px]">
            <span>PAYMENT</span>
            <span>
              {order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID'
                ? 'COLLECT CASH/UPI ON DELIVERY'
                : `${order.paymentMethod || 'ONLINE'} · PAID`}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="oms-print-only font-sans text-black">
      {job.orders.map((order) => (
        <div key={order._id} className="oms-print-page-break p-6 max-w-3xl mx-auto space-y-4">
          <div className="flex items-start justify-between border-b-2 border-black pb-3">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-gray-600">
                CARTPILOT DARK STORE PACKING SLIP
              </div>
              <h1 className="text-xl font-bold tracking-tight mt-0.5">
                {order.storeName || 'SMARTCART Dark Store'}
              </h1>
              <p className="text-xs text-gray-600">
                Placed {formatIstTimestamp(order.placedAt)} · Slot:{' '}
                {getDisplaySlot(order.deliverySlot)}
              </p>
            </div>
            <div className="text-right font-mono">
              <div className="text-lg font-black">{order.tokenNumber || order.orderNumber}</div>
              <div className="text-xs">{order.orderNumber}</div>
              <div className="text-[11px] uppercase mt-1 border border-black px-1.5 py-0.5 inline-block">
                {getStatusMeta(order.status).label}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs border border-gray-300 p-3 rounded">
            <div>
              <div className="text-[10px] uppercase text-gray-500 font-semibold">Deliver To</div>
              <div className="font-bold text-sm">{getDisplayCustomerName(order)}</div>
              <div>{getDisplayPhone(order, false)}</div>
              <div className="mt-0.5">{getShortAddress(order)}</div>
            </div>
            <div className="text-right space-y-1">
              <div className="text-[10px] uppercase text-gray-500 font-semibold">
                Payment &amp; Rider
              </div>
              <div className="font-semibold">
                {order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID'
                  ? `COD Collect: ${formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}`
                  : `${order.paymentMethod || 'ONLINE'} · ${order.paymentStatus || 'PAID'}`}
              </div>
              <div>Rider: {order.riderName || 'Pending Assignment'}</div>
              <div>Bags: {order.bagCount || 1}</div>
            </div>
          </div>

          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b-2 border-black text-left">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">SKU / Item</th>
                <th className="py-2 pr-2">Bin / Batch</th>
                <th className="py-2 pr-2 text-right">Qty</th>
                <th className="py-2 pr-2 text-right">Price</th>
                <th className="py-2 text-center">Picked</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, idx) => (
                <tr key={idx} className="border-b border-gray-300">
                  <td className="py-2 pr-2 font-mono">{idx + 1}</td>
                  <td className="py-2 pr-2">
                    <div className="font-semibold">{item.name}</div>
                    <div className="text-[11px] text-gray-600">
                      {item.packageSize} {item.packageUnit}
                    </div>
                  </td>
                  <td className="py-2 pr-2 font-mono text-[11px]">
                    {item.binLocation || 'A-01'} {item.batchNumber ? `· ${item.batchNumber}` : ''}
                  </td>
                  <td className="py-2 pr-2 text-right font-mono font-bold">{item.quantity}</td>
                  <td className="py-2 pr-2 text-right font-mono">
                    {formatCurrencyPaiseExact(item.subtotalPaise)}
                  </td>
                  <td className="py-2 text-center font-mono">
                    {item.isPicked ? '[ ✓ ]' : '[   ]'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex items-center justify-between pt-2 border-t-2 border-black text-xs">
            <div className="text-gray-600">
              {order.deliveryNote
                ? `Customer Note: ${order.deliveryNote}`
                : 'Customer Handover OTP verification required at doorstep.'}
            </div>
            <div className="font-mono font-bold text-sm">
              Total: {formatCurrencyPaiseExact(order.pricingSnapshot?.totalPaise)}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
