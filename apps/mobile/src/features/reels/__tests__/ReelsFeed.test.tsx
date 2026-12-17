import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import { ApiRequestError } from '../../../lib/api';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { ReelDetail, ReelPager, ReelsFeed } from '../ReelsFeed';
import { players } from './mockExpoVideo';
import { reel } from './reelsTestUtils';

jest.mock('expo-video', () => jest.requireActual('./mockExpoVideo'));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});
jest.mock('expo-haptics', () => ({
  impactAsync: () => Promise.resolve(),
  ImpactFeedbackStyle: { Light: 'light' },
}));
const mockFocused = jest.fn(() => true);
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useIsFocused: () => mockFocused(),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
const mockFlag = jest.fn(() => true);
jest.mock('../../flags/api', () => ({ useServerFlag: () => mockFlag() }));
const mockOnline = jest.fn(() => true);
jest.mock('../../../lib/network', () => ({
  useIsOnline: () => mockOnline(),
  useAppActive: () => true,
}));
jest.mock('../../discovery/useBuyerLocation', () => ({
  useBuyerLocation: () => ({ point: null, status: 'undetermined', request: jest.fn() }),
}));
jest.mock('../deviceId', () => ({ useDeviceId: () => 'device-1234' }));
jest.mock('../../shopchat/AskSellerButton', () => ({ AskSellerButton: () => null }));
jest.mock('../../social/api', () => ({
  useSocialEnabled: () => true,
  useIsFollowing: () => false,
  useToggleFollow: () => ({ mutate: jest.fn() }),
}));
jest.mock('../../shop/api', () => ({ useMyShop: () => ({ data: null }) }));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: { View } };
});
jest.mock('../../../components/varor', () => ({ usePop: () => ({ pop: jest.fn(), style: {} }) }));

const mockFeed = jest.fn();
const mockOne = jest.fn();
const mockView = jest.fn((..._a: unknown[]) => Promise.resolve());
jest.mock('../api', () => ({
  useReelsFeed: () => mockFeed(),
  reelsFromPages: (pages: { items: unknown[] }[]) => pages.flatMap((p) => p.items),
  useReel: () => mockOne(),
  useReelLike: () => ({ mutate: jest.fn() }),
  postReelView: (...a: unknown[]) => mockView(...a),
  postProductTap: () => Promise.resolve(),
}));

const HEIGHT = 800;
const wrap = (ui: React.ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);

/** Lays the pager out at HEIGHT and pages to `index`, as a finger swipe would. */
async function pageTo(index: number) {
  const list = screen.getByTestId('reels-pager');
  const nativeEvent = {
    contentOffset: { x: 0, y: index * HEIGHT },
    contentSize: { width: 400, height: HEIGHT * 10 },
    layoutMeasurement: { width: 400, height: HEIGHT },
  };
  await fireEvent.scroll(list, { nativeEvent });
  await fireEvent(list, 'momentumScrollEnd', { nativeEvent });
}

async function layout() {
  const nativeEvent = { layout: { x: 0, y: 0, width: 400, height: HEIGHT } };
  await fireEvent(screen.getByTestId('reels-pager-frame'), 'layout', { nativeEvent });
  const list = screen.getByTestId('reels-pager');
  await fireEvent(list, 'layout', { nativeEvent });
  await fireEvent(list, 'contentSizeChange', 400, HEIGHT * 10);
}

const page = (items: ReturnType<typeof reel>[]) => ({
  isPending: false,
  isError: false,
  data: { pages: [{ items, next: null }] },
  fetchNextPage: jest.fn(),
  hasNextPage: false,
  isFetchingNextPage: false,
  refetch: jest.fn(),
});

beforeEach(async () => {
  jest.clearAllMocks();
  players.reset();
  mockFlag.mockReturnValue(true);
  mockOnline.mockReturnValue(true);
  mockFocused.mockReturnValue(true);
  await i18n.changeLanguage('en');
  useSession.setState({ status: 'signedIn', user: { id: 'u1', name: 'Ravi' } as never });
});

