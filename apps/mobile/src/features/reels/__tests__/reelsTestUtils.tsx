import type { ReelView } from '@xatu/shared';

/** A reel as GET /reels/feed returns it. */
export function reel(n: number, over: Partial<ReelView> = {}): ReelView {
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  return {
    id,
    shop: {
      handle: `shop${n}`,
      businessName: `Shop ${n}`,
      coverUrl: null,
      verified: false,
      following: false,
    },
    videoUrl: `https://cdn.test/reel-${n}.mp4`,
    coverUrl: `https://cdn.test/reel-${n}.jpg`,
    durationMs: 15_000,
    caption: `Reel ${n}`,
    likes: 3,
    liked: false,
    comments: 2,
    products: [],
    createdAt: '2026-12-15T05:00:00.000Z',
    ...over,
  };
}
