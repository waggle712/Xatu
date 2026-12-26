import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminReelCommentPage,
  maskContacts,
  type ReelCommentPage,
  type ReelCommentView,
} from '@xatu/shared';
import { decodeCursor, encodeCursor } from '../../common/cursor.js';
import { AppError } from '../../common/errors.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { StaffUser } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { ReelVisibility } from './reel-visibility.js';

const PAGE_SIZE = 20;
const OPEN = ['open', 'reviewing'] as const;

const older = (cursor?: string): Prisma.ReelCommentWhereInput => {
  if (cursor === undefined) return {};
  const after = decodeCursor(cursor);
  return {
    OR: [
      { createdAt: { lt: after.createdAt } },
      { createdAt: after.createdAt, id: { lt: after.id } },
    ],
  };
};
const newestFirst: Prisma.ReelCommentOrderByWithRelationInput[] = [
  { createdAt: 'desc' },
  { id: 'desc' },
];

/**
 * Comments under reels. Readers see a first name only (or the shop's name when its maker wrote
 * it); phone numbers, UPI ids and links are masked before a comment is stored, as in chat. The
 * reel's comment_count is changed in the same transaction as the comment, under the reel's row
 * lock, so it always matches the live comments.
 */
@Injectable()
export class ReelCommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
    private readonly profiles: ProfilesService,
    private readonly visibility: ReelVisibility,
    private readonly staff: StaffService,
  ) {}

  async list(reelId: string, viewerId: string | null, cursor?: string): Promise<ReelCommentPage> {
    const sellerId = await this.visibility.visibleReelSellerId(reelId);
    if (!sellerId) throw reelNotFound();
    const [rows, reel, ownShopId] = await Promise.all([
      this.prisma.reelComment.findMany({
        where: { reelId, deletedAt: null, moderationStatus: 'live', ...older(cursor) },
        orderBy: newestFirst,
        take: PAGE_SIZE + 1,
      }),
      this.prisma.reel.findUniqueOrThrow({
        where: { id: reelId },
        select: { commentCount: true },
      }),
      viewerId ? this.profiles.ownedShopId(viewerId) : null,
    ]);
    const page = rows.slice(0, PAGE_SIZE);
    const last = page[page.length - 1];
    const authors = await this.authors(
      sellerId,
      page.map((r) => r.userId),
    );
    return {
      items: page.map((r): ReelCommentView => ({
        id: r.id,
        body: r.body,
        ...authors(r.userId),
        mine: r.userId === viewerId,
        canDelete: viewerId !== null && (r.userId === viewerId || ownShopId === sellerId),
        createdAt: r.createdAt.toISOString(),
      })),
      nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor(last) : null,
      total: reel.commentCount,
    };
  }

  async create(userId: string, reelId: string, text: string): Promise<ReelCommentView> {
    const sellerId = await this.visibility.visibleReelSellerId(reelId);
    if (!sellerId) throw reelNotFound();
    const row = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.reel.updateMany({
        where: { id: reelId, ...this.visibility.visibleWhere() },
        data: { commentCount: { increment: 1 } },
      });
      if (count === 0) throw reelNotFound();
      return tx.reelComment.create({ data: { reelId, userId, body: maskContacts(text) } });
    });
    const authors = await this.authors(sellerId, [userId]);
    return {
      id: row.id,
      body: row.body,
      ...authors(userId),
      mine: true,
      canDelete: true,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** By its writer, or by the maker of the reel. The text goes; the row stays for open reports. */
  async remove(userId: string, commentId: string): Promise<void> {
    const comment = await this.prisma.reelComment.findFirst({
      where: { id: commentId, deletedAt: null },
      select: { userId: true, reelId: true, reel: { select: { sellerId: true } } },
    });
    const mayDelete =
      comment &&
      (comment.userId === userId ||
        (await this.profiles.ownedShopId(userId)) === comment.reel.sellerId);
    if (!mayDelete) throw commentNotFound();
    await this.prisma.$transaction(async (tx) => {
      const gone = await tx.$queryRaw<{ status: string }[]>`
        UPDATE reel_comments SET deleted_at = now(), body = ''
        WHERE id = ${commentId}::uuid AND deleted_at IS NULL
        RETURNING moderation_status::text AS status`;
      // A held one was taken off the count when it was held.
      if (gone[0]?.status === 'live') {
        await tx.reel.updateMany({
          where: { id: comment.reelId, commentCount: { gt: 0 } },
          data: { commentCount: { decrement: 1 } },
        });
      }
    });
  }

  // ───────────────────────────── Staff ─────────────────────────────

  async listForStaff(reelId: string, cursor?: string): Promise<AdminReelCommentPage> {
    const reel = await this.prisma.reel.findUnique({
      where: { id: reelId },
      select: { sellerId: true },
    });
    if (!reel) throw reelNotFound();
    const rows = await this.prisma.reelComment.findMany({
      where: { reelId, deletedAt: null, ...older(cursor) },
      orderBy: newestFirst,
      take: PAGE_SIZE + 1,
    });
    const page = rows.slice(0, PAGE_SIZE);
    const last = page[page.length - 1];
    const [authors, reports] = await Promise.all([
      this.authors(
        reel.sellerId,
        page.map((r) => r.userId),
      ),
      this.prisma.report.groupBy({
        by: ['targetId'],
        where: {
          targetType: 'reel_comment',
          targetId: { in: page.map((r) => r.id) },
          status: { in: [...OPEN] },
        },
        _count: { _all: true },
      }),
    ]);
    const open = new Map(reports.map((r) => [r.targetId, r._count._all]));
    return {
      items: page.map((r) => ({
        id: r.id,
        body: r.body,
        ...authors(r.userId),
        status: r.moderationStatus === 'live' ? 'live' : 'held',
        heldReason: r.heldReason,
        openReports: open.get(r.id) ?? 0,
        createdAt: r.createdAt.toISOString(),
      })),
      nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor(last) : null,
    };
  }

  /** Hides a comment or shows it again, audited. Showing it settles its open reports. */
  async moderate(
    by: StaffUser,
    commentId: string,
    to: 'live' | 'held',
    reason: string,
  ): Promise<{ id: string; status: 'live' | 'held' }> {
    await this.prisma.$transaction(async (tx) => {
      const comment = await tx.reelComment.findFirst({
        where: { id: commentId, deletedAt: null },
        select: { reelId: true, moderationStatus: true, heldReason: true },
      });
      if (!comment) throw commentNotFound();
      if (to === 'held') {
        await this.visibility.holdComment(tx, commentId, reason);
      } else {
        const { count } = await tx.reelComment.updateMany({
          where: { id: commentId, deletedAt: null, moderationStatus: { not: 'live' } },
          data: { moderationStatus: 'live', heldReason: null },
        });
        if (count > 0) {
          await tx.reel.update({
            where: { id: comment.reelId },
            data: { commentCount: { increment: 1 } },
          });
        }
        await tx.report.updateMany({
          where: { targetType: 'reel_comment', targetId: commentId, status: { in: [...OPEN] } },
          data: { status: 'dismissed', resolution: reason, handledById: by.userId },
        });
      }
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'reel_comment.moderation',
        targetType: 'reel_comment',
        targetId: commentId,
        before: { moderationStatus: comment.moderationStatus, heldReason: comment.heldReason },
        after: { moderationStatus: to },
        reason,
      });
    });
    return { id: commentId, status: to };
  }

  /** Who wrote each comment, as readers see them: the maker's shop name, or a first name. */
  private async authors(sellerId: string, userIds: string[]) {
    const [shops, names] = await Promise.all([
      this.profiles.chatShops([sellerId]),
      this.identity.firstNames([...new Set(userIds)]),
    ]);
    const shop = shops.get(sellerId);
    return (userId: string): { author: string | null; byMaker: boolean } =>
      shop && shop.ownerUserId === userId
        ? { author: shop.businessName, byMaker: true }
        : { author: names.get(userId) ?? null, byMaker: false };
  }
}

const reelNotFound = () => new AppError('reel_not_found', 'Reel not found.', HttpStatus.NOT_FOUND);
const commentNotFound = () =>
  new AppError('comment_not_found', 'This comment is not available.', HttpStatus.NOT_FOUND);
