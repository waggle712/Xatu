import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type DiscoverySort,
  type FeedItem,
  type FeedPage,
  type FeedQuery,
  FEED_PAGE_SIZE,
  hasTamil,
  HOME_BUDGET_PAISE,
  HOME_SECTION_MAX,
  HOME_SECTION_MIN,
  type HomePage,
  type HomeQuery,
  type HomeSectionKey,
  MAKERS_MAX,
  type MakersPage,
  type MakersQuery,
  type NearbyMaker,
  normaliseQuery,
  type RatingSummary,
  roundPoint,
  type SearchPage,
  type SearchQuery,
  TRICHY_CENTRE,
} from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { paiseToNumber } from '../../common/money.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MediaService } from '../media/media.service.js';
import { PopularSearches } from './popular-searches.js';

/** Search stays local: products within this distance of the buyer (or Trichy centre). */
export const SEARCH_RADIUS_KM = 50;
const MAX_TERMS = 6;
/** The home page is built from this many of the nearest products. */
const HOME_POOL = 400;
const HOME_RADIUS_KM = 25;

interface Row {
  id: string;
  title: string;
  title_ta: string | null;
  description: string | null;
  description_ta: string | null;
  made_to_order: boolean;
  lead_time_days: number | null;
  handle: string;
  business_name: string;
  verified: boolean;
  area_name: string | null;
  city: string;
  meters: number;
  min_price: bigint;
  total_stock: number;
  variant_count: number;
  only_variant_id: string | null;
  media_id: string | null;
  score: bigint;
}

interface HomeRow extends Omit<Row, 'score'> {
  category: string | null;
  personalised: boolean;
  is_new: boolean;
  published_at: Date;
  sold: number;
}

interface Cursor {
  v: 1;
  kind: 'feed' | 'search';
  asOf: string;
  lat: number;
  lng: number;
  r: number;
  c: string | null;
  q: string | null;
  /** The sort and filters the page was made with (missing in links made before they existed). */
  f?: string;
  s: string;
  id: string;
}

/**
 * Discovery read model: the home feed, search and the maker map.
 *
 * DOCUMENTED EXCEPTION to "modules never read another module's tables": for speed (feed p95 under
 * 200 ms) these read-only queries join catalog (products, variants, photos) and profiles
 * (seller_profiles) in SQL. They read public columns only, and only `approx_location`, never the
 * exact point. What "visible to buyers" means lives in `VISIBLE` below; a test checks every feed
 * and search result also opens through the catalog's own product page.
 */
