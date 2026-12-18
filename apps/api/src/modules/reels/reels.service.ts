import { randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  type CreateReel,
  type ReelSellerPage,
  type ReelSellerView,
  type ReelView,
  type ReelsConfig,
  REELS_CAPTION_MAX,
  REELS_MAX_PRODUCTS,
  type UpdateReel,
} from '@xatu/shared';
import type { Redis } from 'ioredis';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { REDIS } from '../../redis/redis.module.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { FlagsService } from '../flags/flags.service.js';
import { MediaService } from '../media/media.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { istMidnight, ShopChatService } from '../shopchat/shopchat.service.js';
import { ReviewsService } from '../trust/reviews.service.js';
import { queueReelFilesSync, ReelVisibility } from './reel-visibility.js';

export const reelInclude = {
  products: { orderBy: { position: 'asc' } },
} satisfies Prisma.ReelInclude;
const include = reelInclude;
const PAGE_SIZE = 20;
/** Outbox topic: remove a deleted reel's files from storage. */
export const REEL_FILES_DELETE = 'reel.files_delete';
export type ReelRow = Prisma.ReelGetPayload<{ include: typeof include }>;
/** One file move per reel at a time (post, relay, delete); held while storage is busy. */
const FILES_LOCK_MS = 120_000;
const FILES_LOCK_WAIT_MS = 15_000;
/** Watch rows (reel_views) are kept this many IST days before today (Ruling 26). */
export const REEL_VIEWS_KEEP_DAYS = 8;
const IST_OFFSET_MS = 5.5 * 3600_000;
const DAY_MS = 86_400_000;

/**
 * Seller reels. A reel is shown to buyers only through visibleWhere(); every seller action
 * checks that the reel belongs to the caller's shop.
 */