describe('ReelPager', () => {
  const ten = Array.from({ length: 10 }, (_, i) => reel(i + 1));

  it('plays only the focused reel, with at most 2 players mounted while scrolling 10 reels', async () => {
    await wrap(<ReelPager reels={ten} deviceId="device-1234" />);
    await layout();
    expect(players.playing()).toEqual([players.of(ten[0]!.videoUrl)]);
    for (let i = 1; i < 10; i++) {
      await pageTo(i);
      // The list renders the new page's cells a moment after the scroll.
      await waitFor(() => expect(players.of(ten[i]!.videoUrl)).toBeDefined());
      expect(players.live.size).toBeLessThanOrEqual(2);
      expect(players.playing()).toEqual([players.of(ten[i]!.videoUrl)]);
    }
    expect(players.maxLive).toBeLessThanOrEqual(2);
    expect(screen.getAllByTestId('video-view').length).toBeLessThanOrEqual(2);
  });

  it('moves on to the next reel when the player fails', async () => {
    const three = ten.slice(0, 3);
    await wrap(<ReelPager reels={three} deviceId="device-1234" />);
    await layout();
    await act(async () =>
      players.of(three[0]!.videoUrl)!.emit('statusChange', { status: 'error' }),
    );
    expect(players.playing()).toEqual([players.of(three[1]!.videoUrl)]);
  });

  it('reports the view of a reel when the viewer leaves it', async () => {
    jest.useFakeTimers();
    try {
      await wrap(<ReelPager reels={ten.slice(0, 3)} deviceId="device-1234" />);
      await layout();
      await act(async () => {
        jest.advanceTimersByTime(4_000);
      });
      await pageTo(1);
      expect(mockView).toHaveBeenCalledWith(ten[0]!.id, {
        watchedMs: expect.any(Number),
        completed: false,
        deviceId: 'device-1234',
      });
      const watched = (mockView.mock.calls[0]![1] as { watchedMs: number }).watchedMs;
      expect(Number.isInteger(watched)).toBe(true);
      expect(watched).toBeGreaterThanOrEqual(3_900);
    } finally {
      jest.useRealTimers();
    }
  });

  it('pauses when the tab is left', async () => {
    const { rerender } = await wrap(<ReelPager reels={ten.slice(0, 2)} deviceId="device-1234" />);
    expect(players.playing()).toHaveLength(1);
    mockFocused.mockReturnValue(false);
    await rerender(
      <ThemeProvider>
        <ReelPager reels={ten.slice(0, 2)} deviceId="device-1234" />
      </ThemeProvider>,
    );
    expect(players.playing()).toHaveLength(0);
  });
});

describe('ReelsFeed', () => {
  it('shows the empty state when there are no reels nearby', async () => {
    mockFeed.mockReturnValue(page([]));
    await wrap(<ReelsFeed />);
    expect(screen.getByText(i18n.t('reels.emptyNearby'))).toBeTruthy();
  });

  it('shows the offline state when offline with nothing loaded', async () => {
    mockOnline.mockReturnValue(false);
    mockFeed.mockReturnValue({ isPending: true, isError: false, data: undefined });
    await wrap(<ReelsFeed />);
    expect(screen.getByText(i18n.t('reels.offline'))).toBeTruthy();
  });

  it('shows the error state with a retry', async () => {
    const refetch = jest.fn();
    mockFeed.mockReturnValue({
      isPending: false,
      isError: true,
      error: new ApiRequestError(500, 'internal', 'boom'),
      data: undefined,
      refetch,
    });
    await wrap(<ReelsFeed />);
    await fireEvent.press(screen.getByText(i18n.t('states.retry')));
    expect(refetch).toHaveBeenCalled();
  });

  it('says reels are not open when the flag is off', async () => {
    mockFlag.mockReturnValue(false);
    mockFeed.mockReturnValue({ isPending: true, isError: false, data: undefined });
    await wrap(<ReelsFeed />);
    expect(screen.getByText(i18n.t('reels.off'))).toBeTruthy();
  });

  it('shows the reels', async () => {
    mockFeed.mockReturnValue(page([reel(1), reel(2)]));
    await wrap(<ReelsFeed />);
    expect(screen.getByText('Reel 1')).toBeTruthy();
  });
});

describe('ReelDetail', () => {
  it('says the reel is unavailable when it was removed', async () => {
    mockOne.mockReturnValue({
      isPending: false,
      isError: true,
      error: new ApiRequestError(404, 'reel_not_found', 'not found'),
      refetch: jest.fn(),
    });
    await wrap(<ReelDetail id={reel(1).id} />);
    expect(screen.getByText(i18n.t('reels.unavailable'))).toBeTruthy();
  });

  it('shows the reel', async () => {
    mockOne.mockReturnValue({ isPending: false, isError: false, data: reel(7) });
    await wrap(<ReelDetail id={reel(7).id} />);
    expect(screen.getByText('Reel 7')).toBeTruthy();
  });
});
