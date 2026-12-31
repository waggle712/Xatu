import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AuthSession } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { router, Slot, Stack, Tabs } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import type { ReactElement, ReactNode } from 'react';
import { Text, View } from 'react-native';
import Index from '../../../app/index';
import {
  askSignIn,
  decideAfterSignIn,
  openSignedIn,
  takeNextRoute,
  useResume,
} from '../../features/auth/afterSignIn';
import { setPendingVerification } from '../../features/auth/pending';
import { useLeaveSignIn } from '../../features/auth/useLeaveSignIn';
import { clearPendingLink } from '../../lib/pendingLink';
import { useSession } from '../../store/session';
import { RootStack } from '../RootStack';
import { MEMBER_PAGES, OPEN_PAGES } from '../routes';
import { redirectSystemPath } from '../../../app/+native-intent';

// Its own timer would keep the test process open.
jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  setUser: jest.fn(),
  captureException: jest.fn(),
  wrap: (c: unknown) => c,
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../../components/varor', () => ({ BackIcon: () => null }));
jest.mock('../../components/KeyboardRoom', () => ({
  KeyboardRoom: ({ children }: { children: ReactNode }) => children,
}));
const mockCreateSession = jest.fn();
jest.mock('../../features/auth/api', () => ({ signInAgreed: () => mockCreateSession() }));
// Writing the login to the phone's safe store takes a moment, as on a real phone.
jest.mock('../../lib/secure', () => ({
  readSecure: async () => null,
  writeSecure: () => new Promise<void>((done) => setTimeout(done, 700)),
}));
jest.mock('../../features/notifications/api', () => ({ useNotificationsEnabled: () => false }));
jest.mock('../../features/notifications/push', () => ({
  registerForPush: jest.fn(),
  usePushRouting: jest.fn(),
}));
jest.mock('../../features/privacy/session', () => ({
  refreshMe: jest.fn(),
  useLanguageSync: jest.fn(),
}));

// The router's test kit brings its own small stand-in for Reanimated; the code page needs more.
Object.assign(jest.requireMock('react-native-reanimated'), {
  __esModule: true,
  default: { View },
  useAnimatedStyle: () => ({}),
  useSharedValue: (value: number) => ({ value }),
  withSequence: () => 0,
  withTiming: () => 0,
});
// Loaded after that, or it keeps the small one.
const { default: VerifyScreen } = jest.requireActual<{ default: () => ReactElement }>(
  '../../../app/(auth)/verify',
);

const PRODUCT = '0195f0e2-7c1a-4b3e-9d2f-1a2b3c4d5e6f';
const mockRan = jest.fn();
const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
const Root = () => (
  <QueryClientProvider client={client}>
    <ThemeProvider>
      <RootStack />
    </ThemeProvider>
  </QueryClientProvider>
);
/** A product page with one button that needs an account. */
function Product() {
  useResume('ask:meena', mockRan);
  return <Text>product page</Text>;
}
function SignInPages() {
  useLeaveSignIn();
  return <Stack />;
}
const stub = (name: string) => () => <Text>{name}</Text>;

const open = (initialUrl = '/') =>
  renderRouter(
    {
      ...Object.fromEntries(
        [...OPEN_PAGES, ...MEMBER_PAGES]
          .filter((name) => !name.startsWith('(') && name !== 'shop')
          .map((name) => [name, stub(name)]),
      ),
      _layout: Root,
      index: Index,
      consent: stub('consent page'),
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="home" />
          <Tabs.Screen name="wishlist" />
        </Tabs>
      ),
      '(tabs)/home': stub('home page'),
      '(tabs)/wishlist': stub('wishlist page'),
      '(auth)/_layout': SignInPages,
      '(auth)/welcome': stub('welcome page'),
      '(auth)/phone': stub('phone page'),
      '(auth)/verify': VerifyScreen,
      'p/[id]': Product,
      'your-name': stub('name page'),
      'shop/_layout': () => <Slot />,
      'shop/new': stub('open a shop'),
      'messages/[id]': stub('chat page'),
      'legal/[page]': stub('legal page'),
      'deletion-scheduled': stub('deletion page'),
    },
    { initialUrl },
  );

/** Does something, then lets what follows from it happen (the router's test kit stops the clock). */
const go = (f: () => void) =>
  act(async () => {
    f();
    await jest.advanceTimersByTimeAsync(100);
  });
const session = (over: { isNewUser?: boolean; name?: string | null; consentRequired?: boolean }) =>
  ({
    isNewUser: over.isNewUser ?? false,
    user: {
      id: 'u1',
      language: 'en',
      name: over.name === undefined ? 'Meena' : over.name,
      consentRequired: over.consentRequired ?? false,
    },
  }) as unknown as AuthSession;
/** What the code page does when the code was right. */
const signIn = (over: Parameters<typeof session>[0] = {}) =>
  go(() => {
    const s = session(over);
    decideAfterSignIn(s);
    useSession.setState({ status: 'signedIn', user: s.user });
  });

beforeEach(() => {
  mockRan.mockClear();
  clearPendingLink();
  useSession.setState({ status: 'signedOut', user: null, guest: false });
});