@Injectable()
export class DiscoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly popular: PopularSearches,
  ) {}

  async feed(query: FeedQuery): Promise<FeedPage> {
    const origin = this.origin(query);
    const category = query.category ?? null;
    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    if (cursor) {
      this.checkCursor(cursor, {
        kind: 'feed',
        ...origin,
        r: query.radiusKm,
        c: category,
        q: null,
        f: signature(query),
      });
    }
    const asOf = cursor ? new Date(cursor.asOf) : new Date();
    const radiusM = query.radiusKm * 1000;
    const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${origin.lng}, ${origin.lat}), 4326)::geography`;
    const categoryFilter = Prisma.sql`${inCategory(category)} ${refine(query)}`;

    // 50% nearness (halves at 3 km), 30% freshness (two-week decay), 20% shop reliability
    // (verified for now; orders, reviews and disputes join this in prompts 17-19).
    const score = query.sort
      ? sortScore(query.sort)
      : Prisma.sql`round(1000000 * (
        0.5 / (1 + meters / 3000.0)
      + 0.3 * exp(-extract(epoch FROM (${asOf}::timestamp - published_at)) / 86400.0 / 14)
      + 0.2 * (CASE WHEN verified THEN 1 ELSE 0.5 END)))::bigint`;

    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT * FROM (
        SELECT c.*, ${score} AS score FROM (${this.candidates(point, radiusM, asOf, categoryFilter)}) c
      ) ranked
      ${cursor ? Prisma.sql`WHERE (score, id) < (${BigInt(cursor.s)}, ${cursor.id}::uuid)` : Prisma.empty}
      ORDER BY score DESC, id DESC
      LIMIT ${FEED_PAGE_SIZE + 1}`;

    const page = rows.slice(0, FEED_PAGE_SIZE);
    const last = page[page.length - 1];
    return {
      items: await this.toItems(page),
      nextCursor:
        rows.length > FEED_PAGE_SIZE && last
          ? encodeCursor({
              v: 1,
              kind: 'feed',
              asOf: asOf.toISOString(),
              lat: origin.lat,
              lng: origin.lng,
              r: query.radiusKm,
              c: category,
              q: null,
              f: signature(query),
              s: last.score.toString(),
              id: last.id,
            })
          : null,
      origin: { lat: origin.lat, lng: origin.lng, approximate: origin.approximate },
      ...(cursor ? {} : { makers: await this.makers(point, radiusM, categoryFilter) }),
    };
  }

  async search(query: SearchQuery, viewer?: string): Promise<SearchPage> {
    const origin = this.origin(query);
    const q = normaliseQuery(query.q);
    const category = query.category ?? null;
    const radiusKm = query.radiusKm ?? SEARCH_RADIUS_KM;
    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    if (cursor) {
      this.checkCursor(cursor, {
        kind: 'search',
        ...origin,
        r: radiusKm,
        c: category,
        q,
        f: signature(query),
      });
    }
    const asOf = cursor ? new Date(cursor.asOf) : new Date();
    const terms = await this.expand(q);
    const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${origin.lng}, ${origin.lat}), 4326)::geography`;

    // A term matches when it is word-similar (pg_trgm, threshold 0.6) to the English or Tamil
    // title or the shop name. Relevance counts 80%, nearness 20%.
    const score = query.sort
      ? sortScore(query.sort)
      : Prisma.sql`round(1000000 * (
            0.8 * (SELECT max(greatest(
                     word_similarity(t, c.title),
                     word_similarity(t, coalesce(c.title_ta, '')),
                     0.8 * word_similarity(t, c.business_name)))
                   FROM unnest(${terms}::text[]) t)
          + 0.2 / (1 + c.meters / 3000.0)))::bigint`;
    const extra = Prisma.sql`${inCategory(category)} ${refine(query)}`;
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT * FROM (
        SELECT c.*, ${score} AS score
        FROM (${this.candidates(point, radiusKm * 1000, asOf, extra)}) c
        WHERE EXISTS (
          SELECT 1 FROM unnest(${terms}::text[]) t
          WHERE t <% c.title OR t <% coalesce(c.title_ta, '') OR t <% c.business_name)
      ) ranked
      ${cursor ? Prisma.sql`WHERE (score, id) < (${BigInt(cursor.s)}, ${cursor.id}::uuid)` : Prisma.empty}
      ORDER BY score DESC, id DESC
      LIMIT ${FEED_PAGE_SIZE + 1}`;

    const page = rows.slice(0, FEED_PAGE_SIZE);
    const last = page[page.length - 1];
    // Only what someone chose to search for, not every few letters while typing.
    if (query.submitted && !cursor && page.length > 0) await this.popular.note(q, viewer);
    return {
      items: await this.toItems(page),
      nextCursor:
        rows.length > FEED_PAGE_SIZE && last
          ? encodeCursor({
              v: 1,
              kind: 'search',
              asOf: asOf.toISOString(),
              lat: origin.lat,
              lng: origin.lng,
              r: radiusKm,
              c: category,
              q,
              f: signature(query),
              s: last.score.toString(),
              id: last.id,
            })
          : null,
      terms,
    };
  }

  /** Makers with something on sale near a point: by words, by category, nearest or featured first. */
  async findMakers(query: MakersQuery): Promise<MakersPage> {
    const origin = this.origin(query);
    const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${origin.lng}, ${origin.lat}), 4326)::geography`;
    const terms = query.q ? await this.expand(normaliseQuery(query.q)) : null;
    const extra = Prisma.sql`${inCategory(query.category ?? null)}
      ${query.verified ? Prisma.sql`AND s.verification_status = 'verified'` : Prisma.empty}
      ${
        terms
          ? Prisma.sql`AND EXISTS (SELECT 1 FROM unnest(${terms}::text[]) t
              WHERE t <% s.business_name OR t <% coalesce(s.area_name, '') OR t <% s.handle)`
          : Prisma.empty
      }`;
    const items = await this.makers(point, query.radiusKm * 1000, extra);
    if (query.sort === 'featured') {
      // Verified first, then stars once three people have rated the shop, then more to choose from.
      const stars = (m: NearbyMaker) =>
        m.rating && m.rating.count >= 3 ? (m.rating.average ?? 0) : 0;
      items.sort(
        (a, b) =>
          Number(b.verified) - Number(a.verified) ||
          stars(b) - stars(a) ||
          b.liveProducts - a.liveProducts ||
          a.distanceKm - b.distanceKm,
      );
    }
    return { items: items.slice(0, MAKERS_MAX) };
  }

  /**
   * The home page's rows, all from what is really on sale nearby: categories with a photo of one of
   * their own products, what people bought and reviewed, what is new, what can be personalised and
   * what costs little. A row without enough products behind it is left out, never padded.
   */
  async home(query: HomeQuery): Promise<HomePage> {
    const origin = this.origin(query);
    const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${origin.lng}, ${origin.lat}), 4326)::geography`;
    const rows = await this.prisma.$queryRaw<HomeRow[]>`
      WITH near AS (
        SELECT * FROM (${this.candidates(point, HOME_RADIUS_KM * 1000, new Date(), Prisma.empty)}) c
        ORDER BY c.meters, c.id DESC LIMIT ${HOME_POOL}
      )
      SELECT near.*, cat.slug AS category, coalesce(cust.enabled, false) AS personalised,
             near.published_at > now() - interval '30 days' AS is_new,
             (SELECT count(DISTINCT o.id) FROM order_items oi JOIN orders o ON o.id = oi.order_id
              WHERE oi.product_id = near.id AND o.status = 'completed'
                AND o.created_at > now() - interval '90 days')::int AS sold
      FROM near
      JOIN products p ON p.id = near.id
      LEFT JOIN categories cat ON cat.id = p.category_id
      LEFT JOIN product_customise cust ON cust.product_id = near.id
      ORDER BY near.meters, near.id DESC`;

    const ratings = await this.ratings(rows.map((r) => r.id));
    const available = rows.filter((r) => r.total_stock > 0);
    const stars = (r: HomeRow) => ratings.get(r.id)?.average ?? 0;
    const newest = (a: HomeRow, b: HomeRow) => b.published_at.getTime() - a.published_at.getTime();
    const picks: Record<HomeSectionKey, HomeRow[]> = {
      // Two separate orders at least: one sale is not "popular".
      popular: available.filter((r) => r.sold >= 2).sort((a, b) => b.sold - a.sold),
      new: available.filter((r) => r.is_new).sort(newest),
      loved: available
        .filter((r) => stars(r) >= 4.3 && ratings.get(r.id)!.count >= 3)
        .sort((a, b) => stars(b) - stars(a)),
      personalised: available.filter((r) => r.personalised),
      budget: available.filter((r) => r.min_price <= BigInt(HOME_BUDGET_PAISE)),
    };
    const chosen = (Object.keys(picks) as HomeSectionKey[])
      .filter((key) => picks[key].length >= HOME_SECTION_MIN)
      .map((key) => ({ key, rows: picks[key].slice(0, HOME_SECTION_MAX) }));
    const items = new Map(
      (await this.toItems([...new Set(chosen.flatMap((s) => s.rows))], ratings)).map((i) => [
        i.id,
        i,
      ]),
    );

    const categories = new Map<string, { liveProducts: number; mediaId: string | null }>();
    for (const r of rows) {
      if (!r.category) continue;
      const c = categories.get(r.category) ?? { liveProducts: 0, mediaId: null };
      categories.set(r.category, {
        liveProducts: c.liveProducts + 1,
        mediaId: c.mediaId ?? r.media_id,
      });
    }
    const photos = await this.media.imagesFor(
      [...categories.values()].flatMap((c) => (c.mediaId ? [c.mediaId] : [])),
    );
    return {
      origin: { lat: origin.lat, lng: origin.lng, approximate: origin.approximate },
      categories: [...categories].map(([slug, c]) => ({
        slug,
        liveProducts: c.liveProducts,
        photo: (c.mediaId && photos.get(c.mediaId)) || null,
      })),
      sections: chosen.map((s) => ({ key: s.key, items: s.rows.map((r) => items.get(r.id)!) })),
    };
  }

  /** Average and number of live reviews (only buyers of completed orders can write one). */
  private async ratings(ids: string[]): Promise<Map<string, RatingSummary>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.review.groupBy({
      by: ['productId'],
      where: { productId: { in: ids }, moderationStatus: 'live' },
      _avg: { rating: true },
      _count: { _all: true },
    });
    return new Map(
      rows.map((r) => [
        r.productId!,
        { average: Math.round((r._avg.rating ?? 0) * 10) / 10, count: r._count._all },
      ]),
    );
  }

  /**
   * Buyer-visible products near a point. THE definition of visible for discovery: product active
   * and live, with a title and a publish time no later than the page's as-of time, at least one
   * option, from an ACTIVE shop (paused shops can't take orders, so they stay out of the feed).
   */
  private candidates(point: Prisma.Sql, radiusM: number, asOf: Date, extra: Prisma.Sql) {
    return Prisma.sql`
      SELECT p.id, p.title, p.title_ta, p.description, p.description_ta, p.made_to_order,
             p.lead_time_days, p.published_at, s.handle, s.business_name,
             s.verification_status = 'verified' AS verified, s.area_name, s.city,
             ST_Distance(s.approx_location, ${point}) AS meters,
             v.min_price, v.total_stock, v.variant_count,
             CASE WHEN v.variant_count = 1 AND NOT p.made_to_order AND NOT EXISTS (
               SELECT 1 FROM product_customise pc WHERE pc.product_id = p.id AND pc.enabled
             ) THEN v.any_variant END AS only_variant_id,
             (SELECT pm.media_id FROM product_media pm
              WHERE pm.product_id = p.id ORDER BY pm.position LIMIT 1) AS media_id
      FROM products p
      JOIN seller_profiles s ON s.id = p.seller_id
      JOIN LATERAL (
        -- Units someone is paying for right now are not free (as in the catalog's heldUnits).
        SELECT min(pv.price_paise) AS min_price, count(*)::int AS variant_count,
               (array_agg(pv.id))[1] AS any_variant,
               coalesce(sum(greatest(pv.stock - coalesce(h.held, 0), 0)), 0)::int AS total_stock
        FROM product_variants pv
        LEFT JOIN LATERAL (
          SELECT sum(quantity) AS held FROM inventory_reservations
          WHERE variant_id = pv.id AND status = 'active' AND expires_at > now()
        ) h ON true
        WHERE pv.product_id = p.id AND pv.deleted_at IS NULL
      ) v ON v.variant_count > 0
      WHERE p.status = 'active' AND p.moderation_status = 'live'
        AND p.title IS NOT NULL AND p.published_at IS NOT NULL AND p.published_at <= ${asOf}
        AND s.status = 'active' AND s.approx_location IS NOT NULL
        AND ST_DWithin(s.approx_location, ${point}, ${radiusM})
        ${extra}`;
  }

  /** Shops with at least one visible product near the point, nearest first (rounded points). */
  private async makers(point: Prisma.Sql, radiusM: number, extra: Prisma.Sql) {
    const rows = await this.prisma.$queryRaw<
      {
        handle: string;
        business_name: string;
        verified: boolean;
        area_name: string | null;
        city: string;
        lat: number;
        lng: number;
        meters: number;
        live_products: number;
        cover_media_id: string | null;
        seller_id: string;
      }[]
    >`
      SELECT s.id AS seller_id, c.handle, c.business_name, c.verified, c.area_name, c.city, s.cover_media_id,
             ST_Y(s.approx_location::geometry) AS lat, ST_X(s.approx_location::geometry) AS lng,
             min(c.meters) AS meters, count(*)::int AS live_products
      FROM (${this.candidates(point, radiusM, new Date(), extra)}) c
      JOIN seller_profiles s ON s.handle = c.handle
      GROUP BY s.id, c.handle, c.business_name, c.verified, c.area_name, c.city, s.cover_media_id, s.approx_location
      ORDER BY meters, c.handle
      LIMIT ${MAKERS_MAX}`;
    const [covers, reviews] = await Promise.all([
      this.media.imagesFor(rows.flatMap((r) => (r.cover_media_id ? [r.cover_media_id] : []))),
      this.prisma.review.groupBy({
        by: ['sellerId'],
        where: { sellerId: { in: rows.map((r) => r.seller_id) }, moderationStatus: 'live' },
        _avg: { rating: true },
        _count: { _all: true },
      }),
    ]);
    const ratings = new Map(
      reviews.map((r) => [
        r.sellerId,
        { average: Math.round((r._avg.rating ?? 0) * 10) / 10, count: r._count._all },
      ]),
    );
    return rows.map((r): NearbyMaker => ({
      handle: r.handle,
      businessName: r.business_name,
      verified: r.verified,
      areaName: r.area_name,
      city: r.city,
      location: roundPoint({ lat: r.lat, lng: r.lng }),
      distanceKm: Math.round(r.meters / 100) / 10,
      liveProducts: r.live_products,
      cover: (r.cover_media_id && covers.get(r.cover_media_id)) || null,
      ...(ratings.has(r.seller_id) ? { rating: ratings.get(r.seller_id)! } : {}),
    }));
  }

  /** The query plus Tamil spellings of Latin words (and Latin spellings of Tamil words). */
  async expand(q: string): Promise<string[]> {
    // Whole words only (padded with spaces), so "sweet potato" never pulls in பானை via "pot".
    const padded = ` ${q} `;
    const rows = hasTamil(q)
      ? await this.prisma.$queryRaw<{ term: string }[]>`
          SELECT DISTINCT latin AS term FROM search_transliterations
          WHERE position(' ' || tamil || ' ' IN ${padded}) > 0
             OR strict_word_similarity(tamil, ${q}) >= 0.8
          LIMIT ${MAX_TERMS - 1}`
      : await this.prisma.$queryRaw<{ term: string }[]>`
          SELECT DISTINCT tamil AS term FROM search_transliterations
          WHERE position(' ' || latin || ' ' IN ${padded}) > 0
             OR strict_word_similarity(latin, ${q}) >= 0.7
          LIMIT ${MAX_TERMS - 1}`;
    return [...new Set([q, ...rows.map((r) => r.term)])].slice(0, MAX_TERMS);
  }

  private async toItems(
    rows: Omit<Row, 'score'>[],
    known?: Map<string, RatingSummary>,
  ): Promise<FeedItem[]> {
    const [images, ratings] = await Promise.all([
      this.media.imagesFor(rows.flatMap((r) => (r.media_id ? [r.media_id] : []))),
      known ?? this.ratings(rows.map((r) => r.id)),
    ]);
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      titleTa: r.title_ta,
      description: r.description,
      descriptionTa: r.description_ta,
      fromPricePaise: paiseToNumber(r.min_price),
      hasOptions: r.variant_count > 1,
      inStock: r.total_stock > 0,
      madeToOrder: r.made_to_order,
      leadTimeDays: r.made_to_order ? r.lead_time_days : null,
      photo: (r.media_id && images.get(r.media_id)) || null,
      maker: {
        handle: r.handle,
        businessName: r.business_name,
        verified: r.verified,
        areaName: r.area_name,
        city: r.city,
      },
      distanceKm: Math.round(r.meters / 100) / 10,
      ...(ratings.has(r.id) ? { rating: ratings.get(r.id)! } : {}),
      ...(r.only_variant_id && r.total_stock > 0 ? { quickAddVariantId: r.only_variant_id } : {}),
    }));
  }

  private origin(query: { lat?: number; lng?: number }) {
    return feedOrigin(query);
  }

  private checkCursor(
    cursor: Cursor,
    expected: Pick<Cursor, 'kind' | 'lat' | 'lng' | 'r' | 'c' | 'q' | 'f'>,
  ): void {
    const same =
      cursor.kind === expected.kind &&
      cursor.lat === expected.lat &&
      cursor.lng === expected.lng &&
      cursor.r === expected.r &&
      cursor.c === expected.c &&
      cursor.q === expected.q &&
      (cursor.f ?? '').replace(/\|+$/, '') === expected.f;
    if (!same) throw invalidCursor();
  }
}

