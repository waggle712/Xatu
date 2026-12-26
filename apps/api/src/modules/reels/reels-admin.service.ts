import { decodeCursor, encodeCursor } from '../../common/cursor.js';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AdminReelDetail, AdminReelItem, AdminReelPage, AdminReelsQuery } from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { StaffUser } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { MediaService } from '../media/media.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { queueReelFilesSync } from './reel-visibility.js';

const PAGE_SIZE = 30;
const OPEN = ['open', 'reviewing'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Staff view of reels: every reel whatever its state (deleted ones are marked), with open report
 * counts, and moderation (live, held, removed), audited as `reel.moderation`.
 */
@Injectable()
export class ReelsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
    private readonly profiles: ProfilesService,
    private readonly catalog: CatalogService,
    private readonly media: MediaService,
    private readonly rows: AdminRowsService,
  ) {}

  async list(query: AdminReelsQuery): Promise<AdminReelPage> {
    const after = query.cursor === undefined ? null : decodeCursor(query.cursor);
    let sellerId: string | undefined;
    if (query.shop) {
      const id = UUID.test(query.shop)
        ? query.shop.toLowerCase()
        : await this.profiles.shopIdByHandle(query.shop.toLowerCase());
      // An unknown shop is an empty list, not an error.
      if (!id) return { items: [], nextCursor: null };
      sellerId = id;
    }
    const reported = query.reported
      ? await this.prisma.report.findMany({
          where: { targetType: 'reel', status: { in: [...OPEN] } },
          distinct: ['targetId'],
          select: { targetId: true },
        })
      : null;
    const where: Prisma.ReelWhereInput = {
      ...(reported ? { id: { in: reported.map((r) => r.targetId) } } : {}),
      // A deleted reel is in the full list only: nobody can watch it, whatever its state was.
      ...(query.status ? { moderationStatus: query.status, deletedAt: null } : {}),
      ...(query.waiting ? { moderationStatus: 'pending', needsReview: true, deletedAt: null } : {}),
      ...(sellerId ? { sellerId } : {}),
      ...(after
        ? {
            OR: [
              { createdAt: { lt: after.createdAt } },
              { createdAt: after.createdAt, id: { lt: after.id } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.reel.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE_SIZE + 1,
    });
    const page = rows.slice(0, PAGE_SIZE);
    const last = page[page.length - 1];
    return {
      items: await this.items(page),
      nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor(last) : null,
    };
  }

  async detail(reelId: string): Promise<AdminReelDetail> {
    const reel = await this.prisma.reel.findUnique({
      where: { id: reelId },
      include: {
        products: { orderBy: { position: 'asc' } },
        edits: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!reel) throw reelNotFound();
    const [[item], assets, lines, reports] = await Promise.all([
      this.items([reel]),
      this.prisma.mediaAsset.findMany({
        where: { id: reel.videoMediaId },
        select: { storageKey: true },
      }),
      this.catalog.staffProductLines(reel.products.map((p) => p.productId)),
      this.prisma.report.findMany({
        where: { targetType: 'reel', targetId: reelId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    // A held or removed reel's files are private: staff review them through short-lived links.
    return {
      ...item!,
      videoUrl: await this.media.reelVideoUrl(assets[0]?.storageKey ?? null, true),
      products: reel.products.flatMap((p) => {
        const line = lines.get(p.productId);
        return line ? [line] : [];
      }),
      edits: reel.edits.map((e) => ({
        before: e.before,
        after: e.after,
        createdAt: e.createdAt.toISOString(),
      })),
      reports: reports.map((r) => ({
        id: r.id,
        reason: r.reason,
        details: r.details,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Sets the reel live, held or removed. `held` and `removed` keep the reason as heldReason (the
   * seller sees it); `live` clears it. A deleted reel can't be moderated. Audited in the same
   * transaction.
   */
  async moderate(
    by: StaffUser,
    reelId: string,
    to: 'live' | 'held' | 'removed',
    reason: string,
  ): Promise<{ id: string; status: 'live' | 'held' | 'removed'; heldReason: string | null }> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM reels WHERE id = ${reelId}::uuid AND deleted_at IS NULL FOR UPDATE`;
      if (locked.length === 0) throw reelNotFound();
      const before = await tx.reel.findUniqueOrThrow({
        where: { id: reelId },
        select: {
          moderationStatus: true,
          needsReview: true,
          heldReason: true,
          seller: { select: { userId: true } },
        },
      });
      const heldReason = to === 'live' ? null : reason;
      await tx.reel.update({
        where: { id: reelId },
        data: { moderationStatus: to, heldReason, needsReview: false },
      });
      // Held or removed: the files go private (kept for review, Ruling 25); live: public again.
      await queueReelFilesSync(tx, reelId);
      // Restoring settles the open reports, so old ones don't count towards a new auto-hide.
      const closedReports =
        to === 'live'
          ? (
              await tx.report.updateMany({
                where: { targetType: 'reel', targetId: reelId, status: { in: [...OPEN] } },
                data: { status: 'dismissed', resolution: reason, handledById: by.userId },
              })
            ).count
          : 0;
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'reel.moderation',
        targetType: 'reel',
        targetId: reelId,
        before: { moderationStatus: before.moderationStatus, heldReason: before.heldReason },
        after: { moderationStatus: to, heldReason, closedReports },
        reason,
      });
      if (to !== before.moderationStatus) {
        await tx.outboxEvent.create({
          data: {
            topic: 'reel.reviewed',
            aggregateId: reelId,
            payload: { reelId, status: to, recipientId: before.seller.userId },
          },
        });
      }
      return { id: reelId, status: to, heldReason };
    });
  }

  private async items(
    rows: {
      id: string;
      sellerId: string;
      moderationStatus: AdminReelItem['status'];
      needsReview: boolean;
      heldReason: string | null;
      caption: string;
      deletedAt: Date | null;
      createdAt: Date;
      coverMediaId: string;
      durationMs: number;
      viewCount: number;
      likeCount: number;
      productTapCount: number;
      commentCount: number;
    }[],
  ): Promise<AdminReelItem[]> {
    if (rows.length === 0) return [];
    const [covers, shops, counts] = await Promise.all([
      this.rows.reelCovers(rows.map((r) => r.coverMediaId)),
      this.rows.shops(rows.map((r) => r.sellerId)),
      this.prisma.report.groupBy({
        by: ['targetId'],
        where: {
          targetType: 'reel',
          targetId: { in: rows.map((r) => r.id) },
          status: { in: [...OPEN] },
        },
        _count: { _all: true },
      }),
    ]);
    const open = new Map(counts.map((c) => [c.targetId, c._count._all]));
    return rows.map((r) => {
      const shop = shops.get(r.sellerId);
      return {
        id: r.id,
        status: r.moderationStatus,
        heldReason: r.heldReason,
        needsReview: r.needsReview && r.moderationStatus === 'pending',
        caption: r.caption,
        shop: {
          id: r.sellerId,
          handle: shop?.handle ?? '',
          businessName: shop?.businessName ?? '',
          photoUrl: shop?.photoUrl ?? null,
        },
        openReports: open.get(r.id) ?? 0,
        deleted: r.deletedAt !== null,
        createdAt: r.createdAt.toISOString(),
        // A held or removed reel's cover is private: staff get a short-lived link.
        coverUrl: covers.get(r.coverMediaId) ?? null,
        durationMs: r.durationMs,
        stats: {
          views: r.viewCount,
          likes: r.likeCount,
          productTaps: r.productTapCount,
          comments: r.commentCount,
        },
      };
    });
  }
}

function reelNotFound(): AppError {
  return new AppError('reel_not_found', 'Reel not found.', HttpStatus.NOT_FOUND);
}
