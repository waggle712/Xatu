import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type createReviewSchema,
  type RatingSummary,
  REVIEW_WINDOW_DAYS,
  type ReviewView,
} from '@xatu/shared';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { Prisma, type Review } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { MediaService } from '../media/media.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';

type CreateReview = z.output<typeof createReviewSchema>;
const DAY = 86_400_000;
const PAGE = 20;
/** Orders a buyer may review: handed over (a partial refund after a dispute still counts). */
const REVIEWABLE = ['completed', 'partially_refunded'];

/**
 * Reviews (prompt 19): one per order item, only by its buyer, only after the order was completed
 * (within 30 days), with up to 3 public photos and one reply from the maker. Ratings shown are
 * over live reviews only (a held review, after a report, drops out).
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly media: MediaService,
    private readonly profiles: ProfilesService,
    private readonly identity: IdentityService,
  ) {}

  async create(buyerId: string, input: CreateReview): Promise<ReviewView> {
    const facts = await this.orders.reviewFacts(input.orderItemId);
    if (!facts || facts.buyerId !== buyerId) {
      throw new AppError(
        'order_item_not_found',
        'This item is not available.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (!REVIEWABLE.includes(facts.status) || !facts.completedAt) {
      throw new AppError(
        'review_not_allowed',
        'You can review an order after you have received it.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (Date.now() - facts.completedAt.getTime() > REVIEW_WINDOW_DAYS * DAY) {
      throw new AppError(
        'review_window_closed',
        `Reviews can be written within ${REVIEW_WINDOW_DAYS} days of receiving the order.`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    await this.media.requireReadyMany(buyerId, input.photoMediaIds, 'review_photo');
    let row: Review;
    try {
      row = await this.prisma.$transaction(async (tx) => {
        const review = await tx.review.create({
          data: {
            orderItemId: facts.orderItemId,
            buyerId,
            sellerId: facts.sellerId,
            productId: facts.productId,
            rating: input.rating,
            body: input.body?.length ? input.body : null,
            photoKeys: input.photoMediaIds,
          },
        });
        await tx.outboxEvent.create({
          data: {
            topic: 'review.created',
            aggregateId: review.id,
            payload: { orderId: facts.orderId, reviewId: review.id, rating: input.rating },
          },
        });
        return review;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError('review_exists', 'You already reviewed this item.', HttpStatus.CONFLICT);
      }
      throw err;
    }
    return (await this.views([row]))[0]!;
  }

  /** The maker's one reply. */
  async reply(userId: string, reviewId: string, body: string): Promise<ReviewView> {
    const shopId = await this.profiles.ownedShopId(userId);
    const review = await this.prisma.review.findUnique({ where: { id: reviewId } });
    if (!shopId || !review || review.sellerId !== shopId) {
      throw new AppError('review_not_found', 'This review is not available.', HttpStatus.NOT_FOUND);
    }
    const { count } = await this.prisma.review.updateMany({
      where: { id: reviewId, replyBody: null },
      data: { replyBody: body, repliedAt: new Date() },
    });
    if (count !== 1) {
      throw new AppError(
        'review_already_replied',
        'You already replied to this review.',
        HttpStatus.CONFLICT,
      );
    }
    return (
      await this.views([await this.prisma.review.findUniqueOrThrow({ where: { id: reviewId } })])
    )[0]!;
  }

  async forProduct(
    productId: string,
    before?: string,
  ): Promise<{ summary: RatingSummary; items: ReviewView[]; nextCursor: string | null }> {
    return this.page({ productId }, before);
  }

  async forShop(
    handle: string,
    before?: string,
  ): Promise<{ summary: RatingSummary; items: ReviewView[]; nextCursor: string | null }> {
    const sellerId = await this.profiles.publicSellerId(handle);
    if (!sellerId) {
      throw new AppError('shop_not_found', 'This shop is not available.', HttpStatus.NOT_FOUND);
    }
    return this.page({ sellerId }, before);
  }

  /** The buyer's reviews on one order's items (so the app knows which are done). */
  async mineForItems(buyerId: string, orderItemIds: string[]): Promise<ReviewView[]> {
    const rows = await this.prisma.review.findMany({
      where: { buyerId, orderItemId: { in: orderItemIds } },
    });
    const views = await this.views(rows);
    return views.map((v, i) => ({ ...v, orderItemId: rows[i]!.orderItemId }));
  }

  /** Average and count of live reviews, for products or shops. */
  async summaries(
    by: 'productId' | 'sellerId',
    ids: string[],
  ): Promise<Map<string, RatingSummary>> {
    const out = new Map<string, RatingSummary>();
    if (ids.length === 0) return out;
    const rows = await this.prisma.review.groupBy({
      by: [by],
      where: { [by]: { in: ids }, moderationStatus: 'live' },
      _avg: { rating: true },
      _count: { _all: true },
    });
    for (const id of ids) out.set(id, { average: null, count: 0 });
    for (const r of rows) {
      const id = r[by] as string | null;
      if (id) out.set(id, summary(r._avg.rating, r._count._all));
    }
    return out;
  }

  /** For the reports queue: hide a review (held) or show it again. */
  async setModeration(
    tx: Prisma.TransactionClient,
    reviewId: string,
    status: 'live' | 'held',
  ): Promise<void> {
    await tx.review.updateMany({ where: { id: reviewId }, data: { moderationStatus: status } });
  }

  private async page(
    where: { productId: string } | { sellerId: string },
    before?: string,
  ): Promise<{ summary: RatingSummary; items: ReviewView[]; nextCursor: string | null }> {
    const live = { ...where, moderationStatus: 'live' as const };
    const [agg, rows] = await Promise.all([
      this.prisma.review.aggregate({ where: live, _avg: { rating: true }, _count: { _all: true } }),
      this.prisma.review.findMany({
        where: { ...live, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
        orderBy: { createdAt: 'desc' },
        take: PAGE + 1,
      }),
    ]);
    const items = await this.views(rows.slice(0, PAGE));
    return {
      summary: summary(agg._avg.rating, agg._count._all),
      items,
      nextCursor: rows.length > PAGE ? rows[PAGE - 1]!.createdAt.toISOString() : null,
    };
  }

  private async views(rows: Review[]): Promise<ReviewView[]> {
    const [names, titles, photos] = await Promise.all([
      this.identity.firstNames(rows.map((r) => r.buyerId)),
      this.orders.itemTitles(rows.map((r) => r.orderItemId)),
      this.media.imagesFor(rows.flatMap((r) => r.photoKeys)),
    ]);
    return rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      body: r.body,
      photos: r.photoKeys.flatMap((id) => {
        const i = photos.get(id);
        return i ? [{ url: i.urls.card, width: i.width, height: i.height }] : [];
      }),
      // Null when the buyer has no name or deleted their account; the app shows a generic label.
      buyerName: names.get(r.buyerId) ?? null,
      productTitle: titles.get(r.orderItemId) ?? '',
      reply:
        r.replyBody && r.repliedAt ? { body: r.replyBody, at: r.repliedAt.toISOString() } : null,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}

function summary(avg: number | null, count: number): RatingSummary {
  return { average: count > 0 && avg !== null ? Math.round(avg * 10) / 10 : null, count };
}
