import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { DEFAULT_RADIUS_KM } from '@xatu/shared';
import type { ReactNode } from 'react';
import { ApiRequestError } from '../../../lib/api';
import { useSession } from '../../../store/session';
import {
  fetchFeedPage,
  postProductTap,
  postReelView,
  reelsFromPages,
  useReelLike,
  useReelsFeed,
} from '../api';
import { reel } from './reelsTestUtils';

const mockApi = jest.fn();
jest.mock('../../../lib/api', () => {
  const actual = jest.requireActual('../../../lib/api');
  return { ...actual, apiRequest: (...a: unknown[]) => mockApi(...a) };
});

beforeEach(() => {
  mockApi.mockReset();
  useSession.setState({ status: 'signedIn', user: { id: 'u1' } as never });
});

describe('fetchFeedPage', () => {
  it('asks for a page with the place, radius, cursor and device id', async () => {
    mockApi.mockResolvedValue({ items: [], next: null });
    await fetchFeedPage({ lat: 10.8, lng: 78.7 }, 'abc', 'device-1234');
    const url = mockApi.mock.calls[0]![0] as string;
    expect(url).toMatch(/^\/reels\/feed\?/);
    const q = new URLSearchParams(url.split('?')[1]);
    expect(q.get('lat')).toBe('10.8');
    expect(q.get('lng')).toBe('78.7');
    // The same radius as the home feed and the API's default.
    expect(q.get('radiusKm')).toBe(String(DEFAULT_RADIUS_KM));
    expect(q.get('cursor')).toBe('abc');
    expect(q.get('deviceId')).toBe('device-1234');
  });

  it('starts again from the first page when the cursor has expired', async () => {
    mockApi
      .mockRejectedValueOnce(new ApiRequestError(400, 'invalid_cursor', 'old'))
      .mockResolvedValue({ items: [reel(1)], next: 'n2' });
    const page = await fetchFeedPage(null, 'old', undefined);
    expect(page.items).toHaveLength(1);
    const retry = mockApi.mock.calls[1]![0] as string;
    expect(retry).not.toContain('cursor=');
  });

  it('passes other errors on', async () => {
    mockApi.mockRejectedValue(new ApiRequestError(404, 'feature_off', 'off'));
    await expect(fetchFeedPage(null, null, undefined)).rejects.toThrow('off');
  });
});

describe('reelsFromPages', () => {
  it('drops reels already shown on an earlier page', () => {
    const out = reelsFromPages([
      { items: [reel(1), reel(2)], next: 'x' },
      { items: [reel(2), reel(3)], next: null },
    ]);
    expect(out.map((r) => r.caption)).toEqual(['Reel 1', 'Reel 2', 'Reel 3']);
  });
});

describe('view and tap reports', () => {
  it('posts the view and never throws', async () => {
    mockApi.mockRejectedValue(new Error('offline'));
    await expect(
      postReelView('r1', { watchedMs: 1200, completed: false, deviceId: 'device-1234' }),
    ).resolves.toBeUndefined();
    expect(mockApi).toHaveBeenCalledWith('/reels/r1/view', {
      method: 'POST',
      body: { watchedMs: 1200, completed: false, deviceId: 'device-1234' },
      auth: 'optional',
    });
  });

  it('posts a product tap', async () => {
    mockApi.mockResolvedValue(undefined);
    await postProductTap('r1', 'p1', 'device-1234');
    expect(mockApi).toHaveBeenCalledWith('/reels/r1/product-tap', {
      method: 'POST',
      body: { productId: 'p1', deviceId: 'device-1234' },
      auth: 'optional',
    });
  });
});

describe('useReelsFeed', () => {
  it('a guest who signs in keeps the reels that were in front of them', async () => {
    useSession.setState({ status: 'signedOut', user: null });
    mockApi.mockResolvedValue({ items: [reel(1), reel(2)], next: null });
    const qc = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const { result } = await renderHook(() => useReelsFeed(null, 'device-1234'), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      ),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockApi.mock.calls[0]![1]).toEqual({ auth: 'optional' });
    // Asked again now, the server would put the followed shops first.
    mockApi.mockResolvedValue({ items: [reel(9)], next: null });
    await act(async () => {
      useSession.setState({ status: 'signedIn', user: { id: 'u1' } as never });
    });
    expect(result.current.data?.pages[0]?.items.map((r) => r.id)).toEqual([reel(1).id, reel(2).id]);
    expect(mockApi).toHaveBeenCalledTimes(1);
  });
});

describe('useReelLike', () => {
  function wrapper(qc: QueryClient) {
    return ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
  }

  it('likes with PUT and updates the reel in the feed', async () => {
    const qc = new QueryClient({
      defaultOptions: {
        queries: { gcTime: Infinity },
        mutations: { retry: false, gcTime: Infinity },
      },
    });
    const key = ['reels', 'feed', null, null];
    qc.setQueryData(key, { pages: [{ items: [reel(1)], next: null }], pageParams: [null] });
    mockApi.mockResolvedValue({ likes: 4, liked: true });
    const { result } = await renderHook(() => useReelLike(reel(1).id), { wrapper: wrapper(qc) });
    await act(async () => {
      await result.current.mutateAsync({ on: true });
    });
    expect(mockApi).toHaveBeenCalledWith(`/reels/${reel(1).id}/like`, { method: 'PUT' });
    await waitFor(() => {
      const data = qc.getQueryData<{ pages: { items: { likes: number; liked: boolean }[] }[] }>(
        key,
      );
      expect(data!.pages[0]!.items[0]).toMatchObject({ likes: 4, liked: true });
    });
  });

  it('unlikes with DELETE', async () => {
    const qc = new QueryClient({
      defaultOptions: {
        queries: { gcTime: Infinity },
        mutations: { retry: false, gcTime: Infinity },
      },
    });
    mockApi.mockResolvedValue({ likes: 2, liked: false });
    const { result } = await renderHook(() => useReelLike('r1'), { wrapper: wrapper(qc) });
    await act(async () => {
      await result.current.mutateAsync({ on: false });
    });
    expect(mockApi).toHaveBeenCalledWith('/reels/r1/like', { method: 'DELETE' });
  });
});
