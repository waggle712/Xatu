import { useState } from 'react';

/**
 * Pull-to-refresh state that is on only while a refresh the person started is running. Don't
 * bind RefreshControl to `isRefetching`: background refetches (intervals, focus) would turn the
 * spinner on by itself, and on iOS that pushes the content down and can leave it stuck there.
 */
export function useRefreshByUser(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
