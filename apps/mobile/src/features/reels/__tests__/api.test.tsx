import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { ApiRequestError, NetworkError } from '../../../lib/api';
import { useCreateReel } from '../api';

const mockApi = jest.fn();
jest.mock('../../../lib/api', () => {
  const actual = jest.requireActual('../../../lib/api');
  return { ...actual, apiRequest: (...a: unknown[]) => mockApi(...a) };
});

const input = {
  videoId: '00000000-0000-4000-8000-000000000001',
  coverId: '00000000-0000-4000-8000-000000000002',
  caption: 'New diyas',
  productIds: [],
};

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const keys = () =>
  mockApi.mock.calls.map(
    ([, o]) => (o as { headers: Record<string, string> }).headers['Idempotency-Key'],
  );

async function post(result: { current: ReturnType<typeof useCreateReel> }, body = input) {
  await act(async () => {
    await result.current.mutateAsync(body).catch(() => undefined);
  });
}

beforeEach(() => mockApi.mockReset());

describe('useCreateReel', () => {
  it('posts to /seller/reels with an Idempotency-Key', async () => {
    mockApi.mockResolvedValue({ id: 'r1' });
    const { result } = await renderHook(() => useCreateReel(), { wrapper });
    await post(result);
    expect(mockApi).toHaveBeenCalledWith(
      '/seller/reels',
      expect.objectContaining({ method: 'POST', body: input }),
    );
    expect(keys()[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('keeps the key when the network failed, so the retry cannot post twice', async () => {
    mockApi.mockRejectedValueOnce(new NetworkError('offline')).mockResolvedValue({ id: 'r1' });
    const { result } = await renderHook(() => useCreateReel(), { wrapper });
    await post(result);
    await post(result);
    expect(keys()[0]).toBe(keys()[1]);
  });

  it('uses a new key after a final 4xx (the API stores it and replays it for that key)', async () => {
    mockApi
      .mockRejectedValueOnce(new ApiRequestError(400, 'invalid_products', 'not live'))
      .mockResolvedValue({ id: 'r1' });
    const { result } = await renderHook(() => useCreateReel(), { wrapper });
    await post(result);
    await post(result);
    expect(keys()[0]).not.toBe(keys()[1]);
  });

  it('uses a new key when the reel changed between attempts', async () => {
    mockApi.mockRejectedValueOnce(new NetworkError('offline')).mockResolvedValue({ id: 'r1' });
    const { result } = await renderHook(() => useCreateReel(), { wrapper });
    await post(result);
    await post(result, { ...input, caption: 'Changed' });
    expect(keys()[0]).not.toBe(keys()[1]);
  });

  it('uses a new key for the next reel after a success', async () => {
    mockApi.mockResolvedValue({ id: 'r1' });
    const { result } = await renderHook(() => useCreateReel(), { wrapper });
    await post(result);
    await post(result);
    expect(keys()[0]).not.toBe(keys()[1]);
  });
});
