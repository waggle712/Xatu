import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CreateReel,
  type ReelSellerView,
  type ReelsConfig,
  REELS_CAPTION_MAX,
  REELS_MAX_PRODUCTS,
  type UpdateReel,
} from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { MediaService } from '../media/media.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { istMidnight, ShopChatService } from '../shopchat/shopchat.service.js';
import { ReviewsService } from '../trust/reviews.service.js';

const include = {
  products: { orderBy: { position: 'asc' } },
} satisfies Prisma.ReelInclude;
type ReelRow = Prisma.ReelGetPayload<{ include: typeof include }>;

/**
 * Seller reels. A reel is shown to buyers only through visibleWhere(); every seller action
 * checks that the reel belongs to the caller's shop.
 */
@Injectable()
export class ReelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly catalog: CatalogService,
    private readonly media: MediaService,
    private readonly reviews: ReviewsService,
    private readonly chat: ShopChatService,
  ) {}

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

  /** The one definition of "a buyer may see this reel"; every buyer-facing query spreads it. */
  visibleWhere(): Prisma.ReelWhereInput {
    return { deletedAt: null, moderationStatus: 'live', seller: { status: 'active' } };
  }

  async create(userId: string, input: CreateReel): Promise<ReelSellerView> {
    const shop = await this.profiles.ownerShop(userId);
    if (!shop || shop.status !== 'active') {
      throw new AppError(
        'shop_not_active',
        'Only an active shop can post reels.',
        HttpStatus.FORBIDDEN,
      );
    }
    const assets = await this.media.readyReelAssets(userId, input.videoId, input.coverId);
    if (!assets) throw invalidMedia();
    await this.requireProducts(shop.id, input.productIds);

    let row: ReelRow;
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
        return tx.reel.create({
          data: {
            sellerId: shop.id,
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
      });
    } catch (e) {
      // Each upload may be used by one reel only.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw invalidMedia();
      }
      throw e;
    }
    return (await this.sellerViews([row]))[0]!;
  }

  async update(userId: string, reelId: string, patch: UpdateReel): Promise<ReelSellerView> {
    const reel = await this.ownReel(userId, reelId);
    if (patch.productIds) await this.requireProducts(reel.sellerId, patch.productIds);
    const row = await this.prisma.$transaction(async (tx) => {
      const before = { caption: reel.caption, productIds: reel.products.map((p) => p.productId) };
      const after = {
        caption: patch.caption ?? before.caption,
        productIds: patch.productIds ?? before.productIds,
      };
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

  async remove(userId: string, reelId: string): Promise<void> {
    const reel = await this.ownReel(userId, reelId);
    const { count } = await this.prisma.reel.updateMany({
      where: { id: reelId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (count === 0) throw reelNotFound();
    await this.media.deleteFiles([reel.videoMediaId, reel.coverMediaId]);
  }

  async listOwn(userId: string): Promise<ReelSellerView[]> {
    const sellerId = await this.profiles.ownedShopId(userId);
    if (!sellerId) return [];
    const rows = await this.prisma.reel.findMany({
      where: { sellerId, deletedAt: null },
      include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    return this.sellerViews(rows);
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
    const sellerId = rows[0]!.sellerId;
    const productIds = [...new Set(rows.flatMap((r) => r.products.map((p) => p.productId)))];
    const [shops, publicShops, products, ratings, assets, follows] = await Promise.all([
      this.profiles.chatShops([sellerId]),
      this.profiles.publicSellers([sellerId]),
      this.catalog.reelProducts(productIds),
      this.reviews.summaries('productId', productIds),
      this.prisma.mediaAsset.findMany({
        where: { id: { in: rows.flatMap((r) => [r.videoMediaId, r.coverMediaId]) } },
        select: { id: true, storageKey: true },
      }),
      this.prisma.shopFollow.groupBy({
        by: ['sourceReelId'],
        where: { sourceReelId: { in: rows.map((r) => r.id) } },
        _count: { _all: true },
      }),
    ]);
    const shop = shops.get(sellerId)!;
    const images = await this.media.imagesFor([
      ...rows.map((r) => r.coverMediaId),
      ...(shop.coverMediaId ? [shop.coverMediaId] : []),
    ]);
    const keys = new Map(assets.map((a) => [a.id, a.storageKey]));
    const followCount = new Map(follows.map((f) => [f.sourceReelId, f._count._all]));
    const chats = new Map(
      await Promise.all(rows.map(async (r) => [r.id, await this.chat.forReel(r.id)] as const)),
    );
    return rows.map((r) => ({
      id: r.id,
      shop: {
        handle: shop.handle,
        businessName: shop.businessName,
        coverUrl: (shop.coverMediaId && images.get(shop.coverMediaId)?.urls.card) || null,
        verified: publicShops.get(sellerId)?.verified ?? false,
        following: false,
      },
      videoUrl: this.media.videoUrl(keys.get(r.videoMediaId)!),
      coverUrl: images.get(r.coverMediaId)?.urls.card ?? '',
      durationMs: r.durationMs,
      caption: r.caption,
      likes: r.likeCount,
      liked: false,
      products: r.products.flatMap((p) => {
        const card = products.get(p.productId);
        return card
          ? [{ ...card, rating: ratings.get(p.productId) ?? { average: null, count: 0 } }]
          : [];
      }),
      createdAt: r.createdAt.toISOString(),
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
