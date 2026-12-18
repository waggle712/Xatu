import { z } from 'zod';
import type { Image } from './media.ts';

/**
 * Shop chat: a buyer asks a shop about a pre-order before ordering. What people write here never
 * goes to push, analytics or the outbox; contacts are masked (maskContacts) before it is stored.
 */
export const SHOP_CHAT_LIMITS = {
  newConversationsPerDay: 10,
  messagesPerMinute: 20,
  bodyMax: 2000,
  photosPerMessage: 4,
} as const;

/** POST /shop-chats: open (or get) the conversation with a shop, optionally about a product or reel. */
export const openConversationSchema = z.strictObject({
  shopHandle: z.string().trim().min(1).max(60),
  context: z
    .discriminatedUnion('type', [
      z.strictObject({ type: z.literal('product'), id: z.string().uuid() }),
      z.strictObject({ type: z.literal('reel'), id: z.string().uuid() }),
    ])
    .optional(),
});
export type OpenConversation = z.infer<typeof openConversationSchema>;

/** POST /shop-chats/:id/messages */
export const shopMessageSchema = z
  .strictObject({
    body: z.string().trim().min(1).max(SHOP_CHAT_LIMITS.bodyMax).optional(),
    photoIds: z.array(z.string().uuid()).min(1).max(SHOP_CHAT_LIMITS.photosPerMessage).optional(),
  })
  .refine((v) => v.body !== undefined || v.photoIds !== undefined, {
    message: 'Write a message or add a photo.',
    path: ['body'],
  });
export type ShopMessage = z.infer<typeof shopMessageSchema>;

export type ConversationView = {
  id: string;
  shop: { handle: string; businessName: string; coverUrl: string | null };
  /** Null when the buyer has no name or deleted the account: the app shows its own wording. */
  buyer: { displayName: string | null; deleted: boolean };
  /** Which side the signed-in person is on. */
  me: 'buyer' | 'seller';
  /** `photo`: the last message is photos only (preview is empty; the app words it). */
  lastMessage: { preview: string; kind: 'text' | 'photo'; at: string } | null;
  unread: number;
  /** Either side has blocked. */
  blocked: boolean;
  /** The signed-in side's own block is set (only that side can lift it). */
  blockedByMe: boolean;
  canSend: boolean;
  context: { type: 'product' | 'reel'; id: string } | null;
};

export type ShopMessageView = {
  id: string;
  from: 'buyer' | 'seller';
  body: string;
  photos: Image[];
  /** The sender deleted their account: body is empty and the app shows a placeholder. */
  removed?: true;
  createdAt: string;
};
