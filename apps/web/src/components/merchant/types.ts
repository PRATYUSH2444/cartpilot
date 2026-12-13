import { Product, OrderData } from '../../types';

export type MerchantPrimaryTab =
  'home' | 'orders' | 'fulfilment' | 'products' | 'delivery' | 'shop';

export type MerchantTab =
  | 'home'
  | 'orders'
  | 'products'
  | 'delivery'
  | 'shop'
  | 'overview'
  | 'inventory'
  | 'categories'
  | 'fulfilment'
  | 'customers'
  | 'analytics'
  | 'finance'
  | 'marketing'
  | 'store-profile'
  | 'delivery-settings'
  | 'staff'
  | 'notifications'
  | 'security'
  | 'support';

export interface MerchantDeliverySettings {
  standardPrepMinutes: number;
  currentPrepMinutes: number;
  estimatedTravelMinutes: number;
  totalDeliveryMinutes: number;
  orderAcceptanceMode: 'OPEN' | 'PAUSED' | 'CLOSED';
  workloadPreset: 'NOT_BUSY' | 'NORMAL' | 'BUSY' | 'VERY_BUSY' | 'CUSTOM';
  maxActiveOrders: number;
  autoWorkloadCalculation: boolean;
  deliveryRadiusKm: number;
  minOrderPaise: number;
  deliveryFeePaise: number;
  operatingHours?: {
    openTime: string;
    closeTime: string;
    lunchBreakStart?: string;
    lunchBreakEnd?: string;
  };
}

export interface MerchantStoreData {
  _id: string;
  businessName: string;
  slug: string;
  email: string;
  phone: string;
  description?: string;
  fssaiNumber?: string;
  gstin?: string;
  address: {
    street: string;
    city: string;
    state: string;
    postalCode: string;
  };
  serviceAreaPincodes?: string[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  rejectionReason?: string;
  suspensionReason?: string;
  isVegetarianCertified?: boolean;
  isActive: boolean;
  rating?: number;
  deliverySettings?: MerchantDeliverySettings;
}

export interface StaffMemberData {
  id: string;
  userId: string;
  name: string;
  email: string;
  role?: string;
  permissions: string[];
  createdAt: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  totalOrders: number;
  totalSpendPaise: number;
  lastOrderDate: string;
  status: 'Active' | 'VIP' | 'New';
  address?: string;
}

export interface TransactionRecord {
  id: string;
  date: string;
  transactionId: string;
  orderId: string;
  type: 'Order Payment' | 'Platform Fee' | 'Refund' | 'Settlement';
  amountPaise: number;
  isCredit: boolean;
  status: 'Success' | 'Processed' | 'Pending';
}

export interface CouponRecord {
  id: string;
  code: string;
  title?: string;
  description?: string;
  discountType?: 'FLAT' | 'PERCENT';
  discountValue?: number;
  discountPercent?: number;
  minOrderPaise: number;
  maxDiscountPaise: number;
  firstOrderOnly?: boolean;
  validUntil: string | null;
  usageCount: number;
  usageLimit?: number | null;
  totalDiscountGivenPaise?: number;
  totalAttributedSalesPaise?: number;
  scope?: 'STORE' | 'PLATFORM';
  isActive: boolean;
}

export interface CategoryRecord {
  id: string;
  name: string;
  slug: string;
  productCount: number;
  isActive: boolean;
  iconName: string;
  subcategories: string[];
}

export interface StockAdjustmentEntry {
  productId: string;
  productName: string;
  sku: string;
  previousStock: number;
  newStock: number;
  adjustment: number;
  reason: string;
  timestamp: string;
}

export interface ChartDataPoint {
  date: string;
  label: string;
  salesPaise: number;
  orderCount: number;
}

export interface MerchantStoreAnalytics {
  salesPaise: number;
  todaySalesPaise: number;
  yesterdaySalesPaise: number;
  salesGrowthPercentVsYesterday: number;
  salesGrowthDisplay: string;
  newOrdersCount: number;
  ordersToCompleteCount: number;
  completedOrdersCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  averageOrderValuePaise: number;
  totalOrdersCount: number;
  chart7d?: ChartDataPoint[];
  chart30d?: ChartDataPoint[];
}

export type { Product, OrderData };
