import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Check, Clock, MapPin } from 'lucide-react';
import { LocationService, ServiceHubSummary } from '../../services/LocationService';
import { useLocation } from '../../context/LocationContext';
import { DELIVERY_SLOTS } from '../../config/deliverySlots';

const PINCODE_RE = /^[1-9][0-9]{5}$/;

type PincodeCheckStatus = 'idle' | 'invalid' | 'served' | 'not_served' | 'error';

interface WhereWeDeliverSectionProps {
  activePincode: string | null;
  onPincodeConfirmed?: (pincode: string, hubName: string | null) => void;
  focusTrigger?: number;
}

export const WhereWeDeliverSection: React.FC<WhereWeDeliverSectionProps> = ({
  activePincode,
  onPincodeConfirmed,
  focusTrigger = 0,
}) => {
  const { setManualLocation, serviceability, currentLocation } = useLocation();
  const [inputPin, setInputPin] = useState<string>(activePincode ?? '');
  const [status, setStatus] = useState<PincodeCheckStatus>(
    activePincode && serviceability
      ? serviceability.isServiceable
        ? 'served'
        : 'not_served'
      : 'idle'
  );
  const [checkedPin, setCheckedPin] = useState<string | null>(activePincode);
  const [isChecking, setIsChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusTrigger > 0 && inputRef.current) {
      inputRef.current.focus();
    }
  }, [focusTrigger]);

  useEffect(() => {
    if (activePincode && !checkedPin) {
      setInputPin(activePincode);
      setCheckedPin(activePincode);
    }
  }, [activePincode, checkedPin]);

  const serviceInfoQuery = useQuery({
    queryKey: ['landing-service-info'],
    queryFn: () => LocationService.getServiceInfo(),
    staleTime: 60_000,
    retry: 1,
  });

  const hubs: ServiceHubSummary[] = serviceInfoQuery.data?.hubs ?? [];
  const activeCities = serviceInfoQuery.data?.activeCities ?? [];

  const handleCheckPincode = async (pinToCheck: string) => {
    const clean = pinToCheck.replace(/\D/g, '').slice(0, 6);
    setInputPin(clean);
    setErrorMsg(null);

    if (!PINCODE_RE.test(clean)) {
      setStatus('invalid');
      setCheckedPin(clean || null);
      return;
    }

    setIsChecking(true);
    try {
      const resolved = await LocationService.resolveLocation({
        pincode: clean,
        source: 'manual',
      });
      await setManualLocation(clean);

      setCheckedPin(clean);
      if (resolved.serviceability.isServiceable) {
        setStatus('served');
        const hubLabel =
          resolved.serviceability.storeName ||
          resolved.serviceability.nearestStore?.name ||
          resolved.location.city ||
          null;
        onPincodeConfirmed?.(clean, hubLabel);
      } else {
        setStatus('not_served');
      }
    } catch {
      setStatus('error');
      setErrorMsg('Could not verify pincode right now. Please try again.');
    } finally {
      setIsChecking(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleCheckPincode(inputPin);
  };

  const resolvedHubName =
    serviceability?.storeName ||
    serviceability?.nearestStore?.name ||
    currentLocation?.city ||
    'Local CartPilot Hub';

  const morningSlot = DELIVERY_SLOTS[0]?.timeRange ?? '6:00 AM – 10:00 AM';
  const eveningSlot = DELIVERY_SLOTS[1]?.timeRange ?? '5:00 PM – 9:00 PM';

  return (
    <section
      id="where-we-deliver"
      aria-labelledby="where-we-deliver-heading"
      className="py-12 sm:py-16 border-t border-lp-line"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left — Explanation */}
        <div className="lg:col-span-5 space-y-3">
          <h2
            id="where-we-deliver-heading"
            className="font-lp-heading font-bold tracking-[-0.02em] text-2xl sm:text-3xl text-lp-text"
          >
            Where we deliver
          </h2>
          <p className="text-sm sm:text-base text-lp-muted leading-relaxed">
            CartPilot fulfills orders from regional dark-store hubs for scheduled next-day delivery.
            Checking your pincode here updates the live store receipt above and follows you into
            checkout.
          </p>

          {/* Dynamic Hub List from API */}
          {hubs.length > 0 ? (
            <ul className="pt-2 space-y-2" aria-label="Active delivery hubs">
              {hubs.map((hub) => {
                const samplePin = hub.samplePincodes[0];
                return (
                  <li
                    key={hub.storeId}
                    className="flex items-center justify-between gap-3 py-2 border-b border-lp-line last:border-b-0 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-lp-text truncate">{hub.name}</p>
                      <p className="text-xs text-lp-muted truncate">{hub.city}</p>
                    </div>
                    {samplePin && (
                      <button
                        type="button"
                        onClick={() => void handleCheckPincode(samplePin)}
                        className={`min-h-[36px] px-3 rounded-full text-xs font-medium border transition-colors shrink-0 tabular-nums ${
                          checkedPin === samplePin
                            ? 'border-lp-primary bg-lp-primary text-lp-on-primary font-semibold'
                            : 'border-lp-line bg-lp-surface hover:bg-lp-surface-alt text-lp-primary'
                        }`}
                      >
                        Try {samplePin}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-lp-muted pt-2">
              Serving Greater Noida NCR, Bengaluru, and Patna hubs.
            </p>
          )}
        </div>

        {/* Right — Live Pincode Checker Card */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-lp-line bg-lp-surface shadow-lp-card p-5 sm:p-6 space-y-4">
            <form onSubmit={handleSubmit} className="space-y-3" noValidate>
              <label
                htmlFor="landing-pincode-input"
                className="block text-sm font-semibold text-lp-text"
              >
                Check your 6-digit delivery pincode
              </label>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <MapPin
                    className="w-4 h-4 text-lp-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={inputRef}
                    id="landing-pincode-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="postal-code"
                    value={inputPin}
                    onChange={(e) => {
                      const clean = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setInputPin(clean);
                      if (status === 'invalid') setStatus('idle');
                    }}
                    placeholder="Enter 6-digit pincode (e.g. 560038)"
                    aria-invalid={status === 'invalid'}
                    aria-describedby="pincode-status-message"
                    className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-lp-line bg-lp-bg text-sm font-medium text-lp-text placeholder:text-lp-muted focus:outline-none focus:border-lp-primary tabular-nums"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isChecking}
                  className="inline-flex items-center justify-center min-h-[46px] px-5 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm font-semibold transition-colors disabled:opacity-60 shrink-0"
                >
                  {isChecking ? 'Checking…' : 'Check pincode'}
                </button>
              </div>
            </form>

            {/* Three Explicit Result States */}
            <div id="pincode-status-message" aria-live="polite">
              {status === 'invalid' && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-lp-error-soft border border-lp-error/30 flex items-start gap-2.5 text-sm"
                >
                  <AlertCircle
                    className="w-4 h-4 text-lp-error mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="text-lp-error font-medium">
                    Enter a valid 6-digit Indian pincode (for example 560038).
                  </p>
                </div>
              )}

              {status === 'error' && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-lp-error-soft border border-lp-error/30 flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-lp-error font-medium">{errorMsg}</span>
                  <button
                    type="button"
                    onClick={() => void handleCheckPincode(inputPin)}
                    className="min-h-[36px] px-3 rounded-lg border border-lp-line bg-lp-surface text-xs font-semibold text-lp-primary shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {status === 'served' && checkedPin && (
                <div className="p-4 rounded-xl bg-lp-bg border border-lp-line space-y-2">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 w-5 h-5 rounded-full bg-lp-primary text-lp-on-primary flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-lp-text">
                        Delivering to <span className="tabular-nums">{checkedPin}</span> ·{' '}
                        {resolvedHubName}
                      </p>
                      <p className="text-xs text-lp-muted mt-0.5 inline-flex items-center gap-1.5 tabular-nums">
                        <Clock
                          className="w-3.5 h-3.5 text-lp-primary shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          Tomorrow: {morningSlot} or {eveningSlot}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {status === 'not_served' && checkedPin && (
                <div className="p-4 rounded-xl bg-lp-bg border border-lp-line space-y-2">
                  <p className="text-sm font-semibold text-lp-text">
                    We don’t deliver to <span className="tabular-nums">{checkedPin}</span> yet.
                  </p>
                  <p className="text-xs text-lp-muted">
                    Currently delivering from hubs in{' '}
                    {activeCities.length > 0
                      ? activeCities.join(', ')
                      : 'Greater Noida NCR, Bengaluru, and Patna'}
                    .
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
