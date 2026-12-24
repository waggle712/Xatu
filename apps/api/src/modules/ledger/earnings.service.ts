import { Injectable } from '@nestjs/common';
import type { PayoutParts, PayoutStatus, SellerEarnings } from '@xatu/shared';
import { paiseToNumber } from '../../common/money.js';
import type { SettlementStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { orderSettlement, type SettlementLine } from './settlement-math.js';
import { SettlementsService } from './settlements.service.js';

const STATUS: Partial<Record<SettlementStatus, PayoutStatus>> = {
  pending_approval: 'checking',
  approved: 'sending',
  exported: 'sending',
  paid: 'paid',
};
const NOTHING: SettlementLine = {
  grossPaise: 0n,
  commissionPaise: 0n,
  commissionGstPaise: 0n,
  tcsPaise: 0n,
  tdsPaise: 0n,
  netPaise: 0n,
};

/** Read-only: what a maker earned, with the same maths and refunds the nightly settlement uses. */
@Injectable()
export class EarningsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
    private readonly profiles: ProfilesService,
    private readonly settlements: SettlementsService,
  ) {}

  async forOwner(userId: string): Promise<SellerEarnings> {
    const sellerId = await this.profiles.ownedShopId(userId);
    if (!sellerId) {
      return {
        waiting: { orders: 0, ...toParts(NOTHING) },
        underReviewOrders: 0,
        onTheWayPaise: 0,
        paidPaise: 0,
        payoutsPaused: false,
        payouts: [],
      };
    }
    const [waiting, inDispute, totals, batches, held] = await Promise.all([
      this.waiting(sellerId),
      this.orders.inDisputeCount(sellerId),
      this.prisma.settlementBatch.groupBy({
        by: ['status'],
        where: { sellerId },
        _sum: { netPaise: true },
      }),
      this.prisma.settlementBatch.findMany({
        where: { sellerId, status: { not: 'cancelled' } },
        orderBy: { businessDay: 'desc' },
        take: 60,
        include: { _count: { select: { lines: true } } },
      }),
      this.profiles.payoutsHeld([sellerId]),
    ]);
    const net = (statuses: SettlementStatus[]) =>
      paiseToNumber(
        totals
          .filter((t) => statuses.includes(t.status))
          .reduce((sum, t) => sum + (t._sum.netPaise ?? 0n), 0n),
      );
    return {
      waiting: { orders: waiting.orders, ...toParts(waiting.sum) },
      underReviewOrders: waiting.underReview + inDispute,
      onTheWayPaise: net(['pending_approval', 'approved', 'exported']),
      paidPaise: net(['paid']),
      payoutsPaused: held.has(sellerId),
      payouts: batches.map((b) => ({
        id: b.id,
        day: b.businessDay.toISOString().slice(0, 10),
        status: STATUS[b.status] ?? 'checking',
        orders: b._count.lines,
        ...toParts(b),
        paidAt: b.paidAt?.toISOString() ?? null,
        reference: b.paymentReference,
      })),
    };
  }

  /** Finished orders in no payout yet, and what they come to at the rates in force. */
  private async waiting(sellerId: string) {
    const ids = await this.settlements.unsettled(new Date(), { sellerId });
    const [facts, refunds, rates] = await Promise.all([
      this.orders.ledgerFacts(ids),
      this.payments.refundTotals(ids),
      this.prisma.financeRate.findMany(),
    ]);
    const sum = { ...NOTHING };
    let orders = 0;
    let underReview = 0;
    for (const order of facts.values()) {
      const refund = refunds.get(order.id) ?? { completedPaise: 0n, open: false };
      let line: SettlementLine | null = null;
      if (!refund.open) {
        try {
          line = orderSettlement(order, refund.completedPaise, rates).line;
        } catch {
          // The nightly run can't settle this one either and flags it for finance.
        }
      }
      if (!line) {
        underReview += 1;
        continue;
      }
      orders += 1;
      for (const k of Object.keys(sum) as (keyof SettlementLine)[]) sum[k] += line[k];
    }
    return { orders, underReview, sum };
  }
}

function toParts(m: SettlementLine): PayoutParts {
  return {
    grossPaise: paiseToNumber(m.grossPaise),
    commissionPaise: paiseToNumber(m.commissionPaise),
    commissionGstPaise: paiseToNumber(m.commissionGstPaise),
    tcsPaise: paiseToNumber(m.tcsPaise),
    tdsPaise: paiseToNumber(m.tdsPaise),
    netPaise: paiseToNumber(m.netPaise),
  };
}
