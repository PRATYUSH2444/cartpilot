import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { MapsService } from './maps.service.js';
import { LocationService } from './location.service.js';
import {
  requireAuth,
  requireRole,
  authenticateOptional,
  AuthenticatedRequest,
} from '../../common/middleware/auth.js';
import { validateBody, validateParams } from '../../common/middleware/validate.js';
import { locationRateLimiter } from '../../common/middleware/rate-limiter.js';
import { ServiceAreaModel, StoreModel } from './models.js';

export const locationRouter = Router();

const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const ResolveLocationBodySchema = z
  .object({
    lat: z.union([z.number(), z.string()]).optional(),
    latitude: z.union([z.number(), z.string()]).optional(),
    lng: z.union([z.number(), z.string()]).optional(),
    longitude: z.union([z.number(), z.string()]).optional(),
    pincode: z.string().trim().max(12).optional(),
    placeId: z.string().trim().max(256).optional(),
    accuracyM: z.union([z.number(), z.string()]).optional(),
    source: z.enum(['gps', 'manual', 'ip', 'saved']).optional(),
    sessionId: z.string().trim().max(128).optional(),
    device: z.enum(['mobile', 'tablet', 'desktop']).optional(),
  })
  .passthrough();

const JoinWaitlistBodySchema = z
  .object({
    email: z.string().trim().email('Valid email address is required').optional(),
    pincode: z
      .string()
      .trim()
      .regex(PINCODE_REGEX, 'PIN code must be a valid 6-digit Indian postal code'),
    phone: z.string().trim().max(24).optional(),
    locality: z.string().trim().max(120).optional(),
    city: z.string().trim().max(120).optional(),
    state: z.string().trim().max(120).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    consent: z.boolean().optional(),
    consentTextVersion: z.string().trim().max(32).optional(),
  })
  .refine((data) => Boolean(data.phone?.trim() || data.email?.trim()), {
    message: 'Mobile number is required to join the waitlist',
    path: ['phone'],
  });

const AreaIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid service area ID format'),
});

const PincodeParamSchema = z.object({
  pincode: z.string().trim().regex(PINCODE_REGEX, 'Valid 6-digit PIN code is required'),
});

const ServiceAreaCreateSchema = z.object({
  pincode: z
    .string()
    .trim()
    .regex(PINCODE_REGEX, 'PIN code must be a valid 6-digit Indian postal code'),
  city: z.string().trim().min(1, 'City is required').max(120),
  state: z.string().trim().min(1, 'State is required').max(120),
  locality: z.string().trim().max(160).optional(),
  district: z.string().trim().max(120).optional(),
  type: z.enum(['pincode', 'city', 'locality', 'radius']).optional().default('pincode'),
  centre: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  radiusKm: z.number().min(1).max(200).optional(),
  status: z.enum(['active', 'planned', 'paused']).optional().default('active'),
  storeId: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(500).optional(),
});

const ServiceAreaUpdateSchema = ServiceAreaCreateSchema.partial();

const BulkServiceAreaSchema = z.object({
  areas: z.array(ServiceAreaCreateSchema).min(1, 'At least one service area is required').max(500),
});

const LocationSettingsSchema = z.object({
  enforcement: z.enum(['off', 'report_only', 'on']).optional(),
  allowBrowseWhenUnserviceable: z.boolean().optional(),
  minDemandDisplayThreshold: z.number().int().min(0).max(1000).optional(),
  deliverySlots: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        label: z.string().trim().min(1),
        cutoffTime: z.string().trim().min(1),
        startHour: z.number().int().min(0).max(23),
        endHour: z.number().int().min(0).max(23),
      })
    )
    .optional(),
});

/**
 * GET /api/v1/location/geocode
 */
