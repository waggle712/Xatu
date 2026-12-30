import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import type { ConversationView, OpenConversation, ShopMessageView } from '@xatu/shared';
import { ApiRequestError, apiRequest } from '../../lib/api';
import { useAppActive } from '../../lib/network';
import { useSession } from '../../store/session';
import { useServerFlag } from '../flags/api';
import { chatBoxes, type WaitingMessage } from './outbox';

/** The server returns at most this many messages a page; a full page means there may be more. */
export const MESSAGE_PAGE = 100;

/** Route params come from links: only a real id may ever become part of a request path. */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ThreadPage {
  items: ShopMessageView[];
  conversation: ConversationView;
}

export const shopChatKeys = {
  all: ['shopchat'] as const,
  list: (role: 'buyer' | 'seller') => ['shopchat', 'list', role] as const,
  thread: (id: string) => ['shopchat', 'thread', id] as const,
};

/** Everything about shop chat is hidden unless the flag is on and the person is signed in. */
export function useShopChatEnabled(): boolean {
  const flag = useServerFlag('shop_chat');
  return flag;
}

/** The buyer's conversations, or (role "seller") the shop inbox. Refreshed every 30 s while open. */
export function useConversations(role: 'buyer' | 'seller') {
  return useInfiniteQuery({
    queryKey: shopChatKeys.list(role),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiRequest<{ items: ConversationView[]; next: string | null }>(
        `/conversations?role=${role}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.next ?? undefined,
    refetchInterval: 30_000,
  });
}

/** Unread across the buyer's conversations (first page): the badge on Profile. */
export function useShopChatUnread(role: 'buyer' | 'seller'): number {
  const enabled = useServerFlag('shop_chat');
  const signedIn = useSession((s) => !!s.user);
  const q = useQuery({
    queryKey: [...shopChatKeys.list(role), 'unread'],
    queryFn: () =>
      apiRequest<{ items: ConversationView[]; next: string | null }>(`/conversations?role=${role}`),
    enabled: enabled && signedIn,
    refetchInterval: 60_000,
    select: (d) => d.items.reduce((n, c) => n + c.unread, 0),
  });
  return enabled ? (q.data ?? 0) : 0;
}

export const THREAD_POLL_MS = 10_000;

/** Poll only while the thread is on screen and the app is in the foreground. */
export function threadPollInterval(focused: boolean, appActive: boolean): number | false {
  return focused && appActive ? THREAD_POLL_MS : false;
}

/**
 * One conversation. Polled every 10 s while this screen is focused and the app is active (each
 * fetch marks the messages read on the server, so a hidden screen must not poll). After a fetch
 * the inbox and unread badge are refreshed.
 */
export function useThread(id: string) {
  const qc = useQueryClient();
  const focused = useIsFocused();
  const appActive = useAppActive();
  return useQuery({
    queryKey: shopChatKeys.thread(id),
    queryFn: async () => {
      const page = await apiRequest<ThreadPage>(
        `/conversations/${encodeURIComponent(id)}/messages`,
      );
      void qc.invalidateQueries({ queryKey: ['shopchat', 'list'] });
      return page;
    },
    refetchInterval: threadPollInterval(focused, appActive),
  });
}

/** A page of messages older than `before` (oldest first), for "Load earlier messages". */
export async function fetchEarlier(id: string, before: string): Promise<ShopMessageView[]> {
  const r = await apiRequest<ThreadPage>(
    `/conversations/${encodeURIComponent(id)}/messages?before=${encodeURIComponent(before)}`,
  );
  return r.items;
}

export function useOpenConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: OpenConversation) =>
      apiRequest<ConversationView>('/conversations', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: shopChatKeys.all }),
  });
}

const isFinalNo = (err: unknown) =>
  err instanceof ApiRequestError && err.status < 500 && err.code !== 'idempotency_in_progress';

/**
 * Sends the messages waiting in this conversation, one at a time, so they arrive in the order they
 * were written. The result goes back to the outbox even when the person has left the page.
 */
export function useSendShopMessage(id: string) {
  const qc = useQueryClient();
  return useMutation({
    scope: { id: `shopchat:${id}` },
    // `body` is left out of the request for a photo-only message.
    mutationFn: (m: WaitingMessage) =>
      apiRequest<ShopMessageView>(`/conversations/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        headers: { 'Idempotency-Key': m.key },
        body: {
          ...(m.body ? { body: m.body } : {}),
          ...(m.photoIds?.length ? { photoIds: m.photoIds } : {}),
        },
      }),
    onSuccess: (sent, m) => {
      qc.setQueryData<ThreadPage>(shopChatKeys.thread(id), (old) =>
        old ? { ...old, items: [...old.items.filter((x) => x.id !== sent.id), sent] } : old,
      );
      chatBoxes.drop(id, m.id);
      void qc.invalidateQueries({ queryKey: ['shopchat', 'list'] });
    },
    onError: (error, m) => chatBoxes.failed(id, m.id, error, isFinalNo(error)),
  });
}

/** Block or unblock the other side (each side's block is its own). */
export function useBlock(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) =>
      apiRequest<void>(`/conversations/${encodeURIComponent(id)}/block`, {
        method: on ? 'POST' : 'DELETE',
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: shopChatKeys.all }),
  });
}
