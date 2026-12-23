'use client';

import type { AdminCounts } from '@xatu/shared';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { apiGet } from '@/lib/client/api';

const REFRESH_MS = 60_000;
const CountsContext = createContext<{ counts: AdminCounts | null; refresh: () => void }>({
  counts: null,
  refresh: () => {},
});
/** Live counts for badges and tabs; `refresh` after an action that changes them. */
export const useCounts = () => useContext(CountsContext);

export function CountsProvider({ children }: { children: ReactNode }) {
  const [counts, setCounts] = useState<AdminCounts | null>(null);
  const read = useCallback((background: boolean) => {
    apiGet<AdminCounts>('counts', { background })
      .then(setCounts)
      // Badges are extra: without them the pages still work, so a failure stays quiet.
      .catch(() => {});
  }, []);
  useEffect(() => {
    read(false);
    // Refreshing by itself never keeps an idle session alive (the background header).
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') read(true);
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [read]);
  const refresh = useCallback(() => read(false), [read]);
  return <CountsContext.Provider value={{ counts, refresh }}>{children}</CountsContext.Provider>;
}
