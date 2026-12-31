import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import { Linking } from 'react-native';
import i18n from '../../../lib/i18n';
import { useLaunch } from '../../../lib/launch';
import { UpdateNotice } from '../UpdateNotice';

const mockApi = jest.fn();
const mockFiles = new Map<string, string>();
const mockFocused = jest.fn(() => true);
jest.mock('expo-application', () => ({ nativeBuildVersion: '6' }));
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused() }));
jest.mock('../../../lib/api', () => ({ apiRequest: (...a: unknown[]) => mockApi(...a) }));
const mockTrack = jest.fn();
jest.mock('../../../lib/analytics', () => ({ track: (...a: unknown[]) => mockTrack(...a) }));
jest.mock('../../../lib/queryClient', () => ({
  fileStorage: {
    getItem: (k: string) => Promise.resolve(mockFiles.get(k) ?? null),
    setItem: (k: string, v: string) => Promise.resolve(void mockFiles.set(k, v)),
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const STORE = 'https://play.google.com/store/apps/details?id=in.varor.app';
const show = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } })}
    >
      <ThemeProvider>
        <UpdateNotice />
      </ThemeProvider>
    </QueryClientProvider>,
  );
const title = () => screen.queryByText(i18n.t('update.title'));
const quiet = async () => {
  await waitFor(() => expect(mockApi).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(title()).toBeNull();
};

const did = () => mockTrack.mock.calls.map(([, props]) => (props as { action: string }).action);

beforeEach(async () => {
  jest.restoreAllMocks();
  mockTrack.mockReset();
  mockApi.mockReset().mockResolvedValue({ build: 8, storeUrl: STORE });
  mockFocused.mockReturnValue(true);
  mockFiles.clear();
  useLaunch.setState({ covered: false });
  await i18n.changeLanguage('en');
});

describe('"a new version is ready"', () => {
  it('shows on an older build and opens the store', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await show();
    await waitFor(() => expect(title()).toBeTruthy());
    expect(mockApi).toHaveBeenCalledWith(expect.stringMatching(/^\/app\/latest\?platform=/), {
      auth: false,
    });
    await fireEvent.press(screen.getByText(i18n.t('update.open')));
    expect(openURL).toHaveBeenCalledWith(STORE);
    expect(title()).toBeNull();
    expect(did()).toEqual(['shown', 'opened_store']);
  });

  it.each([
    ['this build is the newest', { build: 6, storeUrl: STORE }],
    ['the server has it switched off', { build: 0, storeUrl: STORE }],
    ['there is no store page yet', { build: 8, storeUrl: null }],
  ])('stays away when %s', async (_, latest) => {
    mockApi.mockResolvedValue(latest);
    await show();
    await quiet();
  });

  it('stays away when the server cannot be reached', async () => {
    mockApi.mockRejectedValue(new Error('offline'));
    await show();
    await quiet();
  });

  it('"Later" holds for three days, but not for an even newer build', async () => {
    const first = await show();
    await waitFor(() => expect(title()).toBeTruthy());
    await fireEvent.press(screen.getByText(i18n.t('update.later')));
    expect(title()).toBeNull();
    expect(did()).toEqual(['shown', 'later']);
    await first.unmount();

    const second = await show();
    await quiet();
    await second.unmount();

    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + 3 * 24 * 60 * 60 * 1000 + 1000);
    const third = await show();
    await waitFor(() => expect(title()).toBeTruthy());
    await third.unmount();

    jest.spyOn(Date, 'now').mockReturnValue(now);
    mockApi.mockResolvedValue({ build: 9, storeUrl: STORE });
    await show();
    await waitFor(() => expect(title()).toBeTruthy());
  });

  it('waits for the launch moment, and for Home to be the page on screen', async () => {
    useLaunch.setState({ covered: true });
    const view = await show();
    await new Promise((r) => setTimeout(r, 20));
    expect(mockApi).not.toHaveBeenCalled();
    await view.unmount();

    useLaunch.setState({ covered: false });
    mockFocused.mockReturnValue(false);
    await show();
    await quiet();
  });
});
