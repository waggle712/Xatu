import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { ApiRequestError, NetworkError } from '../../../lib/api';
import { fileStorage } from '../../../lib/queryClient';
import { useSendShopMessage } from '../api';
import {
  chatBoxes,
  clearChatBoxes,
  restoreChatBoxes,
  useChatBox,
  type WaitingMessage,
} from '../outbox';

jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('../../flags/api', () => ({ useServerFlag: () => true }));
const mockRequest = jest.fn();
jest.mock('../../../lib/api', () => ({
  ...jest.requireActual('../../../lib/api'),
  apiRequest: (...a: unknown[]) => mockRequest(...a),
}));

const files = new Map<string, string>();
jest.spyOn(fileStorage, 'getItem').mockImplementation(async (k) => files.get(k) ?? null);
jest.spyOn(fileStorage, 'setItem').mockImplementation(async (k, v) => void files.set(k, v));
jest.spyOn(fileStorage, 'removeItem').mockImplementation(async (k) => void files.delete(k));

const box = async () => (await renderHook(() => useChatBox('c1'))).result;
const write = (text: string): WaitingMessage => {
  chatBoxes.setDraft('c1', text);
  return chatBoxes.take('c1')!;
};
async function sender() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return (await renderHook(() => useSendShopMessage('c1'), { wrapper })).result;
}
const keyOf = (call: number) =>
  (mockRequest.mock.calls[call]![1] as { headers: Record<string, string> }).headers[
    'Idempotency-Key'
  ];

beforeEach(async () => {
  jest.clearAllMocks();
  await act(async () => clearChatBoxes());
  files.clear();
});

describe('The chat outbox', () => {
  it('has nothing to send from an empty box or a second tap', async () => {
    await act(async () => {
      expect(chatBoxes.take('c1')).toBeNull();
      chatBoxes.setDraft('c1', '   ');
      expect(chatBoxes.take('c1')).toBeNull();
      expect(write(' Hello ').body).toBe('Hello');
      expect(chatBoxes.take('c1')).toBeNull();
    });
    expect((await box()).current.waiting).toHaveLength(1);
  });

  it('repeats the same key after a lost answer, so the server keeps one message', async () => {
    const send = await sender();
    mockRequest.mockRejectedValueOnce(new NetworkError('timeout'));
    const m = write('Is it ready?');
    await act(async () => send.current.mutate(m));
    const view = await box();
    await waitFor(() => expect(view.current.waiting[0]?.failed).toBe(true));
    mockRequest.mockResolvedValueOnce({ id: 'm1' });
    await act(async () => send.current.mutate(chatBoxes.retry('c1', m.id)!));
    await waitFor(() => expect(view.current.waiting).toHaveLength(0));
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('uses a new key after the server said no, or it would only hear that no again', async () => {
    const send = await sender();
    mockRequest.mockRejectedValue(new ApiRequestError(403, 'chat_blocked', 'Blocked'));
    const m = write('Hello');
    await act(async () => send.current.mutate(m));
    const view = await box();
    await waitFor(() => expect(view.current.waiting[0]?.failed).toBe(true));
    await act(async () => send.current.mutate(chatBoxes.retry('c1', m.id)!));
    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('sends in the order written, one at a time', async () => {
    const send = await sender();
    let first!: (v: unknown) => void;
    mockRequest.mockReturnValueOnce(new Promise((r) => (first = r)));
    mockRequest.mockResolvedValueOnce({ id: 'm2' });
    await act(async () => {
      send.current.mutate(write('One'));
      send.current.mutate(write('Two'));
    });
    expect(mockRequest).toHaveBeenCalledTimes(1);
    await act(async () => first({ id: 'm1' }));
    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(2));
    expect(mockRequest.mock.calls.map((c) => (c[1] as { body: unknown }).body)).toEqual([
      { body: 'One' },
      { body: 'Two' },
    ]);
  });

  it('can only be retried once at a time', async () => {
    const m = write('Hello');
    expect(chatBoxes.retry('c1', m.id)).toBeNull();
    chatBoxes.failed('c1', m.id, new NetworkError('x'), false);
    expect(chatBoxes.retry('c1', m.id)).not.toBeNull();
    expect(chatBoxes.retry('c1', m.id)).toBeNull();
  });

  it('comes back after the app was closed: the draft as it was, the unsent as not sent', async () => {
    files.set(
      'chat-boxes',
      JSON.stringify({
        c1: { draft: 'Half', photoIds: [], waiting: [{ id: 'w', key: 'k', body: 'Lost' }] },
        c2: 'rubbish',
      }),
    );
    await act(async () => restoreChatBoxes());
    expect((await box()).current).toMatchObject({
      draft: 'Half',
      waiting: [{ id: 'w', key: 'k', body: 'Lost', failed: true }],
    });
  });

  it('leaves nothing on the phone at sign-out', async () => {
    jest.useFakeTimers();
    try {
      chatBoxes.setDraft('c1', 'Secret');
      jest.advanceTimersByTime(1000);
      expect(files.get('chat-boxes')).toContain('Secret');
      chatBoxes.setDraft('c1', 'Secret 2');
      await act(async () => clearChatBoxes());
      jest.advanceTimersByTime(1000);
    } finally {
      jest.useRealTimers();
    }
    expect(files.size).toBe(0);
    expect((await box()).current.draft).toBe('');
  });
});
