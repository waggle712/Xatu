import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockFocused = jest.fn();
const mockActive = jest.fn();
const mockApi = jest.fn();
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused() }));
jest.mock('../../../lib/network', () => ({ useAppActive: () => mockActive() }));
jest.mock('../../../lib/api', () => ({
  apiRequest: (...a: unknown[]) => mockApi(...a),
  ApiRequestError: class extends Error {},
}));
jest.mock('../../flags/api', () => ({ useServerFlag: () => true }));

import { threadPollInterval, useThread } from '../api';

const page = { items: [], conversation: { id: 'c1' } };

const clients: QueryClient[] = [];
afterEach(() => {
  // The poll timers would keep the test process alive.
  for (const c of clients.splice(0)) c.clear();
});

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(qc);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, wrapper };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.mockResolvedValue(page);
});

describe('thread polling gate', () => {
  it('polls only while focused and the app is active', () => {
    expect(threadPollInterval(true, true)).toBe(10_000);
    expect(threadPollInterval(false, true)).toBe(false);
    expect(threadPollInterval(true, false)).toBe(false);
    expect(threadPollInterval(false, false)).toBe(false);
  });

  it('useThread sets refetchInterval from focus and app state', async () => {
    const { qc, wrapper } = setup();
    mockFocused.mockReturnValue(true);
    mockActive.mockReturnValue(true);
    const { rerender, unmount } = await renderHook(() => useThread('c1'), { wrapper });
    await waitFor(() => expect(mockApi).toHaveBeenCalled());
    const interval = () =>
      qc.getQueryCache().find({ queryKey: ['shopchat', 'thread', 'c1'] })?.observers[0]?.options
        .refetchInterval;
    expect(interval()).toBe(10_000);
    mockFocused.mockReturnValue(false);
    await rerender({});
    expect(interval()).toBe(false);
    mockFocused.mockReturnValue(true);
    mockActive.mockReturnValue(false);
    await rerender({});
    expect(interval()).toBe(false);
    unmount();
  });

  it('refreshes the inbox and unread queries after a fetch', async () => {
    const { qc, wrapper } = setup();
    mockFocused.mockReturnValue(true);
    mockActive.mockReturnValue(true);
    const spy = jest.spyOn(qc, 'invalidateQueries');
    const { unmount } = await renderHook(() => useThread('c1'), { wrapper });
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['shopchat', 'list'] }));
    unmount();
  });
});
