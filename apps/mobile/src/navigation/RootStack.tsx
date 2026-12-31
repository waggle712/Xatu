import { useQueryClient } from '@tanstack/react-query';
import { useTheme } from '@xatu/ui';
import { router, Stack, usePathname, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { guardedPage } from '../components/PageGuard';
import { forgetPurpose, notePlace, takeNextRoute } from '../features/auth/afterSignIn';
import { useNotificationsEnabled } from '../features/notifications/api';
import { registerForPush, usePushRouting } from '../features/notifications/push';
import { refreshMe, useLanguageSync } from '../features/privacy/session';
import { useLaunch } from '../lib/launch';
import { takePendingLink } from '../lib/pendingLink';
import { useSession } from '../store/session';
import { ALWAYS_PAGES, MEMBER_PAGES, OPEN_PAGES, PAGE_OPTIONS } from './routes';

const page = (name: string) => <Stack.Screen key={name} name={name} options={PAGE_OPTIONS[name]} />;

/** Which pages exist now: for a guest, for someone signed in, or only the consent page. */
export function RootStack() {
  const theme = useTheme();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const guest = useSession((s) => s.status === 'signedOut' && s.guest);
  // New terms or privacy policy (or never accepted): only the consent page until accepted.
  const consentRequired = useSession((s) => s.user?.consentRequired ?? false);
  const member = signedIn && !consentRequired;
  // The sign-in pages stay until they have closed themselves (useLeaveSignIn).
  const signingIn = useSegments()[0] === '(auth)';

  // The cached user may be out of date (a new policy version): refresh it once per launch.
  useEffect(() => {
    if (signedIn) void refreshMe();
  }, [signedIn]);
  // `/` only sends on to the first page.
  const covered = useLaunch((s) => s.covered);
  const path = usePathname();
  useEffect(() => {
    if (path === '/') return;
    // Two frames on, it is on the screen too.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => useLaunch.setState({ pageDrawn: true })),
    );
  }, [path]);
  useLanguageSync();
  useEntrance({ guest, member, signedIn });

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
          // The first page is simply there: sliding in, it left an empty one under the launch moment.
          animation: covered ? 'none' : 'slide_from_right',
        }}
      >
        <Stack.Protected guard={signedIn && consentRequired}>{page('consent')}</Stack.Protected>
        <Stack.Protected guard={member || guest}>{OPEN_PAGES.map(page)}</Stack.Protected>
        <Stack.Protected guard={member}>{MEMBER_PAGES.map(page)}</Stack.Protected>
        {ALWAYS_PAGES.map(page)}
        <Stack.Protected guard={!signedIn || signingIn}>{page('(auth)')}</Stack.Protected>
      </Stack>
    </>
  );
}

/** Pages on the way in: nothing opens over them. */
const ON_THE_WAY = ['/', '/welcome', '/phone', '/verify', '/consent'];

/** Where someone lands when they start looking around, sign in or sign out. */
function useEntrance(now: { guest: boolean; member: boolean; signedIn: boolean }) {
  const qc = useQueryClient();
  const before = useRef(now);
  const path = usePathname();
  const entering = useRef(false);
  const { guest, member, signedIn } = now;
  useEffect(() => {
    if (guest && !ON_THE_WAY.includes(path)) notePlace(path);
  }, [guest, path]);
  useEffect(() => {
    const was = before.current;
    before.current = { guest, member, signedIn };
    if (!signedIn && was.signedIn) forgetPurpose();
    if (guest && !was.guest) {
      // Chosen on the welcome page, or a shared link was tapped while it was open.
      setTimeout(() => {
        router.replace('/home');
        const link = takePendingLink();
        if (link) router.push(link as never);
      }, 0);
    }
    if (member && !was.member) {
      // What a guest had loaded doesn't say what is theirs (a comment they may delete).
      if (was.guest) void qc.invalidateQueries({ queryKey: ['reels', 'comments'] });
      entering.current = true;
    }
    if (!member) entering.current = false;
  }, [guest, member, signedIn, qc]);
  useEffect(() => {
    // The sign-in or consent page has closed: now the pages that come after it.
    if (!member || !entering.current || ON_THE_WAY.includes(path)) return;
    entering.current = false;
    const to = takePendingLink() ?? takeNextRoute();
    if (to) router.push(to as never);
  }, [member, path]);
}
