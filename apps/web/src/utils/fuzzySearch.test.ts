import { describe, it, expect } from 'vitest';
import { searchCatalogProducts, findProductVariants, findSimilarProducts } from './fuzzySearch';
import { Product } from '../types';

const makeProduct = (overrides: Partial<Product>): Product => ({
  _id: 'p1',
  name: 'Fresh Malai Paneer',
  slug: 'fresh-malai-paneer-200g',
  description: 'Soft paneer',
  category: 'DAIRY',
  pricePaise: 9500,
  packageSize: 200,
  packageUnit: 'G',
  availableStock: 20,
  aliases: ['paneer', 'chenna'],
  isVegetarian: true,
  ...overrides,
});

describe('fuzzySearch utilities', () => {
  const catalog: Product[] = [
    makeProduct({ _id: 'p1', name: 'Fresh Malai Paneer', packageSize: 200, pricePaise: 9500 }),
    makeProduct({
      _id: 'p2',
      name: 'Fresh Malai Paneer (Family Pack)',
      packageSize: 500,
      pricePaise: 22000,
    }),
    makeProduct({
      _id: 'p3',
      name: 'Country Tomatoes (Nati)',
      category: 'VEGETABLES',
      aliases: ['tamatar', 'tomato'],
      packageSize: 1,
      packageUnit: 'KG',
      pricePaise: 4000,
    }),
    makeProduct({
      _id: 'p4',
      name: 'California Almonds (Badam Giri)',
      category: 'MASALA_DRY_FRUITS',
      aliases: ['badam', 'almonds'],
      packageSize: 250,
      pricePaise: 28000,
    }),
    makeProduct({
      _id: 'p5',
      name: 'Farm Fresh Cow Milk',
      category: 'DAIRY',
      aliases: ['milk', 'doodh'],
      packageSize: 1,
      packageUnit: 'L',
      pricePaise: 6800,
    }),
  ];

  it('matches minor typos like "tmato" and "paner" cleanly', () => {
    const resTomato = searchCatalogProducts(catalog, 'tmato');
    expect(resTomato[0]?._id).toBe('p3');

    const resPaneer = searchCatalogProducts(catalog, 'paner');
    expect(resPaneer.some((p) => p._id === 'p1')).toBe(true);
  });

  it('resolves Hindi aliases like badam', () => {
    const res = searchCatalogProducts(catalog, 'badam');
    expect(res[0]?._id).toBe('p4');
  });

  it('groups pack size variants and finds similar category products', () => {
    const variants = findProductVariants(catalog[0], catalog);
    expect(variants.map((v) => v._id)).toEqual(['p1', 'p2']);

    const similar = findSimilarProducts(catalog[0], catalog);
    expect(similar.map((s) => s._id)).toEqual(['p5']);
  });
});
