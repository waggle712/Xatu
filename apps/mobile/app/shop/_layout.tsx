import { useTheme } from '@xatu/ui';
import { Stack } from 'expo-router';
import { guardedPage } from '../../src/components/PageGuard';

export default function ShopLayout() {
  const theme = useTheme();
  return (
    <Stack
      screenLayout={guardedPage}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.surface },
      }}
    />
  );
}
