import { formatPaise } from '@xatu/shared';
import type { TFunction } from 'i18next';
import type { Refine } from './api';

/** The slider's right end (₹5,000) means "no limit"; a higher price can be typed. */
export const PRICE_TOP = 500_000;
export const PRICE_STEP = 5_000;
export const DISTANCES_KM = [2, 5, 10] as const;
export const RATINGS = [4, 3] as const;

export interface ActiveFilter {
  key: string;
  label: string;
  /** The filters with this one taken off. */
  without: Refine;
}

export function priceText(r: Refine, t: TFunction): string | null {
  const { minPaise: from, maxPaise: to } = r;
  if (from !== undefined && to !== undefined) {
    return t('v.filter.priceBetween', { from: formatPaise(from), to: formatPaise(to) });
  }
  if (to !== undefined) return t('v.filter.priceUpTo', { price: formatPaise(to) });
  if (from !== undefined) return t('v.filter.priceFrom', { price: formatPaise(from) });
  return null;
}

/** Every filter in use, in words, each ready to be taken off. The sort order is not a filter. */
export function activeFilters(
  r: Refine,
  t: TFunction,
  categoryName: (slug: string) => string,
): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  const add = (key: string, label: string | null, off: Partial<Refine>) => {
    if (label) out.push({ key, label, without: { ...r, ...off } });
  };
  add('category', r.category ? categoryName(r.category) : null, { category: undefined });
  add('price', priceText(r, t), { minPaise: undefined, maxPaise: undefined });
  add('radius', r.radiusKm ? t('v.filter.within', { km: r.radiusKm }) : null, {
    radiusKm: undefined,
  });
  add('inStock', r.inStock ? t('v.filter.inStock') : null, { inStock: undefined });
  add('making', r.making ? t(`v.filter.making.${r.making}`) : null, { making: undefined });
  add('personalised', r.personalised ? t(`v.filter.personalised.${r.personalised}`) : null, {
    personalised: undefined,
  });
  add('delivery', r.delivery ? t(`v.product.mode.${r.delivery}`) : null, { delivery: undefined });
  add('rating', r.minRating ? t('v.filter.stars', { count: r.minRating }) : null, {
    minRating: undefined,
  });
  add('verified', r.verified ? t('v.filter.verified') : null, { verified: undefined });
  return out;
}

/** What someone typed as a price, in paise. Nothing for an empty or senseless entry. */
export function typedPrice(text: string): number | undefined {
  const rupees = Number(text.replace(/[^\d]/g, ''));
  return rupees > 0 ? Math.min(rupees, 1_000_000) * 100 : undefined;
}

/** "From ₹500 to ₹200" was meant the other way round. */
export function inOrder(r: Refine): Refine {
  const { minPaise, maxPaise } = r;
  return minPaise !== undefined && maxPaise !== undefined && minPaise > maxPaise
    ? { ...r, minPaise: maxPaise, maxPaise: minPaise }
    : r;
}