/**
 * Where "nearby" is measured from: the buyer's point rounded to about 1 km, or Trichy centre
 * (approximate) when the phone sent none. The reels feed uses the same rule.
 */
export function feedOrigin(query: { lat?: number; lng?: number }): {
  lat: number;
  lng: number;
  approximate: boolean;
} {
  if (query.lat === undefined || query.lng === undefined) {
    return { ...TRICHY_CENTRE, approximate: true };
  }
  return { ...roundPoint({ lat: query.lat, lng: query.lng }), approximate: false };
}

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

function decodeCursor(raw: string): Cursor {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw invalidCursor();
  }
  const c = value as Partial<Cursor> | null;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (
    !c ||
    c.v !== 1 ||
    (c.kind !== 'feed' && c.kind !== 'search') ||
    typeof c.asOf !== 'string' ||
    Number.isNaN(new Date(c.asOf).getTime()) ||
    typeof c.lat !== 'number' ||
    typeof c.lng !== 'number' ||
    typeof c.r !== 'number' ||
    typeof c.s !== 'string' ||
    !/^\d{1,12}$/.test(c.s) ||
    typeof c.id !== 'string' ||
    !uuid.test(c.id) ||
    (c.f !== undefined && typeof c.f !== 'string')
  ) {
    throw invalidCursor();
  }
  return { ...c, c: c.c ?? null, q: c.q ?? null } as Cursor;
}

