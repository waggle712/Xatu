import { z } from 'zod';
import { imageSchema } from './media.ts';
import { ratingSummarySchema } from './trust.ts';

/** Trichy city centre (Chathiram bus stand area): where the feed starts without a location. */
export const TRICHY_CENTRE = { lat: 10.81, lng: 78.69 } as const;
export const DEFAULT_RADIUS_KM = 25;
export const MAX_RADIUS_KM = 100;
export const FEED_PAGE_SIZE = 20;
export const MAX_QUERY_LENGTH = 60;

/**
 * A buyer's position, rounded to 2 decimals (about 1 km) on the phone AND on the server, before
 * it goes into a URL (URLs end up in logs). Rounding also lets cached feeds match more often.
 */
export function roundPoint(point: { lat: number; lng: number }): { lat: number; lng: number } {
  return { lat: Math.round(point.lat * 100) / 100, lng: Math.round(point.lng * 100) / 100 };
}

const lat = z.coerce.number().min(-90).max(90);
const lng = z.coerce.number().min(-180).max(180);

const categorySlug = z.string().regex(/^[a-z0-9-]{1,40}$/);

/** How a list can be ordered. Without one: the feed's or the search's own best-first order. */
export const DISCOVERY_SORTS = [
  'nearest',
  'popular',
  'newest',
  'price_low',
  'price_high',
  'rating',
] as const;
export type DiscoverySort = (typeof DISCOVERY_SORTS)[number];

const flag = z.literal('true').transform(() => true as const);
/** Narrowing that the feed and search share. Everything is optional; none of it changes a page link. */
const refineShape = {
  sort: z.enum(DISCOVERY_SORTS).optional(),
  minPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
  maxPaise: z.coerce.number().int().min(1).max(100_000_000).optional(),
  /** Only what can be ordered now. */
  inStock: flag.optional(),
  /** Only makers Varor has verified. */
  verified: flag.optional(),
  /** Made after you order, or ready to go. */
  making: z.enum(['ready', 'to_order']).optional(),
  /** Products the maker personalises, or only those they don't. */
  personalised: z.enum(['yes', 'no']).optional(),
  /** Only products the buyer can get this way. */
  delivery: z.enum(['pickup', 'local_delivery']).optional(),
  /** At least this many stars, from reviews of completed orders. */
  minRating: z.coerce.number().int().min(1).max(5).optional(),
};

export const feedQuerySchema = z
  .strictObject({
    lat: lat.optional(),
    lng: lng.optional(),
    category: categorySlug.optional(),
    radiusKm: z.coerce.number().int().min(1).max(MAX_RADIUS_KM).default(DEFAULT_RADIUS_KM),
    ...refineShape,
    cursor: z.string().max(400).optional(),
  })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), 'Send both lat and lng');
export type FeedQuery = z.infer<typeof feedQuerySchema>;

export const searchQuerySchema = z
  .strictObject({
    q: z.string().trim().min(1).max(MAX_QUERY_LENGTH),
    lat: lat.optional(),
    lng: lng.optional(),
    /** Only this category. */
    category: categorySlug.optional(),
    /** The person pressed search or picked a suggestion (typing alone does not count). */
    submitted: flag.optional(),
    /** Left out: SEARCH_RADIUS_KM. */
    radiusKm: z.coerce.number().int().min(1).max(MAX_RADIUS_KM).optional(),
    ...refineShape,
    cursor: z.string().max(400).optional(),
  })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), 'Send both lat and lng');
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const homeQuerySchema = z
  .strictObject({ lat: lat.optional(), lng: lng.optional() })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), 'Send both lat and lng');
export type HomeQuery = z.infer<typeof homeQuerySchema>;

const point = z.object({ lat: z.number(), lng: z.number() });

export const makerSummarySchema = z.object({
  handle: z.string(),
  businessName: z.string(),
  verified: z.boolean(),
  areaName: z.string().nullable(),
  city: z.string(),
});
export type MakerSummary = z.infer<typeof makerSummarySchema>;

