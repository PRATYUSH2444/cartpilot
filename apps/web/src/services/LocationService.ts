import { API_BASE } from '../config/api';
import { LocalityLabelInfo, ServiceabilityInfo } from '../types';

export interface RefinedGpsSample {
  latitude: number;
  longitude: number;
  accuracyM: number;
  timestamp: number;
}

export interface ResolvedLocationPayload {
  location: LocalityLabelInfo;
  serviceability: ServiceabilityInfo;
}

export interface ServiceHubSummary {
  storeId: string;
  name: string;
  city: string;
  isDefault: boolean;
  samplePincodes: string[];
}

export interface WaitlistJoinPayload {
  phone: string;
  email?: string;
  pincode: string;
  locality: string;
  city: string;
  state: string;
  lat?: number;
  lng?: number;
  consent?: boolean;
  consentTextVersion?: string;
}

export interface WaitlistJoinResult {
  success: boolean;
  status: 'created' | 'already_subscribed';
  waitlistCount: number;
  phoneMasked?: string;
  message: string;
}

export interface WaitlistStatusResult {
  isSubscribed: boolean;
  status: 'waiting' | 'notified' | 'not_subscribed';
  waitlistCount: number;
  phoneMasked?: string;
  locality?: string;
}

export class LocationService {
  private static sessionId: string = (() => {
    try {
      const stored = sessionStorage.getItem('cartpilot_session_id');
      if (stored) return stored;
      const created = 'cp_sess_' + Math.random().toString(36).substring(2, 10);
      sessionStorage.setItem('cartpilot_session_id', created);
      return created;
    } catch {
      return 'cp_sess_' + Date.now();
    }
  })();

  /**
   * Refined live browser geolocation using multi-sample watchPosition
   * Discards early inaccurate GPS samples and picks the highest confidence fix (lowest accuracy in meters).
   */
  public static async getRefinedCoordinates(
    onProgress?: (accuracyM: number, elapsedMs: number) => void
  ): Promise<RefinedGpsSample> {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      throw new Error('Geolocation is not supported by your browser');
    }

