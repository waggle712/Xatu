import type { SellerProductCard } from '@xatu/shared';
import { setupSteps } from './setup';

const product = (over: Partial<SellerProductCard> = {}): SellerProductCard => ({
  id: '0192f9a0-1234-7abc-8def-0123456789ab',
  title: 'Clay lamp',
  titleTa: null,
  fromPricePaise: 12_000,
  hasOptions: false,
  inStock: true,
  madeToOrder: false,
  photo: {
    id: 'photo',
    width: 10,
    height: 10,
    blurhash: '',
    urls: { thumb: 't', card: 'c', full: 'f' },
  },
  status: 'draft',
  moderationStatus: 'pending',
  totalStock: 1,
  ...over,
});
const left = (...a: Parameters<typeof setupSteps>) =>
  setupSteps(...a)
    .filter((s) => !s.done)
    .map((s) => s.key);

it('starts with five steps to do', () => {
  const missingForSubmit = ['story', 'area', 'pickup_address', 'location', 'opening_hours'];
  expect(left({ missingForSubmit }, 'not_started', [], true)).toEqual([
    'details',
    'location',
    'hours',
    'product',
    'kyc',
  ]);
});

it('counts the details as done once they are sent, and to do again when they come back', () => {
  const shop = { missingForSubmit: [] };
  for (const s of ['submitted', 'in_review', 'approved'] as const)
    expect(left(shop, s, [product()], true)).toEqual([]);
  for (const s of ['not_started', 'rejected', 'expired', undefined] as const)
    expect(left(shop, s, [product()], true)).toEqual(['kyc']);
});

it('needs a product people can recognise: a name, a photo and a price', () => {
  for (const p of [
    product({ title: ' ' }),
    product({ photo: null }),
    product({ fromPricePaise: 0 }),
  ])
    expect(left({ missingForSubmit: [] }, 'approved', [p], true)).toEqual(['product']);
  expect(left({ missingForSubmit: [] }, 'approved', undefined, true)).toEqual(['product']);
});

it('has no product step where products are switched off', () => {
  expect(setupSteps({ missingForSubmit: [] }, 'approved', [], false).map((s) => s.key)).toEqual([
    'details',
    'location',
    'hours',
    'kyc',
  ]);
});
