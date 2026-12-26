import { formatPaise } from '@xatu/shared';
import type { TFunction } from 'i18next';

/** "from ₹899" when the product comes in several sizes or kinds, otherwise just its price. */
export function priceText(
  p: { priceFromPaise: string; hasOptions?: boolean | undefined },
  t: TFunction,
) {
  const price = formatPaise(Number(p.priceFromPaise));
  return p.hasOptions === false ? price : t('reels.priceFrom', { price });
}
