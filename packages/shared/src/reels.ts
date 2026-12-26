import { z } from 'zod';
import { feedQuerySchema, MAX_QUERY_LENGTH } from './discovery.ts';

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
  /** Comments people can read under it. */
  comments: number;
  products: {
    id: string;
    title: string;
    titleTa: string | null;
    priceFromPaise: string;
    /** More than one size or kind, so the price is where it starts. */
    hasOptions?: boolean;
    imageUrl: string | null;
    rating: { average: number | null; count: number };
  }[];
  createdAt: string;
};

export type ReelSellerView = ReelView & {
  /** `in_review`: posted, and waiting for staff to approve it before buyers see it. */
  status: 'processing' | 'in_review' | 'live' | 'held' | 'removed';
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

/**
 * GET /reels/find: reels buyers can see, by exactly one of: words (caption, shop, tagged products),
 * a product shown in them, or a shop. At most REELS_FIND_MAX, best or newest first.
 */
export const REELS_FIND_MAX = 20;
export const reelFindQuerySchema = z
  .strictObject({
    q: z.string().trim().min(2).max(MAX_QUERY_LENGTH).optional(),
    productId: id.optional(),
    shop: z.string().trim().toLowerCase().min(1).max(40).optional(),
  })
  .refine((v) => [v.q, v.productId, v.shop].filter((x) => x !== undefined).length === 1, {
    message: 'Send one of q, productId or shop.',
  });
export type ReelFindQuery = z.infer<typeof reelFindQuerySchema>;

// ───────────────────────────── Comments ─────────────────────────────

export const REEL_COMMENT_MAX = 300;

/** POST /reels/:id/comments. Contact details are masked before the comment is stored. */
export const createReelCommentSchema = z.strictObject({
  body: z.string().trim().min(1).max(REEL_COMMENT_MAX),
});

export type ReelCommentView = {
  id: string;
  body: string;
  /** A buyer's first name, or the shop's name when its maker wrote it. Null: no name given. */
  author: string | null;
  /** Written by the maker of this reel. */
  byMaker: boolean;
  mine: boolean;
  /** The writer and the reel's maker can delete it. */
  canDelete: boolean;
  createdAt: string;
};
/** GET /reels/:id/comments: newest first, 20 a page. */
export type ReelCommentPage = {
  items: ReelCommentView[];
  nextCursor: string | null;
  total: number;
};

/** POST /reels/:id/product-tap (counted once per viewer per reel per IST day). */
export const reelProductTapSchema = z.strictObject({
  productId: id,
  deviceId: deviceId.optional(),
});
export type ReelProductTap = z.infer<typeof reelProductTapSchema>;

/** PUT /me/following/:handle (optional body): the reel the follow came from, if any. */
export const followSourceSchema = z.strictObject({ sourceReelId: id.optional() });
export type FollowSource = z.infer<typeof followSourceSchema>;

// ───────────────────────────── Staff moderation ─────────────────────────────

/** POST /admin/reels/:id/moderation. `held` and `removed` show the reason to the seller. */
export const reelModerationSchema = z.strictObject({
  status: z.enum(['live', 'held', 'removed']),
  reason: z.string().trim().min(5).max(500),
});
export type ReelModeration = z.infer<typeof reelModerationSchema>;

/** GET /admin/reels: `shop` is a shop handle or id; `reported` keeps reels with open reports. */
export const adminReelsQuerySchema = z.strictObject({
  status: z.enum(['pending', 'live', 'held', 'removed']).optional(),
  shop: z.string().trim().min(1).max(80).optional(),
  reported: z.literal('true').optional(),
  /** Only reels waiting for staff to approve them. */
  waiting: z.literal('true').optional(),
  cursor: z.string().max(200).optional(),
});
export type AdminReelsQuery = z.infer<typeof adminReelsQuerySchema>;

/** The reason a reel is held when enough different people reported it. */
export const REEL_AUTOHIDE_REASON = 'auto_hidden_reports';
/** heldReason when staff held a reel while resolving a report (the staff note stays internal). */
export const REEL_HELD_AFTER_REPORT = 'held_after_report';

/** POST /admin/reel-comments/:id/moderation */
export const reelCommentModerationSchema = z.strictObject({
  status: z.enum(['live', 'held']),
  reason: z.string().trim().min(5).max(500),
});
export type ReelCommentModeration = z.infer<typeof reelCommentModerationSchema>;

export type AdminReelComment = {
  id: string;
  body: string;
  author: string | null;
  byMaker: boolean;
  status: 'live' | 'held';
  heldReason: string | null;
  openReports: number;
  createdAt: string;
};
/** GET /admin/reels/:id/comments */
export type AdminReelCommentPage = { items: AdminReelComment[]; nextCursor: string | null };

export type AdminReelItem = {
  id: string;
  status: 'pending' | 'live' | 'held' | 'removed';
  heldReason: string | null;
  /** Pending because staff have not approved it yet (not because its files are moving). */
  needsReview: boolean;
  caption: string;
  shop: { id: string; handle: string; businessName: string; photoUrl: string | null };
  openReports: number;
  deleted: boolean;
  createdAt: string;
  coverUrl: string | null;
  durationMs: number;
  stats: { views: number; likes: number; productTaps: number; comments: number };
};
export type AdminReelPage = { items: AdminReelItem[]; nextCursor: string | null };

export type AdminReelDetail = AdminReelItem & {
  videoUrl: string | null;
  products: { id: string; title: string | null; status: string; moderationStatus: string }[];
  edits: { before: unknown; after: unknown; createdAt: string }[];
  reports: {
    id: string;
    reason: string;
    details: string | null;
    status: string;
    createdAt: string;
  }[];
};
