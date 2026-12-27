import React, { useState, useEffect } from 'react';
import {
  MapPin,
  Clock,
  Navigation,
  Plus,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Home,
  Briefcase,
} from 'lucide-react';
import { Button } from '../ui';
import { SmartCartCircularLoader } from '../loading';

export interface ChatAddressEntry {
  _id: string;
  fullName: string;
  phone: string;
  houseFlat: string;
  apartmentStreet: string;
  areaLocality: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  addressType: 'HOME' | 'WORK' | 'OTHER';
  latitude?: number;
  longitude?: number;
  isDefault?: boolean;
  isServiceable: boolean;
  storeName?: string;
  distanceKm?: number;
  serviceMessage?: string;
}

export interface ChatAddressCardData {
  stage?: string;
  requiresLogin?: boolean;
  addresses: ChatAddressEntry[];
  selectedAddressId?: string;
  selectedDeliverySlot?: string;
  deliverySlots: Array<{
    id: string;
    label: string;
    cutoffTime?: string;
    startHour?: number;
    endHour?: number;
  }>;
  itemCount?: number;
  cartTotalFormatted?: string;
  confirmed?: boolean;
  pinCheck?: {
    pincode?: string;
    locality?: string;
    city?: string;
    state?: string;
    lat?: number;
    lng?: number;
    isServiceable?: boolean;
    storeName?: string;
    distanceKm?: number;
    message?: string;
  };
}

interface AddressCardProps {
  messageId?: string;
  cardData: ChatAddressCardData;
  isAuthenticated: boolean;
  onRequireLogin: () => void;
  onConfirmAddress: (payload: {
    addressId?: string;
    newAddress?: {
      fullName?: string;
      phone?: string;
      houseFlat: string;
      apartmentStreet: string;
      areaLocality: string;
      landmark?: string;
      city: string;
      state: string;
      pincode: string;
      addressType?: 'HOME' | 'WORK' | 'OTHER';
      latitude?: number;
      longitude?: number;
    };
    deliverySlot: string;
    messageId?: string;
  }) => Promise<void>;
  onDetectLiveLocation?: () => Promise<{
    pincode?: string;
    locality?: string;
    city?: string;
    state?: string;
    lat?: number;
    lng?: number;
    isServiceable?: boolean;
    message?: string;
  } | null>;
  onContinueToCheckout?: () => void;
  isLoading?: boolean;
}

const DEFAULT_SLOTS = [
  { id: 'morning', label: 'Morning 6:00 AM - 10:00 AM' },
  { id: 'evening', label: 'Evening 5:00 PM - 9:00 PM' },
];

