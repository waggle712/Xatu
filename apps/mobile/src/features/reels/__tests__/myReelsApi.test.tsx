import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { ApiRequestError } from '../../../lib/api';
import { reelKeys, useDeleteReel, useMyReels, useUpdateReel } from '../api';

const mockApi = jest.fn();
jest.mock('../../../lib/api', () => {
  const actual = jest.requireActual('../../../lib/api');
  return { ...actual, apiRequest: (...a: unknown[]) => mockApi(...a) };
});

let qc: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
const row = (id: string, caption = 'c') => ({ id, caption });
const seed = () =>
  qc.setQueryData(reelKeys.mine, {
    pages: [{ items: [row('a'), row('b')], nextCursor: null }],
    pageParams: [null],
  });
const ids = () =>
  (qc.getQueryData(reelKeys.mine) as { pages: { items: { id: string }[] }[] }).pages[0]!.items.map(
    (r) => r.id,
  );

beforeEach(() => {
  mockApi.mockReset();
  qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
});

describe('useMyReels', () => {
  it('asks for the first page, then the next with the encoded nextCursor', async () => {
    mockApi
      .mockResolvedValueOnce({ items: [row('a')], nextCursor: 'x y/1' })
      .mockResolvedValueOnce({ items: [row('b')], nextCursor: null });
    const { result } = await renderHook(() => useMyReels(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(mockApi).toHaveBeenNthCalledWith(1, '/seller/reels');
    await act(async () => {
      await result.current.fetchNextPage();
    });
    expect(mockApi).toHaveBeenNthCalledWith(2, '/seller/reels?cursor=x%20y%2F1');
  });

  it('restart drops the old pages and loads page 1 again', async () => {
    mockApi.mockResolvedValue({ items: [row('a')], nextCursor: null });
    const { result } = await renderHook(() => useMyReels(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    await act(async () => {
      await result.current.restart();
    });
    expect(mockApi).toHaveBeenLastCalledWith('/seller/reels');
  });
});

describe('useUpdateReel', () => {
  it('PATCHes and puts the saved reel into the cached page', async () => {
    seed();
    mockApi.mockResolvedValue(row('b', 'new'));
    const { result } = await renderHook(() => useUpdateReel(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: 'b', caption: 'new', productIds: [] });
    });
    expect(mockApi).toHaveBeenCalledWith('/seller/reels/b', {
      method: 'PATCH',
      body: { caption: 'new', productIds: [] },
    });
    const data = qc.getQueryData(reelKeys.mine) as { pages: { items: { caption: string }[] }[] };
    expect(data.pages[0]!.items[1]!.caption).toBe('new');
  });
});

describe('useDeleteReel', () => {
  it('drops the row on success', async () => {
    seed();
    mockApi.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useDeleteReel(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync('a');
    });
    expect(ids()).toEqual(['b']);
  });

  it('drops the row on 404 reel_not_found, and keeps it on other errors', async () => {
    seed();
    mockApi.mockRejectedValueOnce(new ApiRequestError(500, 'boom', 'x'));
    const { result } = await renderHook(() => useDeleteReel(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync('a').catch(() => undefined);
    });
    expect(ids()).toEqual(['a', 'b']);
    mockApi.mockRejectedValueOnce(new ApiRequestError(404, 'reel_not_found', 'gone'));
    await act(async () => {
      await result.current.mutateAsync('a').catch(() => undefined);
    });
    expect(ids()).toEqual(['b']);
  });
});
