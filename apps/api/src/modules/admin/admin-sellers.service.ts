import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppError } from '../../common/errors.js';
import * as Sentry from '@sentry/nestjs';
import type { SuspensionOrderAction, SuspensionOutcomeView } from '@xatu/shared';
import type { Prisma, SellerProfile } from '../../generated/prisma/client.js';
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
      const ownerId = await this.notOwn(tx, by, sellerId);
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
      await this.profiles.tellOwnerTx(tx, { sellerId, ownerId, decision: 'suspended' });
      return after;
    }, TX_OPTIONS);

    // After the commit: checkout and late payments now see the shop as suspended (row lock).
    const chosen = new Map(input.orders.map((o) => [o.orderId, o.action]));
    const open = await this.orders.openForSeller(sellerId);
    const results = await this.closeEach(
      by,
      sellerId,
      open.map((o) => ({ id: o.id, status: o.status, action: chosen.get(o.id) ?? 'refund' })),
      input.reason,
    );
    return { seller: view(seller), orders: results };
  }

  /**
   * Retries open orders of a suspended maker (e.g. one whose refund failed during suspension).
   * Only the orders listed are touched, each with the action staff chose for it.
   */
  async closeOrders(
    by: StaffUser,
    sellerId: string,
    input: { reason: string; orders: { orderId: string; action: SuspensionOrderAction }[] },
  ) {
    const seller = await this.prisma.sellerProfile.findUnique({ where: { id: sellerId } });
    if (!seller) throw new AppError('shop_not_found', 'No such shop.', HttpStatus.NOT_FOUND);
    this.staff.assertNotOwnShop(by, seller.userId);
    if (seller.status !== 'suspended') {
      throw new AppError(
        'seller_not_suspended',
        'Only a suspended shop’s orders are closed by staff.',
        HttpStatus.CONFLICT,
      );
    }
    const open = new Map((await this.orders.openForSeller(sellerId)).map((o) => [o.id, o]));
    const results = await this.closeEach(
      by,
      sellerId,
      input.orders
        .filter((o) => open.has(o.orderId))
        .map((o) => ({ id: o.orderId, status: open.get(o.orderId)!.status, action: o.action })),
      input.reason,
    );
    return { seller: view(seller), orders: results };
  }

  /** One transaction per order, each audited, so one failure never undoes another. */
  private async closeEach(
    by: StaffUser,
    sellerId: string,
    orders: { id: string; status: string; action: SuspensionOrderAction }[],
    reason: string,
  ) {
    const results: { orderId: string; from: string; outcome: SuspensionOutcomeView }[] = [];
    for (const o of orders) {
      try {
        const r = await this.prisma.$transaction(async (tx) => {
          // Under a shared lock on the shop: a reinstatement can't land between this check
          // and the order change (reinstating takes the row lock).
          if ((await this.profiles.lockShopStatusTx(tx, sellerId)) !== 'suspended') {
            throw new AppError(
              'seller_not_suspended',
              'The shop is no longer suspended.',
              HttpStatus.CONFLICT,
            );
          }
          const res = await this.orders.closeForSuspensionTx(tx, {
            orderId: o.id,
            sellerId,
            action: o.action,
            staffUserId: by.userId,
          });
          if (res.outcome !== 'already_closed') {
            await this.staff.audit(tx, {
              adminId: by.userId,
              action: 'seller.suspend_order',
              targetType: 'order',
              targetId: o.id,
              before: { status: res.from },
              after: { choice: o.action, outcome: res.outcome },
              reason,
            });
          }
          return res;
        }, TX_OPTIONS);
        results.push({ orderId: o.id, from: r.from, outcome: r.outcome });
      } catch (err) {
        // Stays open; staff retry it with close-orders.
        this.log.error(`Suspension of ${sellerId}: order ${o.id} failed: ${String(err)}`);
        Sentry.captureException(err);
        results.push({ orderId: o.id, from: o.status, outcome: 'failed' });
      }
    }
    return results;
  }

  async reinstate(by: StaffUser, sellerId: string, reason: string): Promise<StaffSellerView> {
    return this.prisma.$transaction(async (tx) => {
      const ownerId = await this.notOwn(tx, by, sellerId);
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
      await this.profiles.tellOwnerTx(tx, { sellerId, ownerId, decision: 'reinstated' });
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
      await this.notOwn(tx, by, sellerId);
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

  /** Refuses staff who own this shop; returns its owner. */
  private async notOwn(tx: Prisma.TransactionClient, by: StaffUser, sellerId: string) {
    const ownerId = await this.profiles.ownerIdTx(tx, sellerId);
    this.staff.assertNotOwnShop(by, ownerId);
    return ownerId;
  }
}
