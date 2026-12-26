import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  MapPin,
  Home,
  Briefcase,
  Plus,
  Check,
  Trash2,
  Edit2,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
  Navigation,
  Search,
  Crosshair,
  Building,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import { UserAddress, ServiceabilityInfo, AddressType } from '../../types';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { useLocation } from '../../context/LocationContext';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { getShopperDisplayName } from '../../utils/shopperDisplay';
import { toFriendlyError } from '../../utils/friendlyError';

interface AddressModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string | null;
  selectedAddressId?: string;
  onSelectAddress?: (address: UserAddress) => void;
}

interface AddressFormData {
  id?: string;
  fullName: string;
  phone: string;
  houseFlat: string;
  apartmentStreet: string;
  areaLocality: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  addressType: AddressType;
  deliveryInstructions: string;
  latitude?: number;
  longitude?: number;
  isDefault: boolean;
}

const INITIAL_FORM: AddressFormData = {
  fullName: '',
  phone: '',
  houseFlat: '',
  apartmentStreet: '',
  areaLocality: '',
  landmark: '',
  city: '',
  state: '',
  pincode: '',
  addressType: 'HOME',
  deliveryInstructions: '',
  isDefault: false,
};

interface AutocompleteSuggestion {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
  latitude?: number;
  longitude?: number;
}

