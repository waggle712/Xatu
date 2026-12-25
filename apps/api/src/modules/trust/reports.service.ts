import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type AdminReportItem,
  type ConversationView,
  type CreateReport,
  REEL_AUTOHIDE_REASON,
  REEL_HELD_AFTER_REPORT,
  type ReportReceipt,
  type resolveReportSchema,
  type ShopMessageView,
} from '@xatu/shared';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { FlagsService } from '../flags/flags.service.js';
import type { StaffUser } from '../admin/staff.guard.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import { StaffService } from '../admin/staff.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { ReelVisibility } from '../reels/reel-visibility.js';
import { ShopChatService } from '../shopchat/shopchat.service.js';
import { ReviewsService } from './reviews.service.js';

type TargetType = 'product' | 'seller' | 'review' | 'conversation' | 'reel' | 'reel_comment';
type ResolveReport = z.output<typeof resolveReportSchema>;

const OPEN = ['open', 'reviewing'] as const;

/**
 * Reports of listings, shops and reviews, and the staff queue for them (prompt 19). Targets are checked through CatalogService and ProfilesService
 * (never their tables). One open report per reporter and target, enforced by the partial unique
 * index reports_one_open_per_target, so a repeat or a double tap returns the same report.
 * The details text is the reporter's own words: stored for the trust team, treated as data,
 * never sent to analytics or the outbox.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly profiles: ProfilesService,
    private readonly reviews: ReviewsService,
    private readonly staff: StaffService,
    private readonly shopChat: ShopChatService,
    private readonly reels: ReelVisibility,
    private readonly flags: FlagsService,
    private readonly rows: AdminRowsService,
  ) {}

  // ───────────────────────────── Staff queue ─────────────────────────────

  /** Open reports by default, oldest first, with how many are open on the same target. */
  async queue(
    by: StaffUser,
    status?: AdminReportItem['status'],
  ): Promise<{ items: AdminReportItem[] }> {
    const rows = await this.prisma.report.findMany({
      where: status ? { status } : { status: { in: [...OPEN] } },
      // Open ones oldest first; closed ones newest first.
      orderBy: { createdAt: status === 'actioned' || status === 'dismissed' ? 'desc' : 'asc' },
      take: 100,
    });
    const counts = await this.prisma.report.groupBy({
      by: ['targetType', 'targetId'],
      where: { status: { in: [...OPEN] }, targetId: { in: rows.map((r) => r.targetId) } },
      _count: { _all: true },
    });
    const open = new Map(counts.map((c) => [`${c.targetType}:${c.targetId}`, c._count._all]));
    const [targets, names] = await Promise.all([
      this.rows.reportTargets(by.role, rows),
      this.rows.staffNames(rows.map((r) => r.handledById)),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        targetId: r.targetId,
        reason: r.reason,
        details: r.details,
        status: r.status,
        resolution: r.resolution,
        openOnTarget: open.get(`${r.targetType}:${r.targetId}`) ?? 0,
        createdAt: r.createdAt.toISOString(),
        target: targets.get(r.targetId) ?? null,
        handledByName: r.handledById ? (names.get(r.handledById) ?? null) : null,
      })),
    };
  }

  /**
   * Actioned or dismissed, audited. Actioned with holdContent hides the listing or review at once
   * (a shop is suspended from the admin console, prompt 20). Other open reports on the same
   * target are closed with it.
   */
  async resolve(staff: StaffUser, reportId: string, input: ResolveReport): Promise<void> {
    const report = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!report) {
      throw new AppError('report_not_found', 'This report is not available.', HttpStatus.NOT_FOUND);
    }
    const hold = input.status === 'actioned' && input.holdContent;
    let held: unknown = null;
    if (hold && report.targetType === 'product') {
      held = await this.catalog.holdProduct(report.targetId);
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.report.updateMany({
        where: {
          targetType: report.targetType,
          targetId: report.targetId,
          status: { in: [...OPEN] },
        },
        data: { status: input.status, resolution: input.resolution, handledById: staff.userId },
      });
      if (count === 0) {
        throw new AppError(
          'report_closed',
          'This report was already handled.',
          HttpStatus.CONFLICT,
        );
      }
      if (hold && report.targetType === 'review') {
        await this.reviews.setModeration(tx, report.targetId, 'held');
        held = { before: 'live', after: 'held' };
      }
      if (hold && report.targetType === 'reel') {
        // The seller sees a fixed code, never the staff's internal note. Held or removed: left as is.
        const did = await this.reels.holdLive(tx, report.targetId, REEL_HELD_AFTER_REPORT);
        held = did ? { before: 'live', after: 'held' } : null;
      }
      if (hold && report.targetType === 'reel_comment') {
        const did = await this.reels.holdComment(tx, report.targetId, REEL_HELD_AFTER_REPORT);
        held = did ? { before: 'live', after: 'held' } : null;
      }
      await this.staff.audit(tx, {
        adminId: staff.userId,
        action: `report.${input.status}`,
        targetType: `report_${report.targetType}`,
        targetId: report.targetId,
        before: { reportId, status: report.status },
        after: { status: input.status, closedReports: count, held },
        reason: input.resolution,
      });
    });
  }

  /**
   * Staff open a reported conversation, only through a report on it. Every read is audited
   * (conversation.viewed, reason = the report id); message text never goes into the audit row.
   */
  async conversationForStaff(
    staff: StaffUser,
    reportId: string,
  ): Promise<{ conversation: ConversationView; messages: ShopMessageView[] }> {
    const report = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!report || report.targetType !== 'conversation') {
      throw new AppError('report_not_found', 'This report is not available.', HttpStatus.NOT_FOUND);
    }
    const view = await this.shopChat.forStaff(report.targetId);
    await this.prisma.$transaction((tx) =>
      this.staff.audit(tx, {
        adminId: staff.userId,
        action: 'conversation.viewed',
        targetType: 'shop_conversation',
        targetId: report.targetId,
        before: null,
        after: { reportId, messages: view.messages.length },
        reason: reportId,
      }),
    );
    return view;
  }

  async create(userId: string, input: CreateReport): Promise<ReportReceipt> {
    const target = await this.resolveTarget(userId, input.target);
    const existing = await this.openReport(userId, target);
    if (existing) {
      // A retry after a failed auto-hide can still trigger it.
      await this.tryAutoHide(target);
      return { id: existing, alreadyReported: true };
    }
    try {
      const id = await this.prisma.$transaction(async (tx) => {
        const report = await tx.report.create({
          data: {
            reporterId: userId,
            targetType: target.targetType,
            targetId: target.targetId,
            reason: input.reason,
            details: 'details' in input ? input.details : null,
          },
        });
        await tx.outboxEvent.create({
          data: {
            topic: 'report.created',
            aggregateId: target.targetId,
            payload: {
              reportId: report.id,
              targetType: target.targetType,
              targetId: target.targetId,
              sellerId: target.sellerId,
              reason: input.reason,
            },
          },
        });
        return report.id;
      });
      await this.tryAutoHide(target);
      return { id, alreadyReported: false };
    } catch (err) {
      // Lost a race with a parallel report from the same person: return theirs.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const id = await this.openReport(userId, target);
        if (id) {
          await this.tryAutoHide(target);
          return { id, alreadyReported: true };
        }
      }
      throw err;
    }
  }

  /**
   * Holds a reel or a comment once open reports from REELS_AUTOHIDE_REPORTS different people are in. Runs after
   * the report is committed, under a per-reel lock: parallel reports wait their turn, the one that
   * counts last sees them all, and the hold only touches a reel that is still live, so a second
   * run finds nothing to do. No audit row (it needs a staff id); the open reports and the
   * heldReason are the record.
   */
  private async autoHide(targetType: 'reel' | 'reel_comment', id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${targetType}-reports:${id}`}))`;
      const reporters = await tx.report.groupBy({
        by: ['reporterId'],
        where: { targetType, targetId: id, status: { in: [...OPEN] } },
      });
      if (reporters.length < env.REELS_AUTOHIDE_REPORTS) return;
      if (targetType === 'reel') await this.reels.holdLive(tx, id, REEL_AUTOHIDE_REASON);
      else await this.reels.holdComment(tx, id, REEL_AUTOHIDE_REASON);
    });
  }

  /** The report is already saved: a failed auto-hide is logged, never turned into an error. */
  private async tryAutoHide(target: { targetType: TargetType; targetId: string }): Promise<void> {
    if (target.targetType !== 'reel' && target.targetType !== 'reel_comment') return;
    try {
      await this.autoHide(target.targetType, target.targetId);
    } catch (err) {
      this.logger.error(`Auto-hide check failed for ${target.targetType} ${target.targetId}`, err);
    }
  }

  private async openReport(
    userId: string,
    target: { targetType: TargetType; targetId: string },
  ): Promise<string | null> {
    const row = await this.prisma.report.findFirst({
      where: {
        reporterId: userId,
        targetType: target.targetType,
        targetId: target.targetId,
        status: { in: [...OPEN] },
      },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  private async resolveTarget(
    userId: string,
    target: CreateReport['target'],
  ): Promise<{ targetType: TargetType; targetId: string; sellerId: string | null }> {
    if (target.type === 'review') {
      const review = await this.prisma.review.findUnique({ where: { id: target.id } });
      if (!review || review.moderationStatus !== 'live') {
        throw new AppError(
          'review_not_found',
          'This review is not available.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (review.buyerId === userId) {
        throw new AppError(
          'cannot_report_own',
          "You can't report your own review.",
          HttpStatus.BAD_REQUEST,
        );
      }
      return { targetType: 'review', targetId: review.id, sellerId: review.sellerId };
    }
    if (target.type === 'conversation') {
      const convo = await this.prisma.shopConversation.findUnique({
        where: { id: target.id },
        select: { id: true, buyerId: true, sellerId: true, seller: { select: { userId: true } } },
      });
      // Only the two sides can see a conversation, so anyone else gets the same not-found.
      if (!convo || (convo.buyerId !== userId && convo.seller.userId !== userId)) {
        throw new AppError(
          'conversation_not_found',
          'This conversation is not available.',
          HttpStatus.NOT_FOUND,
        );
      }
      // A shop reporting a buyer's conversation is not a report about the shop: no seller is
      // attributed then (the outbox sellerId is what trust counts read).
      return {
        targetType: 'conversation',
        targetId: convo.id,
        sellerId: convo.seller.userId === userId ? null : convo.sellerId,
      };
    }
    if (target.type === 'reel') {
      // With reels off for this person, a reel doesn't exist for them (404 feature_off).
      await this.flags.require('reels', userId);
      const sellerId = await this.reels.visibleReelSellerId(target.id);
      if (!sellerId) {
        throw new AppError('reel_not_found', 'This reel is not available.', HttpStatus.NOT_FOUND);
      }
      if ((await this.profiles.ownerShop(userId))?.id === sellerId) {
        throw new AppError(
          'cannot_report_own',
          "You can't report your own reel.",
          HttpStatus.BAD_REQUEST,
        );
      }
      return { targetType: 'reel', targetId: target.id, sellerId };
    }
    if (target.type === 'reel_comment') {
      await this.flags.require('reels', userId);
      const comment = await this.reels.visibleComment(target.id);
      if (!comment) {
        throw new AppError(
          'comment_not_found',
          'This comment is not available.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (comment.userId === userId) {
        throw new AppError(
          'cannot_report_own',
          "You can't report your own comment.",
          HttpStatus.BAD_REQUEST,
        );
      }
      // About the person who wrote it, not the shop whose reel it is under.
      return { targetType: 'reel_comment', targetId: comment.id, sellerId: null };
    }
    const sellerId =
      target.type === 'product'
        ? await this.catalog.publicProductSellerId(target.id)
        : await this.profiles.publicSellerId(target.handle);
    if (!sellerId) {
      throw new AppError(
        target.type === 'product' ? 'product_not_found' : 'shop_not_found',
        target.type === 'product'
          ? 'This product is not available.'
          : 'This shop is not available.',
        HttpStatus.NOT_FOUND,
      );
    }
    if ((await this.profiles.ownerShop(userId))?.id === sellerId) {
      throw new AppError(
        'cannot_report_own',
        "You can't report your own shop or listing.",
        HttpStatus.BAD_REQUEST,
      );
    }
    return target.type === 'product'
      ? { targetType: 'product', targetId: target.id, sellerId }
      : { targetType: 'seller', targetId: sellerId, sellerId };
  }
}
