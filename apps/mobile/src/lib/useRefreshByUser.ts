import { useTheme } from '@xatu/ui';
import { useState } from 'react';
import type { RefreshControlProps } from 'react-native';

/**
 * Pull-to-refresh state that is on only while a refresh the person started is running. Don't
 * bind RefreshControl to `isRefetching`: background refetches (intervals, focus) would turn the
 * spinner on by itself, and on iOS that pushes the content down and can leave it stuck there.
 */
export function useRefreshByUser(refetch: () => Promise<unknown>): RefreshControlProps {
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };
  return {
    refreshing,
    onRefresh,
    tintColor: colors.brand,
    // Android draws its own white disc unless told otherwise.
    colors: [colors.brand],
    progressBackgroundColor: colors.surfaceRaised,
  };
}
