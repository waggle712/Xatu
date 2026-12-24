'use client';

import type { AdminCounts } from '@xatu/shared';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { apiGet } from '@/lib/client/api';
import { useMay } from '../staff-context';

const REFRESH_MS = 60_000;
const CountsContext = createContext<{ counts: AdminCounts | null; refresh: () => void }>({
  counts: null,
  refresh: () => {},
});
/** Live counts for badges and tabs; `refresh` after an action that changes them. */
export const useCounts = () => useContext(CountsContext);

export function CountsProvider({ children }: { children: ReactNode }) {
  const [counts, setCounts] = useState<AdminCounts | null>(null);
  const allowed = useMay()('GET /admin/counts');
  const read = useCallback(
    (background: boolean) => {
      if (!allowed) return;
      apiGet<AdminCounts>('counts', { background })
        .then(setCounts)
        // Badges are extra: without them the pages still work, so a failure stays quiet.
        .catch(() => {});
    },
    [allowed],
  );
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
