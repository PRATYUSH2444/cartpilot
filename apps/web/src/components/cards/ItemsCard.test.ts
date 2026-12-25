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
                name: 'Red Onions',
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
      })
    );

    // Zero product/ingredient images
    expect(html).not.toContain('<img');
    expect(html).not.toContain('/products/paneer.jpg');

    // Full untruncated dish title and informational servings summary (no servings stepper)
    expect(html).toContain('Paneer Bhurji');
    expect(html).toContain('2 servings · 4 ingredients · 2 selected');
    expect(html).not.toContain('Decrease servings');
    expect(html).not.toContain('Increase servings');

    // Recipe quantity vs pack size + per-ingredient quantity controls
    expect(html).toContain('200 g required · 200 G pack');
    expect(html).toContain('Decrease Paneer quantity');
    expect(html).toContain('Increase Paneer quantity');
    expect(html).toContain('Decrease Onion quantity');
    expect(html).toContain('Increase Onion quantity');

    // Separated collapsible sections & accurate selected total (₹90 + ₹30 = ₹120.00)
    expect(html).toContain('Pantry Staples (1)');
    expect(html).toContain('Not in Store (1)');
    expect(html).toContain('₹120.00');
    expect(html).toContain('Add Selected Items to Cart');
  });
});
