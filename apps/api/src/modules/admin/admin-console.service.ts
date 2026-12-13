import { HttpStatus, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { auditSearchSchema } from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import type { StaffUser } from './staff.guard.js';
import { StaffService } from './staff.service.js';

const PAGE = 50;

/** One page, newest first, by uuid v7 id (time-ordered): `cursor` is the last id seen. */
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

  async sellers(status?: string, q?: string, cursor?: string) {
    const rows = await this.prisma.sellerProfile.findMany({
      where: {
        ...before(cursor),
        ...(status ? { status: status as never } : {}),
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

  async orders(status?: string, q?: string, cursor?: string) {
    const isId = !!q && /^[0-9a-f-]{36}$/i.test(q);
    const rows = await this.prisma.order.findMany({
      where: {
        ...before(cursor),
        ...(status ? { status: status as never } : {}),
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
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(rows.map((r) => ({ ...r, totalPaise: paise(r.totalPaise) })));
  }

  async products(moderation = 'held', cursor?: string) {
    const rows = await this.prisma.product.findMany({
      where: { ...before(cursor), moderationStatus: moderation as never },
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

  async settlements(status?: string, cursor?: string) {
    const rows = await this.prisma.settlementBatch.findMany({
      where: { ...before(cursor), ...(status ? { status: status as never } : {}) },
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
