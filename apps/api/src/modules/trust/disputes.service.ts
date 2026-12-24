import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type AdminDisputeView,
  type decideDisputeSchema,
  DISPUTE_SELLER_RESPONSE_HOURS,
  DISPUTE_WINDOW_HOURS,
  type DisputeStatus,
  type DisputeView,
  type openDisputeSchema,
  type respondDisputeSchema,
} from '@xatu/shared';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { paiseToNumber } from '../../common/money.js';
import type { Dispute } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRefundsService } from '../admin/admin-refunds.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { StaffUser } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { MediaService } from '../media/media.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';

type OpenDispute = z.output<typeof openDisputeSchema>;
type RespondDispute = z.output<typeof respondDisputeSchema>;
type DecideDispute = z.output<typeof decideDisputeSchema>;

const TX = { maxWait: 15_000, timeout: 20_000 } as const;
const HOUR = 3600_000;
/** Signed evidence links last this long; the app asks again when it reopens the case. */
const EVIDENCE_LINK_SECONDS = 15 * 60;
const OPEN: DisputeStatus[] = ['awaiting_seller', 'under_review'];

/**
 * Disputes (prompt 19). A buyer opens one within 48 hours of completion (the same 48 hours the
 * payout waits), under the order's row lock that settlement and refunds also take, so a dispute
 * and a payout can never both happen. The maker responds within 48 hours (or the case goes to ops
 * without them); ops decides refund or no refund. A refund goes through the staff refund path
 * (limits, Razorpay via the outbox, ledger reversal on confirmation). Evidence photos are
 * private: only the buyer, that maker and staff get short-lived links. Staff actions are audited.
 */
@Injectable()
export class DisputesService {
  private readonly logger = new Logger(DisputesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly media: MediaService,
    private readonly profiles: ProfilesService,
    private readonly refunds: AdminRefundsService,
    private readonly staff: StaffService,
    private readonly ledger: LedgerService,
    private readonly rows: AdminRowsService,
  ) {}

  // ───────────────────────────── Buyer ─────────────────────────────

