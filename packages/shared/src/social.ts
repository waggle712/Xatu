import { z } from 'zod';
import { productCardSchema } from './catalog.ts';
import { imageSchema } from './media.ts';
import { handleRefSchema } from './seller.ts';
import { APP_SCHEME } from '@xatu/config/brand';

// ───────────────────────────── Saved and following ─────────────────────────────

/** Caps so one account can't grow unbounded lists (and the "saved ids" query stays small). */
export const MAX_SAVED_PRODUCTS = 500;
export const MAX_FOLLOWED_SHOPS = 500;

/** What the app needs to draw hearts and Follow buttons: ids only, for the signed-in buyer. */
export const savedStateSchema = z.object({
  productIds: z.array(z.string().uuid()),
  shopHandles: z.array(z.string()),
});
export type SavedState = z.infer<typeof savedStateSchema>;

/** A product in the buyer's Saved list: the usual card plus whose it is. */
export const savedProductCardSchema = productCardSchema.extend({
  maker: z.object({ handle: z.string(), businessName: z.string(), verified: z.boolean() }),
});
export type SavedProductCard = z.infer<typeof savedProductCardSchema>;

/** A shop in the buyer's Following list. Public fields only. */
export const followedShopSchema = z.object({
  handle: z.string(),
  businessName: z.string(),
  verified: z.boolean(),
  areaName: z.string().nullable(),
  city: z.string(),
  cover: imageSchema.nullable(),
  acceptingOrders: z.boolean(),
});
export type FollowedShop = z.infer<typeof followedShopSchema>;

// ───────────────────────────── Reports ─────────────────────────────

export const REPORT_REASONS = [
  'counterfeit',
  'prohibited',
  'misleading',
  'unsafe',
  'offensive',
  'scam',
  'other',
] as const;
export const reportReasonSchema = z.enum(REPORT_REASONS);
export type ReportReason = z.infer<typeof reportReasonSchema>;
export const MAX_REPORT_DETAILS = 500;

export const reportTargetSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('product'), id: z.string().uuid() }),
  z.strictObject({
    type: z.literal('shop'),
    handle: z.string().trim().toLowerCase().pipe(handleRefSchema),
  }),
  // Prompt 19: a review (abusive, fake, or someone's private details).
  z.strictObject({ type: z.literal('review'), id: z.string().uuid() }),
  // Pre-order shop chat: a conversation (abuse, spam, off-platform payment asks).
  z.strictObject({ type: z.literal('conversation'), id: z.string().uuid() }),
  // Seller Reels: a reel (misleading, offensive, scam).
  z.strictObject({ type: z.literal('reel'), id: z.string().uuid() }),
  z.strictObject({ type: z.literal('reel_comment'), id: z.string().uuid() }),
]);
export type ReportTarget = z.infer<typeof reportTargetSchema>;

export const createReportSchema = z
  .strictObject({
    target: reportTargetSchema,
    reason: reportReasonSchema,
    /** Optional, but needed for "other". Stored for the trust team; never sent to analytics. */
    details: z.string().trim().max(MAX_REPORT_DETAILS).optional(),
  })
  .transform(({ details, ...rest }) => (details ? { ...rest, details } : rest))
  .refine((r) => r.reason !== 'other' || 'details' in r, {
    message: 'Please tell us what is wrong',
    path: ['details'],
  });
export type CreateReportRequest = z.input<typeof createReportSchema>;
export type CreateReport = z.output<typeof createReportSchema>;

export const reportReceiptSchema = z.object({
  id: z.string().uuid(),
  /** True when this person already had an open report on the same listing or shop. */
  alreadyReported: z.boolean(),
});
export type ReportReceipt = z.infer<typeof reportReceiptSchema>;

// ───────────────────────────── Share links ─────────────────────────────

export const productSharePath = (id: string) => `/p/${id}`;
export const shopSharePath = (handle: string) => `/s/${handle}`;
export const shareUrl = (base: string, path: string) => `${base.replace(/\/+$/, '')}${path}`;

export type ShareTarget =
  | { type: 'product'; id: string }
  | { type: 'shop'; handle: string }
  | { type: 'reel'; id: string }
  /** Order Together (prompt 29): a group's share token, <uuid>.<22-char mac>. */
  | { type: 'group'; token: string };

const uuid = z.string().uuid();

/**
 * Reads an incoming link (https web link, varor:// link or a bare path; old xatu:// links too).
 * Only a product page (/p/), a shop page (/s/), a reel (/r/) or an Order Together group
 * (/together/) is accepted; anything else returns null, so a crafted link can never open seller,
 * account or settings screens.
 */
export function parseShareLink(link: string): ShareTarget | null {
  const bare = link.trim().split(/[?#]/, 1)[0]!;
  let path: string;
  const web = /^https?:\/\/[^/]+(\/.*)?$/i.exec(bare);
  // The app's scheme, and the one from before the rename (links already shared keep working).
  const app = new RegExp(`^(?:${APP_SCHEME}|xatu)://(.*)$`, 'i').exec(bare);
  if (web) path = web[1] ?? '/';
  else if (app)
    path = `/${app[1]}`; // xatu://p/<id>
  else if (bare.startsWith('/')) path = bare;
  else return null;
  const parts = path.split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  const [kind, value] = parts as [string, string];
  if (kind === 'p' && uuid.safeParse(value).success) {
    return { type: 'product', id: value.toLowerCase() };
  }
  if (kind === 'r' && uuid.safeParse(value).success) {
    return { type: 'reel', id: value.toLowerCase() };
  }
  if (kind === 's') {
    // Handles are [a-z0-9_] only, so nothing needs percent-decoding.
    const handle = handleRefSchema.safeParse(value.toLowerCase());
    if (handle.success) return { type: 'shop', handle: handle.data };
  }
  if (kind === 'together' && /^[0-9a-f-]{36}\.[A-Za-z0-9_-]{22}$/.test(value)) {
    return { type: 'group', token: value };
  }
  return null;
}

export function sharePath(target: ShareTarget): string {
  if (target.type === 'group') return `/together/${target.token}`;
  if (target.type === 'reel') return `/r/${target.id}`;
  return target.type === 'product' ? productSharePath(target.id) : shopSharePath(target.handle);
}
