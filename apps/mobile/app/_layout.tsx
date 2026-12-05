import '../src/lib/i18n';
import { Fraunces_600SemiBold, Fraunces_700Bold } from '@expo-google-fonts/fraunces';
import {
  HindMadurai_400Regular,
  HindMadurai_500Medium,
  HindMadurai_600SemiBold,
} from '@expo-google-fonts/hind-madurai';
import {
  NotoSerifTamil_600SemiBold,
  NotoSerifTamil_700Bold,
} from '@expo-google-fonts/noto-serif-tamil';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { ThemeProvider, useTheme } from '@xatu/ui';
import { useFonts } from 'expo-font';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AnimatedSplash } from '../src/components/AnimatedSplash';
import { ToastHost } from '../src/components/Toast';
import { DEMO_MODE } from '../src/demo/config';
import { takeNextRoute } from '../src/features/auth/afterSignIn';
import { useFulfilmentEnabled } from '../src/features/fulfilment/api';
import { DemoPaymentSheet } from '../src/features/payments/DemoPaymentSheet';
import { restoreAppearance } from '../src/lib/appearance';
import { registerForPush, usePushRouting } from '../src/features/notifications/push';
import { setupOnlineManager } from '../src/lib/network';
import { takePendingLink } from '../src/lib/pendingLink';
import {
  cacheBuster,
  PERSIST_MAX_AGE,
  persister,
  queryClient,
  shouldPersist,
} from '../src/lib/queryClient';
import { initSentry, withSentry } from '../src/lib/sentry';
import { useSession } from '../src/store/session';

initSentry();
setupOnlineManager();
void SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    NotoSerifTamil_600SemiBold,
    NotoSerifTamil_700Bold,
    HindMadurai_400Regular,
    HindMadurai_500Medium,
    HindMadurai_600SemiBold,
  });
  const status = useSession((s) => s.status);
  const userId = useSession((s) => s.user?.id);
  const restore = useSession((s) => s.restore);

  useEffect(() => {
    void restore();
    void restoreAppearance();
  }, [restore]);
  // The branded launch animation plays once per launch, over the native splash.
  const [intro, setIntro] = useState(true);
  const endIntro = useCallback(() => setIntro(false), []);

  const ready = fontsLoaded && status !== 'loading';
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{
            persister,
            maxAge: PERSIST_MAX_AGE,
            buster: cacheBuster(userId),
            dehydrateOptions: { shouldDehydrateQuery: shouldPersist },
          }}
        >
          <RootStack signedIn={status === 'signedIn'} />
          <ToastHost />
          {DEMO_MODE ? <DemoPaymentSheet /> : null}
          {intro ? <AnimatedSplash onDone={endIntro} /> : null}
        </PersistQueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function RootStack({ signedIn }: { signedIn: boolean }) {
  const theme = useTheme();
  // A shared link opened while signed out opens right after sign-in.
  const wasSignedIn = useRef(signedIn);
  useEffect(() => {
    if (signedIn && !wasSignedIn.current) {
      const link = takePendingLink();
      if (link) setTimeout(() => router.push(link as never), 0);
      else {
        const next = takeNextRoute();
        if (next) setTimeout(() => router.push(next as never), 0);
      }
    }
    wasSignedIn.current = signedIn;
  }, [signedIn]);
  // Order updates: re-register this device's token quietly (never prompts here) and open the
  // order a tapped notification is about.
  const fulfilment = useFulfilmentEnabled();
  useEffect(() => {
    if (signedIn && fulfilment) void registerForPush(false);
  }, [signedIn, fulfilment]);
  usePushRouting(signedIn && fulfilment);
  return (
    <>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.surface },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="shop" />
          <Stack.Screen name="s/[handle]" />
          <Stack.Screen name="p/[id]" />
          <Stack.Screen name="saved" />
          <Stack.Screen name="following" />
          <Stack.Screen name="report" />
          <Stack.Screen name="bag" />
          <Stack.Screen name="checkout" />
          <Stack.Screen name="address-new" />
          <Stack.Screen name="orders" />
          <Stack.Screen name="order/[id]" />
          <Stack.Screen name="chat/[id]" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="profile-edit" />
          <Stack.Screen name="addresses" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="help" />
          <Stack.Screen name="location" options={{ animation: 'fade_from_bottom' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default withSentry(RootLayout);
