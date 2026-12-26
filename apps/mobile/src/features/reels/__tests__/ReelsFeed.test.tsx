import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import * as Reanimated from 'react-native-reanimated';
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
jest.mock('../../catalog/QuickView', () => {
  const { Pressable } = jest.requireActual('react-native');
  return {
    ProductQuickView: (p: { subject: { id: string }; onClose: () => void }) => (
      <Pressable testID={`quick-${p.subject.id}`} onPress={p.onClose} />
    ),
  };
});
jest.mock('../CommentsSheet', () => {
  const { Pressable } = jest.requireActual('react-native');
  return {
    CommentsSheet: (p: { onClose: () => void }) => (
      <Pressable testID="comments" onPress={p.onClose} />
    ),
  };
});

const mockFeed = jest.fn();
const mockOne = jest.fn();
const mockView = jest.fn((..._a: unknown[]) => Promise.resolve());
jest.mock('../api', () => ({
  useReelsFeed: () => mockFeed(),
  reelsFromPages: jest.requireActual('../api').reelsFromPages,
  trailingEmptyPages: jest.requireActual('../api').trailingEmptyPages,
  useReel: () => mockOne(),
  useReelLike: () => ({ mutate: jest.fn() }),
  postReelView: (...a: unknown[]) => mockView(...a),
  postProductTap: () => Promise.resolve(),
}));

const reduced = jest.spyOn(Reanimated, 'useReducedMotion');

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
  reduced.mockReturnValue(false);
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

  it('plays nothing by itself when the phone asks for less motion', async () => {
    reduced.mockReturnValue(true);
    await wrap(<ReelPager reels={ten} deviceId="device-1234" />);
    await layout();
    expect(players.playing()).toEqual([]);
    await pageTo(1);
    await waitFor(() => expect(players.of(ten[1]!.videoUrl)).toBeDefined());
    expect(players.playing()).toEqual([]);
  });

  it('waits while a product or the comments are open over it, then goes on at the same reel', async () => {
    const shown = ten.map((r) => ({
      ...r,
      products: [
        {
          id: `p-${r.id}`,
          title: `Lamp of ${r.caption}`,
          titleTa: null,
          priceFromPaise: '45000',
          imageUrl: null,
          rating: { average: null, count: 0 },
        },
      ],
    }));
    await wrap(<ReelPager reels={shown} deviceId="device-1234" />);
    await layout();
    await pageTo(1);
    await waitFor(() => expect(players.of(shown[1]!.videoUrl)).toBeDefined());

    await fireEvent.press(screen.getByText('Lamp of Reel 2'));
    const quick = screen.getByTestId(`quick-${shown[1]!.products[0]!.id}`);
    expect(players.playing()).toEqual([]);
    await fireEvent.press(quick);
    expect(players.playing()).toEqual([players.of(shown[1]!.videoUrl)]);

    await fireEvent.press(screen.getAllByLabelText('Open the comments')[1]!);
    expect(players.playing()).toEqual([]);
    await fireEvent.press(screen.getByTestId('comments'));
    expect(players.playing()).toEqual([players.of(shown[1]!.videoUrl)]);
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

  it('counts only the time the video was really playing (not loading)', async () => {
    jest.useFakeTimers();
    try {
      players.autoEvents = false;
      await wrap(<ReelPager reels={ten.slice(0, 3)} deviceId="device-1234" />);
      await layout();
      const first = players.of(ten[0]!.videoUrl)!;
      // Still loading: asked to play, not playing yet.
      await act(async () => {
        jest.advanceTimersByTime(5_000);
      });
      await act(async () => first.emit('playingChange', { isPlaying: true }));
      await act(async () => {
        jest.advanceTimersByTime(2_000);
      });
      await act(async () => first.emit('playingChange', { isPlaying: false }));
      await act(async () => {
        jest.advanceTimersByTime(3_000);
      });
      await pageTo(1);
      const watched = (mockView.mock.calls[0]![1] as { watchedMs: number }).watchedMs;
      expect(watched).toBeGreaterThanOrEqual(1_900);
      expect(watched).toBeLessThan(2_500);
    } finally {
      jest.useRealTimers();
    }
  });

  it('never reports a reel that failed to play', async () => {
    jest.useFakeTimers();
    try {
      await wrap(<ReelPager reels={ten.slice(0, 3)} deviceId="device-1234" />);
      await layout();
      await act(async () => {
        jest.advanceTimersByTime(3_000);
      });
      await act(async () =>
        players.of(ten[0]!.videoUrl)!.emit('statusChange', { status: 'error' }),
      );
      await pageTo(2);
      expect(mockView.mock.calls.map((c) => c[0])).not.toContain(ten[0]!.id);
    } finally {
      jest.useRealTimers();
    }
  });

  it("says the last reel couldn't play, with a retry", async () => {
    const one = [ten[0]!];
    await wrap(<ReelPager reels={one} deviceId="device-1234" />);
    await layout();
    await act(async () => players.of(one[0]!.videoUrl)!.emit('statusChange', { status: 'error' }));
    expect(screen.getByText(i18n.t('reels.playFailed'))).toBeTruthy();
    const before = players.all.length;
    await fireEvent.press(screen.getByText(i18n.t('states.retry')));
    expect(screen.queryByText(i18n.t('reels.playFailed'))).toBeNull();
    expect(players.all.length).toBeGreaterThan(before);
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

  it('fetches on by itself when a page brought nothing new, then shows the end', async () => {
    const fetchNextPage = jest.fn();
    // Page 2 (after a cursor restart) repeats page 1 and there is more.
    mockFeed.mockReturnValue({
      ...page([reel(1), reel(2)]),
      data: {
        pages: [
          { items: [reel(1), reel(2)], next: 'n1' },
          { items: [reel(1), reel(2)], next: 'n2' },
        ],
      },
      hasNextPage: true,
      fetchNextPage,
    });
    const { rerender } = await wrap(<ReelsFeed />);
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
    // Three empty pages in a row: stop and say it's the end.
    mockFeed.mockReturnValue({
      ...page([]),
      data: {
        pages: [
          { items: [reel(1), reel(2)], next: 'n1' },
          { items: [reel(1)], next: 'n2' },
          { items: [reel(2)], next: 'n3' },
          { items: [], next: 'n4' },
        ],
      },
      hasNextPage: true,
      fetchNextPage,
    });
    fetchNextPage.mockClear();
    await rerender(
      <ThemeProvider>
        <ReelsFeed />
      </ThemeProvider>,
    );
    expect(fetchNextPage).not.toHaveBeenCalled();
    expect(screen.getByText(i18n.t('reels.endOfFeed'))).toBeTruthy();
  });

  it('shows a loading line while the next page loads and the end when there is no more', async () => {
    mockFeed.mockReturnValue({ ...page([reel(1)]), hasNextPage: true, isFetchingNextPage: true });
    const { rerender } = await wrap(<ReelsFeed />);
    expect(screen.getByLabelText(i18n.t('reels.loadingMore'))).toBeTruthy();
    mockFeed.mockReturnValue(page([reel(1)]));
    await rerender(
      <ThemeProvider>
        <ReelsFeed />
      </ThemeProvider>,
    );
    expect(screen.getByText(i18n.t('reels.endOfFeed'))).toBeTruthy();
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