export const AddressCard: React.FC<AddressCardProps> = ({
  messageId,
  cardData,
  isAuthenticated,
  onRequireLogin,
  onConfirmAddress,
  onDetectLiveLocation,
  onContinueToCheckout,
  isLoading = false,
}) => {
  const slots =
    cardData.deliverySlots && cardData.deliverySlots.length > 0
      ? cardData.deliverySlots
      : DEFAULT_SLOTS;
  const addresses = cardData.addresses || [];

  const [selectedAddressId, setSelectedAddressId] = useState<string>(
    cardData.selectedAddressId ||
      addresses.find((a) => a.isServiceable)?._id ||
      addresses[0]?._id ||
      ''
  );
  const [selectedSlot, setSelectedSlot] = useState<string>(
    cardData.selectedDeliverySlot || slots[0]?.label || DEFAULT_SLOTS[0]!.label
  );
  const [showNewForm, setShowNewForm] = useState<boolean>(
    isAuthenticated && !cardData.requiresLogin && addresses.length === 0
  );
  const [isDetecting, setIsDetecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState(cardData.pinCheck || null);

  // Inline new address fields
  const [houseFlat, setHouseFlat] = useState('');
  const [apartmentStreet, setApartmentStreet] = useState('');
  const [areaLocality, setAreaLocality] = useState(cardData.pinCheck?.locality || '');
  const [city, setCity] = useState(cardData.pinCheck?.city || 'Patna');
  const [state, setState] = useState(cardData.pinCheck?.state || 'Bihar');
  const [pincode, setPincode] = useState(cardData.pinCheck?.pincode || '');
  const [addressType, setAddressType] = useState<'HOME' | 'WORK' | 'OTHER'>('HOME');
  const [coords, setCoords] = useState<{ lat?: number; lng?: number }>({
    lat: cardData.pinCheck?.lat,
    lng: cardData.pinCheck?.lng,
  });

  useEffect(() => {
    if (cardData.selectedAddressId) {
      setSelectedAddressId(cardData.selectedAddressId);
    } else if (addresses.length > 0 && !addresses.some((a) => a._id === selectedAddressId)) {
      setSelectedAddressId(addresses.find((a) => a.isServiceable)?._id || addresses[0]?._id || '');
    }
    if (cardData.selectedDeliverySlot) {
      setSelectedSlot(cardData.selectedDeliverySlot);
    }
    if (cardData.pinCheck) {
      setLiveStatus(cardData.pinCheck);
      if (!areaLocality && cardData.pinCheck.locality) setAreaLocality(cardData.pinCheck.locality);
      if (!pincode && cardData.pinCheck.pincode) setPincode(cardData.pinCheck.pincode);
    }
  }, [cardData]);

  const handleUseGps = async () => {
    if (!onDetectLiveLocation || isDetecting) return;
    setIsDetecting(true);
    setLocalError(null);
    try {
      const res = await onDetectLiveLocation();
      if (res) {
        setLiveStatus(res);
        if (res.locality) setAreaLocality(res.locality);
        if (res.city) setCity(res.city);
        if (res.state) setState(res.state);
        if (res.pincode) setPincode(res.pincode);
        setCoords({ lat: res.lat, lng: res.lng });
        if (addresses.length === 0) setShowNewForm(true);
      } else {
        setLocalError('Could not detect GPS location. Enter your PIN or address below.');
      }
    } finally {
      setIsDetecting(false);
    }
  };

  const selectedAddressObj = addresses.find((a) => a._id === selectedAddressId);

  const handleConfirm = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLocalError(null);

    if (showNewForm) {
      if (!houseFlat.trim() || !apartmentStreet.trim() || !areaLocality.trim()) {
        setLocalError('Please enter House/Flat, Street, and Locality.');
        return;
      }
      if (!/^[1-9][0-9]{5}$/.test(pincode.trim())) {
        setLocalError('Please enter a valid 6-digit Indian PIN code.');
        return;
      }
      setIsSaving(true);
      try {
        await onConfirmAddress({
          newAddress: {
            houseFlat: houseFlat.trim(),
            apartmentStreet: apartmentStreet.trim(),
            areaLocality: areaLocality.trim(),
            city: city.trim() || 'Patna',
            state: state.trim() || 'Bihar',
            pincode: pincode.trim(),
            addressType,
            ...(coords.lat !== undefined && coords.lng !== undefined ? coords : {}),
          },
          deliverySlot: selectedSlot,
          messageId,
        });
        setShowNewForm(false);
      } catch (err: any) {
        setLocalError(err?.message || 'Unable to save address.');
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (!selectedAddressObj) {
      setShowNewForm(true);
      setLocalError('Please select or add a delivery address.');
      return;
    }
    if (!selectedAddressObj.isServiceable) {
      setLocalError(`PIN ${selectedAddressObj.pincode} is currently outside our delivery zone.`);
      return;
    }

    setIsSaving(true);
    try {
      await onConfirmAddress({
        addressId: selectedAddressObj._id,
        deliverySlot: selectedSlot,
        messageId,
      });
    } catch (err: any) {
      setLocalError(err?.message || 'Could not confirm address.');
    } finally {
      setIsSaving(false);
    }
  };

  if (cardData.requiresLogin || !isAuthenticated) {
    return (
      <div className="w-full rounded-[--r-lg] border border-[--line] bg-[--surface] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[--ink]">Delivery address &amp; slot</h3>
            <p className="text-xs text-[--mut]">
              Sign in with +91 mobile OTP to pick your address — your planned items stay saved.
            </p>
          </div>
        </div>

        <Button fullWidth onClick={onRequireLogin}>
          <span>Verify mobile number to continue</span>
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full rounded-[--r-lg] border border-[--line] bg-[--surface] p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[--line]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[--ink]">Delivery address &amp; slot</h3>
            {cardData.itemCount !== undefined && cardData.cartTotalFormatted && (
              <p className="text-xs text-[--mut] tabular-nums">
                {cardData.itemCount} item{cardData.itemCount === 1 ? '' : 's'} ·{' '}
                {cardData.cartTotalFormatted}
              </p>
            )}
          </div>
        </div>

        {onDetectLiveLocation && (
          <button
            type="button"
            onClick={handleUseGps}
            disabled={isDetecting || isSaving}
            className="min-h-[36px] px-2.5 rounded-[--r-sm] border border-[--line] bg-[--bg] text-xs font-semibold text-[--brand] hover:border-[--brand] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {isDetecting ? (
              <SmartCartCircularLoader size="sm" />
            ) : (
              <Navigation className="w-3.5 h-3.5" />
            )}
            <span>Use GPS</span>
          </button>
        )}
      </div>

      {liveStatus && (
        <div
          className={`p-2.5 rounded-[--r-sm] border text-xs flex items-center gap-2 ${
            liveStatus.isServiceable
              ? 'bg-[--brand-soft] border-[--brand]/30 text-[--ink]'
              : 'bg-[--danger-soft] border-[--danger]/30 text-[--danger]'
          }`}
        >
          {liveStatus.isServiceable ? (
            <CheckCircle2 className="w-4 h-4 text-[--brand] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span className="truncate">
            {[liveStatus.locality, liveStatus.city, liveStatus.pincode].filter(Boolean).join(', ')}
            {liveStatus.message ? ` — ${liveStatus.message}` : ''}
          </span>
        </div>
      )}

      {addresses.length > 0 && !showNewForm && (
        <div className="space-y-2">
          {addresses.map((addr) => {
            const active = selectedAddressId === addr._id;
            return (
              <button
                key={addr._id}
                type="button"
                onClick={() => {
                  setSelectedAddressId(addr._id);
                  setLocalError(null);
                }}
                className={`w-full text-left p-3 rounded-[--r-md] border transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                  active
                    ? 'border-[--brand] bg-[--brand-soft]'
                    : 'border-[--line] bg-[--bg] hover:border-[--mut]'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[--ink]">
                      {addr.addressType === 'WORK' ? (
                        <Briefcase className="w-3 h-3" />
                      ) : (
                        <Home className="w-3 h-3" />
                      )}
                      {addr.addressType}
                    </span>
                    <span className="text-xs font-medium text-[--ink-2] truncate">
                      {addr.houseFlat}, {addr.apartmentStreet}
                    </span>
                  </div>
                  <p className="text-xs text-[--mut] truncate">
                    {addr.areaLocality}, {addr.city} – {addr.pincode}
                  </p>
                </div>

                <span
                  className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    addr.isServiceable
                      ? 'bg-[--brand]/15 text-[--brand]'
                      : 'bg-[--danger-soft] text-[--danger]'
                  }`}
                >
                  {addr.isServiceable ? 'Serviceable' : 'Out of zone'}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setShowNewForm(true)}
            className="min-h-[40px] w-full rounded-[--r-md] border border-dashed border-[--line] hover:border-[--brand] text-xs font-semibold text-[--ink-2] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add new address</span>
          </button>
        </div>
      )}

      {showNewForm && (
        <form
          onSubmit={handleConfirm}
          className="space-y-2.5 p-3 rounded-[--r-md] border border-[--line] bg-[--bg]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[--ink]">New delivery address</span>
            {addresses.length > 0 && (
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="text-xs text-[--brand] font-semibold hover:underline cursor-pointer"
              >
                Use saved
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={houseFlat}
              onChange={(e) => setHouseFlat(e.target.value)}
              placeholder="House / Flat No. *"
              className="w-full min-h-[40px] px-3 rounded-[--r-sm] bg-[--surface] border border-[--line] text-xs text-[--ink] focus:outline-none focus:border-[--brand]"
            />
            <input
              type="text"
              value={apartmentStreet}
              onChange={(e) => setApartmentStreet(e.target.value)}
              placeholder="Building / Street *"
              className="w-full min-h-[40px] px-3 rounded-[--r-sm] bg-[--surface] border border-[--line] text-xs text-[--ink] focus:outline-none focus:border-[--brand]"
            />
            <input
              type="text"
              value={areaLocality}
              onChange={(e) => setAreaLocality(e.target.value)}
              placeholder="Area / Locality *"
              className="w-full min-h-[40px] px-3 rounded-[--r-sm] bg-[--surface] border border-[--line] text-xs text-[--ink] focus:outline-none focus:border-[--brand]"
            />
            <input
              type="tel"
              inputMode="numeric"
              maxLength={6}
              value={pincode}
              onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6-digit PIN code *"
              className="w-full min-h-[40px] px-3 rounded-[--r-sm] bg-[--surface] border border-[--line] text-xs text-[--ink] tabular-nums focus:outline-none focus:border-[--brand]"
            />
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City"
              className="w-full min-h-[40px] px-3 rounded-[--r-sm] bg-[--surface] border border-[--line] text-xs text-[--ink] focus:outline-none focus:border-[--brand]"
            />
            <input
              type="text"
              value={state}
              onChange={(e) => setState(e.target.value)}
              placeholder="State"
              className="w-full min-h-[40px] px-3 rounded-[--r-sm] bg-[--surface] border border-[--line] text-xs text-[--ink] focus:outline-none focus:border-[--brand]"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            {(['HOME', 'WORK', 'OTHER'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAddressType(t)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                  addressType === t
                    ? 'bg-[--brand-soft] border-[--brand] text-[--brand]'
                    : 'border-[--line] text-[--mut]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </form>
      )}

      {/* Next-day delivery slot selector */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[--ink] flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[--brand]" />
          <span>Next-day delivery slot</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {slots.map((slot) => {
            const active = selectedSlot === slot.label;
            return (
              <button
                key={slot.id || slot.label}
                type="button"
                onClick={() => setSelectedSlot(slot.label)}
                className={`min-h-[44px] px-3 py-2 rounded-[--r-md] border text-xs font-semibold text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[--brand] bg-[--brand-soft] text-[--brand]'
                    : 'border-[--line] bg-[--bg] text-[--ink-2] hover:border-[--mut]'
                }`}
              >
                {slot.label}
              </button>
            );
          })}
        </div>
      </div>

      {localError && (
        <div
          role="alert"
          className="p-2.5 rounded-[--r-sm] bg-[--danger-soft] text-xs font-medium text-[--danger]"
        >
          {localError}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <Button
          fullWidth
          onClick={() => handleConfirm()}
          loading={isSaving || isLoading}
          variant={cardData.confirmed ? 'secondary' : 'primary'}
        >
          <span>{cardData.confirmed ? 'Update address & slot' : 'Confirm address & slot'}</span>
        </Button>

        {cardData.confirmed && onContinueToCheckout && (
          <Button fullWidth onClick={onContinueToCheckout} variant="primary">
            <span>Review &amp; pay</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        )}
      </div>
    </div>
  );
};
