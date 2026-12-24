import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { LedgerService } from './ledger.service.js';
import { deductionsPosting, sellerAccountCode } from './postings.js';
import { orderSettlement, type SettlementLine, type SettlementRates } from './settlement-math.js';

/** One transaction adds at most this many orders, so a busy maker's night never times out. */
const AT_ONCE = 100;
const TX = { maxWait: 15_000, timeout: 20_000 } as const;

/** One order ready to settle: its line, and the numbers and rates behind it. */
interface ToSettle {
  orderId: string;
  line: SettlementLine;
  at: Date;
  itemsPaise: bigint;
  deliveryPaise: bigint;
  refundedPaise: bigint;
  r: SettlementRates;
}

/** Orders settle 48 hours after completion (the dispute window). */
export const DISPUTE_WINDOW_MS = 48 * 60 * 60_000;

/** The calendar day in India (YYYY-MM-DD) as a date-only value. */
export function istDay(at: Date): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(at);
  return new Date(`${ymd}T00:00:00Z`);
}

/**
 * Nightly (01:00 IST): one settlement batch per seller per day for orders completed more than
 * 48 hours ago and still `completed` (not disputed or refunded). Each order gets one line, ever,
 * with the rates it used (from dated config, at its completion time) and its deductions posted
 * to the ledger in the same transaction. Batches wait for finance approval; no Route transfers.
 */
@Injectable()
export class SettlementsService {
  private readonly logger = new Logger(SettlementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly ledger: LedgerService,
    private readonly payments: PaymentsService,
    private readonly profiles: ProfilesService,
  ) {}

  /** Orders completed by `cutoff` that are in no batch yet, oldest first; one shop's or all. */
  async unsettled(
    cutoff: Date,
    { sellerId, pageSize = 500 }: { sellerId?: string; pageSize?: number } = {},
  ): Promise<string[]> {
    // Every candidate, page by page: settled orders stay `completed`, so never stop at one page.
    const pending: string[] = [];
    let after: { completedAt: Date; id: string } | null = null;
    for (;;) {
      const page = await this.orders.settlementCandidates(cutoff, after, pageSize, sellerId);
      if (page.length === 0) break;
      const ids = page.map((p) => p.id);
      const settled = await this.prisma.settlementLine.findMany({
        where: { orderId: { in: ids } },
        select: { orderId: true },
      });
      const done = new Set(settled.map((l) => l.orderId));
      pending.push(...ids.filter((id) => !done.has(id)));
      after = page[page.length - 1]!;
      if (page.length < pageSize) break;
    }
    return pending;
  }

  /**
   * Safe to run any number of times: an order already in a batch is never added again. One maker's
   * failure never holds up the others; it throws at the end, so the job tries that maker again.
   */
  async createBatches(now: Date, pageSize = 500, atOnce = AT_ONCE): Promise<number> {
    const cutoff = new Date(now.getTime() - DISPUTE_WINDOW_MS);
    const pending = await this.unsettled(cutoff, { pageSize });
    if (pending.length === 0) return 0;
    const facts = await this.orders.ledgerFacts(pending);
    // Staff refunds (prompt 18): settle what is left; wait while a refund is still open.
    const refunds = await this.payments.refundTotals(pending);
    const rates = await this.prisma.financeRate.findMany();
    const bySeller = new Map<string, ToSettle[]>();
    // Payouts on hold (prompt 20: suspension or a staff decision): those orders wait, unbatched,
    // and settle on the first night after the hold is released.
    const held = await this.profiles.payoutsHeld([
      ...new Set([...facts.values()].map((o) => o.sellerId)),
    ]);
    for (const order of facts.values()) {
      if (held.has(order.sellerId)) continue;
      const at = order.completedAt!;
      const refund = refunds.get(order.id) ?? { completedPaise: 0n, open: false };
      if (refund.open) continue; // settles after the refund is decided (a later night)
      try {
        const {
          line,
          itemsPaise,
          deliveryPaise,
          rates: r,
        } = orderSettlement(order, refund.completedPaise, rates);
        const list = bySeller.get(order.sellerId) ?? [];
        list.push({
          orderId: order.id,
          line,
          at,
          itemsPaise,
          deliveryPaise,
          refundedPaise: refund.completedPaise,
          r,
        });
        bySeller.set(order.sellerId, list);
      } catch (err) {
        // Missing rate or a negative payout: flag it, never guess or settle it.
        await this.prisma.reconciliationIssue.createMany({
          data: { kind: 'settlement_blocked', entityId: order.id, details: { error: String(err) } },
          skipDuplicates: true,
        });
        // Marked solved, but it still can't be settled: back on the staff's list.
        await this.prisma.reconciliationIssue.updateMany({
          where: { kind: 'settlement_blocked', entityId: order.id, resolvedAt: { not: null } },
          data: { resolvedAt: null, resolution: null },
        });
        Sentry.captureMessage(`Order ${order.id} can't be settled: ${String(err)}`, 'error');
      }
    }

    const day = istDay(now);
    let lines = 0;
    let failed = 0;
    for (const [sellerId, list] of bySeller) {
      try {
        for (let i = 0; i < list.length; i += atOnce)
          lines += await this.addToBatch(sellerId, day, list.slice(i, i + atOnce));
      } catch (err) {
        failed += 1;
        this.logger.error(`Settlement for maker ${sellerId} failed: ${String(err)}`);
      }
    }
    if (lines > 0)
      this.logger.log(
        `Settlement: ${lines} order(s) batched for ${day.toISOString().slice(0, 10)}`,
      );
    if (failed > 0) throw new Error(`Settlement failed for ${failed} maker(s); the rest are done`);
    return lines;
  }