@Injectable()
export class ReelsService {
  private readonly logger = new Logger(ReelsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly catalog: CatalogService,
    private readonly media: MediaService,
    private readonly reviews: ReviewsService,
    private readonly chat: ShopChatService,
    private readonly visibility: ReelVisibility,
    private readonly flags: FlagsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /**
   * Who may upload a reel video or cover (Ruling 24): reels on for this person and their own shop
   * active. Registered with MediaService by the reels module.
   */
  async assertCanUpload(userId: string): Promise<void> {
    await this.flags.require('reels', userId);
    const shop = await this.profiles.ownerShop(userId);
    if (!shop || shop.status !== 'active') throw shopNotActive();
  }

  config(): ReelsConfig {
    return {
      minSeconds: env.REELS_MIN_SECONDS,
      maxSeconds: env.REELS_MAX_SECONDS,
      maxBytes: env.REELS_MAX_BYTES,
      maxProducts: REELS_MAX_PRODUCTS,
      captionMax: REELS_CAPTION_MAX,
      perDay: env.REELS_PER_DAY,
    };
  }

  /** The one definition of "a buyer may see this reel" (see ReelVisibility); buyer queries spread it. */
  visibleWhere(): Prisma.ReelWhereInput {
    return this.visibility.visibleWhere();
  }

  /**
   * What the public share page shows: the cover, caption and shop name of a reel buyers can see,
   * or null for anything else (so the page never leaks a hidden reel).
   */
  async sharePreview(reelId: string): Promise<{
    id: string;
    caption: string;
    coverUrl: string | null;
    shop: { handle: string; businessName: string; place: string };
  } | null> {
    const reel = await this.prisma.reel.findFirst({
      where: { id: reelId, ...this.visibleWhere() },
      select: { id: true, caption: true, sellerId: true, coverMediaId: true },
    });
    if (!reel) return null;
    const [shops, publicShops, images] = await Promise.all([
      this.profiles.chatShops([reel.sellerId]),
      this.profiles.publicSellers([reel.sellerId]),
      this.media.imagesFor([reel.coverMediaId]),
    ]);
    const shop = shops.get(reel.sellerId);
    const pub = publicShops.get(reel.sellerId);
    if (!shop || !pub) return null;
    return {
      id: reel.id,
      caption: reel.caption,
      coverUrl: images.get(reel.coverMediaId)?.urls.card ?? null,
      shop: {
        handle: shop.handle,
        businessName: shop.businessName,
        place: [pub.areaName, pub.city].filter(Boolean).join(', '),
      },
    };
  }

  async create(userId: string, input: CreateReel): Promise<ReelSellerView> {
    const shop = await this.profiles.ownerShop(userId);
    if (!shop || shop.status !== 'active') throw shopNotActive();
    const assets = await this.media.readyReelAssets(userId, input.videoId, input.coverId);
    // The worker already enforces the length; refuse anything outside it again at post time.
    if (
      !assets ||
      assets.video.durationMs < env.REELS_MIN_SECONDS * 1000 ||
      assets.video.durationMs > (env.REELS_MAX_SECONDS + 1) * 1000
    ) {
      throw invalidMedia();
    }
    await this.requireProducts(shop.id, input.productIds);

    let row: ReelRow;
    let suffix = '';
    try {
      row = await this.prisma.$transaction(async (tx) => {
        // One post at a time per shop, so two parallel posts can't both pass the daily limit.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reels:${shop.id}`}))`;
        // Deleted reels count: delete and repost must not get round the limit.
        const today = await tx.reel.count({
          where: { sellerId: shop.id, createdAt: { gte: istMidnight() } },
        });
        if (today >= env.REELS_PER_DAY) {
          throw new AppError(
            'reel_daily_limit',
            'You have posted enough reels for today. Try again tomorrow.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        // Takes both uploads (a parallel post of the same files, or the sweeper, loses here).
        if (!(await this.media.attachReelAssets(tx, userId, [input.videoId, input.coverId]))) {
          throw invalidMedia();
        }
        // Pending (buyers can't see it) until its files are public; see syncFiles.
        const reel = await tx.reel.create({
          data: {
            sellerId: shop.id,
            moderationStatus: 'pending',
            videoMediaId: input.videoId,
            coverMediaId: input.coverId,
            caption: input.caption,
            durationMs: assets.video.durationMs,
            products: {
              create: input.productIds.map((productId, position) => ({ productId, position })),
            },
          },
          include,
        });
        suffix = await queueReelFilesSync(tx, reel.id);
        return reel;
      });
    } catch (e) {
      // Each upload may be used by one reel only.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw invalidMedia();
      }
      throw e;
    }
    // Publish the files now, so the answer is normally 'live'. If storage fails, the reel stays
    // pending (hidden, shown to the seller as processing) and the relay retries the same event.
    try {
      await this.syncFiles(row.id, 'inline', suffix);
    } catch (e) {
      this.logger.warn(`Reel ${row.id} files not published yet, the relay retries: ${String(e)}`);
    }
    row = await this.prisma.reel.findUniqueOrThrow({ where: { id: row.id }, include });
    return (await this.sellerViews([row]))[0]!;
  }

  /**
   * Outbox handler for REEL_FILES_SYNC, and the second half of posting. Brings the files in line
   * with the reel's state as it is now: pending or live → public (and pending becomes live once
   * they are), held or removed → private (kept, Ruling 25), deleted → nothing (REEL_FILES_DELETE
   * removes them). Safe to repeat. One run per reel at a time: 'relay' waits and then throws so
   * the relay retries; 'inline' returns false and leaves it to the relay.
   *
   * Why this order is safe when posting: the reel is created pending in the same transaction
   * that takes the uploads, so it is never shown while a file is still private. The files are
   * copied to their public keys and the rows pointed at them before the reel turns live; if any
   * step fails the reel stays pending and nothing public points at a missing file.
   */
  async syncFiles(
    reelId: string,
    mode: 'inline' | 'relay' = 'relay',
    suffix: string = randomBytes(9).toString('base64url'),
  ): Promise<boolean> {
    return this.withFilesLock(reelId, mode, async () => {
      const reel = await this.prisma.reel.findUnique({
        where: { id: reelId },
        select: {
          moderationStatus: true,
          deletedAt: true,
          videoMediaId: true,
          coverMediaId: true,
        },
      });
      if (!reel || reel.deletedAt) return;
      const isPublic = reel.moderationStatus === 'pending' || reel.moderationStatus === 'live';
      // The suffix comes from the event, so a retry of it reuses the same public key.
      const done = await this.media.setReelFilesPublic(
        [reel.videoMediaId, reel.coverMediaId],
        isPublic,
        suffix,
      );
      // Live only when both files sit, existing, at public keys; else stay pending and retry.
      if (!done) throw new Error(`Reel ${reelId} files are not all in place yet`);
      if (reel.moderationStatus === 'pending') {
        await this.prisma.reel.updateMany({
          where: { id: reelId, moderationStatus: 'pending', deletedAt: null },
          data: { moderationStatus: 'live' },
        });
      }
    });
  }

  /**
   * Daily (ReelsJobs): deletes watch rows older than REEL_VIEWS_KEEP_DAYS IST days before today.
   * The feed only looks back 7 days. Returns how many were deleted.
   */
  async pruneViews(now = new Date()): Promise<number> {
    const today = new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
    const cutoff = new Date(Date.parse(today) - REEL_VIEWS_KEEP_DAYS * DAY_MS)
      .toISOString()
      .slice(0, 10);
    return this.prisma.$executeRaw`DELETE FROM reel_views WHERE day < ${cutoff}::date`;
  }

  private async withFilesLock(
    reelId: string,
    mode: 'inline' | 'relay',
    work: () => Promise<void>,
  ): Promise<boolean> {
    const key = `reels:files:${reelId}`;
    const token = `${process.pid}:${Math.random()}`;
    for (let waited = 0; ; waited += 100) {
      if ((await this.redis.set(key, token, 'PX', FILES_LOCK_MS, 'NX')) === 'OK') break;
      if (waited >= FILES_LOCK_WAIT_MS) {
        if (mode === 'inline') return false;
        throw new Error(`Reel ${reelId} files are busy; retry`);
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    try {
      await work();
      return true;
    } finally {
      await this.redis.eval(
        "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
        1,
        key,
        token,
      );
    }
  }

  async update(userId: string, reelId: string, patch: UpdateReel): Promise<ReelSellerView> {
    const sellerId = await this.profiles.ownedShopId(userId);
    if (!sellerId) throw reelNotFound();
    if (patch.productIds) await this.requireProducts(sellerId, patch.productIds);
    const row = await this.prisma.$transaction(async (tx) => {
      // Lock the reel, then read it: a parallel delete or edit can't slip in between.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM reels WHERE id = ${reelId}::uuid AND seller_id = ${sellerId}::uuid
          AND deleted_at IS NULL FOR UPDATE`;
      if (locked.length === 0) throw reelNotFound();
      const reel = await tx.reel.findUniqueOrThrow({ where: { id: reelId }, include });
      const before = { caption: reel.caption, productIds: reel.products.map((p) => p.productId) };
      const after = {
        caption: patch.caption ?? before.caption,
        productIds: patch.productIds ?? before.productIds,
      };
      if (JSON.stringify(before) === JSON.stringify(after)) return reel;
      if (patch.productIds) {
        await tx.reelProduct.deleteMany({ where: { reelId } });
        await tx.reelProduct.createMany({
          data: patch.productIds.map((productId, position) => ({ reelId, productId, position })),
        });
      }
      await tx.reel.update({ where: { id: reelId }, data: { caption: after.caption } });
      await tx.reelEdit.create({ data: { reelId, before, after } });
      return tx.reel.findUniqueOrThrow({ where: { id: reelId }, include });
    });
    return (await this.sellerViews([row]))[0]!;
  }

  /**
   * Soft-deletes the reel. Its video and cover files are removed by the `reel.files_delete`
   * outbox event, written in the same transaction, so a storage outage only delays the removal
   * (the relay retries) and never leaves the files up for good.
   */
  async remove(userId: string, reelId: string): Promise<void> {
    const reel = await this.ownReel(userId, reelId);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.reel.updateMany({
        where: { id: reelId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      if (count === 0) throw reelNotFound();
      await tx.outboxEvent.create({
        data: {
          topic: REEL_FILES_DELETE,
          aggregateId: reelId,
          payload: { mediaIds: [reel.videoMediaId, reel.coverMediaId] },
        },
      });
    });
  }

  /**
   * Outbox handler for REEL_FILES_DELETE. Throws on a storage error so the relay retries. Waits
   * for a file move of the same reel to finish, so a move can't put a copy back afterwards.
   */
  async deleteFiles(message: {
    aggregateId?: string;
    payload: Record<string, unknown>;
  }): Promise<void> {
    const ids = message.payload.mediaIds;
    if (!Array.isArray(ids) || !ids.every((id): id is string => typeof id === 'string')) {
      this.logger.error(`Bad ${REEL_FILES_DELETE} payload; skipped`);
      return;
    }
    const remove = () => this.media.deleteFiles(ids);
    if (message.aggregateId) await this.withFilesLock(message.aggregateId, 'relay', remove);
    else await remove();
  }

  async listOwn(userId: string, cursor?: string): Promise<ReelSellerPage> {
    const sellerId = await this.profiles.ownedShopId(userId);
    if (!sellerId) return { items: [], nextCursor: null };
    const after = cursor === undefined ? null : decodeCursor(cursor);
    const rows = await this.prisma.reel.findMany({
      where: {
        sellerId,
        deletedAt: null,
        ...(after
          ? {
              OR: [
                { createdAt: { lt: after.createdAt } },
                { createdAt: after.createdAt, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE_SIZE + 1,
    });
    const page = rows.slice(0, PAGE_SIZE);
    const last = page[page.length - 1];
    return {
      items: await this.sellerViews(page),
      nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor(last) : null,
    };
  }

  // ───────────────────────────── Internals ─────────────────────────────

  private async ownReel(userId: string, reelId: string): Promise<ReelRow> {
    const sellerId = await this.profiles.ownedShopId(userId);
    const reel = sellerId
      ? await this.prisma.reel.findFirst({
          where: { id: reelId, sellerId, deletedAt: null },
          include,
        })
      : null;
    if (!reel) throw reelNotFound();
    return reel;
  }

  /** Every tagged product must be one of this shop's products that buyers can see. */
  private async requireProducts(sellerId: string, productIds: string[]): Promise<void> {
    const found = await this.catalog.reelProducts(productIds, sellerId);
    if (found.size !== productIds.length) {
      throw new AppError(
        'invalid_products',
        'Tag only your own products that are live.',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async sellerViews(rows: ReelRow[]): Promise<ReelSellerView[]> {
    if (rows.length === 0) return [];
    const [views, follows, chats] = await Promise.all([
      // The seller sees their own held or processing reels, whose files are private.
      this.buyerViews(rows, null, { allowPrivate: true }),
      this.prisma.shopFollow.groupBy({
        by: ['sourceReelId'],
        where: { sourceReelId: { in: rows.map((r) => r.id) } },
        _count: { _all: true },
      }),
      this.chat.countsForReels(rows.map((r) => r.id)),
    ]);
    const followCount = new Map(follows.map((f) => [f.sourceReelId, f._count._all]));
    const byId = new Map(views.map((v) => [v.id, v]));
    return rows
      .flatMap((r) => {
        const view = byId.get(r.id);
        return view ? [{ r, view }] : [];
      })
      .map(({ r, view }) => ({
        ...view,
        status: r.moderationStatus === 'pending' ? 'processing' : r.moderationStatus,
        heldReason: r.heldReason,
        stats: {
          views: r.viewCount,
          likes: r.likeCount,
          productTaps: r.productTapCount,
          follows: followCount.get(r.id) ?? 0,
          chats: chats.get(r.id) ?? 0,
        },
      }));
  }

  /**
   * What a buyer sees of each reel, in the same order. Only buyer-visible tagged products are
   * listed (with ratings from live reviews); `liked` and `shop.following` are for `userId`. A
   * reel whose video has no public URL (or, with `allowPrivate` for the seller's own list, no
   * signed one) is left out with a warning rather than failing the whole page.
   */
  async buyerViews(
    rows: ReelRow[],
    userId: string | null,
    opts: { allowPrivate?: boolean } = {},
  ): Promise<ReelView[]> {
    if (rows.length === 0) return [];
    const sellerIds = [...new Set(rows.map((r) => r.sellerId))];
    const reelIds = rows.map((r) => r.id);
    const productIds = [...new Set(rows.flatMap((r) => r.products.map((p) => p.productId)))];
    const [shops, publicShops, products, ratings, assets, following, likes] = await Promise.all([
      this.profiles.chatShops(sellerIds),
      this.profiles.publicSellers(sellerIds),
      this.catalog.reelProducts(productIds),
      this.reviews.summaries('productId', productIds),
      this.prisma.mediaAsset.findMany({
        where: { id: { in: rows.map((r) => r.videoMediaId) } },
        select: { id: true, storageKey: true },
      }),
      userId ? this.profiles.followedAmong(userId, sellerIds) : new Set<string>(),
      userId
        ? this.prisma.reelLike.findMany({
            where: { userId, reelId: { in: reelIds } },
            select: { reelId: true },
          })
        : [],
    ]);
    const shopCovers = [...shops.values()].flatMap((s) => (s.coverMediaId ? [s.coverMediaId] : []));
    const [images, privateCovers] = await Promise.all([
      this.media.imagesFor([...rows.map((r) => r.coverMediaId), ...shopCovers]),
      opts.allowPrivate
        ? this.media.privateCoverUrls(rows.map((r) => r.coverMediaId))
        : new Map<string, string>(),
    ]);
    const keys = new Map(assets.map((a) => [a.id, a.storageKey]));
    const videoUrls = new Map<string, string>();
    for (const r of rows) {
      const url = await this.media.reelVideoUrl(
        keys.get(r.videoMediaId) ?? null,
        opts.allowPrivate ?? false,
      );
      if (url) videoUrls.set(r.id, url);
      else this.logger.warn(`Reel ${r.id} left out: its video has no usable URL`);
    }
    const liked = new Set(likes.map((l) => l.reelId));
    return rows.flatMap((r) => {
      const shop = shops.get(r.sellerId);
      const videoUrl = videoUrls.get(r.id);
      if (!shop || !videoUrl) return [];
      return [
        {
          id: r.id,
          shop: {
            handle: shop.handle,
            businessName: shop.businessName,
            coverUrl: (shop.coverMediaId && images.get(shop.coverMediaId)?.urls.card) || null,
            verified: publicShops.get(r.sellerId)?.verified ?? false,
            following: following.has(r.sellerId),
          },
          videoUrl,
          coverUrl:
            images.get(r.coverMediaId)?.urls.card ?? privateCovers.get(r.coverMediaId) ?? '',
          durationMs: r.durationMs,
          caption: r.caption,
          likes: r.likeCount,
          liked: liked.has(r.id),
          products: r.products.flatMap((p) => {
            const card = products.get(p.productId);
            return card
              ? [{ ...card, rating: ratings.get(p.productId) ?? { average: null, count: 0 } }]
              : [];
          }),
          createdAt: r.createdAt.toISOString(),
        },
      ];
    });
  }
}

function shopNotActive(): AppError {
  return new AppError(
    'shop_not_active',
    'Only an active shop can post reels.',
    HttpStatus.FORBIDDEN,
  );
}

function invalidMedia(): AppError {
  return new AppError(
    'invalid_media',
    'Use your own finished video and cover, not used by another reel.',
    HttpStatus.BAD_REQUEST,
  );
}

function reelNotFound(): AppError {
  return new AppError('reel_not_found', 'Reel not found.', HttpStatus.NOT_FOUND);
}

export function encodeCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString('base64url');
}

export function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  const [iso, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const createdAt = new Date(iso ?? '');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (Number.isNaN(createdAt.getTime()) || !id || !uuid.test(id)) {
    throw new AppError('invalid_cursor', 'This page link is not valid.', HttpStatus.BAD_REQUEST);
  }
  return { createdAt, id };
}
