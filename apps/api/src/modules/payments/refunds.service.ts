import { Inject, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { WaitingRefund } from '@xatu/shared';
import { z } from 'zod';
import { paiseToNumber } from '../../common/money.js';
import { Prisma, type RefundRequest } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { kindFromReason } from './payments.service.js';
import { refundRetryDelayMs, shouldAlertStuckRefund } from './refund-retry.js';
import { RAZORPAY_CLIENT, type RazorpayClient, type RazorpayRefund } from './razorpay.client.js';

/** Not at Razorpay yet: automatic refunds, and staff refunds someone approved. */
const UNSENT: Prisma.RefundRequestWhereInput[] = [
  { status: 'requested', kind: { not: 'staff' } },
  { status: 'approved', kind: 'staff' },
];

/**
 * Automatic refunds (decided 12 Nov 2026) for payments marked refund_pending: the buyer got
 * nothing, so the money goes back by itself through Razorpay (test mode). Never twice: the
 * refund_requests row is written first (one open per payment), its id is Razorpay's `receipt`
 * (Razorpay refuses a duplicate receipt), and before any retry the payment's existing refunds
 * are fetched and adopted. A refund Razorpay refuses is retried with growing gaps and never given
 * up (refund-retry.ts); staff see it in the console with Razorpay's reason. The payment becomes `refunded` (and the ledger posts it) only when
 * Razorpay reports the refund `processed`, by webhook or fetch.
 */
@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(RAZORPAY_CLIENT) private readonly razorpay: RazorpayClient,
  ) {}

  /** Outbox `payment.refund_pending`. Safe to run twice. */
  async onRefundPending(input: {
    paymentId: string;
    reason: string;
    kind?: 'order_cancelled' | 'never_placed';
  }): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { id: input.paymentId } });
    if (!payment || payment.status !== 'refund_pending' || !payment.providerPaymentId) return;
    let refund = await this.openRefund(payment.id);
    if (!refund) {
      try {
        refund = await this.prisma.refundRequest.create({
          data: {
            orderId: payment.orderId,
            paymentId: payment.id,
            amountPaise: payment.amountPaise,
            reason: input.reason,
            kind: input.kind ?? kindFromReason(input.reason),
            status: 'requested',
            requestedById: null,
          },
        });
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'))
          throw err;
        refund = await this.openRefund(payment.id);
        if (!refund) throw err;
      }
    }
    await this.send(refund);
  }

  /** Outbox `refund.approved` (staff refunds): send it. Safe to run twice. */
  async sendById(refundId: string): Promise<void> {
    const refund = await this.prisma.refundRequest.findUnique({ where: { id: refundId } });
    if (refund) await this.send(refund);
  }

  /**
   * Sends (or adopts) the refund at Razorpay: automatic refunds as soon as they're requested,
   * staff refunds once approved (a staff refund waiting for approval is never sent).
   */
  async send(refund: RefundRequest): Promise<void> {
    const ready =
      refund.kind === 'staff' ? refund.status === 'approved' : refund.status === 'requested';
    if (!ready) return;
    const payment = await this.prisma.payment.findUniqueOrThrow({
      where: { id: refund.paymentId },
    });
    // Only one sender per try: whoever counts it first. The other one leaves it.
    const { count } = await this.prisma.refundRequest.updateMany({
      where: { id: refund.id, status: refund.status, attempts: refund.attempts },
      data: { attempts: { increment: 1 } },
    });
    if (count === 0) return;
    try {
      const atRazorpay = await this.razorpay.fetchPaymentRefunds(payment.providerPaymentId!);
      // Already made at Razorpay (an earlier call timed out after creating it)? Adopt it.
      const existing = atRazorpay.find((r) => r.receipt === refund.id);
      const earlier = await this.earlierTries(refund.id);
      // Sent in place of one that failed: if that one went through since, this one isn't sent.
      const [through] = wentThrough(earlier, atRazorpay);
      if (!existing && through) {
        if (await this.standDown(refund, through)) {
          await this.onProviderRefund(through.found);
          await this.flagIfRefundedTwice(through.row.id, atRazorpay);
        }
        return;
      }
      const made =
        existing ??
        (await this.razorpay.createRefund({
          paymentId: payment.providerPaymentId!,
          amountPaise: paiseToNumber(refund.amountPaise),
          receipt: refund.id,
          notes: { order_id: refund.orderId, refund_request_id: refund.id },
        }));
      await this.prisma.refundRequest.updateMany({
        where: { id: refund.id, status: { in: ['requested', 'approved'] } },
        data: { status: 'processing', providerRefundId: made.id, failureReason: null },
      });
      if (made.status === 'processed') await this.onProviderRefund(made);
      // The failed one may have gone through while this one was on its way.
      if (earlier.length > 0)
        await this.flagIfRefundedTwice(refund.id).catch((err) => Sentry.captureException(err));
    } catch (err) {
      this.logger.error(`Refund ${refund.id} failed to send: ${String(err)}`);
      await this.prisma.refundRequest.update({
        where: { id: refund.id },
        data: { failureReason: String(err).slice(0, 300) },
      });
      if (shouldAlertStuckRefund(refund.attempts + 1))
        Sentry.captureException(err, { extra: { refundRequestId: refund.id } });
    }
  }

  /**
   * Razorpay's view of a refund (webhook refund.processed / refund.failed, or a fetch).
   * processed → refund completed, payment refunded, outbox `payment.refunded` (ledger posts it).
   * failed → kept for a person to look at (alert); the payment stays refund_pending.
   */
  async onProviderRefund(
    r: Pick<RazorpayRefund, 'id' | 'payment_id' | 'amount' | 'status' | 'receipt'>,
  ): Promise<string> {
    // Refunds made elsewhere (the Razorpay site, another app) carry any receipt, or none.
    const ours = z.uuid().safeParse(r.receipt).data;
    const refund = await this.prisma.refundRequest.findFirst({
      where: { OR: [{ providerRefundId: r.id }, ...(ours ? [{ id: ours }] : [])] },
    });
    if (!refund) {
      if (r.status === 'processed') await this.flagOutsideRefund(r);
      return 'unknown_refund';
    }
    if (r.status === 'failed') {
      await this.prisma.refundRequest.updateMany({
        where: { id: refund.id, status: { in: ['requested', 'approved', 'processing'] } },
        data: { status: 'failed', failureReason: 'razorpay_refund_failed' },
      });
      Sentry.captureMessage(
        `Razorpay refund ${r.id} failed (refund request ${refund.id})`,
        'error',
      );
      return 'failed';
    }
    if (r.status !== 'processed') return 'pending';
    if (BigInt(r.amount) !== refund.amountPaise) {
      Sentry.captureMessage(
        `Refund ${r.id} amount ${r.amount} differs from ${refund.amountPaise}`,
        'error',
      );
      return 'amount_mismatch';
    }
    if (refund.status === 'failed' && refund.replacedById) {
      // Staff sent another in its place. Not sent yet: send() sees this one went through first.
      await this.flagIfRefundedTwice(await this.lastTry(refund.replacedById));
      return 'already_replaced';
    }
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.refundRequest.updateMany({
        where: { id: refund.id, status: { in: ['requested', 'approved', 'processing'] } },
        data: { status: 'completed', providerRefundId: r.id },
      });
      if (count === 0) return 'already';
      // Refunded in full, or partly (staff refunds): from what has actually come back.
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: refund.paymentId } });
      const back = await tx.refundRequest.aggregate({
        where: { paymentId: refund.paymentId, status: 'completed' },
        _sum: { amountPaise: true },
      });
      const full = (back._sum.amountPaise ?? 0n) >= payment.amountPaise;
      await tx.payment.updateMany({
        where: {
          id: refund.paymentId,
          status: { in: ['refund_pending', 'verified', 'partially_refunded'] },
        },
        data: { status: full ? 'refunded' : 'partially_refunded' },
      });
      await tx.outboxEvent.create({
        data: {
          topic: 'payment.refunded',
          aggregateId: refund.paymentId,
          payload: {
            refundId: refund.id,
            paymentId: refund.paymentId,
            orderId: refund.orderId,
            amountPaise: paiseToNumber(refund.amountPaise),
            providerRefundId: r.id,
            kind: refund.kind,
          },
        },
      });
      return 'completed';
    });
  }

  /**
   * A refund Razorpay failed, asked about once more before another is sent in its place. True when
   * the money went (or is going) back after all: ours follows, and nothing new may be sent.
   */
  async wentThroughAfterAll(refund: RefundRequest): Promise<boolean> {
    const payment = await this.prisma.payment.findUniqueOrThrow({
      where: { id: refund.paymentId },
    });
    const atRazorpay = await this.razorpay.fetchPaymentRefunds(payment.providerPaymentId!);
    const found = wentThrough([refund], atRazorpay)[0]?.found;
    if (!found) return false;
    await this.prisma.refundRequest.updateMany({
      where: { id: refund.id, status: 'failed', replacedById: null },
      data: { status: 'processing', providerRefundId: found.id, failureReason: null },
    });
    await this.onProviderRefund(found);
    await this.flagIfRefundedTwice(refund.id, atRazorpay);
    return true;
  }

  /** The failed refunds this one was sent in place of, latest first. */
  private async earlierTries(refundId: string): Promise<RefundRequest[]> {
    const out: RefundRequest[] = [];
    let id = refundId;
    for (;;) {
      const one = await this.prisma.refundRequest.findUnique({ where: { replacedById: id } });
      if (!one) return out;
      out.push(one);
      id = one.id;
    }
  }

  /** The newest refund sent in place of a failed one. */
  private async lastTry(refundId: string): Promise<string> {
    let id = refundId;
    for (;;) {
      const one = await this.prisma.refundRequest.findUniqueOrThrow({ where: { id } });
      if (!one.replacedById) return id;
      id = one.replacedById;
    }
  }

  /**
   * An unsent replacement gives way to the earlier refund that went through after all. That one
   * becomes the last of its tries, so the others stay linked to it and are still checked against it.
   */
  private async standDown(
    refund: RefundRequest,
    { row, found }: { row: RefundRequest; found: RazorpayRefund },
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      // This one first: a payment has at most one open refund.
      const { count } = await tx.refundRequest.updateMany({
        where: { id: refund.id, status: { in: ['requested', 'approved'] } },
        data: { status: 'rejected', failureReason: 'earlier_refund_went_through' },
      });
      if (count !== 1) return false;
      // Each link is unique, so one is freed before the next is made: a→row→b→this one becomes
      // a→b→this one→row.
      const { replacedById: next } = row;
      const revived = await tx.refundRequest.updateMany({
        where: { id: row.id, status: 'failed', replacedById: next },
        data: {
          status: 'processing',
          replacedById: null,
          providerRefundId: found.id,
          failureReason: null,
        },
      });
      if (revived.count !== 1) throw new Error(`Refund ${row.id} changed meanwhile`);
      await tx.refundRequest.updateMany({
        where: { replacedById: row.id },
        data: { replacedById: next },
      });
      await tx.refundRequest.update({
        where: { id: refund.id },
        data: { replacedById: row.id },
      });
      this.logger.warn(`Refund ${row.id} went through after all: ${refund.id} is not sent`);
      return true;
    });
  }

  /**
   * More than one of a refund's tries went through: the buyer has the money twice. The books keep
   * the last try (the maker doesn't pay for the rest), and staff see the others (Reconciliation).
   */
  private async flagIfRefundedTwice(refundId: string, asked?: RazorpayRefund[]): Promise<void> {
    const refund = await this.prisma.refundRequest.findUniqueOrThrow({
      where: { id: refundId },
      include: { payment: { select: { providerPaymentId: true } } },
    });
    const atRazorpay =
      asked ?? (await this.razorpay.fetchPaymentRefunds(refund.payment.providerPaymentId!));
    const sent = atRazorpay.find((r) => r.receipt === refund.id);
    if (!sent || sent.status === 'failed') return;
    for (const { row, found } of wentThrough(await this.earlierTries(refundId), atRazorpay)) {
      const { count } = await this.prisma.reconciliationIssue.createMany({
        data: {
          kind: 'refunded_twice',
          entityId: found.id,
          details: {
            orderId: row.orderId,
            paymentId: row.paymentId,
            amountPaise: paiseToNumber(row.amountPaise),
            otherRefundId: sent.id,
          },
        },
        skipDuplicates: true,
      });
      if (count > 0)
        Sentry.captureMessage(`Refunds ${found.id} and ${sent.id} both went through`, 'error');
    }
  }

  /**
   * Someone sent a buyer's money back on the Razorpay site instead of in the console. The order
   * and the maker's payout don't know, so staff see it (Reconciliation) before the maker is paid.
   */
  private async flagOutsideRefund(r: Pick<RazorpayRefund, 'id' | 'payment_id' | 'amount'>) {
    const payment = await this.prisma.payment.findUnique({
      where: { providerPaymentId: r.payment_id },
      select: { id: true, orderId: true },
    });
    if (!payment) return;
    const { count } = await this.prisma.reconciliationIssue.createMany({
      data: {
        kind: 'refund_outside_app',
        entityId: r.id,
        details: { orderId: payment.orderId, paymentId: payment.id, amountPaise: r.amount },
      },
      skipDuplicates: true,
    });
    if (count > 0) Sentry.captureMessage(`Refund ${r.id} was made outside the console`, 'error');
  }

  /** For staff: refunds whose money hasn't gone back yet and that Razorpay refused, oldest first. */
  async waiting(): Promise<WaitingRefund[]> {
    const rows = await this.prisma.refundRequest.findMany({
      where: {
        failureReason: { not: null },
        OR: [...UNSENT, { status: 'failed', replacedById: null }],
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: { order: { select: { code: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      orderCode: r.order.code,
      amountPaise: paiseToNumber(r.amountPaise),
      kind: r.kind,
      status: r.status,
      attempts: r.attempts,
      failureReason: r.failureReason,
      // Razorpay took this one and then failed it: only a person tries it again.
      nextTryAt:
        r.status === 'failed'
          ? null
          : new Date(
              Math.max(Date.now(), r.updatedAt.getTime() + refundRetryDelayMs(r.attempts)),
            ).toISOString(),
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /** Poller: retry unsent refunds, and ask Razorpay about refunds it hasn't confirmed yet. */
  async pollOnce(): Promise<void> {
    const stale = new Date(Date.now() - 10 * 60_000);
    // Automatic refunds not yet sent, and approved staff refunds whose send failed. A staff
    // refund still waiting for approval (`requested`) is never sent.
    const unsent = await this.prisma.refundRequest.findMany({
      where: { OR: UNSENT },
      orderBy: { updatedAt: 'asc' },
      take: 1000,
    });
    const now = Date.now();
    const due = unsent.filter((r) => r.updatedAt.getTime() + refundRetryDelayMs(r.attempts) <= now);
    for (const r of due.slice(0, 50)) await this.send(r);
    const waiting = await this.prisma.refundRequest.findMany({
      where: { status: 'processing', updatedAt: { lte: stale } },
      include: { payment: { select: { providerPaymentId: true } } },
      orderBy: { updatedAt: 'asc' },
      take: 50,
    });
    for (const r of waiting) {
      try {
        const found = (await this.razorpay.fetchPaymentRefunds(r.payment.providerPaymentId!)).find(
          (x) => x.id === r.providerRefundId,
        );
        if (found) await this.onProviderRefund(found);
        // Still not done: to the back of the line, so 50 slow ones can't hide the rest.
        await this.prisma.refundRequest.updateMany({
          where: { id: r.id, status: 'processing' },
          data: { updatedAt: new Date() },
        });
      } catch (err) {
        this.logger.warn(`Checking refund ${r.id} failed: ${String(err)}`);
      }
    }
  }

  private openRefund(paymentId: string) {
    return this.prisma.refundRequest.findFirst({
      where: {
        paymentId,
        // A failed one too: only a person sends that again (never this job, on its own).
        OR: [
          { status: { in: ['requested', 'approved', 'processing'] } },
          { status: 'failed', replacedById: null },
        ],
      },
    });
  }
}

/** Failed refunds that Razorpay now says went (or are going) back after all. */
function wentThrough(failed: RefundRequest[], atRazorpay: RazorpayRefund[]) {
  return failed.flatMap((row) => {
    const found = atRazorpay.find((r) => r.id === row.providerRefundId || r.receipt === row.id);
    return found && found.status !== 'failed' ? [{ row, found }] : [];
  });
}
