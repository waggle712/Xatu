import { HttpStatus, Injectable } from '@nestjs/common';
import {
  REFUND_APPROVERS,
  type RefundView,
  STAFF_REFUNDABLE_ORDER_STATUSES,
  withinRefundLimit,
} from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { paiseToNumber } from '../../common/money.js';
import { Prisma, type RefundRequest } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { StaffUser } from './staff.guard.js';
import { forbidden, StaffService } from './staff.service.js';

type Tx = Prisma.TransactionClient;
const TX = { maxWait: 15_000, timeout: 20_000 } as const;
/** A captured payment staff may refund from. */
const REFUNDABLE_PAYMENT = ['verified', 'settlement_eligible', 'partially_refunded'];

/**
 * Staff refunds (prompt 18): full or partial, after handover, before settlement. Each one is
 * decided under the order's and the payment's row locks (the same order lock settlement takes),
 * so two refunds, or a refund and a settlement, can never interleave.
 *
 * Limits are per order and per role (support ₹2,000, ops ₹5,000, finance / admin none). Within
 * the limit a refund is approved at once; above it, it waits for finance or admin, and the
 * approver must be someone else. Approved refunds go to Razorpay through the outbox; the ledger
 * reverses exactly the refunded amount when Razorpay confirms. Every action is audited.
 */
