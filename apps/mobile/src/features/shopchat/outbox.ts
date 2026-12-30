import { SHOP_CHAT_LIMITS } from '@xatu/shared';
import { create } from 'zustand';
import { fileStorage } from '../../lib/queryClient';
import { uuidv4 } from '../../lib/uuid';

/** A message on its way to the shop chat, or one that did not get there. */
export interface WaitingMessage {
  id: string;
  /** Idempotency-Key: the same while the answer is unknown, so the server stores the message once. */
  key: string;
  body?: string;
  photoIds?: string[];
  failed: boolean;
  /** Why the last try failed (not kept after the app closes). */
  error?: unknown;
}

/** What is written but not sent yet in one conversation. */
export interface ChatBox {
  draft: string;
  photoIds: string[];
  waiting: WaitingMessage[];
}

const FILE = 'chat-boxes';
const SAVE_AFTER_MS = 400;
const EMPTY: ChatBox = { draft: '', photoIds: [], waiting: [] };

const useBoxes = create<{ boxes: Record<string, ChatBox> }>(() => ({ boxes: {} }));

let saving: ReturnType<typeof setTimeout> | null = null;

function save() {
  if (saving) clearTimeout(saving);
  saving = setTimeout(() => {
    saving = null;
    const { boxes } = useBoxes.getState();
    const kept = Object.fromEntries(
      Object.entries(boxes).map(([id, b]) => [
        id,
        { ...b, waiting: b.waiting.map(({ error: _error, ...m }) => m) },
      ]),
    );
    void fileStorage.setItem(FILE, JSON.stringify(kept)).catch(() => undefined);
  }, SAVE_AFTER_MS);
}

function change(id: string, next: (box: ChatBox) => ChatBox) {
  useBoxes.setState(({ boxes }) => {
    const { [id]: old = EMPTY, ...others } = boxes;
    const box = next(old);
    const empty = !box.draft && box.photoIds.length === 0 && box.waiting.length === 0;
    return { boxes: empty ? others : { ...others, [id]: box } };
  });
  save();
}

const changeWaiting = (id: string, messageId: string, next: Partial<WaitingMessage>) =>
  change(id, (b) => ({
    ...b,
    waiting: b.waiting.map((m) => (m.id === messageId ? { ...m, ...next } : m)),
  }));

export const chatBoxes = {
  setDraft: (id: string, draft: string) => change(id, (b) => ({ ...b, draft })),
  addPhoto: (id: string, photoId: string) =>
    change(id, (b) => ({
      ...b,
      photoIds: [...b.photoIds, photoId].slice(0, SHOP_CHAT_LIMITS.photosPerMessage),
    })),
  removePhotos: (id: string) => change(id, (b) => ({ ...b, photoIds: [] })),

  /** Takes what is in the box as one message to send; null when there is nothing (a double tap). */
  take: (id: string): WaitingMessage | null => {
    const box = useBoxes.getState().boxes[id] ?? EMPTY;
    const body = box.draft.trim();
    if (!body && box.photoIds.length === 0) return null;
    const message: WaitingMessage = {
      id: uuidv4(),
      key: uuidv4(),
      ...(body ? { body } : {}),
      ...(box.photoIds.length ? { photoIds: box.photoIds } : {}),
      failed: false,
    };
    change(id, (b) => ({ draft: '', photoIds: [], waiting: [...b.waiting, message] }));
    return message;
  },

  /**
   * `refused`: the server gave a final "no" (blocked, shop closed) and remembers it under the key,
   * so another try needs a new one. After a lost answer the message may be there already.
   */
  failed: (id: string, messageId: string, error: unknown, refused: boolean) =>
    changeWaiting(id, messageId, {
      failed: true,
      error,
      ...(refused ? { key: uuidv4() } : {}),
    }),

  /** The message to send again, or null when it is already on its way or gone. */
  retry: (id: string, messageId: string): WaitingMessage | null => {
    const old = useBoxes.getState().boxes[id]?.waiting.find((m) => m.id === messageId);
    if (!old?.failed) return null;
    const message: WaitingMessage = { ...old, failed: false, error: undefined };
    changeWaiting(id, messageId, message);
    return message;
  },

  /** Sent, or thrown away. */
  drop: (id: string, messageId: string) =>
    change(id, (b) => ({ ...b, waiting: b.waiting.filter((m) => m.id !== messageId) })),
};

export function useChatBox(id: string): ChatBox {
  return useBoxes((s) => s.boxes[id] ?? EMPTY);
}

const texts = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : [];

function readBox(x: unknown): ChatBox {
  const b = (x ?? {}) as Partial<ChatBox>;
  return {
    draft: typeof b.draft === 'string' ? b.draft : '',
    photoIds: texts(b.photoIds),
    waiting: (Array.isArray(b.waiting) ? b.waiting : [])
      .filter((m) => typeof m?.id === 'string' && typeof m.key === 'string')
      .map((m) => ({
        id: m.id,
        key: m.key,
        ...(typeof m.body === 'string' ? { body: m.body } : {}),
        ...(texts(m.photoIds).length ? { photoIds: texts(m.photoIds) } : {}),
        // The app closed before an answer: the person decides whether to try again.
        failed: true,
      })),
  };
}

let restored: Promise<void> | null = null;

/** Reads what was left from the last time, once; anything written meanwhile wins. */
export function restoreChatBoxes(): Promise<void> {
  restored ??= (async () => {
    try {
      const saved: unknown = JSON.parse((await fileStorage.getItem(FILE)) ?? '{}');
      if (!saved || typeof saved !== 'object') return;
      const boxes = Object.fromEntries(Object.entries(saved).map(([id, b]) => [id, readBox(b)]));
      useBoxes.setState((s) => ({ boxes: { ...boxes, ...s.boxes } }));
    } catch {
      // An unreadable file is the same as no drafts.
    }
  })();
  return restored;
}

/** Sign-out: nothing this person wrote stays on the phone. */
export async function clearChatBoxes(): Promise<void> {
  if (saving) clearTimeout(saving);
  saving = null;
  restored = null;
  useBoxes.setState({ boxes: {} });
  await fileStorage.removeItem(FILE);
}