locationRouter.get(
  '/geocode',
  locationRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = (req.query.q || req.query.address) as string;
      if (!query) {
        res
          .status(400)
          .json({ success: false, error: { message: 'Query parameter q or address is required' } });
        return;
      }

      const result = await MapsService.geocode(query);
      res.status(200).json({
        success: true,
        data: result
          ? {
              ...result,
              lat: result.lat ?? result.latitude,
              lng: result.lng ?? result.longitude,
            }
          : null,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/reverse-geocode
 */
locationRouter.get(
  '/reverse-geocode',
  locationRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lat = parseFloat((req.query.lat || req.query.latitude) as string);
      const lng = parseFloat((req.query.lng || req.query.longitude || req.query.lon) as string);

      if (isNaN(lat) || isNaN(lng)) {
        res.status(400).json({
          success: false,
          error: { message: 'Valid numeric lat and lng parameters are required' },
        });
        return;
      }

      const result = await MapsService.reverseGeocode(lat, lng);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/autocomplete
 */
locationRouter.get(
  '/autocomplete',
  locationRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = (req.query.q || req.query.input || '') as string;
      if (!input || input.trim().length < 2) {
        res.status(200).json({ success: true, data: [] });
        return;
      }

      const results = await MapsService.autocomplete(input);
      res.status(200).json({
        success: true,
        data: results,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/place-details
 */
locationRouter.get(
  '/place-details',
  locationRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const placeId = req.query.placeId as string;
      if (!placeId) {
        res.status(400).json({ success: false, error: { message: 'placeId is required' } });
        return;
      }

      const result = await MapsService.getPlaceDetails(placeId);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/location/resolve
 * Live resolution of GPS coordinates, manual address, or PIN code into
 * clean locality-level display strings & real-time serviceability verdict.
 */
locationRouter.post(
  '/resolve',
  locationRateLimiter,
  authenticateOptional,
  validateBody(ResolveLocationBodySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lat = parseFloat((req.body?.lat ?? req.body?.latitude) as string);
      const lng = parseFloat((req.body?.lng ?? req.body?.longitude) as string);
      const pincode = req.body?.pincode as string | undefined;
      const placeId = req.body?.placeId as string | undefined;
      const accuracyM = req.body?.accuracyM ? parseFloat(req.body.accuracyM) : undefined;
      const source = req.body?.source || 'manual';
      const sessionId = (req.body?.sessionId ||
        req.headers['x-session-id'] ||
        'session_' + Date.now()) as string;
      const device = (req.body?.device || 'mobile') as 'mobile' | 'tablet' | 'desktop';

      const userId = (req as AuthenticatedRequest).user?.userId;

      const resolved = await LocationService.resolveLocation({
        lat: isNaN(lat) ? undefined : lat,
        lng: isNaN(lng) ? undefined : lng,
        pincode: pincode?.trim(),
        placeId,
        accuracyM,
        source,
        sessionId,
        userId,
        device,
      });

      res.status(200).json({
        success: true,
        data: resolved,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST & GET /api/v1/location/serviceability (Compatibility endpoint)
 */
const handleServiceability = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const lat = parseFloat(
      (req.body?.lat ?? req.body?.latitude ?? req.query.lat ?? req.query.latitude) as string
    );
    const lng = parseFloat(
      (req.body?.lng ?? req.body?.longitude ?? req.query.lng ?? req.query.longitude) as string
    );
    const pincode = (req.body?.pincode ?? req.query.pincode) as string | undefined;

    const result = await MapsService.checkServiceability(
      isNaN(lat) ? undefined : lat,
      isNaN(lng) ? undefined : lng,
      pincode
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

locationRouter.get('/serviceability', locationRateLimiter, handleServiceability);
locationRouter.post('/serviceability', locationRateLimiter, handleServiceability);

/**
 * GET /api/v1/location/service-info
 * Returns live active delivery areas, cities, and scheduled slots
 */
locationRouter.get(
  '/service-info',
  locationRateLimiter,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [settings, activeAreas, activeStores] = await Promise.all([
        LocationService.getSettings(),
        ServiceAreaModel.find({ status: 'active' })
          .select('pincode city locality state type storeId')
          .lean(),
        StoreModel.find({ status: 'active' })
          .select('storeId name city serviceablePincodes isDefault')
          .sort({ isDefault: -1, createdAt: 1 })
          .lean(),
      ]);

      const activeCities = Array.from(
        new Set([...activeAreas.map((a) => a.city), ...activeStores.map((s) => s.city)])
      ).filter(Boolean);

      const hubs = activeStores.map((store) => {
        const areaPincodes = activeAreas
          .filter((a) => a.storeId === store.storeId || a.city === store.city)
          .map((a) => a.pincode);
        const samplePincodes = Array.from(
          new Set([...(store.serviceablePincodes || []), ...areaPincodes])
        )
          .filter(Boolean)
          .slice(0, 6);
        return {
          storeId: store.storeId,
          name: store.name,
          city: store.city || '',
          isDefault: Boolean(store.isDefault),
          samplePincodes,
        };
      });

      res.status(200).json({
        success: true,
        data: {
          enforcement: settings.enforcement,
          deliverySlots: settings.deliverySlots,
          minDemandDisplayThreshold: settings.minDemandDisplayThreshold,
          activeCities,
          hubs,
          totalActiveAreas: activeAreas.length,
          deliveryModel: 'NEXT_DAY_SCHEDULED',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/waitlist/status?pincode=...
 * Returns whether the current authenticated shopper is already on the waitlist for this PIN
 */
locationRouter.get(
  '/waitlist/status',
  locationRateLimiter,
  authenticateOptional,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pincode = String(req.query.pincode || '').trim();
      if (!PINCODE_REGEX.test(pincode)) {
        res.status(200).json({
          success: true,
          data: { isSubscribed: false, status: 'not_subscribed', waitlistCount: 0 },
        });
        return;
      }

      const userId = (req as AuthenticatedRequest).user?.userId;
      const result = await LocationService.getWaitlistStatus({ userId, pincode });
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/location/waitlist
 * Subscribes user to the "Coming Soon" notification list for unserviceable areas
 */
locationRouter.post(
  '/waitlist',
  locationRateLimiter,
  authenticateOptional,
  validateBody(JoinWaitlistBodySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        email,
        phone,
        pincode,
        locality,
        city,
        state,
        lat,
        lng,
        consent,
        consentTextVersion,
      } = req.body;
      const userId = (req as AuthenticatedRequest).user?.userId;

      const result = await LocationService.joinWaitlist({
        userId,
        email,
        phone,
        pincode,
        locality: locality || 'Your Area',
        city: city || 'Your City',
        state: state || 'India',
        lat,
        lng,
        consentGiven: consent,
        consentTextVersion,
      });

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ── Admin Protected Endpoints ──────────────────────────────────────────────────

/**
 * GET /api/v1/location/admin/areas
 */
locationRouter.get(
  '/admin/areas',
  requireAuth,
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { city, status, search } = req.query;
      const areas = await LocationService.listServiceAreas({
        city: city as string,
        status: status as string,
        search: search as string,
      });

      res.status(200).json({ success: true, data: areas });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/location/admin/areas
 */
locationRouter.post(
  '/admin/areas',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(ServiceAreaCreateSchema),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const area = await LocationService.createServiceArea({
        ...req.body,
        createdBy: req.user?.email,
      });

      res.status(201).json({ success: true, data: area });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PUT /api/v1/location/admin/areas/:id
 */
locationRouter.put(
  '/admin/areas/:id',
  requireAuth,
  requireRole('ADMIN'),
  validateParams(AreaIdParamSchema),
  validateBody(ServiceAreaUpdateSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const areaId = req.params.id as string;
      const area = await LocationService.updateServiceArea(areaId, req.body);
      res.status(200).json({ success: true, data: area });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * DELETE /api/v1/location/admin/areas/:id
 */
locationRouter.delete(
  '/admin/areas/:id',
  requireAuth,
  requireRole('ADMIN'),
  validateParams(AreaIdParamSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const areaId = req.params.id as string;
      const result = await LocationService.deleteServiceArea(areaId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/location/admin/areas/bulk
 */
locationRouter.post(
  '/admin/areas/bulk',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(BulkServiceAreaSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await LocationService.bulkImportServiceAreas(req.body.areas);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/admin/settings
 */
locationRouter.get(
  '/admin/settings',
  requireAuth,
  requireRole('ADMIN'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const settings = await LocationService.getSettings();
      res.status(200).json({ success: true, data: settings });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PUT /api/v1/location/admin/settings
 */
locationRouter.put(
  '/admin/settings',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(LocationSettingsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const settings = await LocationService.updateSettings(req.body);
      res.status(200).json({ success: true, data: settings });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/location/admin/demand-analytics
 */
locationRouter.get(
  '/admin/demand-analytics',
  requireAuth,
  requireRole('ADMIN'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const analytics = await LocationService.getDemandAnalytics();
      res.status(200).json({ success: true, data: analytics });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/location/admin/areas/:pincode/notify
 */
locationRouter.post(
  '/admin/areas/:pincode/notify',
  requireAuth,
  requireRole('ADMIN'),
  validateParams(PincodeParamSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pincode = req.params.pincode as string;
      const result = await LocationService.notifyWaitlistSubscribers(pincode);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);
