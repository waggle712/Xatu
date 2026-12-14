import { z } from 'zod';
import type { Image } from './media.ts';

/** Request a Custom (prompt 26). Behind the `custom_requests` server flag. */
export const CUSTOM_MAX_OPEN_REQUESTS = 3;
export const CUSTOM_MAX_QUOTES = 5;
export const CUSTOM_REQUEST_HOURS = 48;
/** Makers within this distance of the buyer's (rounded) point see the request. */
export const CUSTOM_RADIUS_KM = 10;
/** Makers told about a new request: the nearest, at most this many. */
export const CUSTOM_NOTIFY_MAKERS = 25;
/** Reports from this many makers take a request down. */
export const CUSTOM_REPORTS_TO_REMOVE = 3;
export const CUSTOM_MAX_BUDGET_PAISE = 1_00_000_00; // ₹1,00,000
export const CUSTOM_MAX_NEEDED_DAYS = 60;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A date like 2027-01-14');
const paise = z.number().int().min(0).max(CUSTOM_MAX_BUDGET_PAISE);

export const createCustomRequestSchema = z
  .strictObject({
    categoryId: z.string().uuid(),
    text: z.string().trim().max(1000).optional(),
    voiceNoteId: z.string().uuid().optional(),
    photoId: z.string().uuid().optional(),
    budgetMinPaise: paise,
    budgetMaxPaise: paise,
    neededBy: isoDate,
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })
  .refine((v) => (v.text ?? '').length >= 10 || !!v.voiceNoteId, {
    message: 'Say what you need: a few words or a voice note.',
    path: ['text'],
  })
  .refine((v) => v.budgetMaxPaise >= v.budgetMinPaise && v.budgetMaxPaise >= 100_00, {
    message: 'The budget range looks wrong.',
    path: ['budgetMaxPaise'],
  });
export type CreateCustomRequest = z.infer<typeof createCustomRequestSchema>;

export const sendQuoteSchema = z.strictObject({
  pricePaise: z.number().int().min(100).max(CUSTOM_MAX_BUDGET_PAISE),
  readyBy: isoDate,
  note: z.string().trim().max(500).optional(),
});
export type SendQuote = z.infer<typeof sendQuoteSchema>;

export const customReportReasonSchema = z.enum(['spam', 'abusive', 'not_allowed', 'other']);
export const reportCustomRequestSchema = z.strictObject({
  reason: customReportReasonSchema,
  note: z.string().trim().max(500).optional(),
});
export type ReportCustomRequest = z.infer<typeof reportCustomRequestSchema>;

export type CustomRequestStatus = 'open' | 'accepted' | 'expired' | 'cancelled' | 'removed';
export type QuoteStatus = 'sent' | 'accepted' | 'declined' | 'withdrawn' | 'expired';

export type QuoteView = {
  id: string;
  shop: { handle: string; businessName: string; areaName: string | null; photo: Image | null };
  pricePaise: number;
  readyBy: string;
  note: string | null;
  status: QuoteStatus;
  createdAt: string;
};

/** What the buyer sees. */
export type CustomRequestView = {
  id: string;
  status: CustomRequestStatus;
  categoryId: string;
  text: string | null;
  hasVoiceNote: boolean;
  photo: { url: string } | null;
  budgetMinPaise: number;
  budgetMaxPaise: number;
  neededBy: string;
  expiresAt: string;
  createdAt: string;
  quotes: QuoteView[];
  /** The order made from the accepted quote, once checkout created it. */
  orderId: string | null;
};

/** What a nearby maker sees: no buyer name, phone or exact place. */
export type MakerRequestView = {
  id: string;
  categoryId: string;
  text: string | null;
  voiceNoteUrl: string | null;
  photoUrl: string | null;
  budgetMinPaise: number;
  budgetMaxPaise: number;
  neededBy: string;
  expiresAt: string;
  distanceKm: number;
  quoteCount: number;
  myQuote: QuoteView | null;
};

/** Accepting puts the one-off item in the bag; the app goes to checkout. */
export type AcceptQuoteResult = { variantId: string };

export type CustomMetrics = {
  requests: number;
  withTwoPlusQuotes: number;
  accepted: number;
  ordered: number;
  /** Ordered / requests that got at least one quote, 0–1. */
  quoteToOrderRate: number;
};
