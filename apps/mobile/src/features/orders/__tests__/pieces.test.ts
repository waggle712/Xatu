import type { CustomisationSnapshot } from '@xatu/shared';
import { canReorder, pieceCount, pieces } from '../pieces';

const custom = { quantity: 2 } as CustomisationSnapshot;

it('counts what was agreed for a custom piece, not its single order line', () => {
  expect(pieces({ quantity: 1, customisation: custom })).toBe(2);
  expect(pieces({ quantity: 3, customisation: null })).toBe(3);
  expect(pieces({ quantity: 3 })).toBe(3);
  expect(pieceCount([{ quantity: 1, customisation: custom }, { quantity: 3 }])).toBe(5);
});

it('offers "Reorder" only for orders without a custom piece', () => {
  expect(canReorder([{ quantity: 1 }, { quantity: 2, customisation: null }])).toBe(true);
  expect(canReorder([{ quantity: 1 }, { quantity: 1, customisation: custom }])).toBe(false);
});
