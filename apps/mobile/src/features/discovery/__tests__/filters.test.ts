import i18n from '../../../lib/i18n';
import { refineQuery } from '../api';
import { activeFilters, inOrder, typedPrice } from '../filters';

jest.mock('../../../lib/api', () => ({ apiRequest: jest.fn() }));

beforeEach(() => i18n.changeLanguage('en'));

const name = (slug: string) => ({ plants: 'Plants' })[slug] ?? slug;

test('every filter in use is named, and taking one off leaves the others', () => {
  const all = {
    sort: 'popular' as const,
    category: 'plants',
    minPaise: 20_000,
    maxPaise: 90_000,
    radiusKm: 5,
    delivery: 'pickup' as const,
    minRating: 4,
  };
  const active = activeFilters(all, i18n.t, name);
  expect(active.map((f) => f.key)).toEqual(['category', 'price', 'radius', 'delivery', 'rating']);
  expect(active[0]!.label).toBe('Plants');
  expect(active[1]!.label).toBe('₹200 to ₹900');
  expect(active[1]!.without).toEqual({ ...all, minPaise: undefined, maxPaise: undefined });
});

test('the sort order alone is not a filter', () => {
  expect(activeFilters({ sort: 'newest' }, i18n.t, name)).toEqual([]);
});

test('every filter goes to the server', () => {
  expect(
    refineQuery({
      making: 'to_order',
      personalised: 'yes',
      delivery: 'local_delivery',
      minRating: 4,
      radiusKm: 5,
      inStock: true,
    }),
  ).toBe(
    '&inStock=true&making=to_order&personalised=yes&delivery=local_delivery&minRating=4&radiusKm=5',
  );
});

test('typed prices are rupees; the smaller one always comes first', () => {
  expect(typedPrice('250')).toBe(25_000);
  expect(typedPrice('')).toBeUndefined();
  expect(typedPrice('0')).toBeUndefined();
  expect(inOrder({ minPaise: 50_000, maxPaise: 20_000 })).toEqual({
    minPaise: 20_000,
    maxPaise: 50_000,
  });
});
