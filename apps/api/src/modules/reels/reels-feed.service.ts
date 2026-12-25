import { HttpStatus, Injectable } from '@nestjs/common';
import {
  normaliseQuery,
  type ReelFeedPage,
  type ReelFeedQuery,
  type ReelFindQuery,
  type ReelLikeState,
  type ReelView,
  type ReelViewInput,
  REELS_FEED_PAGE_SIZE,
  REELS_FIND_MAX,
} from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DiscoveryService, feedOrigin } from '../search/discovery.service.js';
import { ReelCounters } from './reel-counters.js';
import { REEL_VISIBLE_SQL, ReelVisibility } from './reel-visibility.js';
import { reelInclude, ReelsService } from './reels.service.js';

/** Followed shops' reels count as "new" for this long. */
const FOLLOWED_DAYS = 14;
/** A reel watched to the end goes to the end of this viewer's feed for this long. */
const COMPLETED_DAYS = 7;
const IST_OFFSET_MS = 5.5 * 3600_000;
/** A page link is good for a day; a little clock skew from other servers is allowed. */
const CURSOR_MAX_AGE_MS = 24 * 3600_000;
const CURSOR_SKEW_MS = 5 * 60_000;
const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;

/** Who is watching: a signed-in user, or a signed-out phone that sent a device id. */
export type Viewer = { userId: string | null; deviceId?: string };

interface Cursor {
  v: 1;
  kind: 'reels';
  asOf: string;
  lat: number;
  lng: number;
  r: number;
  /** 1 = followed shops, 2 = nearby, 3 = already watched. */
  p: 1 | 2 | 3;
  /** Sort value within the part (bigint as a string). */
  s: string;
  id: string;
}

export interface FeedSqlParams {
  lat: number;
  lng: number;
  radiusKm: number;
  asOf: Date;
  userId: string | null;
  /** Every key this viewer has watched under (see viewerKeys). */
  viewerKeys: string[];
  after: { p: Cursor['p']; s: bigint; id: string } | null;
  limit: number;
  /** Nearby reels older than this (from asOf) are left out (REELS_FEED_MAX_AGE_DAYS). */
  maxAgeDays: number;
}

/**
 * The buyer side of reels: the feed, one reel, views, likes and product taps.
 *
 * DOCUMENTED EXCEPTION (like DiscoveryService): the feed is one SQL query that reads
 * seller_profiles (status, approx_location) and shop_follows next to reels, for speed. "Visible"
 * comes from REEL_VISIBLE_SQL, kept in step with ReelsService.visibleWhere() by a test.
 */
