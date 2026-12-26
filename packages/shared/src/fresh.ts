import { z } from 'zod';
import type { imageSchema } from './media.ts';

/** Fresh Today (prompt 23): batches made today, shown to buyers within this distance. */
export const FRESH_RADIUS_KM = 5;
/** The rail starts each day at this IST hour; batches close at the end of the IST day. */
export const FRESH_DAY_START_HOUR_IST = 6;
/** The app refreshes the "left" counts this often while the rail is on screen. */
export const FRESH_REFRESH_SECONDS = 30;
export const BATCH_MAX_QUANTITY = 500;

export const BATCH_STATUSES = ['announced', 'live', 'sold_out', 'closed'] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

/** Three taps: a photo, how many, ready when (the product and option are remembered). */
export const postBatchSchema = z
  .object({
    productId: z.string().uuid(),
    variantId: z.string().uuid(),
    mediaId: z.string().uuid(),
    quantity: z.number().int().min(1).max(BATCH_MAX_QUANTITY),
    readyAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type PostBatch = z.infer<typeof postBatchSchema>;

export const freshQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export type FreshBatch = {
  id: string;
  title: string;
  /** The product's Tamil name now; `title` is its name when the batch was posted. */
  titleTa: string | null;
  photo: z.infer<typeof imageSchema> | null;
  quantity: number;
  /** Free units right now (stock minus what is held in buyers' checkouts). */
  left: number;
  readyAt: string;
  status: BatchStatus;
  productId: string;
  shop: { handle: string; businessName: string; areaName: string | null };
  distanceKm: number;
};

export type FreshRail = {
  /** False before 6 am IST: the rail is empty until the day starts. */
  open: boolean;
  batches: FreshBatch[];
};

export type MyBatch = Omit<FreshBatch, 'shop' | 'distanceKm'> & {
  variantId: string;
  closesAt: string;
};

/** Start and end (exclusive) of the IST calendar day containing `at`, as UTC instants. */
export function istDay(at: Date): { start: Date; end: Date } {
  const IST_MS = 330 * 60_000;
  const local = new Date(at.getTime() + IST_MS);
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return { start: new Date(startLocal - IST_MS), end: new Date(startLocal - IST_MS + 86_400_000) };
}

/** When the Fresh Today rail opens on the IST day containing `at`. */
export function freshDayStart(at: Date): Date {
  return new Date(istDay(at).start.getTime() + FRESH_DAY_START_HOUR_IST * 3_600_000);
}
