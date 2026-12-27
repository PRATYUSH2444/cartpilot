import { DELIVERY_SLOTS, type DeliverySlotDefinition } from './deliverySlots';

export interface DeliveryHubArea {
  storeId: string;
  city: string;
  regionLabel: string;
  hubName: string;
  pincodes: string[];
}

/**
 * Authoritative regional dark-store hubs & serviceable pincodes matching
 * CORE_DARK_STORES in apps/api/src/database/seed.ts.
 */
export const DELIVERY_HUB_AREAS: DeliveryHubArea[] = [
  {
    storeId: 'store_patna_01',
    city: 'Patna',
    regionLabel: 'Patna',
    hubName: 'SMARTCART Central Facility Hub',
    pincodes: ['800001', '800004', '800013', '800014', '800016', '800020', '801503'],
  },
  {
    storeId: 'store_ncr_01',
    city: 'Greater Noida',
    regionLabel: 'Greater Noida',
    hubName: 'SMARTCART NCR Dark-Store Hub',
    pincodes: ['201308', '201301', '201305', '201310', '201009'],
  },
  {
    storeId: 'store_blr_01',
    city: 'Bengaluru',
    regionLabel: 'Bengaluru',
    hubName: 'SMARTCART Bengaluru Tech-Corridor Hub',
    pincodes: ['560038', '560103', '560066', '560034'],
  },
];

export const INDIAN_PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export type PincodeCheckResult =
  | {
      status: 'invalid';
      pincode: string;
      message: string;
    }
  | {
      status: 'served';
      pincode: string;
      hub: DeliveryHubArea;
      slots: DeliverySlotDefinition[];
    }
  | {
      status: 'not_served';
      pincode: string;
      servedCities: string[];
    };

export function checkPincodeServiceability(rawInput: string): PincodeCheckResult {
  const pincode = rawInput.trim();
  if (!INDIAN_PINCODE_REGEX.test(pincode)) {
    return {
      status: 'invalid',
      pincode,
      message: 'Enter a valid 6-digit Indian pincode (for example 800001, 201308, or 560038).',
    };
  }

  const matchedHub = DELIVERY_HUB_AREAS.find((hub) => hub.pincodes.includes(pincode));
  if (matchedHub) {
    return {
      status: 'served',
      pincode,
      hub: matchedHub,
      slots: DELIVERY_SLOTS,
    };
  }

  return {
    status: 'not_served',
    pincode,
    servedCities: DELIVERY_HUB_AREAS.map((hub) => hub.regionLabel),
  };
}
