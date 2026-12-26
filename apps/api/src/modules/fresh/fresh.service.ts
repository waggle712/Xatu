import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  FRESH_RADIUS_KM,
  freshDayStart,
  istDay,
  type FreshBatch,
  type FreshRail,
  type MyBatch,
  type PostBatch,
} from '@xatu/shared';
import { AnalyticsService } from '../../analytics/analytics.service.js';
import { AppError } from '../../common/errors.js';
import { Prisma, type Batch } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { FlagsService } from '../flags/flags.service.js';
import { MediaService } from '../media/media.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';

/** A ready time may be at most this far in the past (a maker posting what is already out). */
const READY_PAST_GRACE_MS = 60 * 60_000;

/**
 * Fresh Today (prompt 23). Owns batches. A batch sets its option's stock through the catalog,
 * so it is bought through the normal bag and checkout; this module only lists and closes them.
 */
@Injectable()
export class FreshService {
  private readonly logger = new Logger(FreshService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly media: MediaService,
    private readonly profiles: ProfilesService,
    private readonly flags: FlagsService,
    private readonly analytics: AnalyticsService,
  ) {}

  async post(userId: string, input: PostBatch, now = new Date()): Promise<MyBatch> {
    await this.flags.require('fresh_today', userId);
    const shop = await this.profiles.getMyShop(userId);
    if (!shop) throw new AppError('shop_required', 'Open your shop first.', HttpStatus.NOT_FOUND);
    if (shop.status !== 'active') {
      throw new AppError(
        'shop_not_active',
        'Your shop must be open to post a batch.',
        HttpStatus.CONFLICT,
      );
    }
    const readyAt = new Date(input.readyAt);
    const { end } = istDay(now);
    if (readyAt.getTime() < now.getTime() - READY_PAST_GRACE_MS || readyAt >= end) {
      throw new AppError(
        'ready_time_invalid',
        'Pick a ready time later today.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    await this.media.requireReady(userId, input.mediaId, 'product_photo');

    let batch: Batch;
    try {
      batch = await this.prisma.$transaction(async (tx) => {
        // Close yesterday's leftovers of this option first, so the "one open batch" rule holds.
        await tx.batch.updateMany({
          where: {
            variantId: input.variantId,
            status: { in: ['announced', 'live'] },
            closesAt: { lte: now },
          },
          data: { status: 'closed' },
        });
        const { title } = await this.catalog.batchStockTx(tx, {
          sellerId: shop.id,
          actorId: userId,
          productId: input.productId,
          variantId: input.variantId,
          quantity: input.quantity,
        });
        const created = await tx.batch.create({
          data: {
            sellerId: shop.id,
            productId: input.productId,
            variantId: input.variantId,
            title,
            mediaId: input.mediaId,
            quantity: input.quantity,
            readyAt,
            closesAt: end,
            status: readyAt <= now ? 'live' : 'announced',
          },
        });
        // Followers may get one push about it (prompt 24, engagement module).
        await tx.outboxEvent.create({
          data: {
            topic: 'fresh.batch_posted',
            aggregateId: created.id,
            payload: {
              batchId: created.id,
              sellerId: shop.id,
              productId: created.productId,
              title,
              quantity: created.quantity,
              closesAt: created.closesAt.toISOString(),
            },
          },
        });
        return created;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError(
          'batch_already_open',
          'You already have a batch of this today. Close it before posting a new one.',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
    this.analytics.capture(userId, 'batch_posted', {
      batch_id: batch.id,
      seller_id: shop.id,
      quantity: batch.quantity,
    });
    return (await this.views([batch]))[0]!;
  }

  async mine(userId: string, now = new Date()): Promise<MyBatch[]> {
    const shop = await this.profiles.getMyShop(userId);
    if (!shop) return [];
    const rows = await this.prisma.batch.findMany({
      where: { sellerId: shop.id, closesAt: { gt: istDay(now).start } },
      orderBy: { readyAt: 'asc' },
    });
    return this.views(rows);
  }

  async close(userId: string, batchId: string): Promise<MyBatch> {
    const shop = await this.profiles.getMyShop(userId);
    const batch = shop
      ? await this.prisma.batch.findFirst({ where: { id: batchId, sellerId: shop.id } })
      : null;
    if (!batch)
      throw new AppError('batch_not_found', 'This batch does not exist.', HttpStatus.NOT_FOUND);
    const closed = await this.prisma.batch.update({
      where: { id: batch.id },
      data: { status: 'closed' },
    });
    return (await this.views([closed]))[0]!;
  }

  /** Today's batches within 5 km, by ready time. Empty before 6 am IST. */
  async rail(
    origin: { lat: number; lng: number },
    userId: string | null,
    now = new Date(),
  ): Promise<FreshRail> {
    await this.flags.require('fresh_today', userId);
    if (now < freshDayStart(now)) return { open: false, batches: [] };
    const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${origin.lng}, ${origin.lat}), 4326)::geography`;
    const rows = await this.prisma.$queryRaw<
      (Batch & {
        handle: string;
        business_name: string;
        area_name: string | null;
        meters: number;
      })[]
    >`
      SELECT b.id, b.seller_id AS "sellerId", b.product_id AS "productId",
             b.variant_id AS "variantId", b.title, b.media_id AS "mediaId", b.quantity,
             b.ready_at AS "readyAt", b.closes_at AS "closesAt", b.status,
             b.sold_out_at AS "soldOutAt", b.created_at AS "createdAt", b.updated_at AS "updatedAt",
             s.handle, s.business_name, s.area_name,
             ST_Distance(s.approx_location, ${point}) AS meters
      FROM batches b
      JOIN seller_profiles s ON s.id = b.seller_id
      JOIN products p ON p.id = b.product_id
      WHERE b.status IN ('announced', 'live', 'sold_out')
        AND b.closes_at > ${now} AND b.closes_at <= ${istDay(now).end}
        AND s.status = 'active' AND s.approx_location IS NOT NULL
        AND p.status = 'active' AND p.moderation_status = 'live'
        AND ST_DWithin(s.approx_location, ${point}, ${FRESH_RADIUS_KM * 1000})
      ORDER BY b.ready_at ASC, b.id ASC
      LIMIT 30`;
    const views = await this.views(rows);
    return {
      open: true,
      batches: views.map((v, i) => ({
        ...stripMine(v),
        shop: {
          handle: rows[i]!.handle,
          businessName: rows[i]!.business_name,
          areaName: rows[i]!.area_name,
        },
        distanceKm: Math.round(Number(rows[i]!.meters) / 100) / 10,
      })),
    };
  }

  /**
   * Every minute (worker): announced → live at the ready time; open batches with nothing left →
   * sold out (and back to live if a cancelled order returns stock); anything past its day → closed.
   */
  async tick(now = new Date()): Promise<void> {
    await this.prisma.batch.updateMany({
      where: { status: { in: ['announced', 'live', 'sold_out'] }, closesAt: { lte: now } },
      data: { status: 'closed' },
    });
    await this.prisma.batch.updateMany({
      where: { status: 'announced', readyAt: { lte: now } },
      data: { status: 'live' },
    });
    const open = await this.prisma.batch.findMany({
      where: { status: { in: ['announced', 'live', 'sold_out'] } },
    });
    const free = await this.catalog.freeStock(open.map((b) => b.variantId));
    for (const b of open) {
      const left = free.get(b.variantId) ?? 0;
      if (left === 0 && b.status !== 'sold_out') {
        const { count } = await this.prisma.batch.updateMany({
          where: { id: b.id, status: b.status },
          data: { status: 'sold_out', soldOutAt: now },
        });
        const owner =
          count === 1
            ? await this.prisma.sellerProfile.findUnique({
                where: { id: b.sellerId },
                select: { userId: true },
              })
            : null;
        if (owner) {
          // Analytics distinct ids are always user ids: the maker's.
          this.analytics.capture(owner.userId, 'batch_sold_out', {
            batch_id: b.id,
            seller_id: b.sellerId,
            minutes_to_sell_out: Math.max(
              0,
              Math.round((now.getTime() - b.createdAt.getTime()) / 60_000),
            ),
          });
        }
      } else if (left > 0 && b.status === 'sold_out') {
        await this.prisma.batch.updateMany({
          where: { id: b.id, status: 'sold_out' },
          data: { status: b.readyAt <= now ? 'live' : 'announced', soldOutAt: null },
        });
      }
    }
  }

  private async views(rows: Batch[]): Promise<MyBatch[]> {
    const [free, photos, names] = await Promise.all([
      this.catalog.freeStock(rows.map((r) => r.variantId)),
      this.media.imagesFor(rows.map((r) => r.mediaId)),
      this.prisma.product.findMany({
        where: { id: { in: rows.map((r) => r.productId) } },
        select: { id: true, titleTa: true },
      }),
    ]);
    const tamil = new Map(names.map((p) => [p.id, p.titleTa]));
    return rows.map((r) => {
      const open = r.status === 'announced' || r.status === 'live' || r.status === 'sold_out';
      return {
        id: r.id,
        title: r.title,
        titleTa: tamil.get(r.productId) ?? null,
        photo: photos.get(r.mediaId) ?? null,
        quantity: r.quantity,
        left: open ? Math.min(r.quantity, free.get(r.variantId) ?? 0) : 0,
        readyAt: new Date(r.readyAt).toISOString(),
        closesAt: new Date(r.closesAt).toISOString(),
        status: r.status,
        productId: r.productId,
        variantId: r.variantId,
      };
    });
  }
}

function stripMine(v: MyBatch): Omit<FreshBatch, 'shop' | 'distanceKm'> {
  const { variantId: _v, closesAt: _c, ...rest } = v;
  return rest;
}