  /** Adds these orders to the maker's batch for the day, all or none. Returns how many went in. */
  private addToBatch(sellerId: string, day: Date, list: ToSettle[]): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const batch =
        (await tx.settlementBatch.findUnique({
          where: { sellerId_businessDay: { sellerId, businessDay: day } },
        })) ??
        (await tx.settlementBatch.create({
          data: {
            sellerId,
            businessDay: day,
            grossPaise: 0n,
            commissionPaise: 0n,
            commissionGstPaise: 0n,
            tcsPaise: 0n,
            tdsPaise: 0n,
            netPaise: 0n,
          },
        }));
      if (batch.status !== 'pending_approval') return 0; // approved already: these wait for tomorrow
      let lines = 0;
      const sum = { gross: 0n, commission: 0n, gst: 0n, tcs: 0n, tds: 0n, net: 0n };
      for (const { orderId, line, at, itemsPaise, deliveryPaise, refundedPaise, r } of list) {
        // Under the order's row lock (the same lock staff refunds take): if a refund came in
        // since the facts were read, leave the order for the next night.
        const locked = await this.orders.lockForMoney(tx, orderId);
        const now = (await this.payments.refundTotals([orderId], tx)).get(orderId) ?? {
          completedPaise: 0n,
          open: false,
        };
        if (
          !locked ||
          !['completed', 'partially_refunded'].includes(locked.status) ||
          now.open ||
          now.completedPaise !== refundedPaise
        ) {
          continue;
        }
        const { count } = await tx.settlementLine.createMany({
          data: {
            batchId: batch.id,
            orderId,
            itemsPaise,
            deliveryPaise,
            grossPaise: line.grossPaise,
            commissionPaise: line.commissionPaise,
            commissionGstPaise: line.commissionGstPaise,
            tcsPaise: line.tcsPaise,
            tdsPaise: line.tdsPaise,
            netPaise: line.netPaise,
            tcsBps: r.tcsBps,
            tdsBps: r.tdsBps,
            commissionGstBps: r.commissionGstBps,
            ratesAt: at,
          },
          skipDuplicates: true,
        });
        if (count === 0) continue; // a parallel run settled it
        await this.ledger.post(
          deductionsPosting({ orderId, sellerAccount: sellerAccountCode(sellerId), line }),
          tx,
        );
        sum.gross += line.grossPaise;
        sum.commission += line.commissionPaise;
        sum.gst += line.commissionGstPaise;
        sum.tcs += line.tcsPaise;
        sum.tds += line.tdsPaise;
        sum.net += line.netPaise;
        lines += 1;
      }
      // Only if finance hasn't approved it in the meantime: an approved amount never changes (this
      // throws, nothing is added, and the orders go in the next batch).
      await tx.settlementBatch.update({
        where: { id: batch.id, status: 'pending_approval' },
        data: {
          grossPaise: { increment: sum.gross },
          commissionPaise: { increment: sum.commission },
          commissionGstPaise: { increment: sum.gst },
          tcsPaise: { increment: sum.tcs },
          tdsPaise: { increment: sum.tds },
          netPaise: { increment: sum.net },
        },
      });
      return lines;
    }, TX);
  }
}