    return new Promise((resolve, reject) => {
      let bestSample: RefinedGpsSample | null = null;
      let watchId: number | null = null;
      let sampleCount = 0;
      let settled = false;
      const startTime = Date.now();

      const cleanup = () => {
        if (watchId !== null) {
          navigator.geolocation.clearWatch(watchId);
          watchId = null;
        }
      };

      const finish = () => {
        if (settled) return;
        settled = true;
        cleanup();
        if (bestSample) {
          resolve(bestSample);
        } else {
          // Single-shot fallback when watchPosition times out before emitting
          navigator.geolocation.getCurrentPosition(
            (pos) =>
              resolve({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracyM: pos.coords.accuracy,
                timestamp: pos.timestamp,
              }),
            (err) => reject(err || new Error('Unable to obtain reliable GPS coordinates')),
            { enableHighAccuracy: false, timeout: 4500, maximumAge: 60000 }
          );
        }
      };

      // Cap refinement window at 5.5s so laptops & indoor phones resolve briskly
      const timeoutId = setTimeout(finish, 5500);

      watchId = navigator.geolocation.watchPosition(
        (position) => {
          const sample: RefinedGpsSample = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyM: position.coords.accuracy,
            timestamp: position.timestamp,
          };

          sampleCount += 1;
          const elapsed = Date.now() - startTime;
          onProgress?.(sample.accuracyM, elapsed);

          // Update best sample if accuracy is higher (lower meter error)
          if (!bestSample || sample.accuracyM < bestSample.accuracyM) {
            bestSample = sample;
          }

          // Finish immediately on high-accuracy fix, or after brief 1.4s stabilization on Wi-Fi/cell fix
          if (
            sample.accuracyM <= 40 ||
            (sampleCount >= 2 && elapsed >= 1400 && sample.accuracyM <= 500)
          ) {
            clearTimeout(timeoutId);
            finish();
          }
        },
        (error) => {
          clearTimeout(timeoutId);
          cleanup();
          if (bestSample) {
            settled = true;
            resolve(bestSample);
          } else if (error?.code === 1) {
            settled = true;
            reject(error);
          } else {
            finish();
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 6500,
          maximumAge: 15000,
        }
      );
    });
  }

  /**
   * Resolves live coordinates or manual input via CartPilot API
   */
  public static async resolveLocation(
    params: {
      lat?: number;
      lng?: number;
      pincode?: string;
      placeId?: string;
      accuracyM?: number;
      source?: 'gps' | 'manual' | 'saved';
    },
    token?: string | null
  ): Promise<ResolvedLocationPayload> {
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const isTablet =
      typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1024;
    const device = isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop';

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}/location/resolve`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({
        ...params,
        sessionId: this.sessionId,
        device,
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error?.message || 'Failed to resolve location serviceability');
    }

    return data.data as ResolvedLocationPayload;
  }

  /**
   * Checks whether an authenticated shopper is already subscribed for a given PIN code
   */
  public static async getWaitlistStatus(
    pincode: string,
    token?: string | null
  ): Promise<WaitlistStatusResult> {
    if (!pincode || !/^[1-9][0-9]{5}$/.test(pincode.trim())) {
      return { isSubscribed: false, status: 'not_subscribed', waitlistCount: 0 };
    }
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(
      `${API_BASE}/location/waitlist/status?pincode=${encodeURIComponent(pincode.trim())}`,
      {
        headers,
        credentials: 'include',
      }
    );
    const data = await res.json();
    if (res.ok && data.success) {
      return data.data as WaitlistStatusResult;
    }
    return { isSubscribed: false, status: 'not_subscribed', waitlistCount: 0 };
  }

  /**
   * Subscribes user to the Coming Soon Area Waitlist
   */
  public static async joinWaitlist(
    payload: WaitlistJoinPayload,
    token?: string | null
  ): Promise<WaitlistJoinResult> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}/location/waitlist`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error?.message || 'Failed to join waitlist');
    }

    return data.data as WaitlistJoinResult;
  }

  /**
   * Area autocomplete search for Location Sheet
   */
  public static async autocompletePlaces(query: string): Promise<
    Array<{
      placeId: string;
      description: string;
      mainText: string;
      secondaryText: string;
      latitude?: number;
      longitude?: number;
    }>
  > {
    const clean = query.trim();
    if (clean.length < 2) return [];
    const res = await fetch(`${API_BASE}/location/autocomplete?q=${encodeURIComponent(clean)}`);
    const data = await res.json();
    if (res.ok && data.success && Array.isArray(data.data)) {
      return data.data;
    }
    return [];
  }

  /**
   * Geocodes an address/locality string for Location Sheet
   */
  public static async geocodePlace(
    query: string
  ): Promise<{ latitude: number; longitude: number; pincode?: string } | null> {
    const clean = query.trim();
    if (!clean) return null;
    const res = await fetch(`${API_BASE}/location/geocode?q=${encodeURIComponent(clean)}`);
    const data = await res.json();
    if (res.ok && data.success && data.data) {
      return data.data;
    }
    return null;
  }

  /**
   * Fetches active platform delivery service regions & scheduled slots
   */
  public static async getServiceInfo(): Promise<{
    enforcement: 'off' | 'report_only' | 'on';
    deliverySlots: any[];
    activeCities: string[];
    hubs: ServiceHubSummary[];
    totalActiveAreas: number;
    deliveryModel: string;
  }> {
    const res = await fetch(`${API_BASE}/location/service-info`);
    const data = await res.json();
    if (res.ok && data.success) {
      return {
        ...data.data,
        hubs: Array.isArray(data.data?.hubs) ? data.data.hubs : [],
      };
    }
    return {
      enforcement: 'on',
      deliverySlots: [],
      activeCities: [],
      hubs: [],
      totalActiveAreas: 0,
      deliveryModel: 'NEXT_DAY_SCHEDULED',
    };
  }
}