describe('Without an account', () => {
  it('starts on the welcome page, and "Browse as guest" opens Home', async () => {
    await open();
    await go(() => undefined);
    expect(screen).toHavePathname('/welcome');
    await go(() => useSession.getState().browse());
    expect(screen).toHavePathname('/home');
  });

  it('starts on Home when that was chosen before', async () => {
    useSession.setState({ guest: true });
    await open();
    await go(() => undefined);
    expect(screen).toHavePathname('/home');
  });

  it('opens a shared link at once, on a cold start and while the welcome page is open', async () => {
    const link = redirectSystemPath({ path: `varor://p/${PRODUCT}`, initial: true });
    expect(link).toBe(`/p/${PRODUCT}`);
    await open(link!);
    await go(() => undefined);
    expect(screen).toHavePathname(`/p/${PRODUCT}`);
  });

  it('a link tapped on the welcome page opens over Home', async () => {
    await open();
    await go(() => undefined);
    await go(() => {
      expect(redirectSystemPath({ path: `varor://p/${PRODUCT}`, initial: false })).toBeNull();
    });
    expect(screen).toHavePathname(`/p/${PRODUCT}`);
    await go(() => router.back());
    expect(screen).toHavePathname('/home');
  });

  it('cannot open a page that belongs to an account', async () => {
    useSession.setState({ guest: true });
    await open();
    await go(() => router.push('/messages/c1' as never));
    expect(screen).not.toHavePathname('/messages/c1');
    expect(screen.queryByText('chat page')).toBeNull();
  });
});

describe('Signing in while looking around', () => {
  const atProduct = async () => {
    useSession.setState({ guest: true });
    await open();
    await go(() => router.push(`/p/${PRODUCT}` as never));
    await go(() => askSignIn({ reason: 'ask', button: 'ask:meena' }));
    expect(screen).toHavePathname('/phone');
    await go(() => router.push('/verify'));
  };

  it('comes back to the same page, and the button does its work once', async () => {
    await atProduct();
    await signIn();
    expect(screen).toHavePathname(`/p/${PRODUCT}`);
    expect(mockRan).toHaveBeenCalledTimes(1);
    await go(() => router.back());
    expect(screen).toHavePathname('/home');
  });

  it('comes back from the real code page too, which is still drawing while it closes', async () => {
    const confirm = jest.fn().mockResolvedValue({ firebaseIdToken: 't' });
    setPendingVerification({
      phone: '+919876543210',
      verification: { channel: 'sms', resendInSeconds: 30, confirm },
    });
    mockCreateSession.mockResolvedValue({
      ...session({}),
      accessTokenExpiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
    await atProduct();
    await go(() => {
      fireEvent.changeText(
        screen.getByLabelText('6-digit code', { includeHiddenElements: true }),
        '123456',
      );
    });
    // Drawn again by its countdown meanwhile: it must not go to the phone page by itself, or that
    // replaces the product page underneath.
    for (let i = 0; i < 40 && useSession.getState().status !== 'signedIn'; i++) {
      expect(screen).toHavePathname('/verify');
      await go(() => undefined);
    }
    for (let i = 0; i < 10; i++) await go(() => undefined);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(useSession.getState().status).toBe('signedIn');
    expect(screen).toHavePathname(`/p/${PRODUCT}`);
    expect(mockRan).toHaveBeenCalledTimes(1);
    await go(() => router.back());
    expect(screen).toHavePathname('/home');
  });

  it('a new person says a name first, then comes back', async () => {
    await atProduct();
    await signIn({ isNewUser: true, name: null });
    expect(screen).toHavePathname('/your-name');
    expect(mockRan).not.toHaveBeenCalled();
    await go(() => {
      expect(takeNextRoute()).toBeNull();
      router.back();
    });
    expect(screen).toHavePathname(`/p/${PRODUCT}`);
    expect(mockRan).toHaveBeenCalledTimes(1);
  });

  it('comes back after the consent page too', async () => {
    await atProduct();
    await signIn({ consentRequired: true });
    expect(screen).toHavePathname('/consent');
    expect(mockRan).not.toHaveBeenCalled();
    await go(() => useSession.setState({ user: session({}).user }));
    expect(screen).toHavePathname(`/p/${PRODUCT}`);
    expect(mockRan).toHaveBeenCalledTimes(1);
  });

  it('opens the page that was asked for', async () => {
    useSession.setState({ guest: true });
    await open();
    await go(() => openSignedIn('/shop/new', 'shop'));
    expect(screen).toHavePathname('/phone');
    await signIn();
    expect(screen).toHavePathname('/shop/new');
  });

  it('nothing happens by itself when the person only signed in', async () => {
    await atProduct();
    await go(() => askSignIn());
    await signIn();
    expect(screen).toHavePathname(`/p/${PRODUCT}`);
    expect(mockRan).not.toHaveBeenCalled();
  });
});

describe('From the welcome page, and out again', () => {
  it('signing in opens Home; a new person then sees the location page', async () => {
    await open();
    await go(() => askSignIn());
    await signIn({ isNewUser: true });
    expect(screen).toHavePathname('/location');
    await go(() => router.back());
    expect(screen).toHavePathname('/home');
  });

  it('signing out goes to the welcome page and forgets what was asked', async () => {
    useSession.setState({ status: 'signedIn', user: session({}).user });
    await open();
    await go(() => router.push(`/p/${PRODUCT}` as never));
    await go(() => useSession.setState({ status: 'signedOut', user: null, guest: false }));
    expect(screen).toHavePathname('/welcome');
    expect(screen.queryByText('product page')).toBeNull();
  });
});
