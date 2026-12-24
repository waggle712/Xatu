import type { OrderView } from '@xatu/shared';

type Item = Pick<OrderView['items'][number], 'quantity' | 'customisation'>;

/**
 * How many pieces to make or collect. A custom order is sold as one line at the agreed price, so
 * its line says 1 even when the buyer asked for several.
 */
export const pieces = (item: Item): number => item.customisation?.quantity ?? item.quantity;

export const pieceCount = (items: Item[]): number => items.reduce((n, i) => n + pieces(i), 0);

/** A custom piece was made once, for one request: it can't simply go back in the bag. */
export const canReorder = (items: Item[]): boolean => items.every((i) => !i.customisation);
