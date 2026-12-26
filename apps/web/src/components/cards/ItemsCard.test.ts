import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { ItemsCard } from './ItemsCard';

describe('ItemsCard (text-first recipe grocery card)', () => {
  it('renders recipe without images or servings stepper, shows per-ingredient quantity controls, and separates pantry & local-shop items', () => {
    const html = renderToStaticMarkup(
      React.createElement(ItemsCard, {
        cardData: {
          dishKey: 'paneer_bhurji',
          dishName: 'Paneer Bhurji',
          servings: 2,
          lines: [
            {
              ingredientKey: 'paneer',
              ingredientName: 'Paneer',
              role: 'core',
              section: 'to_buy',
              isPantry: false,
              defaultSelected: true,
              requiredAmount: 200,
              requiredUnit: 'g',
              kitchenDisplay: '200 g',
              status: 'IN_STOCK',
              packCount: 1,
              subtotalPaise: 9000,
              product: {
                id: 'prod_paneer',
                name: 'Fresh Malai Paneer',
                packageSize: 200,
                packageUnit: 'G',
                unitPricePaise: 9000,
                availableStock: 10,
                imageUrl: '/products/paneer.jpg',
              },
            },
            {
              ingredientKey: 'onion',
              ingredientName: 'Onion',
              role: 'core',
              section: 'to_buy',
              isPantry: false,
              defaultSelected: true,
              requiredAmount: 150,
              requiredUnit: 'g',
              kitchenDisplay: '150 g',
              status: 'IN_STOCK',
              packCount: 1,
              subtotalPaise: 3000,
              product: {
                id: 'prod_onion',
                name: 'Mother Dairy Red Onions',
                packageSize: 500,
                packageUnit: 'G',
                unitPricePaise: 3000,
                availableStock: 8,
                imageUrl: '/products/onion.jpg',
              },
            },
            {
              ingredientKey: 'turmeric',
              ingredientName: 'Turmeric Powder',
              role: 'pantry',
              section: 'check_kitchen',
              isPantry: true,
              defaultSelected: false,
              requiredAmount: 3,
              requiredUnit: 'g',
              kitchenDisplay: 'about 1 tsp (~3 g)',
              status: 'IN_STOCK',
              packCount: 1,
              subtotalPaise: 4500,
              product: {
                id: 'prod_turmeric',
                name: 'Salem Turmeric Powder',
                packageSize: 200,
                packageUnit: 'G',
                unitPricePaise: 4500,
                availableStock: 12,
                imageUrl: '/products/turmeric.jpg',
              },
            },
            {
              ingredientKey: 'salt',
              ingredientName: 'Iodized Table Salt (Namak)',
              role: 'pantry',
              section: 'check_kitchen',
              isPantry: true,
              defaultSelected: false,
              requiredAmount: 13,
              requiredUnit: 'g',
              kitchenDisplay: 'about 2.3 tsp (~13 g)',
              status: 'NOT_IN_CATALOG',
              packCount: 0,
              subtotalPaise: 0,
            },
          ],
        },
        onAddToCart: vi.fn(),
        onAddAllToCart: vi.fn(),
        onMarkAlreadyHave: vi.fn(),
        badgeLabel: 'Recipe & Pantry Match',
      })
    );

    // Clean text-first recipe rows (no image clutter inside rows)
    expect(html).not.toContain('<img');
    expect(html).not.toContain('/products/paneer.jpg');
    expect(html).toContain('Recipe &amp; Pantry Match');

    // Full untruncated dish title and informational servings summary (no servings stepper)
    expect(html).toContain('Paneer Bhurji');
    expect(html).toContain('2 servings · 2 of 4 selected');
    expect(html).not.toContain('Decrease servings');
    expect(html).not.toContain('Increase servings');

    // Recipe quantity vs pack size + redundant product name omitted while distinct brand name shown
    expect(html).toContain('Need 200 g · 200 g pack');
    expect(html).not.toContain('(Fresh Malai Paneer)');
    expect(html).toContain('(Mother Dairy Red Onions)');
    expect(html).not.toContain('1 × ₹90');

    // Per-ingredient quantity controls + quiet Already have action
    expect(html).toContain('Decrease Paneer quantity');
    expect(html).toContain('Increase Paneer quantity');
    expect(html).toContain('Decrease Onion quantity');
    expect(html).toContain('Increase Onion quantity');
    expect(html).toContain('Already have');

    // Separated collapsible sections & accurate selected total (₹90 + ₹30 = ₹120.00)
    expect(html).toContain('Pantry staples (1) · optional');
    expect(html).toContain('Not in store (1)');
    expect(html).toContain('₹120.00');
    expect(html).toContain('Add Selected Items to Cart');
  });

  it('shows unit price multiplier when quantity > 1 cleanly', () => {
    const html = renderToStaticMarkup(
      React.createElement(ItemsCard, {
        cardData: {
          dishKey: 'aloo_pyaz',
          dishName: 'Aloo Pyaz',
          servings: 2,
          lines: [
            {
              ingredientKey: 'potato',
              ingredientName: 'Potato',
              role: 'core',
              section: 'to_buy',
              isPantry: false,
              defaultSelected: true,
              requiredAmount: 2000,
              requiredUnit: 'g',
              kitchenDisplay: '2 kg',
              status: 'IN_STOCK',
              packCount: 2,
              subtotalPaise: 7000,
              product: {
                id: 'prod_potato',
                name: 'Fresh Potatoes (Aloo)',
                packageSize: 1000,
                packageUnit: 'G',
                unitPricePaise: 3500,
                availableStock: 10,
              },
            },
          ],
        },
        onAddToCart: vi.fn(),
        onAddAllToCart: vi.fn(),
        onMarkAlreadyHave: vi.fn(),
      })
    );

    expect(html).not.toContain('<img');
    expect(html).toContain('Need 2 kg · 1000 g pack · 2 × ₹35');
    expect(html).toContain('₹70');
  });

  it('routes OUT_OF_STOCK items with no in-stock swaps into Not in store (buy from a local shop)', () => {
    const html = renderToStaticMarkup(
      React.createElement(ItemsCard, {
        cardData: {
          dishKey: 'paneer_bhurji',
          dishName: 'Paneer Bhurji',
          servings: 2,
          lines: [
            {
              ingredientKey: 'paneer',
              ingredientName: 'Paneer',
              role: 'core',
              section: 'to_buy',
              isPantry: false,
              defaultSelected: false,
              requiredAmount: 200,
              requiredUnit: 'g',
              kitchenDisplay: '200 g',
              status: 'OUT_OF_STOCK',
              packCount: 0,
              subtotalPaise: 0,
              product: {
                id: 'prod_paneer_oos',
                name: 'Fresh Malai Paneer',
                packageSize: 200,
                packageUnit: 'G',
                unitPricePaise: 9000,
                availableStock: 0,
              },
              alternatives: [],
            },
            {
              ingredientKey: 'onion',
              ingredientName: 'Onion',
              role: 'core',
              section: 'to_buy',
              isPantry: false,
              defaultSelected: true,
              requiredAmount: 150,
              requiredUnit: 'g',
              kitchenDisplay: '150 g',
              status: 'IN_STOCK',
              packCount: 1,
              subtotalPaise: 3000,
              product: {
                id: 'prod_onion',
                name: 'Red Onions',
                packageSize: 500,
                packageUnit: 'G',
                unitPricePaise: 3000,
                availableStock: 8,
              },
            },
          ],
        },
        onAddToCart: vi.fn(),
        onAddAllToCart: vi.fn(),
      })
    );

    expect(html).toContain('Not in store (1)');
    expect(html).toContain('Paneer: buy from a local shop');
    expect(html).toContain('1 selected');
    expect(html).toContain('₹30.00');
  });
});
