import { useTheme } from '@xatu/ui';
import { Stack } from 'expo-router';
import { guardedTab } from '../../src/components/PageGuard';
import { useLeaveSignIn } from '../../src/features/auth/useLeaveSignIn';

export default function AuthLayout() {
  const theme = useTheme();
  useLeaveSignIn();
  return (
    <Stack
      screenLayout={guardedTab}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.surface },
      }}
    >
      <Stack.Screen name="welcome" />
      <Stack.Screen name="phone" />
      <Stack.Screen name="verify" />
    </Stack>
  );
}
