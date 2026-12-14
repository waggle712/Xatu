import { z } from 'zod';
import { istDay } from './fresh.ts';
import { cartSchema } from './orders.ts';
import type { imageSchema } from './media.ts';

/** Marketing pushes (prompts 24–25): per buyer and IST day. */
export const MARKETING_PUSH_PER_MAKER_PER_DAY = 1;
export const MARKETING_PUSH_PER_DAY = 3;
/** Quiet hours, IST: no marketing push from 21:00 until 07:00. */
export const QUIET_HOURS_IST = { start: 21, end: 7 } as const;

/**
 * When a marketing push may go out: `at` itself, or 07:00 IST if `at` is in quiet hours.
 */
export function afterQuietHours(at: Date): Date {
  const { start } = istDay(at);
  const hour = (at.getTime() - start.getTime()) / 3_600_000;
  if (hour >= QUIET_HOURS_IST.end && hour < QUIET_HOURS_IST.start) return at;
  const sevenToday = new Date(start.getTime() + QUIET_HOURS_IST.end * 3_600_000);
  return hour < QUIET_HOURS_IST.end ? sevenToday : new Date(sevenToday.getTime() + 86_400_000);
}

// ── Order again (prompt 24) ──

export type OrderAgainItem = {
  orderId: string;
  code: string;
  shop: { handle: string; businessName: string };
  /** "Ragi cookies × 2, Murukku × 1" in the order's own words. */
  summary: string;
  photo: z.infer<typeof imageSchema> | null;
  totalPaise: number;
  completedAt: string;
};

export const reorderChangeSchema = z.object({
  variantId: z.string().uuid(),
  title: z.string(),
  /** What the buyer paid last time and what it costs now (null when it can't be bought). */
  oldUnitPricePaise: z.number().int(),
  newUnitPricePaise: z.number().int().nullable(),
  requested: z.number().int(),
  /** How many can be bought now (null when the item is gone). */
  available: z.number().int().nullable(),
  kind: z.enum(['price_up', 'price_down', 'not_enough_stock', 'unavailable']),
});
export type ReorderChange = z.infer<typeof reorderChangeSchema>;

export const reorderResultSchema = z.object({
  cart: cartSchema,
  changes: z.array(reorderChangeSchema),
});
export type ReorderResult = z.infer<typeof reorderResultSchema>;

export const autoFollowSchema = z.object({ enabled: z.boolean() }).strict();

/** Friday evening "New near you" digest (prompt 25): opt-in, with a point rounded to ~1 km. */
export const weeklyDigestSchema = z
  .object({
    enabled: z.boolean(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .strict()
  .refine((v) => !v.enabled || (v.lat !== undefined && v.lng !== undefined), {
    message: 'A location is needed for "near you".',
  });
export type BuyerPreferences = { autoFollowMakers: boolean; weeklyDigest: boolean };

/** Seller nudges (prompt 25). */
export const LOW_STOCK_THRESHOLD = 2;
export const DIGEST_RADIUS_KM = 5;
