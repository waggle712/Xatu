import type { TFunction } from 'i18next';

/** Shops are placed to about 1 km, so anything closer just says "under 1 km". */
export function distanceText(km: number, t: TFunction): string {
  return km < 1 ? t('feed.kmNear') : t('feed.km', { km });
}