export const feedItemSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  titleTa: z.string().nullable(),
  description: z.string().nullable(),
  descriptionTa: z.string().nullable(),
  fromPricePaise: z.number().int(),
  hasOptions: z.boolean(),
  inStock: z.boolean(),
  madeToOrder: z.boolean(),
  /** Days to make it, for a made-to-order product. Optional: an older server leaves it out. */
  leadTimeDays: z.number().int().nullable().optional(),
  photo: imageSchema.nullable(),
  maker: makerSummarySchema,
  /** From the shop's rounded public point, to one decimal. */
  distanceKm: z.number(),
  /** From reviews of completed orders only. Left out when nobody has reviewed the product yet. */
  rating: ratingSummarySchema.optional(),
  /**
   * The option "Add" on a card puts in the bag. Only for a product with one option, in stock and
   * with nothing to choose or write first; without it the card opens the product page.
   */
  quickAddVariantId: z.string().uuid().optional(),
});
export type FeedItem = z.infer<typeof feedItemSchema>;

/** A shop for the maker row and the map. `location` is the rounded public point only. */
export const nearbyMakerSchema = makerSummarySchema.extend({
  location: point,
  distanceKm: z.number(),
  liveProducts: z.number().int(),
  cover: imageSchema.nullable(),
  /** From live reviews of the shop's completed orders; left out when there are none. */
  rating: ratingSummarySchema.optional(),
});
export type NearbyMaker = z.infer<typeof nearbyMakerSchema>;

export const feedPageSchema = z.object({
  items: z.array(feedItemSchema),
  nextCursor: z.string().nullable(),
  /** Where the feed was measured from; `approximate` when no location was sent (Trichy centre). */
  origin: point.extend({ approximate: z.boolean() }),
  /** First page only: makers near you, nearest first. */
  makers: z.array(nearbyMakerSchema).optional(),
});
export type FeedPage = z.infer<typeof feedPageSchema>;

/** GET /makers: makers with something on sale near a point, by words or by category. */
export const MAKERS_MAX = 50;
export const makersQuerySchema = z
  .strictObject({
    q: z.string().trim().min(1).max(MAX_QUERY_LENGTH).optional(),
    lat: lat.optional(),
    lng: lng.optional(),
    category: categorySlug.optional(),
    radiusKm: z.coerce.number().int().min(1).max(MAX_RADIUS_KM).default(DEFAULT_RADIUS_KM),
    verified: flag.optional(),
    /** `featured`: verified makers and well-reviewed ones first. Otherwise nearest first. */
    sort: z.enum(['nearest', 'featured']).optional(),
  })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), 'Send both lat and lng');
export type MakersQuery = z.infer<typeof makersQuerySchema>;
export const makersPageSchema = z.object({ items: z.array(nearbyMakerSchema) });
export type MakersPage = z.infer<typeof makersPageSchema>;

/** GET /search/popular: what several different people searched for this week and found. */
export const POPULAR_SEARCHES_MAX = 8;
export const POPULAR_SEARCH_MIN_PEOPLE = 3;
export const popularSearchesSchema = z.object({ terms: z.array(z.string()) });
export type PopularSearches = z.infer<typeof popularSearchesSchema>;

export const searchPageSchema = z.object({
  items: z.array(feedItemSchema),
  nextCursor: z.string().nullable(),
  /** The words actually searched, after adding Tamil/Latin spellings. */
  terms: z.array(z.string()),
});
export type SearchPage = z.infer<typeof searchPageSchema>;

/** The rows of the home page. Each needs enough real products behind it, or it is left out. */
export const HOME_SECTIONS = ['popular', 'new', 'loved', 'personalised', 'budget'] as const;
export type HomeSectionKey = (typeof HOME_SECTIONS)[number];
/** A row with fewer products than this is not shown. */
export const HOME_SECTION_MIN = 3;
export const HOME_SECTION_MAX = 10;
/** "Under ₹299". */
export const HOME_BUDGET_PAISE = 29_900;

export const homePageSchema = z.object({
  origin: point.extend({ approximate: z.boolean() }),
  /** Categories with something to buy nearby, and a real product photo from each. */
  categories: z.array(
    z.object({
      slug: z.string(),
      liveProducts: z.number().int(),
      photo: imageSchema.nullable(),
    }),
  ),
  sections: z.array(z.object({ key: z.enum(HOME_SECTIONS), items: z.array(feedItemSchema) })),
});
export type HomePage = z.infer<typeof homePageSchema>;

/** Collapses spaces and case so "  Murukku " and "murukku" are the same search. */
export function normaliseQuery(q: string): string {
  return q.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase().slice(0, MAX_QUERY_LENGTH);
}

/** True when the text has Tamil letters (U+0B80–U+0BFF). */
export function hasTamil(text: string): boolean {
  return /[஀-௿]/.test(text);
}
