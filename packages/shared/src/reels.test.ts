import { describe, expect, it } from 'vitest';
import {
  createReelSchema,
  updateReelSchema,
  reelFeedQuerySchema,
  reelViewSchema,
  reelProductTapSchema,
  followSourceSchema,
  REELS_MAX_PRODUCTS,
  REELS_CAPTION_MAX,
} from './reels.ts';
import { SERVER_FEATURES } from './flags.ts';
import { mediaPurposeSchema, isPrivateMediaPurpose, isReelMediaPurpose } from './media.ts';
import { reportTargetSchema, parseShareLink, sharePath } from './social.ts';
import { reportQueueItemSchema } from './trust.ts';

const u = (n: number) => `123e4567-e89b-42d3-a456-42661417400${n}`;
const base = { videoId: u(0), coverId: u(1), caption: 'hello', productIds: [u(2), u(3)] };

describe('reels contracts', () => {
  it('constants', () => {
    expect(REELS_MAX_PRODUCTS).toBe(5);
    expect(REELS_CAPTION_MAX).toBe(300);
  });

  it('createReelSchema accepts a valid body and trims the caption', () => {
    const r = createReelSchema.safeParse({ ...base, caption: '  hi  ' });
    expect(r.success && r.data.caption).toBe('hi');
    expect(createReelSchema.safeParse({ ...base, caption: '', productIds: [] }).success).toBe(true);
  });

  it('createReelSchema rejects 6 products, duplicates, long caption and extra keys', () => {
    const six = [0, 1, 2, 3, 4, 5].map((n) => u(n));
    expect(createReelSchema.safeParse({ ...base, productIds: six }).success).toBe(false);
    expect(createReelSchema.safeParse({ ...base, productIds: [u(2), u(2)] }).success).toBe(false);
    expect(createReelSchema.safeParse({ ...base, caption: 'a'.repeat(301) }).success).toBe(false);
    expect(createReelSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });

  it('updateReelSchema needs at least one key and is strict', () => {
    expect(updateReelSchema.safeParse({}).success).toBe(false);
    expect(updateReelSchema.safeParse({ caption: 'x' }).success).toBe(true);
    expect(updateReelSchema.safeParse({ productIds: [] }).success).toBe(true);
    expect(updateReelSchema.safeParse({ caption: 'x', extra: 1 }).success).toBe(false);
    expect(updateReelSchema.safeParse({ productIds: [u(2), u(2)] }).success).toBe(false);
  });

  it('reelFeedQuerySchema mirrors the feed bounds and accepts deviceId', () => {
    const q = reelFeedQuerySchema.safeParse({ lat: '10.8', lng: '78.7' });
    expect(q.success && q.data.radiusKm).toBe(25);
    expect(reelFeedQuerySchema.safeParse({ lat: '10.8' }).success).toBe(false);
    expect(reelFeedQuerySchema.safeParse({ radiusKm: '101' }).success).toBe(false);
    expect(reelFeedQuerySchema.safeParse({ cursor: 'a'.repeat(301) }).success).toBe(false);
    expect(reelFeedQuerySchema.safeParse({ deviceId: 'abcdefgh' }).success).toBe(true);
    expect(reelFeedQuerySchema.safeParse({ deviceId: 'abc' }).success).toBe(false);
  });

  it('reelViewSchema', () => {
    expect(reelViewSchema.safeParse({ watchedMs: 0, completed: false }).success).toBe(true);
    expect(reelViewSchema.safeParse({ watchedMs: -1, completed: false }).success).toBe(false);
    expect(reelViewSchema.safeParse({ watchedMs: 1.5, completed: false }).success).toBe(false);
    expect(
      reelViewSchema.safeParse({ watchedMs: 5, completed: true, deviceId: 'abcdefgh' }).success,
    ).toBe(true);
    expect(reelViewSchema.safeParse({ watchedMs: 5, completed: true, deviceId: 'a' }).success).toBe(
      false,
    );
  });

  it('registers flag, public media purposes, report target', () => {
    expect(SERVER_FEATURES).toContain('reels');
    for (const p of ['reel_video', 'reel_cover']) {
      expect(mediaPurposeSchema.safeParse(p).success).toBe(true);
      expect(isPrivateMediaPurpose(p as 'reel_video')).toBe(false);
      expect(isReelMediaPurpose(p as 'reel_video')).toBe(true);
    }
    expect(isReelMediaPurpose('product_photo')).toBe(false);
    expect(reportTargetSchema.safeParse({ type: 'reel', id: u(0) }).success).toBe(true);
    const item = {
      id: u(0),
      targetType: 'reel',
      targetId: u(0),
      reason: 'r',
      details: null,
      status: 'open',
      resolution: null,
      openOnTarget: 1,
      createdAt: 'x',
    };
    expect(reportQueueItemSchema.safeParse(item).success).toBe(true);
  });

  it('share path /r/<id> round-trips', () => {
    expect(sharePath({ type: 'reel', id: u(0) })).toBe(`/r/${u(0)}`);
    expect(parseShareLink(`/r/${u(0)}`)).toEqual({ type: 'reel', id: u(0) });
    expect(parseShareLink(`https://varor.in/r/${u(0)}`)).toEqual({ type: 'reel', id: u(0) });
    expect(parseShareLink('/r/nope')).toBeNull();
  });
});

describe('reel taps and follow source', () => {
  const id = '0192f5e4-7b1a-7cc0-8000-000000000001';
  it('a product tap names one product id', () => {
    expect(reelProductTapSchema.safeParse({ productId: id }).success).toBe(true);
    expect(reelProductTapSchema.safeParse({ productId: 'x' }).success).toBe(false);
    expect(reelProductTapSchema.safeParse({}).success).toBe(false);
    expect(reelProductTapSchema.safeParse({ productId: id, deviceId: 'abcdefgh' }).success).toBe(
      true,
    );
    expect(reelProductTapSchema.safeParse({ productId: id, deviceId: 'abc' }).success).toBe(false);
  });
  it('the follow source is optional', () => {
    expect(followSourceSchema.safeParse({}).success).toBe(true);
    expect(followSourceSchema.safeParse({ sourceReelId: id }).success).toBe(true);
    expect(followSourceSchema.safeParse({ sourceReelId: 'x' }).success).toBe(false);
  });
});
