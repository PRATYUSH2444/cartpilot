import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
} from 'react';
import { UserAddress, ServiceabilityInfo, LocalityLabelInfo } from '../types';
import { API_BASE, connectRealtimeSocket, safeCloseSocket } from '../config/api';
import { useAuth } from './AuthContext';
import { LocationService, WaitlistJoinResult } from '../services/LocationService';
import { getShopperDisplayName } from '../utils/shopperDisplay';
import { toFriendlyError } from '../utils/friendlyError';

interface Coordinates {
  latitude: number;
  longitude: number;
}

export type LocationPermissionState = 'prompt' | 'granted' | 'denied' | 'unavailable';

export interface LocationContextType {
  currentLocation: LocalityLabelInfo | null;
  currentCoordinates: Coordinates | null;
  selectedAddress: UserAddress | null;
  savedAddresses: UserAddress[];
  serviceability: ServiceabilityInfo | null;
  isDetectingLocation: boolean;
  gpsAccuracyM: number | null;
  locationError: string | null;
  locationPermission: LocationPermissionState;
  isAddressModalOpen: boolean;
  isCelebrationBannerVisible: boolean;
  dismissCelebrationBanner: () => void;
  openAddressModal: () => void;
  closeAddressModal: () => void;
  detectCurrentLocation: () => Promise<UserAddress | null>;
  selectAddress: (address: UserAddress) => Promise<void>;
  setManualLocation: (
    latOrPin: number | string,
    lng?: number,
    addressInfo?: Partial<UserAddress>
  ) => Promise<UserAddress | null>;
  joinWaitlist: (
    params: { phone: string; email?: string; consent?: boolean } | string,
    phone?: string,
    consent?: boolean
  ) => Promise<WaitlistJoinResult>;
  refreshAddresses: () => Promise<void>;
}

const LocationContext = createContext<LocationContextType | undefined>(undefined);

const STORAGE_KEY = 'cartpilot_selected_address';
const COORDS_KEY = 'cartpilot_current_coords';
const SAVED_ADDRS_KEY = 'cartpilot_saved_addresses';
const CURRENT_LOC_KEY = 'cartpilot_current_locality';

