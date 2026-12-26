import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  normalizeOmsInventoryItem,
  normalizeOmsLedgerEntry,
  normalizeOmsShipmentLine,
  resolveOmsProductRef,
} from './oms.types';
import { OmsInventoryView } from './OmsOpsSections';

describe('OMS Inventory Normalization & React #31 Regression Guards', () => {
  it('safely extracts SKU fields from populated MongoDB productId objects without leaking raw objects', () => {
    const rawItem = {
      _id: 'inv_1',
      storeId: 'store_patna_01',
      productId: {
        _id: 'prod_paneer_1',
        category: 'DAIRY',
        isActive: true,
        name: 'Fresh Malai Paneer',
        packageSize: 200,
        packageUnit: 'G',
        pricePaise: 9000,
      },
      supplierId: { _id: 'supp_1', businessName: 'Fresh Greens Organics' },
      onHand: 35,
      reserved: 4,
      available: 31,
      defaultBinLocation: 'DA-01',
      batches: [
        {
          _id: 'batch_1',
          batchNumber: 'INIT-PATNA_01-PANEER',
          expiryDate: '2027-01-10T00:00:00.000Z',
        },
      ],
    };

    const normalized = normalizeOmsInventoryItem(rawItem, 0);
    expect(normalized.productId).toBe('prod_paneer_1');
    expect(normalized.name).toBe('Fresh Malai Paneer');
    expect(normalized.packLabel).toBe('200 G');
    expect(normalized.category).toBe('DAIRY');
    expect(normalized.supplierName).toBe('Fresh Greens Organics');
    expect(normalized.binLocation).toBe('DA-01');
    expect(normalized.onHand).toBe(35);
    expect(normalized.reserved).toBe(4);
    expect(normalized.available).toBe(31);
    expect(normalized.isLowStock).toBe(false);
    expect(normalized.primaryBatchNumber).toBe('INIT-PATNA_01-PANEER');
  });

  it('normalizes ledger entries with populated productId objects and quantityDelta', () => {
    const entry = normalizeOmsLedgerEntry({
      _id: 'led_1',
      createdAt: '2026-12-26T12:00:00.000Z',
      type: 'RECEIVED',
      productId: {
        _id: 'prod_capsicum_1',
        name: 'Fresh Green Capsicum (Shimla Mirch)',
        packageSize: 500,
        packageUnit: 'G',
      },
      batchNumber: 'INIT-PATNA_01-CAPSIC',
      quantityDelta: 40,
      onHandBefore: 0,
      onHandAfter: 40,
      reason: 'Initial Dark Store inventory baseline',
    });

    expect(entry.productName).toBe('Fresh Green Capsicum (Shimla Mirch)');
    expect(entry.packLabel).toBe('500 G');
    expect(entry.delta).toBe(40);
    expect(entry.onHandBefore).toBe(0);
    expect(entry.onHandAfter).toBe(40);
  });

  it('normalizes shipment lines and unpopulated string productIds safely', () => {
    expect(resolveOmsProductRef({ productId: '65a1b2c3d4e5f6a7b8c9d0e1' }).name).toBe('SKU-C9D0E1');
    const line = normalizeOmsShipmentLine({
      productId: { _id: 'prod_salt_1', name: 'Tata Salt', packageSize: 1, packageUnit: 'KG' },
      dispatchedQuantity: 25,
      binLocation: 'SP-02',
    });
    expect(line).toEqual({
      productId: 'prod_salt_1',
      name: 'Tata Salt',
      packLabel: '1 KG',
      qty: 25,
      binLocation: 'SP-02',
    });
  });

  it('renders OmsInventoryView initial markup cleanly in React SSR without throwing React error #31', () => {
    const html = renderToStaticMarkup(
      React.createElement(OmsInventoryView, {
        storeId: 'store_patna_01',
        stores: [{ storeId: 'store_patna_01', name: 'Patna Dark Store' }],
        authFetch: async () => new Response(JSON.stringify({ success: true, data: [] })),
        onNotify: () => undefined,
      })
    );
    expect(html).toContain('Shelf Stock &amp; FEFO');
    expect(html).toContain('Inbound Supply (GRN)');
    expect(html).toContain('Stock Ledger');
  });
});
