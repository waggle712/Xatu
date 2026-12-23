import { HttpStatus, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { auditSearchSchema } from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import type {
  OrderStatus,
  Prisma,
  SellerStatus,
  SettlementStatus,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import type { StaffUser } from './staff.guard.js';
import { StaffService } from './staff.service.js';

const PAGE = 50;

/** One page, newest first (rows come in uuid v7 id order): `cursor` is the last id seen. */
function page<T extends { id: string }>(rows: T[]) {
  const more = rows.length > PAGE;
  const items = more ? rows.slice(0, PAGE) : rows;
  return { items, nextCursor: more ? items[items.length - 1]!.id : null };
}
const before = (cursor?: string) => (cursor ? { id: { lt: cursor } } : {});
const paise = (v: bigint) => Number(v);

/**
 * Read-only lists for the admin console (prompt 20), plus product moderation. Reading other
 * modules' tables here is a documented exception: staff lists are thin, read-only and
 * paginated; every change still goes through the owning module's service.
 */
@Injectable()
export class AdminConsoleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly staff: StaffService,
  ) {}

  async users(q?: string, cursor?: string) {
    const rows = await this.prisma.user.findMany({
      where: {
        ...before(cursor),
        ...(q
          ? { OR: [{ phone: { contains: q } }, { name: { contains: q, mode: 'insensitive' } }] }
          : {}),
      },
      select: {
        id: true,
        phone: true,
        name: true,
        status: true,
        roles: true,
        createdAt: true,
        deletedAt: true,
        staffMember: { select: { role: true, active: true } },
      },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(rows);
  }

  async sellers(status?: SellerStatus, q?: string, cursor?: string) {
    const rows = await this.prisma.sellerProfile.findMany({
      where: {
        ...before(cursor),
        ...(status ? { status } : {}),
        ...(q
          ? {
              OR: [
                { handle: { contains: q, mode: 'insensitive' } },
                { businessName: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        handle: true,
        businessName: true,
        city: true,
        status: true,
        verificationStatus: true,
        payoutsHeldAt: true,
        payoutsHeldReason: true,
        createdAt: true,
      },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(rows);
  }

  async orders(status?: OrderStatus, q?: string, cursor?: string) {
    const isId = !!q && /^[0-9a-f-]{36}$/i.test(q);
    const rows = await this.prisma.order.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(q ? (isId ? { id: q } : { code: q.toUpperCase() }) : {}),
      },
      select: {
        id: true,
        code: true,
        status: true,
        totalPaise: true,
        buyerId: true,
        sellerId: true,
        fulfilmentMode: true,
        createdAt: true,
      },
      // Order ids are random (not time-ordered like the other lists), so page by date.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: PAGE + 1,
    });
    return page(rows.map((r) => ({ ...r, totalPaise: paise(r.totalPaise) })));
  }

  /** One order for the console: lines, timeline and payments (refunds: GET .../refunds). */
  async order(id: string) {
    const o = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        events: { orderBy: { createdAt: 'asc' } },
        payments: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!o) throw new AppError('order_not_found', 'No such order.', HttpStatus.NOT_FOUND);
    return {
      id: o.id,
      code: o.code,
      status: o.status,
      buyerId: o.buyerId,
      sellerId: o.sellerId,
      fulfilmentMode: o.fulfilmentMode,
      subtotalPaise: paise(o.subtotalPaise),
      deliveryFeePaise: paise(o.deliveryFeePaise),
      totalPaise: paise(o.totalPaise),
      createdAt: o.createdAt,
      completedAt: o.completedAt,
      items: o.items.map((i) => ({
        id: i.id,
        title: i.titleSnapshot,
        variant: i.variantSnapshot,
        // A customised order is one line at the agreed price for however many pieces were agreed.
        quantity: (i.customisation as { quantity?: number } | null)?.quantity ?? i.quantity,
        unitPricePaise: paise(i.unitPricePaise),
        lineTotalPaise: paise(i.lineTotalPaise),
        commissionBps: i.commissionBps,
      })),
      timeline: o.events.map((e) => ({
        from: e.fromStatus,
        to: e.toStatus,
        actorId: e.actorId,
        at: e.createdAt,
      })),
      payments: o.payments.map((p) => ({
        id: p.id,
        status: p.status,
        amountPaise: paise(p.amountPaise),
        providerPaymentId: p.providerPaymentId,
        verifiedBy: p.verifiedBy,
        failureReason: p.failureReason,
      })),
    };
  }

  async products(moderation: 'pending' | 'live' | 'held' | 'removed' = 'held', cursor?: string) {
    const rows = await this.prisma.product.findMany({
      where: { ...before(cursor), moderationStatus: moderation },
      select: {
        id: true,
        title: true,
        sellerId: true,
        status: true,
        moderationStatus: true,
        updatedAt: true,
      },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(rows);
  }

  async settlements(status?: SettlementStatus, cursor?: string) {
    const rows = await this.prisma.settlementBatch.findMany({
      where: { ...before(cursor), ...(status ? { status } : {}) },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(
      rows.map((b) => ({
        id: b.id,
        sellerId: b.sellerId,
        businessDay: b.businessDay,
        status: b.status,
        grossPaise: paise(b.grossPaise),
        commissionPaise: paise(b.commissionPaise),
        netPaise: paise(b.netPaise),
        approvedAt: b.approvedAt,
        exportedAt: b.exportedAt,
        paidAt: b.paidAt,
        paymentReference: b.paymentReference,
      })),
    );
  }

  async reconciliation(cursor?: string) {
    const rows = await this.prisma.reconciliationIssue.findMany({
      where: { ...before(cursor), resolvedAt: null },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(rows);
  }

  async audit(f: z.output<typeof auditSearchSchema>) {
    const where: Prisma.AdminAuditLogWhereInput = {
      ...before(f.cursor),
      ...(f.actorId ? { adminId: f.actorId } : {}),
      ...(f.action ? { action: { startsWith: f.action } } : {}),
      ...(f.targetId ? { targetId: f.targetId } : {}),
      ...(f.from || f.to
        ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } }
        : {}),
    };
    const rows = await this.prisma.adminAuditLog.findMany({
      where,
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(rows);
  }

  async moderateProduct(
    by: StaffUser,
    productId: string,
    to: 'live' | 'held' | 'removed',
    reason: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const change = await this.catalog.staffModerateTx(tx, productId, to);
      if (!change) {
        throw new AppError('product_not_found', 'No such product.', HttpStatus.NOT_FOUND);
      }
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'product.moderate',
        targetType: 'product',
        targetId: productId,
        before: { moderationStatus: change.before },
        after: { moderationStatus: change.after },
        reason,
      });
      return { id: productId, moderationStatus: change.after };
    });
  }
}