export const LocationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { authFetch, token, user } = useAuth();

  const [currentCoordinates, setCurrentCoordinates] = useState<Coordinates | null>(() => {
    try {
      const stored = localStorage.getItem(COORDS_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const [currentLocation, setCurrentLocation] = useState<LocalityLabelInfo | null>(() => {
    try {
      const stored = localStorage.getItem(CURRENT_LOC_KEY);
      if (!stored) return null;
      const parsed = JSON.parse(stored) as LocalityLabelInfo;
      // Clear stale mis-labeled Patna entries (e.g. "Danapur" with urban 800xxx PIN other than 801503)
      if (
        parsed?.label &&
        /danapur/i.test(parsed.label) &&
        /^800\d{3}$/.test(parsed.pincode || '') &&
        parsed.pincode !== '801503'
      ) {
        localStorage.removeItem(CURRENT_LOC_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [selectedAddress, setSelectedAddress] = useState<UserAddress | null>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const [savedAddresses, setSavedAddresses] = useState<UserAddress[]>(() => {
    try {
      const local = localStorage.getItem(SAVED_ADDRS_KEY);
      return local ? JSON.parse(local) : [];
    } catch {
      return [];
    }
  });

  const [serviceability, setServiceability] = useState<ServiceabilityInfo | null>(null);
  const [isDetectingLocation, setIsDetectingLocation] = useState<boolean>(false);
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationPermission, setLocationPermission] = useState<LocationPermissionState>('prompt');
  const [isAddressModalOpen, setIsAddressModalOpen] = useState<boolean>(false);
  const [isCelebrationBannerVisible, setIsCelebrationBannerVisible] = useState<boolean>(false);

  // Check serviceability directly against backend resolve endpoint
  const checkServiceability = useCallback(
    async (lat?: number, lng?: number, pincode?: string) => {
      try {
        const resolved = await LocationService.resolveLocation(
          {
            lat,
            lng,
            pincode,
            source: lat && lng ? 'gps' : 'manual',
          },
          token
        );

        setServiceability(resolved.serviceability);
        if (resolved.location) {
          setCurrentLocation(resolved.location);
          localStorage.setItem(CURRENT_LOC_KEY, JSON.stringify(resolved.location));
        }
        return resolved.serviceability;
      } catch (e: any) {
        console.warn('Serviceability resolve failed:', e);
        return null;
      }
    },
    [token]
  );

  // Fetch saved addresses from server if authenticated
  const refreshAddresses = useCallback(async () => {
    if (!token || !user || !authFetch) {
      try {
        const local = localStorage.getItem(SAVED_ADDRS_KEY);
        if (local) setSavedAddresses(JSON.parse(local));
      } catch {}
      return;
    }

    try {
      const res = await authFetch(`${API_BASE}/addresses`);
      if (res.ok) {
        const data = await res.json();
        const addrs: UserAddress[] = data.data || [];
        setSavedAddresses(addrs);
        try {
          localStorage.setItem(SAVED_ADDRS_KEY, JSON.stringify(addrs));
        } catch {}

        if (!selectedAddress && addrs.length > 0) {
          const def = addrs.find((a) => a.isDefault) || addrs[0];
          if (def) {
            setSelectedAddress(def);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(def));
            checkServiceability(def.latitude, def.longitude, def.pincode);
          }
        }
      }
    } catch {
      // Quiet fallback
    }
  }, [authFetch, token, user, selectedAddress, checkServiceability]);

  /**
   * Refined live browser geolocation using multi-sample watchPosition
   */
  const detectCurrentLocation = useCallback(async (): Promise<UserAddress | null> => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setLocationPermission('unavailable');
      setLocationError('Geolocation is not supported by your browser');
      return null;
    }

    setIsDetectingLocation(true);
    setLocationError(null);

    try {
      // 1. Collect refined multi-sample GPS readings
      const sample = await LocationService.getRefinedCoordinates((acc) => {
        setGpsAccuracyM(Math.round(acc));
      });

      const lat = sample.latitude;
      const lng = sample.longitude;
      const coords = { latitude: lat, longitude: lng };

      setCurrentCoordinates(coords);
      setGpsAccuracyM(Math.round(sample.accuracyM));
      setLocationPermission('granted');
      localStorage.setItem(COORDS_KEY, JSON.stringify(coords));

      // 2. Resolve via live API with clean locality label builder
      const resolved = await LocationService.resolveLocation({
        lat,
        lng,
        accuracyM: sample.accuracyM,
        source: 'gps',
      });

      const loc = resolved.location;
      const serv = resolved.serviceability;

      setCurrentLocation(loc);
      setServiceability(serv);
      localStorage.setItem(CURRENT_LOC_KEY, JSON.stringify(loc));

      // 3. Assemble unified user address object (never mix city into apartmentStreet or locality into houseFlat)
      const detectedAddress: UserAddress = {
        _id: `gps_${Date.now()}`,
        userId: user?.id || 'guest',
        fullName: getShopperDisplayName(user?.name) || '',
        phone: user?.phone || '',
        houseFlat: loc.houseFlat || '',
        apartmentStreet: loc.street || loc.locality || '',
        areaLocality: loc.locality || '',
        landmark: '',
        city: loc.city,
        state: loc.state,
        pincode: loc.pincode,
        addressType: 'HOME',
        latitude: lat,
        longitude: lng,
        isDefault: true,
        isServiceable: serv.isServiceable,
      };

      setSelectedAddress(detectedAddress);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(detectedAddress));
      setIsDetectingLocation(false);
      return detectedAddress;
    } catch (err: any) {
      setIsDetectingLocation(false);
      if (err.code === 1) {
        setLocationPermission('denied');
        setLocationError('Location access is turned off. Search for your area or PIN instead.');
      } else if (err.code === 3) {
        setLocationError('Location took a bit too long. Search for your area or PIN instead.');
      } else if (err.code === 2) {
        setLocationPermission('unavailable');
        setLocationError('Location signal is unavailable here. Search for your area instead.');
      } else {
        setLocationError(
          toFriendlyError(err, "Couldn't detect your location. Search your area or PIN instead.")
        );
      }
      return null;
    }
  }, [user]);

  /**
   * Set manual location from search autocomplete or PIN code
   */
  const setManualLocation = useCallback(
    async (
      latOrPin: number | string,
      lng?: number,
      addressInfo?: Partial<UserAddress>
    ): Promise<UserAddress | null> => {
      setIsDetectingLocation(true);
      setLocationError(null);

      try {
        const isCoords = typeof latOrPin === 'number' && typeof lng === 'number';
        const resolved = await LocationService.resolveLocation({
          lat: isCoords ? (latOrPin as number) : undefined,
          lng: isCoords ? lng : undefined,
          pincode: !isCoords ? String(latOrPin).trim() : addressInfo?.pincode,
          source: 'manual',
        });

        const loc = resolved.location;
        const serv = resolved.serviceability;

        setCurrentLocation(loc);
        setServiceability(serv);
        localStorage.setItem(CURRENT_LOC_KEY, JSON.stringify(loc));

        if (loc.lat && loc.lng) {
          const coords = { latitude: loc.lat, longitude: loc.lng };
          setCurrentCoordinates(coords);
          localStorage.setItem(COORDS_KEY, JSON.stringify(coords));
        }

        const newAddr: UserAddress = {
          _id: addressInfo?._id || `manual_${Date.now()}`,
          userId: user?.id || 'guest',
          fullName: addressInfo?.fullName || getShopperDisplayName(user?.name) || '',
          phone: addressInfo?.phone || user?.phone || '',
          houseFlat: addressInfo?.houseFlat || loc.houseFlat || '',
          apartmentStreet: addressInfo?.apartmentStreet || loc.street || loc.locality || '',
          areaLocality: loc.locality || '',
          landmark: addressInfo?.landmark || '',
          city: loc.city,
          state: loc.state,
          pincode: loc.pincode,
          addressType: addressInfo?.addressType || 'HOME',
          latitude: loc.lat,
          longitude: loc.lng,
          isDefault: true,
          isServiceable: serv.isServiceable,
        };

        setSelectedAddress(newAddr);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newAddr));
        setIsDetectingLocation(false);
        return newAddr;
      } catch (err: any) {
        setIsDetectingLocation(false);
        setLocationError(
          toFriendlyError(err, "Couldn't check this location right now. Please try again.")
        );
        return null;
      }
    },
    [user]
  );

  /**
   * Select a saved address
   */
  const selectAddress = useCallback(
    async (addr: UserAddress) => {
      setSelectedAddress(addr);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(addr));

      if (addr.latitude && addr.longitude) {
        const coords = { latitude: addr.latitude, longitude: addr.longitude };
        setCurrentCoordinates(coords);
        localStorage.setItem(COORDS_KEY, JSON.stringify(coords));
        await checkServiceability(addr.latitude, addr.longitude, addr.pincode);
      } else if (addr.pincode) {
        await checkServiceability(undefined, undefined, addr.pincode);
      }
    },
    [checkServiceability]
  );

  /**
   * Join waitlist for unserviceable area
   */
  const joinWaitlist = useCallback(
    async (
      params: { phone: string; email?: string; consent?: boolean } | string,
      legacyPhone?: string,
      legacyConsent = true
    ): Promise<WaitlistJoinResult> => {
      if (!currentLocation && !selectedAddress) {
        throw new Error('Please select or detect your location first');
      }

      const rawPhone = typeof params === 'string' ? legacyPhone || '' : params.phone;
      const rawEmail = typeof params === 'string' ? params : params.email;
      const consentFlag = typeof params === 'string' ? legacyConsent : params.consent !== false;

      const cleanEmail = rawEmail?.trim() ? rawEmail.trim().toLowerCase() : undefined;

      const pincode = currentLocation?.pincode || selectedAddress?.pincode || '';
      const locality = currentLocation?.locality || selectedAddress?.areaLocality || 'Your Area';
      const city = currentLocation?.city || selectedAddress?.city || 'Your City';
      const state = currentLocation?.state || selectedAddress?.state || 'India';
      const lat = currentLocation?.lat ?? currentCoordinates?.latitude ?? selectedAddress?.latitude;
      const lng =
        currentLocation?.lng ?? currentCoordinates?.longitude ?? selectedAddress?.longitude;

      const res = await LocationService.joinWaitlist(
        {
          phone: rawPhone.trim(),
          ...(cleanEmail ? { email: cleanEmail } : {}),
          pincode,
          locality,
          city,
          state,
          ...(typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : {}),
          consent: consentFlag,
          consentTextVersion: 'v2.0-dpdp',
        },
        token
      );

      // Update waitlist count in state
      setServiceability((prev) => (prev ? { ...prev, waitlistCount: res.waitlistCount } : null));

      return res;
    },
    [currentLocation, selectedAddress, currentCoordinates, token]
  );

  // Real-time Serviceability updates via WebSocket (deferred to avoid React StrictMode mount/abort noise)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let isDisposed = false;
    const connectTimer = setTimeout(() => {
      if (isDisposed) return;
      try {
        ws = connectRealtimeSocket(token);

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            if (
              payload.event === 'location.serviceability.changed' ||
              payload.type === 'location.serviceability.changed'
            ) {
              const evtData = payload.data || {};
              const changedArea = evtData.area;
              const currentPin = currentLocation?.pincode || selectedAddress?.pincode;
              if (!currentPin) return;

              const action = evtData.action;
              const changedPin = changedArea?.pincode || evtData.pincode;
              const isBulkPinMatch =
                action === 'bulk_import' &&
                Array.isArray(evtData.pincodes) &&
                evtData.pincodes.includes(currentPin);

              if (changedPin === currentPin || isBulkPinMatch) {
                checkServiceability(
                  selectedAddress?.latitude ?? currentCoordinates?.latitude,
                  selectedAddress?.longitude ?? currentCoordinates?.longitude,
                  currentPin
                );
                if (
                  action === 'launched' ||
                  (changedArea?.status === 'active' && action !== 'deleted')
                ) {
                  setIsCelebrationBannerVisible(true);
                }
              }
            }
          } catch {}
        };
      } catch {}
    }, 30);

    return () => {
      isDisposed = true;
      clearTimeout(connectTimer);
      safeCloseSocket(ws);
    };
  }, [
    currentLocation?.pincode,
    selectedAddress?.pincode,
    selectedAddress?.latitude,
    selectedAddress?.longitude,
    currentCoordinates?.latitude,
    currentCoordinates?.longitude,
    token,
    checkServiceability,
  ]);

  // Initial load
  useEffect(() => {
    refreshAddresses();

    if (
      !currentLocation ||
      currentLocation.label === 'Current Location' ||
      currentLocation.label?.startsWith('GPS:') ||
      !selectedAddress
    ) {
      if (currentCoordinates?.latitude && currentCoordinates?.longitude) {
        checkServiceability(
          currentCoordinates.latitude,
          currentCoordinates.longitude,
          selectedAddress?.pincode
        );
      } else if (typeof navigator !== 'undefined' && navigator.permissions) {
        navigator.permissions
          .query({ name: 'geolocation' as PermissionName })
          .then((permissionStatus) => {
            setLocationPermission(permissionStatus.state as LocationPermissionState);
            if (permissionStatus.state === 'granted') {
              detectCurrentLocation();
            }
          })
          .catch(() => {});
      }
    } else if (!serviceability) {
      if (selectedAddress?.latitude && selectedAddress?.longitude) {
        checkServiceability(
          selectedAddress.latitude,
          selectedAddress.longitude,
          selectedAddress.pincode
        );
      } else if (selectedAddress?.pincode) {
        checkServiceability(undefined, undefined, selectedAddress.pincode);
      }
    }
  }, []);

  // Re-sync saved addresses cleanly once user session authenticates
  useEffect(() => {
    if (token && user?.id) {
      refreshAddresses();
    }
  }, [token, user?.id]);

  const openAddressModal = useCallback(() => setIsAddressModalOpen(true), []);
  const closeAddressModal = useCallback(() => setIsAddressModalOpen(false), []);
  const dismissCelebrationBanner = useCallback(() => setIsCelebrationBannerVisible(false), []);

  return (
    <LocationContext.Provider
      value={{
        currentLocation,
        currentCoordinates,
        selectedAddress,
        savedAddresses,
        serviceability,
        isDetectingLocation,
        gpsAccuracyM,
        locationError,
        locationPermission,
        isAddressModalOpen,
        isCelebrationBannerVisible,
        dismissCelebrationBanner,
        openAddressModal,
        closeAddressModal,
        detectCurrentLocation,
        selectAddress,
        setManualLocation,
        joinWaitlist,
        refreshAddresses,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export const useLocation = (): LocationContextType => {
  const context = useContext(LocationContext);
  if (!context) {
    throw new Error('useLocation must be used within a LocationProvider');
  }
  return context;
};