function invalidCursor(): AppError {
  return new AppError('invalid_cursor', 'This page link is not valid.', HttpStatus.BAD_REQUEST);
}

const inCategory = (slug: string | null): Prisma.Sql =>
  slug
    ? Prisma.sql`AND p.category_id = (SELECT id FROM categories WHERE slug = ${slug})`
    : Prisma.empty;

type Refine = Pick<
  FeedQuery,
  | 'sort'
  | 'minPaise'
  | 'maxPaise'
  | 'inStock'
  | 'verified'
  | 'making'
  | 'personalised'
  | 'delivery'
  | 'minRating'
>;

/** The chosen filters, as SQL inside `candidates` (p = product, s = shop, v = its options). */
const refine = (q: Refine): Prisma.Sql => Prisma.sql`
  ${q.minPaise === undefined ? Prisma.empty : Prisma.sql`AND v.min_price >= ${BigInt(q.minPaise)}`}
  ${q.maxPaise === undefined ? Prisma.empty : Prisma.sql`AND v.min_price <= ${BigInt(q.maxPaise)}`}
  ${q.inStock ? Prisma.sql`AND v.total_stock > 0` : Prisma.empty}
  ${q.verified ? Prisma.sql`AND s.verification_status = 'verified'` : Prisma.empty}
  ${q.making ? Prisma.sql`AND p.made_to_order = ${q.making === 'to_order'}` : Prisma.empty}
  ${
    q.personalised
      ? Prisma.sql`AND ${q.personalised === 'no' ? Prisma.sql`NOT` : Prisma.empty} EXISTS (
          SELECT 1 FROM product_customise pc WHERE pc.product_id = p.id AND pc.enabled)`
      : Prisma.empty
  }
  ${
    q.delivery
      ? Prisma.sql`AND ${q.delivery}::"FulfilmentMode" = ANY(p.fulfilment_modes)
          AND ${q.delivery === 'pickup' ? Prisma.sql`s.pickup_available` : Prisma.sql`s.local_delivery`}`
      : Prisma.empty
  }
  ${
    q.minRating
      ? Prisma.sql`AND (SELECT avg(rv.rating) FROM reviews rv
          WHERE rv.product_id = p.id AND rv.moderation_status = 'live') >= ${q.minRating}`
      : Prisma.empty
  }`;

