import { useCallback } from 'react';
import { useSession } from '../../store/session';

type Named = { title: string | null; titleTa?: string | null | undefined };

/** A product's name in the app's language, or in the other one when the maker wrote only that. */
export function useProductTitle(): (p: Named) => string {
  const language = useSession((s) => s.language);
  return useCallback(
    (p: Named) => (language === 'ta' ? p.titleTa || p.title : p.title || p.titleTa) ?? '',
    [language],
  );
}
