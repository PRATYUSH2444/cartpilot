import { env } from '../../config/env.config.js';
import { logger } from '../../common/logging/logger.js';
import { GeocodeCacheModel } from './models.js';
import { buildLocalityLabel } from './label-builder.js';
import { PricingService } from '../pricing/pricing.service.js';
import { httpRequest } from '../../common/http/http-client.js';

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  lat?: number;
  lng?: number;
  formattedAddress: string;
  houseFlat?: string;
  street?: string;
  locality?: string;
  city?: string;
  district?: string;
  state?: string;
  pincode?: string;
  country?: string;
  placeId?: string;
  source: 'google' | 'openstreetmap' | 'cache';
  label?: string;
  subLabel?: string;
}

export interface PlaceAutocompleteItem {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
  latitude?: number;
  longitude?: number;
}

export interface ServiceabilityCheckResult {
  isServiceable: boolean;
  distanceKm: number;
  estimatedMinutes: number;
  deliveryFeePaise: number;
  freeDeliveryThresholdPaise: number;
  message: string;
  pincode?: string;
  nearestMerchant?: {
    id: string;
    businessName: string;
    distanceKm: number;
  };
}

export class MapsService {
  public static extractOsmIndianAddress(
    addr: Record<string, any>,
    displayName: string = ''
  ): {
    houseFlat: string;
    street: string;
    locality: string;
    city: string;
    district: string;
    state: string;
    pincode: string;
  } {
    const houseFlat = String(addr.house_number || addr.building || '').trim();
    const street = String(addr.road || addr.street || addr.pedestrian || addr.quarter || '').trim();
    const locality = String(
      addr.neighbourhood ||
        addr.suburb ||
        addr.residential ||
        addr.quarter ||
        addr.city_district ||
        addr.subdivision ||
        addr.village ||
        addr.road ||
        ''
    ).trim();
    const district = String(addr.state_district || addr.county || '').trim();
    const state = String(addr.state || '').trim();
    const pincode = String(addr.postcode || '').trim();

    let city = String(
      addr.city || addr.town || addr.village || addr.municipality || addr.state_district || ''
    ).trim();

    // OSM India frequently labels urban Patna neighborhoods (8000xx) under nearby sub-town "Danapur" or "Patna Rural".
    // Prefer state_district ("Patna") when postal code belongs to central Patna (800xxx) or displayName places it in Patna.
    if (addr.state_district) {
      const sd = String(addr.state_district).trim();
      const isPatnaDistrict = /^patna$/i.test(sd);
      const isSubTownOverride =
        /danapur|phulwari|patna rural|bihta|fatuha/i.test(city) &&
        pincode !== '801503' &&
        (/^800\d{3}$/.test(pincode) || /\bpatna\b/i.test(displayName));
      const isRuralCountyCity = Boolean(
        city && sd && city.toLowerCase() === `${sd.toLowerCase()} rural`
      );
      if ((isPatnaDistrict && isSubTownOverride) || isRuralCountyCity) {
        city = sd;
      }
    }

    return { houseFlat, street, locality, city, district, state, pincode };
  }

  /**
   * Geocodes an address, place name, or PIN code into geographic coordinates.
   * Caches results in MongoDB with 30-day TTL to avoid repeated external API requests.
   */
  public static async geocode(query: string): Promise<GeocodeResult | null> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return null;

    const cacheKey = `geo_v2:${cleanQuery.toLowerCase()}`;

    // 0. Check TTL-indexed MongoDB cache
    try {
      const cached = await GeocodeCacheModel.findOne({ key: cacheKey }).lean();
      if (cached && cached.normalisedResult) {
        const norm = cached.normalisedResult as any;
        return {
          ...(norm as GeocodeResult),
          lat: norm.lat ?? norm.latitude,
          lng: norm.lng ?? norm.longitude,
          source: 'cache',
        };
      }
    } catch {
      // Non-fatal cache lookup miss
    }

    let result: GeocodeResult | null = null;