/** Any order as one whole number, highest first, so every list pages the same way. */
function sortScore(sort: DiscoverySort): Prisma.Sql {
  switch (sort) {
    case 'nearest':
      return Prisma.sql`(1000000000 - round(meters))::bigint`;
    case 'popular':
      // Separate completed orders in 90 days, then how many people saved it.
      return Prisma.sql`(
        (SELECT count(DISTINCT o.id) FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE oi.product_id = c.id AND o.status = 'completed'
           AND o.created_at > now() - interval '90 days') * 10000
        + (SELECT least(count(*), 9999) FROM saved_products sp WHERE sp.product_id = c.id))::bigint`;
    case 'newest':
      return Prisma.sql`extract(epoch FROM published_at)::bigint`;
    case 'price_low':
      return Prisma.sql`(99999999999 - min_price)::bigint`;
    case 'price_high':
      return Prisma.sql`min_price::bigint`;
    case 'rating':
      // Stars first, then how many people agree; products without a review come last.
      return Prisma.sql`coalesce((
        SELECT round(avg(rv.rating) * 100) * 10000 + least(count(*), 9999) FROM reviews rv
        WHERE rv.product_id = c.id AND rv.moderation_status = 'live'), 0)::bigint`;
  }
}

/** Ties a page link to the sort and filters it was made with. */
const signature = (q: Refine): string =>
  [
    q.sort,
    q.minPaise,
    q.maxPaise,
    q.inStock ? 1 : undefined,
    q.verified ? 1 : undefined,
    q.making,
    q.personalised,
    q.delivery,
    q.minRating,
  ]
    .map((v) => v ?? '')
    .join('|')
    // Trailing blanks go, so links made before the newer filters existed still work.
    .replace(/\|+$/, '');
