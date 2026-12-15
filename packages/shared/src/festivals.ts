import { z } from 'zod';
import type { Image } from './media.ts';

/**
 * Festival Pre-order Calendar (prompt 27). Behind the `festival_preorders` server flag.
 * A maker opens a pre-order window on one of their products for a festival: a slot cap and a
 * fulfilment date. Buyers pay in full at checkout; it's a normal order with `scheduledFor`.
 */
export const PREORDER_MAX_SLOTS = 500;
/** Reminders this many days before the fulfilment date, to buyer and maker. */
export const PREORDER_REMINDER_DAYS = [7, 1] as const;
/** Bundled artwork for festival banners (no uploads needed). */
export const FESTIVAL_BANNERS = [
  'pongal',
  'karthigai_deepam',
  'deepavali',
  'navaratri',
  'generic',
] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A date like 2027-01-14');

export const festivalCampaignSchema = z
  .strictObject({
    slug: z.string().regex(/^[a-z0-9-]{3,60}$/),
    nameEn: z.string().trim().min(2).max(80),
    nameTa: z.string().trim().min(2).max(80),
    city: z.string().trim().min(2).max(60),
    banner: z.enum(FESTIVAL_BANNERS),
    /** Makers may open windows from this date. */
    preordersOpenOn: isoDate,
    startsOn: isoDate,
    endsOn: isoDate,
    active: z.boolean(),
    reason: z.string().trim().min(5).max(500),
  })
  .refine((v) => v.preordersOpenOn <= v.startsOn && v.startsOn <= v.endsOn, {
    message: 'Pre-orders open before the festival, which starts before it ends.',
    path: ['startsOn'],
  });
export type FestivalCampaignInput = z.infer<typeof festivalCampaignSchema>;

export const openPreorderSchema = z.strictObject({
  campaignId: z.string().uuid(),
  productId: z.string().uuid(),
  variantId: z.string().uuid(),
  slotCap: z.number().int().min(1).max(PREORDER_MAX_SLOTS),
  /** The day the maker hands the pre-orders over (pickup slots are on this day). */
  fulfilmentDate: isoDate,
});
export type OpenPreorder = z.infer<typeof openPreorderSchema>;

export type FestivalView = {
  id: string;
  slug: string;
  nameEn: string;
  nameTa: string;
  city: string;
  banner: (typeof FESTIVAL_BANNERS)[number];
  preordersOpenOn: string;
  startsOn: string;
  endsOn: string;
  openWindows: number;
};

/** A pre-order a buyer can place: what, from whom, when, how many places are left. */
export type PreorderCard = {
  windowId: string;
  /** The pre-order item (add this variant to the bag). */
  variantId: string;
  sourceProductId: string;
  title: string;
  titleTa: string | null;
  pricePaise: number;
  photo: Image | null;
  shop: { handle: string; businessName: string; areaName: string | null };
  fulfilmentDate: string;
  slotsLeft: number;
  slotCap: number;
};

export type FestivalDetail = FestivalView & { preorders: PreorderCard[] };

export type MyPreorderWindow = PreorderCard & {
  campaign: { slug: string; nameEn: string; nameTa: string };
  status: 'open' | 'closed';
  /** Paid pre-orders (units), for the maker's planning. */
  sold: number;
};

export type FestivalMetrics = {
  festivals: {
    slug: string;
    nameEn: string;
    windows: number;
    preorders: number;
    units: number;
    /** Of pre-orders that reached their date: handed over on or before it. */
    fulfilled: number;
    onTime: number;
    onTimeRate: number;
  }[];
};