  async open(buyerId: string, orderId: string, input: OpenDispute): Promise<DisputeView> {
    await this.media.requireReadyMany(buyerId, input.evidenceMediaIds, 'dispute_evidence');
    const row = await this.prisma.$transaction(async (tx) => {
      const order = await this.orders.lockForDispute(tx, orderId);
      if (!order || order.buyerId !== buyerId) throw notFound();
      if (await tx.dispute.findUnique({ where: { orderId } })) {
        throw new AppError(
          'dispute_exists',
          'A problem was already reported on this order.',
          HttpStatus.CONFLICT,
        );
      }
      const now = Date.now();
      if (
        order.status !== 'completed' ||
        !order.completedAt ||
        now - order.completedAt.getTime() >= DISPUTE_WINDOW_HOURS * HOUR ||
        (await this.ledger.isSettled(tx, orderId))
      ) {
        throw new AppError(
          'dispute_window_closed',
          `Problems can be reported within ${DISPUTE_WINDOW_HOURS} hours of receiving the order. For anything else, contact the grievance officer.`,
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      await this.orders.openDispute(tx, orderId, buyerId);
      const dispute = await tx.dispute.create({
        data: {
          orderId,
          buyerId,
          sellerId: order.sellerId,
          reason: input.reason,
          description: input.description,
          evidenceMediaIds: input.evidenceMediaIds,
          respondBy: new Date(now + DISPUTE_SELLER_RESPONSE_HOURS * HOUR),
        },
      });
      await tx.outboxEvent.create({
        data: {
          topic: 'dispute.opened',
          aggregateId: dispute.id,
          payload: { orderId, disputeId: dispute.id, respondBy: dispute.respondBy.toISOString() },
        },
      });
      return dispute;
    }, TX);
    return this.toView(row);
  }

  /** The case on an order, for its buyer or its maker. */
  async getForOrder(userId: string, orderId: string): Promise<DisputeView> {
    const d = await this.prisma.dispute.findUnique({ where: { orderId } });
    if (!d || !(await this.isParty(userId, d))) throw notFound();
    return this.toView(d);
  }

  async withdraw(buyerId: string, orderId: string): Promise<DisputeView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const order = await this.orders.lockForDispute(tx, orderId);
      const d = await tx.dispute.findUnique({ where: { orderId } });
      if (!order || !d || d.buyerId !== buyerId) throw notFound();
      if (!OPEN.includes(d.status)) throw alreadyDecided();
      await this.orders.withdrawDispute(tx, orderId, buyerId);
      return tx.dispute.update({ where: { id: d.id }, data: { status: 'withdrawn' } });
    }, TX);
    return this.toView(row);
  }

  // ───────────────────────────── Maker ─────────────────────────────

  async respond(userId: string, orderId: string, input: RespondDispute): Promise<DisputeView> {
    const shopId = await this.profiles.ownedShopId(userId);
    const d = await this.prisma.dispute.findUnique({ where: { orderId } });
    if (!shopId || !d || d.sellerId !== shopId) throw notFound();
    await this.media.requireReadyMany(userId, input.evidenceMediaIds, 'dispute_evidence');
    // Compare-and-set: only while it waits for the maker and before the deadline.
    const { count } = await this.prisma.dispute.updateMany({
      where: { id: d.id, status: 'awaiting_seller', respondBy: { gt: new Date() } },
      data: {
        status: 'under_review',
        sellerResponse: input.response,
        sellerEvidenceMediaIds: input.evidenceMediaIds,
        sellerRespondedAt: new Date(),
      },
    });
    if (count !== 1) {
      throw new AppError(
        'dispute_response_closed',
        'This case is no longer waiting for your response.',
        HttpStatus.CONFLICT,
      );
    }
    return this.toView(await this.prisma.dispute.findUniqueOrThrow({ where: { id: d.id } }));
  }

  async sellerList(userId: string): Promise<{ items: DisputeView[] }> {
    const shopId = await this.profiles.ownedShopId(userId);
    if (!shopId) return { items: [] };
    const rows = await this.prisma.dispute.findMany({
      where: { sellerId: shopId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { items: await Promise.all(rows.map((r) => this.toView(r))) };
  }

  // ───────────────────────────── Ops ─────────────────────────────

  async staffList(
    by: StaffUser,
    status: DisputeStatus | undefined,
  ): Promise<{ items: AdminDisputeView[] }> {
    const rows = await this.prisma.dispute.findMany({
      where: status ? { status } : { status: { in: OPEN } },
      // Open ones oldest first; closed ones newest first.
      orderBy: { createdAt: status && !OPEN.includes(status) ? 'desc' : 'asc' },
      take: 100,
    });
    return { items: await this.staffViews(by, rows) };
  }

  async staffGet(by: StaffUser, id: string): Promise<AdminDisputeView> {
    const d = await this.prisma.dispute.findUnique({ where: { id } });
    if (!d) throw notFound();
    return (await this.staffViews(by, [d]))[0]!;
  }

  /** With the order, the buyer (for roles that may see customers), the shop and who decided. */
  private async staffViews(by: StaffUser, rows: Dispute[]): Promise<AdminDisputeView[]> {
    const [views, orders, people, shops, names] = await Promise.all([
      Promise.all(rows.map((r) => this.toView(r))),
      this.prisma.order.findMany({
        where: { id: { in: rows.map((r) => r.orderId) } },
        select: { id: true, code: true, totalPaise: true },
      }),
      this.rows.people(
        by.role,
        rows.map((r) => r.buyerId),
      ),
      this.rows.shops(rows.map((r) => r.sellerId)),
      this.rows.staffNames(rows.map((r) => r.decidedById)),
    ]);
    const order = new Map(orders.map((o) => [o.id, o]));
    return rows.map((r, i) => {
      const o = order.get(r.orderId)!;
      return {
        ...views[i]!,
        order: { id: o.id, code: o.code, totalPaise: paiseToNumber(o.totalPaise) },
        buyer: people.get(r.buyerId) ?? { id: r.buyerId, name: null, phone: null },
        maker: shops.get(r.sellerId)!,
        sellerRespondedAt: r.sellerRespondedAt?.toISOString() ?? null,
        decidedAt: r.decidedAt?.toISOString() ?? null,
        decidedByName: r.decidedById ? (names.get(r.decidedById) ?? null) : null,
      };
    });
  }

  async decide(staff: StaffUser, id: string, input: DecideDispute): Promise<DisputeView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const found = await tx.dispute.findUnique({ where: { id } });
      if (!found) throw notFound();
      // The order lock first (the same order as refunds and settlement), then re-read.
      await this.orders.lockForDispute(tx, found.orderId);
      const before = await tx.dispute.findUniqueOrThrow({ where: { id } });
      if (before.status !== 'under_review') {
        throw before.status === 'awaiting_seller'
          ? new AppError(
              'dispute_awaiting_seller',
              'The maker still has time to respond.',
              HttpStatus.CONFLICT,
            )
          : alreadyDecided();
      }
      let after: Dispute;
      if (input.decision === 'refund') {
        const refund = await this.refunds.createIn(
          tx,
          staff,
          before.orderId,
          input.amountPaise,
          `Dispute: ${input.reason}`,
          { requireWithinLimit: true },
        );
        after = await tx.dispute.update({
          where: { id },
          data: {
            status: 'resolved_refund',
            decision: input.reason,
            decidedById: staff.userId,
            decidedAt: new Date(),
            refundRequestId: refund.id,
            refundPaise: refund.amountPaise,
          },
        });
      } else {
        await this.orders.closeDisputeNoRefund(tx, before.orderId, staff.userId);
        after = await tx.dispute.update({
          where: { id },
          data: {
            status: 'resolved_no_refund',
            decision: input.reason,
            decidedById: staff.userId,
            decidedAt: new Date(),
          },
        });
      }
      await this.staff.audit(tx, {
        adminId: staff.userId,
        action: input.decision === 'refund' ? 'dispute.decide_refund' : 'dispute.decide_no_refund',
        targetType: 'dispute',
        targetId: id,
        before: auditView(before),
        after: auditView(after),
        reason: input.reason,
      });
      await tx.outboxEvent.create({
        data: {
          topic: 'dispute.decided',
          aggregateId: id,
          payload: {
            orderId: after.orderId,
            disputeId: id,
            decision: input.decision,
            amountPaise: after.refundPaise === null ? null : paiseToNumber(after.refundPaise),
          },
        },
      });
      return after;
    }, TX);
    return this.toView(row);
  }

  /** Every few minutes: cases the maker didn't answer in time go to ops without them. */
  async moveOverdue(now = new Date()): Promise<number> {
    const { count } = await this.prisma.dispute.updateMany({
      where: { status: 'awaiting_seller', respondBy: { lte: now } },
      data: { status: 'under_review' },
    });
    if (count > 0) this.logger.log(`${count} dispute(s) moved to review without a response`);
    return count;
  }

  // ───────────────────────────── Views ─────────────────────────────

  private async isParty(userId: string, d: Dispute): Promise<boolean> {
    if (d.buyerId === userId) return true;
    return (await this.profiles.ownedShopId(userId)) === d.sellerId;
  }

  private async toView(d: Dispute): Promise<DisputeView> {
    const photos = async (ids: string[]) =>
      (await this.media.privateImages(ids, EVIDENCE_LINK_SECONDS)).map((i) => ({
        url: i.urls.full,
        width: i.width,
        height: i.height,
      }));
    return {
      id: d.id,
      orderId: d.orderId,
      status: d.status,
      reason: d.reason,
      description: d.description,
      evidence: await photos(d.evidenceMediaIds),
      sellerResponse: d.sellerResponse,
      sellerEvidence: await photos(d.sellerEvidenceMediaIds),
      respondBy: d.respondBy.toISOString(),
      decision: d.decision,
      refundPaise: d.refundPaise === null ? null : paiseToNumber(d.refundPaise),
      createdAt: d.createdAt.toISOString(),
    };
  }
}

/** For the audit log: no evidence links (they expire, and staff open the case for them). */
function auditView(d: Dispute) {
  return {
    status: d.status,
    decision: d.decision,
    refundRequestId: d.refundRequestId,
    refundPaise: d.refundPaise === null ? null : d.refundPaise.toString(),
  };
}

function notFound(): AppError {
  return new AppError('dispute_not_found', 'This case is not available.', HttpStatus.NOT_FOUND);
}

function alreadyDecided(): AppError {
  return new AppError('dispute_decided', 'This case was already decided.', HttpStatus.CONFLICT);
}