export const AddressModal: React.FC<AddressModalProps> = ({
  isOpen,
  onClose,
  token,
  selectedAddressId,
  onSelectAddress,
}) => {
  useScrollLock(isOpen, { onEscape: onClose });
  const { authFetch, user } = useAuth();
  const {
    selectedAddress,
    savedAddresses,
    serviceability,
    detectCurrentLocation,
    isDetectingLocation,
    selectAddress,
    refreshAddresses,
  } = useLocation();

  const [addresses, setAddresses] = useState<UserAddress[]>(savedAddresses);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [viewState, setViewState] = useState<'LIST' | 'PIN_PREVIEW' | 'FORM'>('LIST');
  const [formData, setFormData] = useState<AddressFormData>(INITIAL_FORM);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Search & Autocomplete State
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Pinned location for interactive preview
  const [pinnedLocation, setPinnedLocation] = useState<{
    lat: number;
    lng: number;
    formattedAddress: string;
    locality: string;
    city: string;
    state: string;
    pincode: string;
    serviceability?: ServiceabilityInfo | null;
  } | null>(null);

  // Live Pincode Serviceability Check state
  const [formServiceability, setFormServiceability] = useState<ServiceabilityInfo | null>(
    serviceability
  );
  const [isCheckingPincode, setIsCheckingPincode] = useState<boolean>(false);
  const [pincodeError, setPincodeError] = useState<string | null>(null);

  // Sync saved addresses
  const loadAddresses = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await authFetch(`${API_BASE}/addresses`);
      const data = await res.json();
      if (res.ok && data.success) {
        setAddresses(data.data || []);
      }
    } catch {
      setError('Unable to load saved addresses');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch, token]);

  useEffect(() => {
    if (isOpen) {
      loadAddresses();
      setViewState('LIST');
      setSearchQuery('');
      setSuggestions([]);
      setError(null);
      setFormData(INITIAL_FORM);
    }
  }, [isOpen, loadAddresses]);

  // Debounced Place Autocomplete
  useEffect(() => {
    const query = searchQuery.trim();
    if (!query || query.length < 2) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    searchTimeoutRef.current = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(`${API_BASE}/location/autocomplete?q=${encodeURIComponent(query)}`);
        const json = await res.json();
        if (res.ok && json.success) {
          setSuggestions(json.data || []);
        }
      } catch (err) {
        console.warn('Autocomplete fetch failed:', err);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [searchQuery]);

  // Handle GPS location detection click
  const handleUseCurrentLocation = async () => {
    setError(null);
    try {
      const detected = await detectCurrentLocation();
      if (detected) {
        // Transition directly to address details form with detected GPS locality pre-filled
        setFormData({
          ...INITIAL_FORM,
          fullName: getShopperDisplayName(user?.name) || '',
          phone: user?.phone || '',
          houseFlat:
            detected.houseFlat && !detected.houseFlat.includes('Location')
              ? detected.houseFlat
              : '',
          apartmentStreet: detected.apartmentStreet || detected.areaLocality || '',
          areaLocality: detected.areaLocality || '',
          landmark: detected.landmark || '',
          city: detected.city || '',
          state: detected.state || '',
          pincode: detected.pincode || '',
          latitude: detected.latitude,
          longitude: detected.longitude,
          isDefault: addresses.length === 0,
        });

        // Run serviceability check for coordinates
        if (detected.latitude && detected.longitude) {
          const servRes = await fetch(`${API_BASE}/location/serviceability`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              latitude: detected.latitude,
              longitude: detected.longitude,
              pincode: detected.pincode,
            }),
          });
          const servJson = await servRes.json();
          setFormServiceability(servJson.data || null);
        }

        setViewState('FORM');
      } else {
        setError(
          'Could not detect location. Please search for your locality or building manually.'
        );
      }
    } catch (err: any) {
      setError(
        toFriendlyError(
          err,
          "We couldn't detect your location. Please search for your area or PIN instead."
        )
      );
    }
  };

  // Select place from autocomplete
  const handleSelectSuggestion = async (item: AutocompleteSuggestion) => {
    setSearchQuery('');
    setSuggestions([]);
    setIsLoading(true);

    try {
      let lat = item.latitude;
      let lng = item.longitude;
      let geoData: any = null;

      if (!lat || !lng) {
        // Geocode the selected place
        const geoRes = await fetch(
          `${API_BASE}/location/geocode?q=${encodeURIComponent(item.description)}`
        );
        const geoJson = await geoRes.json();
        if (geoJson.success && geoJson.data) {
          lat = geoJson.data.latitude;
          lng = geoJson.data.longitude;
          geoData = geoJson.data;
        }
      }

      if (lat && lng) {
        if (!geoData) {
          const revRes = await fetch(`${API_BASE}/location/reverse-geocode?lat=${lat}&lng=${lng}`);
          const revJson = await revRes.json();
          geoData = revJson.data || {};
        }

        // Check serviceability for coordinates
        const servRes = await fetch(`${API_BASE}/location/serviceability`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ latitude: lat, longitude: lng, pincode: geoData.pincode }),
        });
        const servJson = await servRes.json();
        const serv = servJson.data || null;

        // Transition directly to address details form with selected location
        setFormData({
          ...INITIAL_FORM,
          fullName: getShopperDisplayName(user?.name) || '',
          phone: user?.phone || '',
          houseFlat: '',
          apartmentStreet: item.mainText || geoData.street || geoData.locality || '',
          areaLocality: geoData.locality || item.mainText || '',
          landmark: '',
          city: geoData.city || '',
          state: geoData.state || '',
          pincode: geoData.pincode || '',
          latitude: lat,
          longitude: lng,
          isDefault: addresses.length === 0,
        });

        setPinnedLocation({
          lat,
          lng,
          formattedAddress: item.description || geoData.formattedAddress,
          locality: geoData.locality || item.mainText,
          city: geoData.city || '',
          state: geoData.state || '',
          pincode: geoData.pincode || '',
          serviceability: serv,
        });

        setFormServiceability(serv);
        setViewState('FORM');
      } else {
        setError('Could not pinpoint selected location. Please enter details manually.');
      }
    } catch {
      setError('Error resolving place coordinates');
    } finally {
      setIsLoading(false);
    }
  };

  // Confirm pinned location into Form view
  const handleConfirmPinnedLocation = () => {
    if (!pinnedLocation) return;

    setFormData({
      ...INITIAL_FORM,
      fullName: user?.name || '',
      phone: user?.phone || '',
      houseFlat: '',
      apartmentStreet:
        pinnedLocation.locality || pinnedLocation.formattedAddress.split(',')[0] || '',
      areaLocality: pinnedLocation.locality || '',
      city: pinnedLocation.city || '',
      state: pinnedLocation.state || '',
      pincode: pinnedLocation.pincode || '',
      latitude: pinnedLocation.lat,
      longitude: pinnedLocation.lng,
      isDefault: addresses.length === 0,
    });
    setFormServiceability(pinnedLocation.serviceability || null);
    setViewState('FORM');
  };

  // Debounced check for pincode serviceability in form
  useEffect(() => {
    if (viewState !== 'FORM') return;
    const cleanPin = formData.pincode.trim();
    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setFormServiceability(null);
      if (cleanPin.length === 6) {
        setPincodeError('Invalid 6-digit postal code');
      } else {
        setPincodeError(null);
      }
      return;
    }

    setPincodeError(null);
    setIsCheckingPincode(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${API_BASE}/location/serviceability`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pincode: cleanPin,
            latitude: formData.latitude,
            longitude: formData.longitude,
          }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setFormServiceability(data.data);
          if (data.data?.city || data.data?.state) {
            setFormData((prev) => ({
              ...prev,
              city: prev.city || data.data.city || '',
              state: prev.state || data.data.state || '',
            }));
          }
        } else {
          setPincodeError(data.error?.message || 'Unable to verify pincode');
        }
      } catch {
        setPincodeError('Network error checking serviceability');
      } finally {
        setIsCheckingPincode(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [formData.pincode, formData.latitude, formData.longitude, viewState]);

  const handleStartAdd = () => {
    setFormData({
      ...INITIAL_FORM,
      fullName: user?.name || '',
      phone: user?.phone || '',
      isDefault: addresses.length === 0,
    });
    setFormServiceability(null);
    setPincodeError(null);
    setViewState('FORM');
  };

  const handleStartEdit = (addr: UserAddress) => {
    setFormData({
      id: addr._id,
      fullName: addr.fullName,
      phone: addr.phone,
      houseFlat: addr.houseFlat,
      apartmentStreet: addr.apartmentStreet,
      areaLocality: addr.areaLocality,
      landmark: addr.landmark || '',
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      addressType: addr.addressType,
      deliveryInstructions: addr.deliveryInstructions || '',
      latitude: addr.latitude,
      longitude: addr.longitude,
      isDefault: addr.isDefault,
    });
    setFormServiceability(null);
    setPincodeError(null);
    setViewState('FORM');
  };

  const handleDelete = async (addressId: string) => {
    if (!token) return;
    setError(null);
    try {
      const res = await authFetch(`${API_BASE}/addresses/${addressId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setConfirmDeleteId(null);
        await loadAddresses();
        await refreshAddresses();
      } else {
        const data = await res.json();
        setError(toFriendlyError(data, "Couldn't remove this address. Please try again."));
      }
    } catch {
      setError("Couldn't connect right now. Please try again.");
    }
  };

  const handleSetDefault = async (address: UserAddress) => {
    if (!token) return;
    try {
      const res = await authFetch(`${API_BASE}/addresses/${address._id}/default`, {
        method: 'POST',
      });
      if (res.ok) {
        if (onSelectAddress) {
          onSelectAddress({ ...address, isDefault: true });
        }
        await selectAddress({ ...address, isDefault: true });
        await loadAddresses();
        await refreshAddresses();
      }
    } catch {
      setError('Error updating default address');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    if (
      !formData.houseFlat.trim() ||
      !formData.apartmentStreet.trim() ||
      !formData.pincode.trim()
    ) {
      setError('Please fill in your flat/house number and street name');
      return;
    }

    if (!/^[1-9][0-9]{5}$/.test(formData.pincode.trim())) {
      setError('Please provide a valid 6-digit Indian PIN code');
      return;
    }

    setIsSaving(true);
    setError(null);

    const payload = {
      fullName: (formData.fullName || user?.name || 'Customer').trim(),
      phone: (formData.phone || user?.phone || '9999999999').trim(),
      houseFlat: formData.houseFlat.trim(),
      apartmentStreet: formData.apartmentStreet.trim(),
      areaLocality: (formData.areaLocality || '').trim(),
      landmark: formData.landmark.trim(),
      city: (formData.city || '').trim(),
      state: (formData.state || '').trim(),
      pincode: (formData.pincode || '').trim(),
      addressType: formData.addressType,
      deliveryInstructions: formData.deliveryInstructions.trim(),
      latitude: formData.latitude,
      longitude: formData.longitude,
      isDefault: formData.isDefault || addresses.length === 0,
    };

    // Guest / non-logged in flow: Save to local state and storage
    if (!token || !authFetch) {
      const localAddress: UserAddress = {
        _id: formData.id || `local_${Date.now()}`,
        userId: 'guest',
        ...payload,
        isServiceable: formServiceability?.isServiceable ?? true,
      };

      const updated = [localAddress, ...addresses.filter((a) => a._id !== localAddress._id)];
      setAddresses(updated);
      try {
        localStorage.setItem('cartpilot_saved_addresses', JSON.stringify(updated));
      } catch {}

      if (onSelectAddress) {
        onSelectAddress(localAddress);
      }
      await selectAddress(localAddress);
      setIsSaving(false);
      onClose();
      return;
    }

    // Authenticated user API flow
    try {
      const url = formData.id ? `${API_BASE}/addresses/${formData.id}` : `${API_BASE}/addresses`;
      const method = formData.id ? 'PUT' : 'POST';

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        const saved: UserAddress = data.data;
        if (onSelectAddress) {
          onSelectAddress(saved);
        }
        await selectAddress(saved);
        await loadAddresses();
        await refreshAddresses();
        onClose();
      } else {
        setError(
          toFriendlyError(
            data,
            "Couldn't save your address. Please check the fields and try again."
          )
        );
      }
    } catch {
      setError("Couldn't connect right now. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="address-modal-title"
        className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="bg-[--surface] border border-[--line] rounded-t-[--r-xl] sm:rounded-[--r-xl] w-full max-w-lg shadow-[--shadow-lg] overflow-hidden max-h-[90dvh] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
            <span className="w-9 h-1 rounded-full bg-[--line]" />
          </div>

          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[--line] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {viewState !== 'LIST' && (
                <button
                  type="button"
                  onClick={() => setViewState('LIST')}
                  className="min-w-[40px] min-h-[40px] rounded-full text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] flex items-center justify-center cursor-pointer"
                  aria-label="Back to saved addresses"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              )}
              <div className="w-9 h-9 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2
                  id="address-modal-title"
                  className="text-base font-semibold text-[--ink] leading-tight"
                >
                  {viewState === 'LIST'
                    ? 'Select delivery address'
                    : viewState === 'PIN_PREVIEW'
                      ? 'Confirm location'
                      : formData.id
                        ? 'Edit address'
                        : 'Add address'}
                </h2>
                <p className="text-xs text-[--mut] mt-0.5 truncate">
                  {viewState === 'LIST'
                    ? 'Next-day slots: 6–10 AM and 5–9 PM'
                    : viewState === 'PIN_PREVIEW'
                      ? 'Check delivery availability'
                      : 'Enter complete flat and street details'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] rounded-full text-[--mut] hover:text-[--ink] hover:bg-[--surface-2] flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 space-y-4">
            {error && (
              <div className="p-3 rounded-[--r-md] bg-rose-500/10 border border-rose-500/30 text-[--danger] text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-medium">{error}</span>
              </div>
            )}

            {/* VIEW: LIST */}
            {viewState === 'LIST' && (
              <div className="space-y-4">
                <div className="relative">
                  <Search className="w-4 h-4 text-[--mut] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search area, street, or landmark"
                    className="w-full min-h-[44px] pl-10 pr-10 rounded-[--r-sm] bg-[--bg] border border-[--line] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                  />
                  {isSearching && (
                    <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                      <Loader2 className="w-4 h-4 text-[--brand] animate-spin" />
                    </div>
                  )}
                  {searchQuery && !isSearching && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSuggestions([]);
                      }}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {suggestions.length > 0 && (
                  <div className="rounded-[--r-md] border border-[--line] bg-[--bg] overflow-hidden divide-y divide-[--line]">
                    {suggestions.map((item) => (
                      <button
                        key={item.placeId}
                        type="button"
                        onClick={() => handleSelectSuggestion(item)}
                        className="w-full min-h-[52px] p-3 text-left hover:bg-[--surface-2] transition-colors flex items-center gap-3 cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-[--r-sm] bg-[--surface] border border-[--line] text-[--mut] flex items-center justify-center shrink-0">
                          <Building className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-[--ink] truncate">
                            {item.mainText}
                          </p>
                          <p className="text-xs text-[--mut] truncate">
                            {item.secondaryText || item.description}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[--mut] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={isDetectingLocation}
                  className="w-full min-h-[56px] px-4 py-3 rounded-[--r-md] bg-[--brand] hover:opacity-95 text-[--on-brand] transition-opacity flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-[--r-sm] bg-white/15 flex items-center justify-center shrink-0">
                      {isDetectingLocation ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Crosshair className="w-4 h-4" />
                      )}
                    </div>
                    <div className="text-left">
                      <span className="text-sm font-semibold block leading-tight">
                        {isDetectingLocation ? 'Detecting location...' : 'Use current location'}
                      </span>
                      <span className="text-xs opacity-85 block mt-0.5">
                        Detect using device GPS
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>

                <div className="pt-1 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[--ink-2] tabular-nums">
                    Saved addresses ({addresses.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleStartAdd}
                    className="min-h-[40px] px-2 text-xs font-semibold text-[--brand] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add new</span>
                  </button>
                </div>

                {isLoading ? (
                  <div className="py-10 flex flex-col items-center justify-center gap-2 text-[--mut]">
                    <Loader2 className="w-6 h-6 animate-spin text-[--brand]" />
                    <span className="text-xs">Loading saved addresses...</span>
                  </div>
                ) : addresses.length === 0 ? (
                  <div className="py-8 text-center text-[--mut] border border-dashed border-[--line] rounded-[--r-lg] p-6 bg-[--bg]">
                    <Navigation className="w-8 h-8 mx-auto mb-2 text-[--brand]/50" />
                    <p className="font-semibold text-sm text-[--ink]">No saved addresses yet</p>
                    <p className="text-xs text-[--mut] mt-1">
                      Use your current location above or tap Add new.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {addresses.map((addr) => {
                      const isSelected =
                        selectedAddressId === addr._id ||
                        (!selectedAddressId && selectedAddress?._id === addr._id) ||
                        (!selectedAddressId && addr.isDefault);

                      return (
                        <div
                          key={addr._id}
                          className={`p-4 rounded-[--r-lg] border transition-colors ${
                            isSelected
                              ? 'border-[--brand] bg-[--brand-soft]'
                              : 'border-[--line] bg-[--bg] hover:border-[--mut]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <div className="w-8 h-8 rounded-[--r-sm] bg-[--surface] border border-[--line] flex items-center justify-center text-[--brand]">
                                {addr.addressType === 'HOME' ? (
                                  <Home className="w-4 h-4" />
                                ) : addr.addressType === 'WORK' ? (
                                  <Briefcase className="w-4 h-4" />
                                ) : (
                                  <MapPin className="w-4 h-4" />
                                )}
                              </div>
                              <span className="font-semibold text-sm text-[--ink] capitalize">
                                {addr.addressType.toLowerCase()}
                              </span>
                              {addr.isDefault && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[--surface] border border-[--line] text-[--ink]">
                                  Default
                                </span>
                              )}
                              {addr.isServiceable ? (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[--surface] text-[--brand] flex items-center gap-1">
                                  <Check className="w-3 h-3" />
                                  Deliverable
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-[--warn] flex items-center gap-1">
                                  <ShieldAlert className="w-3 h-3" />
                                  Outside area
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(addr)}
                                className="min-w-[36px] min-h-[36px] text-[--mut] hover:text-[--ink] hover:bg-[--surface] rounded-full flex items-center justify-center cursor-pointer"
                                aria-label="Edit address"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteId === addr._id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDelete(addr._id)}
                                    className="px-2 py-1 rounded-[--r-sm] bg-[--danger] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 rounded-[--r-sm] text-xs font-semibold text-[--mut] hover:text-[--ink] cursor-pointer"
                                  >
                                    Keep
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(addr._id)}
                                  className="min-w-[36px] min-h-[36px] text-[--mut] hover:text-[--danger] hover:bg-[--surface] rounded-full flex items-center justify-center cursor-pointer"
                                  aria-label="Delete address"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="mt-2.5 text-xs text-[--ink-2] space-y-0.5">
                            <p className="font-semibold text-[--ink]">
                              {addr.fullName} · {addr.phone}
                            </p>
                            <p className="leading-snug">
                              {addr.houseFlat}, {addr.apartmentStreet}
                            </p>
                            <p className="text-[--mut] tabular-nums">
                              {addr.areaLocality ? `${addr.areaLocality}, ` : ''}
                              {addr.city}, {addr.state} — {addr.pincode}
                            </p>
                            {addr.landmark && (
                              <p className="text-[--mut]">Landmark: {addr.landmark}</p>
                            )}
                          </div>

                          <div className="mt-3 pt-3 border-t border-[--line] flex items-center justify-between gap-2">
                            {!addr.isDefault ? (
                              <button
                                type="button"
                                onClick={() => handleSetDefault(addr)}
                                className="min-h-[36px] text-xs text-[--mut] hover:text-[--brand] font-semibold cursor-pointer"
                              >
                                Set as default
                              </button>
                            ) : (
                              <span className="text-xs text-[--brand] font-semibold flex items-center gap-1">
                                <Check className="w-3.5 h-3.5" /> Default
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                selectAddress(addr);
                                if (onSelectAddress) onSelectAddress(addr);
                                onClose();
                              }}
                              className={`min-h-[40px] px-4 rounded-[--r-sm] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[--brand] text-[--on-brand]'
                                  : 'bg-[--surface] border border-[--line] hover:border-[--brand] text-[--ink]'
                              }`}
                            >
                              {isSelected ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  Delivering here
                                </>
                              ) : (
                                'Deliver here'
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* VIEW: PIN PREVIEW */}
            {viewState === 'PIN_PREVIEW' && pinnedLocation && (
              <div className="space-y-4">
                <div className="rounded-[--r-lg] bg-[--bg] p-4 border border-[--line] space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-[--r-md] bg-[--brand-soft] text-[--brand] flex items-center justify-center shrink-0">
                      <Crosshair className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-[--brand] block">
                        Selected location
                      </span>
                      <h3 className="font-semibold text-sm text-[--ink] truncate">
                        {pinnedLocation.locality}
                      </h3>
                      <p className="text-xs text-[--mut] mt-0.5 tabular-nums">
                        {pinnedLocation.lat.toFixed(5)}, {pinnedLocation.lng.toFixed(5)}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[--line]">
                    {pinnedLocation.serviceability?.isServiceable ? (
                      <div className="flex items-center justify-between text-xs font-semibold text-[--brand]">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Serviceable (next-day delivery)</span>
                        </div>
                        <span className="text-[--ink] tabular-nums">
                          {pinnedLocation.serviceability.distanceKm} km away
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-xs font-semibold text-[--warn]">
                        <div className="flex items-center gap-1.5">
                          <AlertCircle className="w-4 h-4" />
                          <span>Outside delivery area</span>
                        </div>
                        <span className="text-[--ink] tabular-nums">
                          {pinnedLocation.serviceability?.distanceKm} km
                        </span>
                      </div>
                    )}
                    <p className="text-xs text-[--mut] mt-1">
                      {pinnedLocation.serviceability?.message || pinnedLocation.formattedAddress}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmPinnedLocation}
                  className="w-full min-h-[48px] px-4 rounded-[--r-md] bg-[--brand] hover:opacity-95 text-[--on-brand] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Enter house &amp; street details</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* VIEW: ADD / EDIT FORM */}
            {viewState === 'FORM' && (
              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[--ink-2] mb-1.5">
                    Save address as
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['HOME', 'WORK', 'OTHER'] as AddressType[]).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setFormData({ ...formData, addressType: type })}
                        className={`min-h-[44px] flex items-center justify-center gap-1.5 px-3 rounded-[--r-md] border text-xs font-semibold transition-colors cursor-pointer ${
                          formData.addressType === type
                            ? 'border-[--brand] bg-[--brand-soft] text-[--brand]'
                            : 'border-[--line] bg-[--bg] text-[--ink-2]'
                        }`}
                      >
                        {type === 'HOME' ? (
                          <Home className="w-3.5 h-3.5" />
                        ) : type === 'WORK' ? (
                          <Briefcase className="w-3.5 h-3.5" />
                        ) : (
                          <MapPin className="w-3.5 h-3.5" />
                        )}
                        <span className="capitalize">{type.toLowerCase()}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                      Receiver&apos;s name <span className="text-[--danger]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      placeholder="e.g. Priya Sharma"
                      className="w-full min-h-[44px] px-3.5 bg-[--bg] border border-[--line] rounded-[--r-sm] text-sm text-[--ink] focus:outline-none focus:border-[--brand]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                      Phone number <span className="text-[--danger]">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="+91 98765 43210"
                      className="w-full min-h-[44px] px-3.5 bg-[--bg] border border-[--line] rounded-[--r-sm] text-sm text-[--ink] focus:outline-none focus:border-[--brand] tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                    6-digit PIN code <span className="text-[--danger]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      maxLength={6}
                      required
                      value={formData.pincode}
                      onChange={(e) =>
                        setFormData({ ...formData, pincode: e.target.value.replace(/\D/g, '') })
                      }
                      placeholder="e.g. 560103"
                      className="w-full min-h-[44px] px-3.5 bg-[--bg] border border-[--line] rounded-[--r-sm] text-sm font-semibold text-[--ink] focus:outline-none focus:border-[--brand] tabular-nums"
                    />
                    {isCheckingPincode && (
                      <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                        <Loader2 className="w-4 h-4 animate-spin text-[--brand]" />
                      </div>
                    )}
                  </div>

                  {formServiceability && (
                    <div
                      className={`mt-2 p-2.5 rounded-[--r-sm] text-xs font-semibold flex items-center gap-2 ${
                        formServiceability.isServiceable
                          ? 'bg-[--brand-soft] text-[--brand]'
                          : 'bg-amber-500/10 text-[--warn]'
                      }`}
                    >
                      {formServiceability.isServiceable ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{formServiceability.message}</span>
                    </div>
                  )}
                  {pincodeError && (
                    <p className="mt-1 text-xs text-[--danger] font-medium">{pincodeError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                    Flat / House / Building <span className="text-[--danger]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.houseFlat}
                    onChange={(e) => setFormData({ ...formData, houseFlat: e.target.value })}
                    placeholder="e.g. Flat 402, Lotus Apartments"
                    className="w-full min-h-[44px] px-3.5 bg-[--bg] border border-[--line] rounded-[--r-sm] text-sm text-[--ink] focus:outline-none focus:border-[--brand]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                    Street / Road / Area <span className="text-[--danger]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.apartmentStreet}
                    onChange={(e) => setFormData({ ...formData, apartmentStreet: e.target.value })}
                    placeholder="e.g. Green Glen Layout, Bellandur"
                    className="w-full min-h-[44px] px-3.5 bg-[--bg] border border-[--line] rounded-[--r-sm] text-sm text-[--ink] focus:outline-none focus:border-[--brand]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                      Locality
                    </label>
                    <input
                      type="text"
                      value={formData.areaLocality}
                      onChange={(e) => setFormData({ ...formData, areaLocality: e.target.value })}
                      placeholder="e.g. Outer Ring Road"
                      className="w-full min-h-[44px] px-3.5 bg-[--bg] border border-[--line] rounded-[--r-sm] text-sm text-[--ink] focus:outline-none focus:border-[--brand]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[--ink-2] mb-1">
                      Landmark
                    </label>
                    <input
                      type="text"
                      value={formData.landmark}
                      onChange={(e) => setFormData({ ...formData, landmark: e.target.value })}
                      placeholder="e.g. Near Central Mall"
                      className="w-full min-h-[44px] px-3.5 bg-[--bg] border border-[--line] rounded-[--r-sm] text-sm text-[--ink] focus:outline-none focus:border-[--brand]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="address-city-input"
                      className="block text-xs font-semibold text-[--ink-2] mb-1"
                    >
                      City
                    </label>
                    <input
                      id="address-city-input"
                      type="text"
                      required
                      value={formData.city}
                      onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                      placeholder="e.g. Patna"
                      className="w-full min-h-[44px] px-3.5 bg-[--bg] border border-[--line] rounded-[--r-sm] text-sm text-[--ink] focus:outline-none focus:border-[--brand]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="address-state-input"
                      className="block text-xs font-semibold text-[--ink-2] mb-1"
                    >
                      State
                    </label>
                    <input
                      id="address-state-input"
                      type="text"
                      required
                      value={formData.state}
                      onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                      placeholder="e.g. Bihar"
                      className="w-full min-h-[44px] px-3.5 bg-[--bg] border border-[--line] rounded-[--r-sm] text-sm text-[--ink] focus:outline-none focus:border-[--brand]"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer min-h-[40px]">
                  <input
                    type="checkbox"
                    checked={formData.isDefault}
                    onChange={(e) => setFormData({ ...formData, isDefault: e.target.checked })}
                    className="w-4 h-4 rounded accent-[--brand]"
                  />
                  <span className="text-xs font-semibold text-[--ink]">Set as default address</span>
                </label>

                <div className="pt-3 border-t border-[--line] flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setViewState('LIST')}
                    disabled={isSaving}
                    className="min-h-[44px] px-4 rounded-[--r-sm] text-xs font-semibold text-[--mut] hover:text-[--ink] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="min-h-[44px] px-6 rounded-[--r-md] text-xs font-semibold bg-[--brand] hover:opacity-95 text-[--on-brand] flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save address</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
