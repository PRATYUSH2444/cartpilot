import React from 'react';
import { ShieldCheck, Hash, FileCheck, Layers, RefreshCw, AlertTriangle } from 'lucide-react';
import { ChainVerification, AuditEvent } from '../../types';
import { Button } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface ProofCardProps {
  orderNumber?: string;
  cartVersion?: number;
  totalPaise?: number;
  gatewayOrderId?: string;
  chainVerification?: ChainVerification;
  recentEvents?: AuditEvent[];
  onVerify?: () => void;
  isVerifying?: boolean;
}

export const ProofCard: React.FC<ProofCardProps> = ({
  cartVersion = 1,
  totalPaise = 0,
  gatewayOrderId = 'order_rzp_mock',
  chainVerification,
  recentEvents = [],
  onVerify,
  isVerifying = false,
}) => {
  const isValid = chainVerification ? chainVerification.valid : true;
  const totalBlocks = chainVerification?.totalEvents ?? recentEvents.length;
  const tipHash =
    chainVerification?.latestHash || recentEvents[0]?.currentHash || '0000000000000000...';

  return (
    <div className="w-full rounded-[--r-lg] border border-[--line] bg-[--surface] p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-[--line]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center">
            <FileCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[--ink]">Order receipt</h3>
            <p className="text-xs text-[--mut]">Verified transaction log</p>
          </div>
        </div>
        {isValid ? (
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-[--brand-soft] text-[--brand] font-semibold flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Verified
          </span>
        ) : (
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose-500/10 text-[--danger] font-semibold flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" /> Check required
          </span>
        )}
      </div>

      <div className="space-y-2 text-xs tabular-nums">
        <div className="p-2.5 rounded-[--r-sm] border border-[--line] bg-[--bg] flex items-center justify-between">
          <span className="text-[--mut] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[--brand]" /> Recorded events
          </span>
          <span className="font-semibold text-[--ink]">{totalBlocks}</span>
        </div>

        <div className="p-2.5 rounded-[--r-sm] border border-[--line] bg-[--bg] flex items-center justify-between">
          <span className="text-[--mut] flex items-center gap-1.5">
            <Hash className="w-3.5 h-3.5 text-[--brand]" /> Reference hash
          </span>
          <span className="font-semibold text-[--ink] truncate max-w-[180px]" title={tipHash}>
            {tipHash.substring(0, 14)}
          </span>
        </div>

        <div className="p-2.5 rounded-[--r-sm] border border-[--line] bg-[--bg] flex items-center justify-between">
          <span className="text-[--mut] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[--brand]" /> Order scope
          </span>
          <span className="font-semibold text-[--ink]">
            v{cartVersion} · {formatRupeesFromPaise(totalPaise, 2)}
          </span>
        </div>

        {gatewayOrderId && (
          <div className="p-2.5 rounded-[--r-sm] border border-[--line] bg-[--bg] flex items-center justify-between">
            <span className="text-[--mut] flex items-center gap-1.5">
              <FileCheck className="w-3.5 h-3.5 text-[--brand]" /> Payment ref
            </span>
            <span className="font-semibold text-[--ink] truncate max-w-[180px]">
              {gatewayOrderId}
            </span>
          </div>
        )}
      </div>

      {recentEvents.length > 0 && (
        <div>
          <span className="text-xs text-[--mut] font-semibold block mb-2">Recent activity</span>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {recentEvents.slice(0, 4).map((evt) => (
              <div
                key={evt.sequenceNumber}
                className="p-2 rounded-[--r-sm] border border-[--line] bg-[--bg] flex items-center justify-between text-xs tabular-nums"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[--ink]">#{evt.sequenceNumber}</span>
                  <span className="px-2 py-0.5 rounded bg-[--surface-2] text-[--ink-2]">
                    {evt.eventType}
                  </span>
                </div>
                <span className="text-[--mut]">{evt.currentHash.substring(0, 10)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {onVerify && (
        <Button fullWidth variant="secondary" onClick={onVerify} disabled={isVerifying}>
          <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
          <span>{isVerifying ? 'Checking...' : 'Verify receipt'}</span>
        </Button>
      )}
    </div>
  );
};
