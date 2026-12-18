import { describe, expect, it } from 'vitest';
import { openConversationSchema, shopMessageSchema, SHOP_CHAT_LIMITS } from './shopchat.ts';
import { SERVER_FEATURES } from './flags.ts';
import { mediaPurposeSchema, isPrivateMediaPurpose } from './media.ts';
import { reportQueueItemSchema } from './trust.ts';

const id = '123e4567-e89b-42d3-a456-426614174000';

describe('shop chat contracts', () => {
  it('limits are fixed', () => {
    expect(SHOP_CHAT_LIMITS).toEqual({
      newConversationsPerDay: 10,
      messagesPerMinute: 20,
      bodyMax: 2000,
      photosPerMessage: 4,
    });
  });

  it('openConversationSchema is strict and checks the context id', () => {
    expect(openConversationSchema.safeParse({ shopHandle: 'lakshmi' }).success).toBe(true);
    expect(
      openConversationSchema.safeParse({ shopHandle: 'l', context: { type: 'reel', id } }).success,
    ).toBe(true);
    expect(openConversationSchema.safeParse({ shopHandle: 'l', extra: 1 }).success).toBe(false);
    expect(
      openConversationSchema.safeParse({ shopHandle: 'l', context: { type: 'product', id: 'x' } })
        .success,
    ).toBe(false);
  });

  it('shopMessageSchema needs a body or photos, within limits', () => {
    expect(shopMessageSchema.safeParse({}).success).toBe(false);
    expect(shopMessageSchema.safeParse({ body: '  ' }).success).toBe(false);
    expect(shopMessageSchema.safeParse({ photoIds: [id] }).success).toBe(true);
    expect(shopMessageSchema.safeParse({ body: 'hi' }).success).toBe(true);
    expect(shopMessageSchema.safeParse({ photoIds: [id, id, id, id, id] }).success).toBe(false);
    expect(shopMessageSchema.safeParse({ body: 'a'.repeat(2001) }).success).toBe(false);
  });

  it('registers the flag, private photo purpose and report target', () => {
    expect(SERVER_FEATURES).toContain('shop_chat');
    expect(mediaPurposeSchema.safeParse('chat_photo').success).toBe(true);
    expect(isPrivateMediaPurpose('chat_photo')).toBe(true);
    const item = {
      id,
      targetType: 'conversation',
      targetId: id,
      reason: 'r',
      details: null,
      status: 'open',
      resolution: null,
      openOnTarget: 1,
      createdAt: 'x',
    };
    expect(reportQueueItemSchema.safeParse(item).success).toBe(true);
  });
});
