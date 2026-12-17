import { z } from 'zod';
import { feedQuerySchema } from './discovery.ts';

/**
 * Seller Reels: short shop videos with tagged products. Limits come from the API config
 * (GET /reels/config); the caption and product caps are fixed.
 */
export const REELS_MAX_PRODUCTS = 5;
export const REELS_CAPTION_MAX = 300;

export type ReelsConfig = {
  minSeconds: number;
  maxSeconds: number;
  maxBytes: number;
  maxProducts: 5;
  captionMax: 300;
  perDay: number;
};

const id = z.string().uuid();
const caption = z.string().trim().max(REELS_CAPTION_MAX);
const productIds = z
  .array(id)
  .max(REELS_MAX_PRODUCTS)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'Each product only once.' });

/** POST /reels (the video and cover are media uploads with purposes reel_video and reel_cover). */
export const createReelSchema = z.strictObject({
  videoId: id,
  coverId: id,
  caption,
  productIds,
});
export type CreateReel = z.infer<typeof createReelSchema>;

/** PATCH /reels/:id */
export const updateReelSchema = z
  .strictObject({ caption: caption.optional(), productIds: productIds.optional() })
  .refine((v) => v.caption !== undefined || v.productIds !== undefined, {
    message: 'Change the caption or the products.',
  });
export type UpdateReel = z.infer<typeof updateReelSchema>;

/** Lets a signed-out phone be told apart (no repeats; views and taps counted once a day). */
const deviceId = z.string().min(8).max(64);

/** GET /reels/feed. deviceId lets signed-out viewers be told apart (no repeats). */
const { lat, lng, radiusKm, cursor } = feedQuerySchema.shape;
export const reelFeedQuerySchema = z
  .strictObject({ lat, lng, radiusKm, cursor, deviceId: deviceId.optional() })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), 'Send both lat and lng');
export type ReelFeedQuery = z.infer<typeof reelFeedQuerySchema>;

/** POST /reels/:id/view */
export const reelViewSchema = z.strictObject({
  watchedMs: z.number().int().min(0),
  completed: z.boolean(),
  deviceId: deviceId.optional(),
});
export type ReelViewInput = z.infer<typeof reelViewSchema>;

export type ReelView = {
  id: string;
  shop: {
    handle: string;
    businessName: string;
    coverUrl: string | null;
    verified: boolean;
    following: boolean;
  };
  videoUrl: string;
  coverUrl: string;
  durationMs: number;
  caption: string;
  likes: number;
  liked: boolean;
  products: {
    id: string;
    title: string;
    titleTa: string | null;
    priceFromPaise: string;
    imageUrl: string | null;
    rating: { average: number | null; count: number };
  }[];
  createdAt: string;
};

export type ReelSellerView = ReelView & {
  status: 'processing' | 'live' | 'held' | 'removed';
  heldReason: string | null;
  stats: { views: number; likes: number; productTaps: number; follows: number; chats: number };
};

/** GET /seller/reels: newest first, 20 a page; nextCursor is null on the last page. */
export type ReelSellerPage = { items: ReelSellerView[]; nextCursor: string | null };

/** GET /reels/feed: followed shops' new reels first, then nearby; 10 a page; next is null at the end. */
export const REELS_FEED_PAGE_SIZE = 10;
export type ReelFeedPage = { items: ReelView[]; next: string | null };

/** PUT and DELETE /reels/:id/like */
export type ReelLikeState = { likes: number; liked: boolean };

/** POST /reels/:id/product-tap (counted once per viewer per reel per IST day). */
export const reelProductTapSchema = z.strictObject({
  productId: id,
  deviceId: deviceId.optional(),
});
export type ReelProductTap = z.infer<typeof reelProductTapSchema>;

/** PUT /me/following/:handle (optional body): the reel the follow came from, if any. */
export const followSourceSchema = z.strictObject({ sourceReelId: id.optional() });
export type FollowSource = z.infer<typeof followSourceSchema>;