    // 1. Google Maps Platform Geocoding API if configured
    if (env.GOOGLE_MAPS_API_KEY && env.GOOGLE_MAPS_API_KEY !== 'your_google_maps_key_here') {
      try {
        const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(cleanQuery)}&components=country:IN&key=${env.GOOGLE_MAPS_API_KEY}`;
        const res = await httpRequest(url, {
          timeoutMs: 8000,
          retries: 1,
          serviceName: 'google-maps-geocode',
        });
        if (res.ok) {
          const data = (await res.json()) as any;
          if (data.results && data.results.length > 0) {
            const first = data.results[0];
            const loc = first.geometry.location;
            const components = first.address_components || [];

            let houseFlat = '';
            let street = '';
            let locality = '';
            let city = '';
            let district = '';
            let state = '';
            let pincode = '';
            let country = 'India';

            components.forEach((c: any) => {
              if (c.types.includes('street_number')) houseFlat = c.long_name;
              if (c.types.includes('route')) street = c.long_name;
              if (
                c.types.includes('sublocality') ||
                c.types.includes('neighborhood') ||
                c.types.includes('sublocality_level_1')
              ) {
                locality = c.long_name;
              }
              if (c.types.includes('locality')) city = c.long_name;
              if (c.types.includes('administrative_area_level_2')) district = c.long_name;
              if (c.types.includes('administrative_area_level_1')) state = c.long_name;
              if (c.types.includes('postal_code')) pincode = c.long_name;
              if (c.types.includes('country')) country = c.long_name;
            });

            const labels = buildLocalityLabel(
              {
                houseFlat,
                street,
                locality,
                city,
                district,
                state,
                pincode,
                country,
                rawFormatted: first.formatted_address,
              },
              first.formatted_address
            );

            result = {
              latitude: loc.lat,
              longitude: loc.lng,
              lat: loc.lat,
              lng: loc.lng,
              formattedAddress: first.formatted_address,
              houseFlat,
              street,
              locality: labels.locality,
              city: labels.city,
              district: labels.district,
              state: labels.state,
              pincode: labels.pincode,
              country,
              placeId: first.place_id,
              source: 'google',
              label: labels.label,
              subLabel: labels.subLabel,
            };
          }
        }
      } catch (err) {
        logger.warn({ err }, 'Google Maps Geocoding failed, trying OpenStreetMap');
      }
    }

    // 2. OpenStreetMap Nominatim with India country filter
    if (!result) {
      try {
        const osmUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cleanQuery)}&countrycodes=in&format=json&addressdetails=1&limit=1`;
        const res = await httpRequest(osmUrl, {
          headers: {
            'User-Agent': 'SMARTCART-AgenticCommerce/1.0',
          },
          timeoutMs: 4000,
          retries: 0,
          serviceName: 'osm-nominatim-search',
        });

        if (res.ok) {
          const list = (await res.json()) as any[];
          if (list && list.length > 0) {
            const item = list[0];
            const addr = item.address || {};
            const { houseFlat, street, locality, city, district, state, pincode } =
              MapsService.extractOsmIndianAddress(addr, item.display_name || '');

            const labels = buildLocalityLabel(
              {
                houseFlat,
                street,
                locality,
                city,
                district,
                state,
                pincode,
                country: addr.country || 'India',
                rawFormatted: item.display_name,
              },
              item.display_name
            );

            const parsedLat = parseFloat(item.lat);
            const parsedLon = parseFloat(item.lon);
            result = {
              latitude: parsedLat,
              longitude: parsedLon,
              lat: parsedLat,
              lng: parsedLon,
              formattedAddress: item.display_name,
              houseFlat: addr.house_number || addr.building || '',
              street: addr.road || addr.street || '',
              locality: labels.locality,
              city: labels.city,
              district: labels.district,
              state: labels.state,
              pincode: labels.pincode,
              country: addr.country || 'India',
              placeId: item.place_id?.toString(),
              source: 'openstreetmap',
              label: labels.label,
              subLabel: labels.subLabel,
            };
          }
        }
      } catch (err) {
        logger.warn({ err, cleanQuery }, 'OpenStreetMap Nominatim geocoding failed');
      }
    }

    // 3. Spatial DB Lookup against active Service Areas & Dark Stores (zero-network resilience)
    if (!result) {
      try {
        const { ServiceAreaModel, StoreModel } = await import('./models.js');
        const normalizedQ = cleanQuery
          .toLowerCase()
          .replace(/\bbangalore\b/g, 'bengaluru')
          .replace(/[^a-z0-9\s]/g, ' ');
        const qTokens = normalizedQ
          .split(/\s+/)
          .map((t) => t.trim())
          .filter((t) => t.length >= 3);
        const pinMatch = cleanQuery.match(/\b(\d{6})\b/);

        const areas = await ServiceAreaModel.find({ status: 'active' }).lean();

        // When query specifies a 6-digit PIN code, only resolve via exact active PIN match
        // so out-of-zone PINs (e.g. 500088, 999999) are never falsely snapped to a hub.
        if (pinMatch) {
          const exactPinArea = areas.find(
            (a) =>
              String(a.pincode || '') === pinMatch[1] &&
              typeof a.centre?.lat === 'number' &&
              typeof a.centre?.lng === 'number'
          );
          if (exactPinArea) {
            const labels = buildLocalityLabel({
              locality: exactPinArea.locality || '',
              city: exactPinArea.city || '',
              district: exactPinArea.district || exactPinArea.city || '',
              state: exactPinArea.state || '',
              pincode: exactPinArea.pincode || '',
            });
            return {
              latitude: exactPinArea.centre!.lat,
              longitude: exactPinArea.centre!.lng,
              lat: exactPinArea.centre!.lat,
              lng: exactPinArea.centre!.lng,
              formattedAddress: labels.fullCleanAddress,
              locality: labels.locality,
              city: labels.city,
              district: labels.district,
              state: labels.state,
              pincode: labels.pincode,
              country: 'India',
              source: 'cache',
              label: labels.label,
              subLabel: labels.subLabel,
            };
          }
          return null;
        }

        let bestArea: any = null;
        let bestScore = 0;

        for (const a of areas) {
          if (typeof a.centre?.lat !== 'number' || typeof a.centre?.lng !== 'number') continue;
          let score = 0;
          const loc = String(a.locality || '').toLowerCase();
          const city = String(a.city || '')
            .toLowerCase()
            .replace(/\bbangalore\b/g, 'bengaluru');
          const dist = String(a.district || '').toLowerCase();

          for (const tok of qTokens) {
            if (loc && loc.includes(tok)) score += 4;
            else if (city && city.includes(tok)) score += 2;
            else if (dist && dist.includes(tok)) score += 1;
          }
          if (score > bestScore) {
            bestScore = score;
            bestArea = a;
          }
        }

        if (bestArea && bestScore > 0) {
          const labels = buildLocalityLabel({
            locality: bestArea.locality || '',
            city: bestArea.city || '',
            district: bestArea.district || bestArea.city || '',
            state: bestArea.state || '',
            pincode: bestArea.pincode || '',
          });
          return {
            latitude: bestArea.centre.lat,
            longitude: bestArea.centre.lng,
            lat: bestArea.centre.lat,
            lng: bestArea.centre.lng,
            formattedAddress: labels.fullCleanAddress,
            locality: labels.locality,
            city: labels.city,
            district: labels.district,
            state: labels.state,
            pincode: labels.pincode,
            country: 'India',
            source: 'cache',
            label: labels.label,
            subLabel: labels.subLabel,
          };
        }

        const stores = await StoreModel.find({ status: 'active' }).lean();
        for (const s of stores) {
          if (typeof s.lat !== 'number' || typeof s.lng !== 'number') continue;
          const storeCity = String(s.city || '')
            .toLowerCase()
            .replace(/\bbangalore\b/g, 'bengaluru');
          if (storeCity && qTokens.some((tok) => tok === storeCity)) {
            const labels = buildLocalityLabel({
              locality: (String(s.address || '').split(',')[0] || '').trim(),
              city: s.city || '',
              district: s.city || '',
              state: s.state || '',
            });
            return {
              latitude: s.lat,
              longitude: s.lng,
              lat: s.lat,
              lng: s.lng,
              formattedAddress: labels.fullCleanAddress,
              locality: labels.locality,
              city: labels.city,
              district: labels.district,
              state: labels.state,
              pincode: labels.pincode,
              country: 'India',
              source: 'cache',
              label: labels.label,
              subLabel: labels.subLabel,
            };
          }
        }
      } catch {
        // Non-fatal DB geocoding fallback
      }
    }

    // Cache valid external result in MongoDB
    if (result) {
      try {
        await GeocodeCacheModel.updateOne(
          { key: cacheKey },
          { $set: { normalisedResult: result, provider: result.source, createdAt: new Date() } },
          { upsert: true }
        );
      } catch {
        // Non-fatal cache write failure
      }
    }

    return result;
  }

  /**
   * Reverse-geocodes latitude and longitude coordinates into a human-readable address.
   * Returns locality-friendly labels with granular unit details (tower, flat, floor) stripped.
   */
  public static async reverseGeocode(lat: number, lng: number): Promise<GeocodeResult | null> {
    if (isNaN(lat) || isNaN(lng)) return null;

    // Cache key rounded to ~4 decimal places (~11m precision)
    const latRounded = Math.round(lat * 10000) / 10000;
    const lngRounded = Math.round(lng * 10000) / 10000;
    const cacheKey = `rev_v2:${latRounded},${lngRounded}`;

    try {
      const cached = await GeocodeCacheModel.findOne({ key: cacheKey }).lean();
      if (cached && cached.normalisedResult) {
        const norm = cached.normalisedResult as any;
        return {
          ...(norm as GeocodeResult),
          lat: norm.lat ?? norm.latitude,
          lng: norm.lng ?? norm.longitude,
          source: 'cache',
        };
      }
    } catch {
      // Non-fatal cache lookup miss
    }

    let result: GeocodeResult | null = null;

    // 1. Google Maps Platform Reverse Geocoding if key configured
    if (env.GOOGLE_MAPS_API_KEY && env.GOOGLE_MAPS_API_KEY !== 'your_google_maps_key_here') {
      try {
        const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${env.GOOGLE_MAPS_API_KEY}`;
        const res = await httpRequest(url, {
          timeoutMs: 8000,
          retries: 1,
          serviceName: 'google-maps-reverse',
        });
        if (res.ok) {
          const data = (await res.json()) as any;
          if (data.results && data.results.length > 0) {
            const first = data.results[0];
            const components = first.address_components || [];

            let houseFlat = '';
            let street = '';
            let locality = '';
            let city = '';
            let district = '';
            let state = '';
            let pincode = '';
            let country = 'India';

            components.forEach((c: any) => {
              if (c.types.includes('street_number')) houseFlat = c.long_name;
              if (c.types.includes('route')) street = c.long_name;
              if (
                c.types.includes('sublocality') ||
                c.types.includes('neighborhood') ||
                c.types.includes('sublocality_level_1')
              ) {
                locality = c.long_name;
              }
              if (c.types.includes('locality')) city = c.long_name;
              if (c.types.includes('administrative_area_level_2')) district = c.long_name;
              if (c.types.includes('administrative_area_level_1')) state = c.long_name;
              if (c.types.includes('postal_code')) pincode = c.long_name;
              if (c.types.includes('country')) country = c.long_name;
            });

            const labels = buildLocalityLabel(
              {
                houseFlat,
                street,
                locality,
                city,
                district,
                state,
                pincode,
                country,
                rawFormatted: first.formatted_address,
              },
              first.formatted_address
            );

            result = {
              latitude: lat,
              longitude: lng,
              lat,
              lng,
              formattedAddress: first.formatted_address,
              houseFlat,
              street,
              locality: labels.locality,
              city: labels.city,
              district: labels.district,
              state: labels.state,
              pincode: labels.pincode,
              country,
              placeId: first.place_id,
              source: 'google',
              label: labels.label,
              subLabel: labels.subLabel,
            };
          }
        }
      } catch (err) {
        logger.warn({ err, lat, lng }, 'Google Maps Reverse Geocoding failed, falling back to OSM');
      }
    }

    // 2. OpenStreetMap Nominatim
    if (!result) {
      try {
        const osmUrl = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1&zoom=18`;
        const res = await httpRequest(osmUrl, {
          headers: {
            'User-Agent': 'SMARTCART-AgenticCommerce/1.0',
          },
          timeoutMs: 4000,
          retries: 0,
          serviceName: 'osm-nominatim-reverse',
        });

        if (res.ok) {
          const item = (await res.json()) as any;
          if (item && item.lat && item.lon) {
            const addr = item.address || {};
            const { houseFlat, street, locality, city, district, state, pincode } =
              MapsService.extractOsmIndianAddress(addr, item.display_name || '');

            const labels = buildLocalityLabel(
              {
                houseFlat,
                street,
                locality,
                city,
                district,
                state,
                pincode,
                country: addr.country || 'India',
                rawFormatted: item.display_name,
              },
              item.display_name
            );

            const parsedLat = parseFloat(item.lat);
            const parsedLon = parseFloat(item.lon);
            result = {
              latitude: parsedLat,
              longitude: parsedLon,
              lat: parsedLat,
              lng: parsedLon,
              formattedAddress: item.display_name,
              houseFlat,
              street,
              locality: labels.locality,
              city: labels.city,
              district: labels.district,
              state: labels.state,
              pincode: labels.pincode,
              country: addr.country || 'India',
              placeId: item.place_id?.toString(),
              source: 'openstreetmap',
              label: labels.label,
              subLabel: labels.subLabel,
            };
          }
        }
      } catch (err) {
        logger.warn({ err, lat, lng }, 'Reverse geocoding failed');
      }
    }

    // 3. BigDataCloud secondary free reverse geocoder (when Google & OSM are unavailable/rate-limited)
    if (!result) {
      try {
        const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`;
        const res = await httpRequest(bdcUrl, {
          timeoutMs: 5000,
          retries: 0,
          serviceName: 'bigdatacloud-reverse',
        });
        if (res.ok) {
          const item = (await res.json()) as any;
          const locality = item.locality || item.localityInfo?.administrative?.[3]?.name || '';
          let city = item.city || item.localityInfo?.administrative?.[2]?.name || '';
          const state = item.principalSubdivision || '';
          const pincode = item.postcode || '';
          if (
            /danapur|patna rural/i.test(city) &&
            /^800\d{3}$/.test(pincode) &&
            pincode !== '801503'
          ) {
            city = 'Patna';
          }
          if (locality || city) {
            const labels = buildLocalityLabel({
              locality,
              city,
              district: item.localityInfo?.administrative?.[2]?.name || '',
              state,
              pincode,
              country: item.countryName || 'India',
            });
            result = {
              latitude: lat,
              longitude: lng,
              lat,
              lng,
              formattedAddress:
                labels.fullCleanAddress || [locality, city, state].filter(Boolean).join(', '),
              locality: labels.locality,
              city: labels.city,
              district: labels.district,
              state: labels.state,
              pincode: labels.pincode,
              country: item.countryName || 'India',
              source: 'openstreetmap',
              label: labels.label,
              subLabel: labels.subLabel,
            };
          }
        }
      } catch (err) {
        logger.warn({ err, lat, lng }, 'BigDataCloud reverse geocoding fallback failed');
      }
    }

    // 4. Spatial DB Triangulation against active Dark Stores & Service Areas (zero-network resilience)
    if (!result) {
      try {
        const { ServiceAreaModel, StoreModel } = await import('./models.js');
        const [areas, stores] = await Promise.all([
          ServiceAreaModel.find({ status: 'active' }).lean(),
          StoreModel.find({ status: 'active' }).lean(),
        ]);

        let bestArea: any = null;
        let bestAreaDist = Infinity;
        for (const a of areas) {
          if (a.centre?.lat && a.centre?.lng) {
            const d = this.calculateDistanceKm(lat, lng, a.centre.lat, a.centre.lng);
            if (d < bestAreaDist && d <= Math.max(a.radiusKm || 18, 25)) {
              bestAreaDist = d;
              bestArea = a;
            }
          }
        }

        let bestStore: any = null;
        let bestStoreDist = Infinity;
        for (const s of stores) {
          if (typeof s.lat === 'number' && typeof s.lng === 'number') {
            const d = this.calculateDistanceKm(lat, lng, s.lat, s.lng);
            if (d < bestStoreDist && d <= Math.max(s.serviceRadiusKm || 25, 45)) {
              bestStoreDist = d;
              bestStore = s;
            }
          }
        }

        if (bestArea || bestStore) {
          const areaLocality =
            bestArea?.locality ||
            (bestStore?.address ? (String(bestStore.address).split(',')[0] ?? '').trim() : '');
          const areaCity = bestArea?.city || bestStore?.city || '';
          const areaState = bestArea?.state || bestStore?.state || '';
          const areaPin = bestArea?.pincode || '';
          const labels = buildLocalityLabel({
            locality: areaLocality,
            city: areaCity,
            district: bestArea?.district || areaCity,
            state: areaState,
            pincode: areaPin,
          });
          result = {
            latitude: lat,
            longitude: lng,
            lat,
            lng,
            formattedAddress: labels.fullCleanAddress,
            locality: labels.locality,
            city: labels.city,
            district: labels.district,
            state: labels.state,
            pincode: labels.pincode,
            country: 'India',
            source: 'cache',
            label: labels.label,
            subLabel: labels.subLabel,
          };
        }
      } catch {
        // Non-fatal DB spatial fallback
      }
    }

    // Last-resort formatted coordinates (never persisted into GeocodeCacheModel)
    if (!result) {
      const latHem = `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? 'N' : 'S'}`;
      const lngHem = `${Math.abs(lng).toFixed(3)}°${lng >= 0 ? 'E' : 'W'}`;
      return {
        latitude: lat,
        longitude: lng,
        lat,
        lng,
        formattedAddress: `Pinned Location (${latHem}, ${lngHem})`,
        locality: 'Pinned Location',
        city: '',
        district: '',
        state: '',
        pincode: '',
        country: 'India',
        source: 'openstreetmap',
        label: `Pinned Location (${latHem}, ${lngHem})`,
        subLabel: 'Enter 6-digit PIN for exact area verification',
      };
    }

    // Write verified locality result to cache
    if (result && result.locality && result.locality !== 'Current Location') {
      try {
        await GeocodeCacheModel.updateOne(
          { key: cacheKey },
          { $set: { normalisedResult: result, provider: result.source, createdAt: new Date() } },
          { upsert: true }
        );
      } catch {
        // Non-fatal cache write failure
      }
    }

    return result;
  }

  /**
   * Autocomplete search for address and landmark suggestions across India
   */
  public static async autocomplete(query: string): Promise<PlaceAutocompleteItem[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery || cleanQuery.length < 2) return [];

    // 1. Google Places Autocomplete if configured
    if (env.GOOGLE_MAPS_API_KEY && env.GOOGLE_MAPS_API_KEY !== 'your_google_maps_key_here') {
      try {
        const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(cleanQuery)}&components=country:in&key=${env.GOOGLE_MAPS_API_KEY}`;
        const res = await httpRequest(url, {
          timeoutMs: 6000,
          retries: 1,
          serviceName: 'google-places-autocomplete',
        });
        if (res.ok) {
          const data = (await res.json()) as any;
          if (data.predictions && data.predictions.length > 0) {
            return data.predictions.map((p: any) => ({
              placeId: p.place_id,
              description: p.description,
              mainText: p.structured_formatting?.main_text || p.description,
              secondaryText: p.structured_formatting?.secondary_text || '',
            }));
          }
        }
      } catch (err) {
        logger.warn({ err, cleanQuery }, 'Google Places autocomplete failed, falling back to OSM');
      }
    }

    // 2. OpenStreetMap Nominatim fallback
    try {
      const osmUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cleanQuery)}&countrycodes=in&format=json&addressdetails=1&limit=6`;
      const res = await httpRequest(osmUrl, {
        headers: {
          'User-Agent': 'SMARTCART-AgenticCommerce/1.0',
        },
        timeoutMs: 6000,
        retries: 1,
        serviceName: 'osm-nominatim-autocomplete',
      });

      if (res.ok) {
        const list = (await res.json()) as any[];
        if (list && list.length > 0) {
          return list.map((item) => {
            const parts = item.display_name.split(',');
            const mainText = parts[0]?.trim() || item.name || cleanQuery;
            const secondaryText = parts.slice(1, 4).join(',').trim();
            return {
              placeId: item.place_id?.toString() || `osm_${item.lat}_${item.lon}`,
              description: item.display_name,
              mainText,
              secondaryText,
              latitude: parseFloat(item.lat),
              longitude: parseFloat(item.lon),
            };
          });
        }
      }
    } catch (err) {
      logger.warn({ err, cleanQuery }, 'OSM autocomplete fallback failed');
    }

    return [];
  }

  /**
   * Resolves a placeId into exact coordinates and components.
   */
  public static async getPlaceDetails(placeId: string): Promise<GeocodeResult | null> {
    if (!placeId) return null;

    if (
      env.GOOGLE_MAPS_API_KEY &&
      env.GOOGLE_MAPS_API_KEY !== 'your_google_maps_key_here' &&
      !placeId.startsWith('osm_')
    ) {
      try {
        const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&key=${env.GOOGLE_MAPS_API_KEY}`;
        const res = await httpRequest(url, {
          timeoutMs: 8000,
          retries: 1,
          serviceName: 'google-place-details',
        });
        if (res.ok) {
          const data = (await res.json()) as any;
          if (data.result?.geometry?.location) {
            const loc = data.result.geometry.location;
            return await this.reverseGeocode(loc.lat, loc.lng);
          }
        }
      } catch (err) {
        logger.warn({ err, placeId }, 'Google Place details failed');
      }
    }

    return null;
  }

  /**
   * Haversine formula to compute distance between two coordinates in kilometers.
   */
  public static calculateDistanceKm(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number {
    const R = 6371; // Earth's mean radius in km
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return parseFloat((R * c).toFixed(2));
  }

  /**
   * Compatibility wrapper for checking serviceability (delegates to dynamic database configuration)
   */
  public static async checkServiceability(
    customerLat?: number,
    customerLng?: number,
    pincode?: string
  ): Promise<ServiceabilityCheckResult> {
    // Dynamically check against active service areas and stores
    try {
      const { LocationService } = await import('./location.service.js');
      const resolved = await LocationService.resolveLocation({
        lat: customerLat,
        lng: customerLng,
        pincode,
        source: 'manual',
      });

      const distKm = resolved.serviceability.distanceKm || 0;
      const estimatedMinutes = resolved.serviceability.isServiceable
        ? distKm > 3
          ? Math.min(45, Math.round(20 + (distKm - 3) * 2.5))
          : 20
        : 0;

      return {
        isServiceable: resolved.serviceability.isServiceable,
        distanceKm: distKm,
        estimatedMinutes,
        deliveryFeePaise: PricingService.STANDARD_DELIVERY_FEE_PAISE,
        freeDeliveryThresholdPaise: PricingService.FREE_DELIVERY_THRESHOLD_PAISE,
        pincode: resolved.location.pincode || pincode,
        message: resolved.serviceability.message,
      };
    } catch (err) {
      logger.warn(
        { err, customerLat, customerLng, pincode },
        'Serviceability check failed; failing closed'
      );
      return {
        isServiceable: false,
        distanceKm: 0,
        estimatedMinutes: 0,
        deliveryFeePaise: PricingService.STANDARD_DELIVERY_FEE_PAISE,
        freeDeliveryThresholdPaise: PricingService.FREE_DELIVERY_THRESHOLD_PAISE,
        pincode,
        message: 'Unable to verify delivery serviceability for this location right now.',
      };
    }
  }
}
