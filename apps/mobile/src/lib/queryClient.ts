import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { type Query, QueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import {
  deleteAsync,
  documentDirectory,
  getInfoAsync,
  readAsStringAsync,
  writeAsStringAsync,
} from 'expo-file-system/legacy';

/**
 * How long the saved lists may still open the app. They only stand in until the server's answer is
 * there, so someone who comes back after some days doesn't start with empty boxes on a weak network.
 */
export const PERSIST_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000, gcTime: PERSIST_MAX_AGE } },
});

/**
 * Only buyer-facing, non-personal lists are kept on the phone for offline use, and the feature
 * switches: without them the Reels tab appeared a moment after every start and moved the others
 * under the finger. They are asked for again on start, and the server enforces them anyway.
 */
const PERSISTED_ROOTS = new Set(['home', 'feed', 'categories', 'flags']);

export function shouldPersist(query: Query): boolean {
  // Keep any query that has data, even if its latest refresh failed: a failed refresh while
  // offline marks the query as `error` but keeps the old data, and that data is exactly what
  // the next offline start should show.
  return PERSISTED_ROOTS.has(String(query.queryKey[0])) && query.state.data !== undefined;
}

/** A tiny key-value store in one JSON file per key (no native module needed). */
const dir = `${documentDirectory ?? ''}query-cache/`;
const fileFor = (key: string) => `${dir}${encodeURIComponent(key)}.json`;
export const fileStorage = {
  async getItem(key: string): Promise<string | null> {
    const file = fileFor(key);
    return (await getInfoAsync(file)).exists ? readAsStringAsync(file) : null;
  },
  async setItem(key: string, value: string): Promise<void> {
    if (!(await getInfoAsync(dir)).exists) {
      const { makeDirectoryAsync } = await import('expo-file-system/legacy');
      await makeDirectoryAsync(dir, { intermediates: true });
    }
    await writeAsStringAsync(fileFor(key), value);
  },
  async removeItem(key: string): Promise<void> {
    await deleteAsync(fileFor(key), { idempotent: true });
  },
};

export const persister = createAsyncStoragePersister({
  storage: fileStorage,
  key: 'xatu-query-cache',
  throttleTime: 2_000,
});

/** Changes when the app version or the signed-in person changes, so old caches are dropped. */
export function cacheBuster(userId: string | null | undefined): string {
  return `${Constants.expoConfig?.version ?? '0'}:${userId ?? 'signed-out'}`;
}

/** Sign-out: nothing from this person stays in memory or on disk. */
export async function clearQueryCache(): Promise<void> {
  queryClient.clear();
  await persister.removeClient();
  await fileStorage.removeItem('recent-searches');
  await fileStorage.removeItem('recently-viewed');
  await fileStorage.removeItem('kolam-days');
}