@Injectable()
export class AdminRefundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
    private readonly ledger: LedgerService,
    private readonly staffService: StaffService,
  ) {}

  async list(orderId: string): Promise<{ items: RefundView[] }> {
    const rows = await this.prisma.refundRequest.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });
    return { items: rows.map(toView) };
  }

  async create(
    staff: StaffUser,
    orderId: string,
    amountPaise: number,
    reason: string,
  ): Promise<RefundView> {
    const row = await this.prisma.$transaction(
      (tx) => this.createIn(tx, staff, orderId, amountPaise, reason),
      TX,
    );
    return toView(row);
  }

  /**
   * The same refund, inside the caller's transaction (dispute decisions, prompt 19). With
   * `requireWithinLimit` an amount above the staff member's limit is refused instead of waiting
   * for a second approver, so a decided dispute never hangs on a pending approval.
   */
  async createIn(
    tx: Tx,
    staff: StaffUser,
    orderId: string,
    amountPaise: number,
    reason: string,
    opts: { requireWithinLimit?: boolean } = {},
  ): Promise<RefundRequest> {
    const amount = BigInt(amountPaise);
    const { order, pay } = await this.lockRefundable(tx, orderId);
    if (pay.open) {
      throw new AppError(
        'refund_in_progress',
        'Another refund for this order is still open.',
        HttpStatus.CONFLICT,
      );
    }
    const remaining = pay.amountPaise - pay.committedPaise;
    if (amount > remaining) {
      throw new AppError(
        'refund_exceeds_remaining',
        'That is more than is left to refund on this order.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { remainingPaise: paiseToNumber(remaining) },
      );
    }
    const within = withinRefundLimit(staff.role, pay.committedPaise, amount);
    if (!within && opts.requireWithinLimit) {
      throw new AppError(
        'refund_over_limit',
        'This refund is above your limit. Ask finance or an admin to decide it.',
        HttpStatus.FORBIDDEN,
      );
    }
    let refund: RefundRequest;
    try {
      refund = await tx.refundRequest.create({
        data: {
          orderId,
          paymentId: pay.id,
          amountPaise: amount,
          reason,
          kind: 'staff',
          status: within ? 'approved' : 'requested',
          requestedById: staff.userId,
          approvedById: within ? staff.userId : null,
        },
      });
    } catch (err) {
      // One open refund per payment (partial unique index): a parallel request won.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError(
          'refund_in_progress',
          'Another refund for this order is still open.',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
    if (within) {
      await this.approveIn(
        tx,
        refund,
        order.status,
        pay.committedPaise + amount >= pay.amountPaise,
        staff.userId,
      );
    }
    await this.staffService.audit(tx, {
      adminId: staff.userId,
      action: within ? 'refund.create_approved' : 'refund.request',
      targetType: 'refund_request',
      targetId: refund.id,
      before: null,
      after: refund,
      reason,
    });
    return refund;
  }

  async approve(staff: StaffUser, refundId: string, reason: string): Promise<RefundView> {
    if (!REFUND_APPROVERS.includes(staff.role)) throw forbidden();
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await this.waiting(tx, refundId);
      if (before.requestedById === staff.userId) {
        throw new AppError(
          'refund_needs_another_approver',
          'Someone other than the person who asked must approve this refund.',
          HttpStatus.FORBIDDEN,
        );
      }
      const { order, pay } = await this.lockRefundable(tx, before.orderId);
      // `committed` already counts this waiting refund.
      if (pay.committedPaise > pay.amountPaise) {
        throw new AppError(
          'refund_exceeds_remaining',
          'That is more than is left to refund on this order.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      const { count } = await tx.refundRequest.updateMany({
        where: { id: refundId, status: 'requested' },
        data: { status: 'approved', approvedById: staff.userId },
      });
      if (count !== 1) throw notWaiting();
      const after = await tx.refundRequest.findUniqueOrThrow({ where: { id: refundId } });
      await this.approveIn(
        tx,
        after,
        order.status,
        pay.committedPaise >= pay.amountPaise,
        staff.userId,
      );
      await this.staffService.audit(tx, {
        adminId: staff.userId,
        action: 'refund.approve',
        targetType: 'refund_request',
        targetId: refundId,
        before,
        after,
        reason,
      });
      return after;
    }, TX);
    return toView(row);
  }

  async reject(staff: StaffUser, refundId: string, reason: string): Promise<RefundView> {
    if (!REFUND_APPROVERS.includes(staff.role)) throw forbidden();
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await this.waiting(tx, refundId);
      const { count } = await tx.refundRequest.updateMany({
        where: { id: refundId, status: 'requested' },
        data: {
          status: 'rejected',
          approvedById: staff.userId,
          failureReason: 'rejected_by_staff',
        },
      });
      if (count !== 1) throw notWaiting();
      const after = await tx.refundRequest.findUniqueOrThrow({ where: { id: refundId } });
      await this.staffService.audit(tx, {
        adminId: staff.userId,
        action: 'refund.reject',
        targetType: 'refund_request',
        targetId: refundId,
        before,
        after,
        reason,
      });
      return after;
    }, TX);
    return toView(row);
  }

  /** Order and payment locked; the order is one staff may refund, and not settled yet. */
  private async lockRefundable(tx: Tx, orderId: string) {
    const order = await this.orders.lockForMoney(tx, orderId);
    if (!order) {
      throw new AppError('order_not_found', 'This order is not available.', HttpStatus.NOT_FOUND);
    }
    if (!(STAFF_REFUNDABLE_ORDER_STATUSES as readonly string[]).includes(order.status)) {
      throw new AppError(
        'refund_not_allowed',
        'Only orders that were handed over can be refunded here; before that, cancel the order.',
        HttpStatus.CONFLICT,
      );
    }
    if (await this.ledger.isSettled(tx, orderId)) {
      throw new AppError(
        'order_settled',
        'This order was already paid out to the maker. Clawback from a payout is not supported yet.',
        HttpStatus.CONFLICT,
      );
    }
    const pay = order.placingPaymentId
      ? await this.payments.lockForRefund(tx, order.placingPaymentId)
      : null;
    if (!pay || !REFUNDABLE_PAYMENT.includes(pay.status)) {
      throw new AppError(
        'refund_not_allowed',
        'There is no captured payment to refund on this order.',
        HttpStatus.CONFLICT,
      );
    }
    return { order, pay };
  }

  /** Approved: the order is (partly) refunded, and Razorpay is asked once this commits. */
  private async approveIn(
    tx: Tx,
    refund: RefundRequest,
    orderStatus: string,
    full: boolean,
    approverId: string,
  ): Promise<void> {
    await this.orders.markRefunded(
      tx,
      refund.orderId,
      orderStatus as never,
      full,
      approverId,
      refund.id,
    );
    await tx.outboxEvent.create({
      data: {
        topic: 'refund.approved',
        aggregateId: refund.id,
        payload: {
          refundId: refund.id,
          orderId: refund.orderId,
          amountPaise: paiseToNumber(refund.amountPaise),
        },
      },
    });
  }

  private async waiting(tx: Tx, refundId: string): Promise<RefundRequest> {
    const r = await tx.refundRequest.findUnique({ where: { id: refundId } });
    if (!r || r.kind !== 'staff') {
      throw new AppError('refund_not_found', 'This refund is not available.', HttpStatus.NOT_FOUND);
    }
    if (r.status !== 'requested') throw notWaiting();
    return r;
  }
}

function notWaiting(): AppError {
  return new AppError(
    'refund_not_waiting',
    'This refund was already decided.',
    HttpStatus.CONFLICT,
  );
}

function toView(r: RefundRequest): RefundView {
  return {
    id: r.id,
    orderId: r.orderId,
    amountPaise: paiseToNumber(r.amountPaise),
    kind: r.kind,
    status: r.status,
    reason: r.reason,
    requestedById: r.requestedById,
    approvedById: r.approvedById,
    createdAt: r.createdAt.toISOString(),
  };
}