@Injectable()
export class ReelsFeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reels: ReelsService,
    private readonly visibility: ReelVisibility,
    private readonly counters: ReelCounters,
    private readonly discovery: DiscoveryService,
  ) {}

  async feed(query: ReelFeedQuery, viewer: Viewer): Promise<ReelFeedPage> {
    const origin = feedOrigin(query);
    const radiusKm = query.radiusKm;
    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    if (
      cursor &&
      (cursor.lat !== origin.lat || cursor.lng !== origin.lng || cursor.r !== radiusKm)
    ) {
      throw invalidCursor();
    }
    const asOf = cursor ? new Date(cursor.asOf) : new Date();
    const rows = await this.prisma.$queryRaw<{ id: string; part: number; sort: bigint }[]>(
      this.feedSql({
        lat: origin.lat,
        lng: origin.lng,
        radiusKm,
        asOf,
        userId: viewer.userId,
        viewerKeys: viewerKeys(viewer),
        after: cursor ? { p: cursor.p, s: BigInt(cursor.s), id: cursor.id } : null,
        limit: REELS_FEED_PAGE_SIZE + 1,
        maxAgeDays: env.REELS_FEED_MAX_AGE_DAYS,
      }),
    );
    const page = rows.slice(0, REELS_FEED_PAGE_SIZE);
    const last = page[page.length - 1];
    return {
      items: await this.views(
        page.map((r) => r.id),
        viewer.userId,
      ),
      next:
        rows.length > REELS_FEED_PAGE_SIZE && last
          ? encodeCursor({
              v: 1,
              kind: 'reels',
              asOf: asOf.toISOString(),
              lat: origin.lat,
              lng: origin.lng,
              r: radiusKm,
              p: last.part as Cursor['p'],
              s: last.sort.toString(),
              id: last.id,
            })
          : null,
    };
  }

  /**
   * The feed in one query. Part 1: reels of shops the viewer follows from the last 14 days,
   * newest first. Part 2: other visible reels of shops within the radius, at most maxAgeDays old, by
   * 0.6 * (likes + 2 * product taps + 1) / (views + 10) + 0.4 * exp(-age hours / 72), ties by id.
   * Both leave out reels this viewer watched to the end in the last 7 days. Part 3: those watched
   * reels again, by the same rules, the one watched longest ago first, so the feed never looks
   * empty while there are reels (owner's decision, 2026-12-23). One watched after `asOf` was shown
   * by an earlier page and is left out. Times are measured from `asOf` (fixed by the first page)
   * so pages line up. Public for the EXPLAIN check.
   */
  feedSql(p: FeedSqlParams): Prisma.Sql {
    const asOf = Prisma.sql`${p.asOf}::timestamp`;
    const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography`;
    const followedSince = Prisma.sql`${asOf} - ${Prisma.raw(`interval '${FOLLOWED_DAYS} days'`)}`;
    const notDone = p.viewerKeys.length
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM reel_views w
          WHERE w.viewer_key = ANY(${p.viewerKeys}::text[]) AND w.reel_id = r.id AND w.completed
            AND w.last_seen_at > ${asOf} - ${Prisma.raw(`interval '${COMPLETED_DAYS} days'`)})`
      : Prisma.empty;
    const followed = p.userId
      ? Prisma.sql`
          SELECT r.id, 1 AS part,
                 (extract(epoch FROM r.created_at) * 1000000)::bigint AS sort
          FROM shop_follows f
          JOIN reels r ON r.seller_id = f.seller_id
          JOIN seller_profiles s ON s.id = r.seller_id
          WHERE f.user_id = ${p.userId}::uuid AND ${REEL_VISIBLE_SQL}
            AND r.created_at > ${followedSince} AND r.created_at <= ${asOf}
            ${notDone}
          UNION ALL`
      : Prisma.empty;
    const notFollowed = p.userId
      ? Prisma.sql`AND NOT (r.created_at > ${followedSince} AND EXISTS (
          SELECT 1 FROM shop_follows f
          WHERE f.user_id = ${p.userId}::uuid AND f.seller_id = r.seller_id))`
      : Prisma.empty;
    const watched = p.viewerKeys.length
      ? Prisma.sql`
          UNION ALL
          SELECT r.id, 3 AS part, -(extract(epoch FROM w.seen_at) * 1000000)::bigint AS sort
          FROM (
            SELECT reel_id, max(last_seen_at) AS seen_at FROM reel_views
            WHERE viewer_key = ANY(${p.viewerKeys}::text[]) AND completed
              AND last_seen_at > ${asOf} - ${Prisma.raw(`interval '${COMPLETED_DAYS} days'`)}
            GROUP BY reel_id
          ) w
          JOIN reels r ON r.id = w.reel_id
          JOIN seller_profiles s ON s.id = r.seller_id
          WHERE w.seen_at <= ${asOf} AND ${REEL_VISIBLE_SQL} AND r.created_at <= ${asOf}
            AND (
              (r.created_at > ${followedSince} AND EXISTS (
                SELECT 1 FROM shop_follows f
                WHERE f.user_id = ${p.userId}::uuid AND f.seller_id = r.seller_id))
              OR (r.created_at > ${asOf} - make_interval(days => ${p.maxAgeDays}::int)
                AND s.approx_location IS NOT NULL
                AND ST_DWithin(s.approx_location, ${point}, ${p.radiusKm * 1000}))
            )`
      : Prisma.empty;
    const after = p.after
      ? Prisma.sql`WHERE part > ${p.after.p}
          OR (part = ${p.after.p} AND (sort, id) < (${p.after.s}, ${p.after.id}::uuid))`
      : Prisma.empty;
    return Prisma.sql`
      SELECT id, part, sort FROM (
        ${followed}
        SELECT r.id, 2 AS part,
               round(1000000000 * (
                   0.6 * (r.like_count + 2 * r.product_tap_count + 1)::float8 / (r.view_count + 10)
                 + 0.4 * exp(-least(extract(epoch FROM (${asOf} - r.created_at)) / 3600.0 / 72, 700))
               ))::bigint AS sort
        FROM reels r
        JOIN seller_profiles s ON s.id = r.seller_id
        WHERE ${REEL_VISIBLE_SQL} AND r.created_at <= ${asOf}
          AND r.created_at > ${asOf} - make_interval(days => ${p.maxAgeDays}::int)
          AND s.approx_location IS NOT NULL
          AND ST_DWithin(s.approx_location, ${point}, ${p.radiusKm * 1000})
          ${notFollowed}
          ${notDone}
        ${watched}
      ) feed
      ${after}
      ORDER BY part, sort DESC, id DESC
      LIMIT ${p.limit}`;
  }

  /** Reels by words, by a product in them, or by shop. Only what buyers can see. */
  async find(query: ReelFindQuery, userId: string | null): Promise<ReelView[]> {
    if (query.q !== undefined) {
      const terms = await this.discovery.expand(normaliseQuery(query.q));
      // A word counts when it is close to the caption, the shop's name or a tagged product's name.
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT r.id FROM reels r
        JOIN seller_profiles s ON s.id = r.seller_id
        CROSS JOIN LATERAL (
          SELECT max(greatest(
            word_similarity(t, r.caption),
            0.9 * word_similarity(t, s.business_name),
            coalesce((SELECT max(greatest(word_similarity(t, p.title),
                                          word_similarity(t, coalesce(p.title_ta, ''))))
                      FROM reel_products rp JOIN products p ON p.id = rp.product_id
                      WHERE rp.reel_id = r.id AND p.status = 'active'
                        AND p.moderation_status = 'live'), 0))) AS score
          FROM unnest(${terms}::text[]) t
        ) m
        WHERE ${REEL_VISIBLE_SQL} AND m.score >= 0.6
        ORDER BY m.score DESC, r.created_at DESC, r.id DESC
        LIMIT ${REELS_FIND_MAX}`;
      return this.views(
        rows.map((r) => r.id),
        userId,
      );
    }
    const rows = await this.prisma.reel.findMany({
      where: {
        ...this.visibility.visibleWhere(),
        ...(query.productId ? { products: { some: { productId: query.productId } } } : {}),
        ...(query.shop ? { seller: { status: 'active', handle: query.shop } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: REELS_FIND_MAX,
      select: { id: true },
    });
    return this.views(
      rows.map((r) => r.id),
      userId,
    );
  }

  async one(reelId: string, userId: string | null): Promise<ReelView> {
    const [view] = await this.views([reelId], userId);
    if (!view) throw reelNotFound();
    return view;
  }

  /**
   * Records that a viewer watched a reel: one row per viewer per reel per IST day (a completion
   * sticks). Only that day's first row adds to the reel's view count. A signed-out viewer
   * without a device id can't be told apart, so nothing is recorded.
   */
  async view(reelId: string, viewer: Viewer, input: ReelViewInput): Promise<void> {
    await this.requireVisible(reelId);
    const key = viewerKey(viewer);
    if (!key) return;
    const now = new Date();
    const day = new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
    const [row] = await this.prisma.$queryRaw<{ inserted: boolean }[]>`
      INSERT INTO reel_views (reel_id, viewer_key, day, completed, last_seen_at)
      VALUES (${reelId}::uuid, ${key}, ${day}::date, ${input.completed}, ${now}::timestamp)
      ON CONFLICT (reel_id, viewer_key, day) DO UPDATE
        SET completed = reel_views.completed OR EXCLUDED.completed,
            last_seen_at = EXCLUDED.last_seen_at
      RETURNING (xmax = 0) AS inserted`;
    if (row?.inserted) await this.counters.add('views', reelId);
  }

  /**
   * Counts a tap on a tagged product at most once per viewer per reel per IST day. A tap from
   * nobody we can tell apart (signed out, no device id) is accepted but not counted.
   */
  async productTap(reelId: string, productId: string, viewer: Viewer): Promise<void> {
    await this.requireVisible(reelId);
    const tag = await this.prisma.reelProduct.findUnique({
      where: { reelId_productId: { reelId, productId } },
      select: { reelId: true },
    });
    if (!tag) {
      throw new AppError(
        'invalid_product',
        'That product is not in this reel.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const key = viewerKey(viewer);
    if (key) await this.counters.addOncePerDay('taps', reelId, key);
  }

  /** Safe to repeat: a second like changes nothing. */
  async like(userId: string, reelId: string): Promise<ReelLikeState> {
    await this.requireVisible(reelId);
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.reelLike.createMany({
        data: { userId, reelId },
        skipDuplicates: true,
      });
      const reel = count
        ? await tx.reel.update({
            where: { id: reelId },
            data: { likeCount: { increment: 1 } },
            select: { likeCount: true },
          })
        : await tx.reel.findUniqueOrThrow({
            where: { id: reelId },
            select: { likeCount: true },
          });
      return { likes: reel.likeCount, liked: true };
    });
  }

  /**
   * Safe to repeat on a reel buyers can see. On a reel that is held or removed, only a person who
   * still has a like on it can take it back (a like given before the hold); the answer then
   * leaves the count out (0), and anyone else gets reel_not_found, so a hidden reel's existence
   * and count can't be probed. Deleted reels are always not found.
   */
  async unlike(userId: string, reelId: string): Promise<ReelLikeState> {
    const visible = (await this.visibility.visibleReelSellerId(reelId)) !== null;
    return this.prisma.$transaction(async (tx) => {
      const exists = await tx.reel.findFirst({
        where: { id: reelId, deletedAt: null },
        select: { id: true },
      });
      if (!exists) throw reelNotFound();
      const { count } = await tx.reelLike.deleteMany({ where: { userId, reelId } });
      if (!visible && count === 0) throw reelNotFound();
      if (count) {
        await tx.reel.updateMany({
          where: { id: reelId, likeCount: { gt: 0 } },
          data: { likeCount: { decrement: 1 } },
        });
      }
      if (!visible) return { likes: 0, liked: false };
      const reel = await tx.reel.findUniqueOrThrow({
        where: { id: reelId },
        select: { likeCount: true },
      });
      return { likes: reel.likeCount, liked: false };
    });
  }

  // ───────────────────────────── Internals ─────────────────────────────

  private async requireVisible(reelId: string): Promise<void> {
    if (!(await this.visibility.visibleReelSellerId(reelId))) throw reelNotFound();
  }

  /** Buyer views of the visible reels among `ids`, in the order given. */
  private async views(ids: string[], userId: string | null): Promise<ReelView[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.reel.findMany({
      where: { id: { in: ids }, ...this.visibility.visibleWhere() },
      include: reelInclude,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });
    return this.reels.buyerViews(ordered, userId);
  }
}

/**
 * The key views and taps are recorded under: 'u:<userId>' when signed in (a device id sent along
 * is never written for a signed-in user), else 'd:<deviceId>', else null (not recorded).
 */
export function viewerKey(viewer: Viewer): string | null {
  if (viewer.userId) return `u:${viewer.userId}`;
  return viewer.deviceId ? `d:${viewer.deviceId}` : null;
}

/**
 * Keys whose completions hide a reel from this viewer's feed: also the phone's device key when
 * signed in, so what was watched before signing in stays watched.
 */
export function viewerKeys(viewer: Viewer): string[] {
  const keys: string[] = [];
  if (viewer.userId) keys.push(`u:${viewer.userId}`);
  if (viewer.deviceId) keys.push(`d:${viewer.deviceId}`);
  return keys;
}

function reelNotFound(): AppError {
  return new AppError('reel_not_found', 'Reel not found.', HttpStatus.NOT_FOUND);
}

function invalidCursor(): AppError {
  return new AppError('invalid_cursor', 'This page link is not valid.', HttpStatus.BAD_REQUEST);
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
    c.kind !== 'reels' ||
    typeof c.asOf !== 'string' ||
    Number.isNaN(new Date(c.asOf).getTime()) ||
    typeof c.lat !== 'number' ||
    typeof c.lng !== 'number' ||
    typeof c.r !== 'number' ||
    (c.p !== 1 && c.p !== 2 && c.p !== 3) ||
    typeof c.s !== 'string' ||
    !/^-?\d{1,19}$/.test(c.s) ||
    BigInt(c.s) < INT64_MIN ||
    BigInt(c.s) > INT64_MAX ||
    typeof c.id !== 'string' ||
    !uuid.test(c.id)
  ) {
    throw invalidCursor();
  }
  // Only a recent page link: a forged far-off time would only break the ranking.
  const age = Date.now() - new Date(c.asOf).getTime();
  if (age < -CURSOR_SKEW_MS || age > CURSOR_MAX_AGE_MS) throw invalidCursor();
  return c as Cursor;
}
