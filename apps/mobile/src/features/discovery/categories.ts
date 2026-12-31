import type { Image } from '@xatu/shared';
import { useMemo } from 'react';
import { useSession } from '../../store/session';
import { useCategories } from '../shop/api';
import { useHome } from './api';
import { useBuyerLocation } from './useBuyerLocation';

export interface CategoryNearby {
  slug: string;
  label: string;
  /** Of something really on sale in it nearby. */
  photo: Image | null;
  /** Products on sale nearby; 0: none yet, undefined: not known (still loading, or it failed). */
  products: number | undefined;
}

/** Every category in the person's language, the ones with something on sale nearby first. */
export function useCategoriesNearby() {
  const language = useSession((s) => s.language);
  const location = useBuyerLocation();
  const categories = useCategories();
  const home = useHome(location.point);
  const list = useMemo<CategoryNearby[]>(() => {
    const live = (home.data?.categories ?? []).map((c) => c.slug);
    const place = (slug: string) => (live.includes(slug) ? live.indexOf(slug) : live.length);
    return [...(categories.data ?? [])]
      .sort((a, b) => place(a.slug) - place(b.slug))
      .map((c) => {
        const here = home.data?.categories.find((h) => h.slug === c.slug);
        return {
          slug: c.slug,
          label: language === 'ta' ? c.nameTa : c.nameEn,
          photo: here?.photo ?? null,
          products: here?.liveProducts ?? (home.isSuccess ? 0 : undefined),
        };
      });
  }, [categories.data, home.data, home.isSuccess, language]);
  return { list, categories };
}
