import type { FeedItem } from '@xatu/shared';
import { favouriteMaker, makePairs, ROUNDS } from '../pairs';

const item = (id: number, maker: string, more: Partial<FeedItem> = {}) =>
  ({
    id: String(id),
    inStock: true,
    madeToOrder: false,
    photo: { id: `photo-${id}` },
    maker: { handle: maker, businessName: maker },
    ...more,
  }) as FeedItem;
const many = Array.from({ length: 16 }, (_, i) => item(i, `maker-${i % 4}`));

describe('two to choose from', () => {
  it('shows every product once, and two makers in each pair while there are two', () => {
    const pairs = makePairs(many, 7);
    expect(pairs).toHaveLength(ROUNDS);
    const ids = pairs.flat().map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [a, b] of pairs) expect(a.maker.handle).not.toBe(b.maker.handle);
  });

  it('leaves out what has no photo or is sold out, and keeps what is made to order', () => {
    const list = [
      ...many.slice(0, 6),
      item(90, 'x', { photo: null }),
      item(91, 'x', { inStock: false }),
      item(92, 'x', { inStock: false, madeToOrder: true }),
      item(93, 'y'),
    ];
    const ids = makePairs(list, 3)
      .flat()
      .map((i) => i.id);
    expect(ids).not.toContain('90');
    expect(ids).not.toContain('91');
    expect(ids).toContain('92');
  });

  it('is not there with too little on sale', () => {
    expect(makePairs(many.slice(0, 5), 1)).toEqual([]);
  });

  it('still works when one maker has everything', () => {
    expect(
      makePairs(
        many.map((i) => ({ ...i, maker: many[0]!.maker })),
        1,
      ),
    ).toHaveLength(ROUNDS);
  });

  it('names a favourite maker only when one was chosen more than once', () => {
    expect(favouriteMaker([item(1, 'a'), item(2, 'b')])).toBeNull();
    expect(favouriteMaker([item(1, 'a'), item(2, 'b'), item(3, 'b')])?.handle).toBe('b');
    expect(favouriteMaker([])).toBeNull();
  });
});
