import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { SuspensionOrderAction, SuspensionOutcomeView } from '@xatu/shared';
import type { SellerProfile } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import type { StaffUser } from './staff.guard.js';
import { StaffService } from './staff.service.js';

const TX_OPTIONS = { maxWait: 15_000, timeout: 20_000 } as const;

export interface StaffSellerView {
  id: string;
  handle: string;
  businessName: string;
  status: SellerProfile['status'];
  payoutsHeldAt: Date | null;
  payoutsHeldReason: string | null;
}

const view = (s: SellerProfile): StaffSellerView => ({
  id: s.id,
  handle: s.handle,
  businessName: s.businessName,
  status: s.status,
  payoutsHeldAt: s.payoutsHeldAt,
  payoutsHeldReason: s.payoutsHeldReason,
});

/**
 * Suspending, reinstating and payout holds (prompt 20). The suspension itself (shop hidden,
 * payouts held, audit row) commits first; then each open order is handled in its own
 * transaction, so one failing refund never undoes the suspension. Re-running is safe: every
 * order step is a compare-and-set on the order's status.
 */
@Injectable()
export class AdminSellersService {
  private readonly log = new Logger(AdminSellersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly orders: OrdersService,
    private readonly staff: StaffService,
  ) {}

  async openOrders(sellerId: string) {
    const rows = await this.orders.openForSeller(sellerId);
    return {
      items: rows.map((o) => ({
        id: o.id,
        code: o.code,
        status: o.status,
        totalPaise: Number(o.totalPaise),
        createdAt: o.createdAt,
      })),
    };
  }

  async suspend(
    by: StaffUser,
    sellerId: string,
    input: { reason: string; orders: { orderId: string; action: SuspensionOrderAction }[] },
  ) {
    const seller = await this.prisma.$transaction(async (tx) => {
      const { before, after } = await this.profiles.staffSetStatusTx(
        tx,
        sellerId,
        'suspended',
        input.reason,
      );
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'seller.suspend',
        targetType: 'seller',
        targetId: sellerId,
        before: view(before),
        after: view(after),
        reason: input.reason,
      });
      return after;
    }, TX_OPTIONS);

    // After the commit: checkout and late payments now see the shop as suspended (row lock).
    const chosen = new Map(input.orders.map((o) => [o.orderId, o.action]));
    const open = await this.orders.openForSeller(sellerId);
    const results: { orderId: string; from: string; outcome: SuspensionOutcomeView }[] = [];
    for (const o of open) {
      const action = chosen.get(o.id) ?? 'refund';
      try {
        const r = await this.prisma.$transaction(async (tx) => {
          const res = await this.orders.closeForSuspensionTx(tx, {
            orderId: o.id,
            sellerId,
            action,
            staffUserId: by.userId,
          });
          if (res.outcome === 'expired' || res.outcome === 'refunded') {
            await this.staff.audit(tx, {
              adminId: by.userId,
              action: 'seller.suspend_order',
              targetType: 'order',
              targetId: o.id,
              before: { status: res.from },
              after: { outcome: res.outcome },
              reason: input.reason,
            });
          }
          return res;
        }, TX_OPTIONS);
        results.push({ orderId: o.id, from: r.from, outcome: r.outcome });
      } catch (err) {
        // Left open for staff to retry (suspend is refused twice; use the order's own tools).
        this.log.error(`Suspension of ${sellerId}: order ${o.id} failed: ${String(err)}`);
        Sentry.captureException(err);
        results.push({ orderId: o.id, from: o.status, outcome: 'failed' });
      }
    }
    return { seller: view(seller), orders: results };
  }

  async reinstate(by: StaffUser, sellerId: string, reason: string): Promise<StaffSellerView> {
    return this.prisma.$transaction(async (tx) => {
      const { before, after } = await this.profiles.staffSetStatusTx(
        tx,
        sellerId,
        'paused',
        reason,
      );
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'seller.reinstate',
        targetType: 'seller',
        targetId: sellerId,
        before: view(before),
        after: view(after),
        reason,
      });
      return view(after);
    }, TX_OPTIONS);
  }

  async setPayoutHold(
    by: StaffUser,
    sellerId: string,
    held: boolean,
    reason: string,
  ): Promise<StaffSellerView> {
    return this.prisma.$transaction(async (tx) => {
      const { before, after } = await this.profiles.staffSetPayoutHoldTx(
        tx,
        sellerId,
        held,
        reason,
      );
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: held ? 'seller.payout_hold' : 'seller.payout_release',
        targetType: 'seller',
        targetId: sellerId,
        before: view(before),
        after: view(after),
        reason,
      });
      return view(after);
    }, TX_OPTIONS);
  }
}
