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
import { useIsRestoring } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { ThemeProvider } from '@xatu/ui';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AnimatedSplash } from '../src/components/AnimatedSplash';
import { PageGuard } from '../src/components/PageGuard';
import { ToastHost } from '../src/components/Toast';
import { DEMO_MODE } from '../src/demo/config';
import { DemoPaymentSheet } from '../src/features/payments/DemoPaymentSheet';
import { restoreAppearance } from '../src/lib/appearance';
import { useLaunch } from '../src/lib/launch';
import { setupFocusManager, setupOnlineManager } from '../src/lib/network';
import {
  cacheBuster,
  PERSIST_MAX_AGE,
  persister,
  queryClient,
  shouldPersist,
} from '../src/lib/queryClient';
import { initSentry, withSentry } from '../src/lib/sentry';
import { RootStack } from '../src/navigation/RootStack';
import { useSession } from '../src/store/session';

initSentry();
setupOnlineManager();
setupFocusManager();
void SplashScreen.preventAutoHideAsync();
useLaunch.setState({ covered: true });

/** Pages wait for the lists saved on the phone: a moment's work, and Home is not drawn twice. */
function AfterSavedLists({ children }: { children: ReactNode }) {
  return useIsRestoring() ? null : children;
}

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
  const restore = useSession((s) => s.restore);

  // Light or dark is known before the first page shows, so it never flashes the wrong one.
  const [lookKnown, setLookKnown] = useState(false);

  useEffect(() => {
    void restore();
    void restoreAppearance().finally(() => setLookKnown(true));
  }, [restore]);
  // The branded launch animation plays once per launch, over the native splash.
  const [intro, setIntro] = useState(true);
  const pageDrawn = useLaunch((s) => s.pageDrawn);
  const endIntro = useCallback(() => {
    setIntro(false);
    useLaunch.setState({ covered: false });
  }, []);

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
              <AfterSavedLists>
                <RootStack />
              </AfterSavedLists>
            </PageGuard>
            <ToastHost />
            {DEMO_MODE ? <DemoPaymentSheet /> : null}
            {intro ? <AnimatedSplash pageDrawn={pageDrawn} onDone={endIntro} /> : null}
          </PersistQueryClientProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default withSentry(RootLayout);
