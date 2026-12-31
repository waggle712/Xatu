import '../src/lib/i18n';
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Figtree_800ExtraBold } from '@expo-google-fonts/figtree/800ExtraBold';
import { NotoSansTamil_400Regular } from '@expo-google-fonts/noto-sans-tamil/400Regular';
import { NotoSansTamil_500Medium } from '@expo-google-fonts/noto-sans-tamil/500Medium';
import { NotoSansTamil_600SemiBold } from '@expo-google-fonts/noto-sans-tamil/600SemiBold';
import { NotoSansTamil_700Bold } from '@expo-google-fonts/noto-sans-tamil/700Bold';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { ThemeProvider, useTheme } from '@xatu/ui';
import { useFonts } from 'expo-font';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AnimatedSplash } from '../src/components/AnimatedSplash';
import { guardedPage, PageGuard } from '../src/components/PageGuard';
import { ToastHost } from '../src/components/Toast';
import { DEMO_MODE } from '../src/demo/config';
import { takeNextRoute } from '../src/features/auth/afterSignIn';
import { useNotificationsEnabled } from '../src/features/notifications/api';
import { DemoPaymentSheet } from '../src/features/payments/DemoPaymentSheet';
import { restoreAppearance } from '../src/lib/appearance';
import { registerForPush, usePushRouting } from '../src/features/notifications/push';
import { setupFocusManager, setupOnlineManager } from '../src/lib/network';
import { takePendingLink } from '../src/lib/pendingLink';
import {
  cacheBuster,
  PERSIST_MAX_AGE,
  persister,
  queryClient,
  shouldPersist,
} from '../src/lib/queryClient';
import { initSentry, withSentry } from '../src/lib/sentry';
import { refreshMe, useLanguageSync } from '../src/features/privacy/session';
import { useSession } from '../src/store/session';

initSentry();
setupOnlineManager();
setupFocusManager();
void SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const [fontsLoaded] = useFonts({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    Figtree_800ExtraBold,
    NotoSansTamil_400Regular,
    NotoSansTamil_500Medium,
    NotoSansTamil_600SemiBold,
    NotoSansTamil_700Bold,
  });
  const status = useSession((s) => s.status);
  const userId = useSession((s) => s.user?.id);
  // New terms or privacy policy (or never accepted): only the consent screen until accepted.
  const consentRequired = useSession((s) => s.user?.consentRequired ?? false);
  const restore = useSession((s) => s.restore);

  // Light or dark is known before the first page shows, so it never flashes the wrong one.
  const [lookKnown, setLookKnown] = useState(false);

  useEffect(() => {
    void restore();
    void restoreAppearance().finally(() => setLookKnown(true));
  }, [restore]);
  // The branded launch animation plays once per launch, over the native splash.
  const [intro, setIntro] = useState(true);
  const endIntro = useCallback(() => setIntro(false), []);

  const ready = fontsLoaded && lookKnown && status !== 'loading';
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    // The bottom menu follows a sliding finger.
    <GestureHandlerRootView style={{ flex: 1 }}>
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
            <PageGuard>
              <RootStack signedIn={status === 'signedIn'} consentRequired={consentRequired} />
            </PageGuard>
            <ToastHost />
            {DEMO_MODE ? <DemoPaymentSheet /> : null}
            {intro ? <AnimatedSplash onDone={endIntro} /> : null}
          </PersistQueryClientProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootStack({ signedIn, consentRequired }: { signedIn: boolean; consentRequired: boolean }) {
  const theme = useTheme();
  // The cached user may be out of date (a new policy version): refresh it once per launch.
  useEffect(() => {
    if (signedIn) void refreshMe();
  }, [signedIn]);
  useLanguageSync();
  // A shared link opened while signed out opens right after sign-in (and after the consent
  // screen, when it is shown).
  const inApp = signedIn && !consentRequired;
  const wasInApp = useRef(inApp);
  useEffect(() => {
    if (inApp && !wasInApp.current) {
      const link = takePendingLink();
      if (link) setTimeout(() => router.push(link as never), 0);
      else {
        const next = takeNextRoute();
        if (next) setTimeout(() => router.push(next as never), 0);
      }
    }
    wasInApp.current = inApp;
  }, [inApp]);
  // Order updates: re-register this device's token quietly (never prompts here) and open the
  // order a tapped notification is about.
  const alerts = useNotificationsEnabled();
  useEffect(() => {
    if (signedIn && alerts) void registerForPush(false);
  }, [signedIn, alerts]);
  usePushRouting(signedIn && alerts);
  return (
    <>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenLayout={guardedPage}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.surface },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Protected guard={signedIn && consentRequired}>
          <Stack.Screen name="consent" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !consentRequired}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="shop" />
          <Stack.Screen name="s/[handle]" />
          <Stack.Screen name="p/[id]" />
          <Stack.Screen name="search" options={{ animation: 'fade' }} />
          <Stack.Screen name="categories" />
          <Stack.Screen name="category/[slug]" />
          <Stack.Screen name="collection/[id]" />
          <Stack.Screen name="makers" />
          <Stack.Screen name="saved" />
          <Stack.Screen name="following" />
          <Stack.Screen name="report" />
          <Stack.Screen name="bag" />
          <Stack.Screen name="checkout" />
          <Stack.Screen name="address-new" />
          <Stack.Screen name="order/[id]" />
          <Stack.Screen name="chat/[id]" />
          <Stack.Screen name="messages/index" />
          <Stack.Screen name="messages/[id]" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="profile-edit" />
          <Stack.Screen name="your-name" options={{ animation: 'fade_from_bottom' }} />
          <Stack.Screen name="addresses" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="help" />
          <Stack.Screen name="location" options={{ animation: 'fade_from_bottom' }} />
          <Stack.Screen name="privacy-choices" />
          <Stack.Screen name="delete-account" />
          <Stack.Screen name="reel-new" />
          <Stack.Screen name="my-reels" />
          <Stack.Screen name="my-collections/index" />
          <Stack.Screen name="my-collections/[id]" />
          <Stack.Screen name="reel/[id]" />
          <Stack.Screen name="r/[id]" />
        </Stack.Protected>
        {/* Readable before and after sign-in (the consent screen links here). */}
        <Stack.Screen name="legal/[page]" />
        <Stack.Screen name="deletion-scheduled" options={{ gestureEnabled: false }} />
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default withSentry(RootLayout);
