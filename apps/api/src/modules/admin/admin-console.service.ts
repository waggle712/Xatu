import { HttpStatus, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type {
  AdminOrderDetail,
  AdminOrderRow,
  AdminProductDetail,
  AdminProductRow,
  AdminSellerDetail,
  AdminSettlementDetail,
  AdminSettlementRow,
  AdminUserDetail,
  AdminUserRow,
  auditSearchSchema,
} from '@xatu/shared';
import { staffMay } from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import type {
  FulfilmentMode,
  OrderStatus,
  PaymentStatus,
  Prisma,
  SellerStatus,
  SettlementBatch,
  SettlementStatus,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { MediaService } from '../media/media.service.js';
import {
  AdminRowsService,
  iso,
  paise,
  SALE_STATUSES,
  seesMoney,
  seesPeople,
} from './admin-rows.service.js';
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
const count = (rows: { status: string; _count: { _all: number } }[]) =>
  Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
const notFound = (code: string, message: string) =>
  new AppError(code, message, HttpStatus.NOT_FOUND);
const UUID = /^[0-9a-f-]{36}$/i;
/** `to` is a whole day: up to its last moment. */
const between = (from?: Date, to?: Date) =>
  from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {};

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
    private readonly rows: AdminRowsService,
    private readonly media: MediaService,
  ) {}

  async users(f: {
    q?: string | undefined;
    cursor?: string | undefined;
    show?: 'customers' | 'makers' | 'staff' | 'suspended' | 'deleted' | undefined;
    sort?: 'newest' | 'oldest' | undefined;
  }): Promise<{ items: AdminUserRow[]; nextCursor: string | null }> {
    const { q, cursor } = f;
    const oldest = f.sort === 'oldest';
    const show: Prisma.UserWhereInput =
      f.show === 'customers'
        ? { deletedAt: null, sellerProfile: { is: null }, staffMember: { is: null } }
        : f.show === 'makers'
          ? { sellerProfile: { isNot: null } }
          : f.show === 'staff'
            ? { staffMember: { isNot: null } }
            : f.show === 'suspended'
              ? { status: 'suspended' }
              : f.show === 'deleted'
                ? { deletedAt: { not: null } }
                : {};
    const rows = await this.prisma.user.findMany({
      where: {
        ...(cursor ? { id: oldest ? { gt: cursor } : { lt: cursor } } : {}),
        ...show,
        ...(q
          ? { OR: [{ phone: { contains: q } }, { name: { contains: q, mode: 'insensitive' } }] }
          : {}),
      },
      select: userSelect,
      orderBy: { id: oldest ? 'asc' : 'desc' },
      take: PAGE + 1,
    });
    const { items, nextCursor } = page(rows);
    return { items: await this.userRows(items), nextCursor };
  }

  private async userRows(
    users: Prisma.UserGetPayload<{ select: typeof userSelect }>[],
  ): Promise<AdminUserRow[]> {
    const spent = await this.prisma.order.groupBy({
      by: ['buyerId'],
      where: { buyerId: { in: users.map((u) => u.id) }, status: { in: [...SALE_STATUSES] } },
      _count: { _all: true },
      _sum: { totalPaise: true },
    });
    const by = new Map(spent.map((s) => [s.buyerId, s]));
    return users.map(({ sellerProfile, ...u }) => ({
      ...u,
      createdAt: u.createdAt.toISOString(),
      deletedAt: iso(u.deletedAt),
      shop: sellerProfile,
      orderCount: by.get(u.id)?._count._all ?? 0,
      spentPaise: paise(by.get(u.id)?._sum.totalPaise),
    }));
  }

  /** Writes down that a staff member opened a page with someone's contact details or address. */
  private viewed(by: StaffUser, target: 'user' | 'seller' | 'order', id: string, reason: string) {
    return this.prisma.$transaction((tx) =>
      this.staff.audit(tx, {
        adminId: by.userId,
        action: `${target}.view`,
        targetType: target,
        targetId: id,
        before: null,
        after: null,
        reason,
      }),
    );
  }

  /** One person: contact, addresses, orders and support history. Opening it is audited. */
  async user(by: StaffUser, id: string): Promise<AdminUserDetail> {
    const u = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...userSelect,
        language: true,
        city: true,
        deletionRequestedAt: true,
        addresses: {
          where: { deletedAt: null },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        },
        sessions: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
        grievances: { orderBy: { createdAt: 'desc' }, take: 20 },
        _count: { select: { reviews: true, follows: true, savedProducts: true } },
      },
    });
    if (!u) throw notFound('user_not_found', 'No such person.');
    await this.viewed(by, 'user', id, 'Opened the customer page');
    const [[row], orders, disputes] = await Promise.all([
      this.userRows([u]),
      this.rows.orders(by.role, {
        where: { buyerId: id, status: { not: 'draft' } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 20,
      }),
      this.prisma.dispute.findMany({
        where: { buyerId: id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { order: { select: { code: true } } },
      }),
    ]);
    return {
      ...pickUserRow(row!),
      language: u.language,
      city: u.city,
      deletionRequestedAt: iso(u.deletionRequestedAt),
      lastSignInAt: iso(u.sessions[0]?.createdAt),
      addresses: u.addresses.map((a) => ({
        id: a.id,
        name: a.name,
        phone: a.phone,
        lines: [a.line1, a.line2, a.landmark].filter(Boolean).join(', '),
        city: a.city,
        pincode: a.pincode,
        isDefault: a.isDefault,
      })),
      orders,
      grievances: u.grievances.map((g) => ({
        id: g.id,
        ticket: g.ticket,
        category: g.category,
        status: g.status,
        createdAt: g.createdAt.toISOString(),
      })),
      disputes: disputes.map((d) => ({
        id: d.id,
        orderCode: d.order.code,
        reason: d.reason,
        status: d.status,
        createdAt: d.createdAt.toISOString(),
      })),
      reviews: u._count.reviews,
      following: u._count.follows,
      savedProducts: u._count.savedProducts,
    };
  }

  async sellers(by: StaffUser, status?: SellerStatus, q?: string, cursor?: string) {
    const rows = await this.rows.sellers(by.role, {
      where: {
        ...before(cursor),
        ...(status ? { status } : {}),
        ...(q
          ? {
              OR: [
                { handle: { contains: q, mode: 'insensitive' } },
                { businessName: { contains: q, mode: 'insensitive' } },
                { areaName: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(rows);
  }

  /**
   * One shop. The maker's contact only for roles that may open the customer list; the exact
   * address and KYC only for roles that decide KYC. Opening it with either is audited.
   */
  async seller(by: StaffUser, id: string): Promise<AdminSellerDetail> {
    const people = seesPeople(by.role);
    const kyc = staffMay(by.role, 'GET /admin/kyc');
    const money = seesMoney(by.role);
    const s = await this.prisma.sellerProfile.findUnique({
      where: { id },
      include: {
        kyc: true,
        _count: { select: { followers: true, reels: { where: { deletedAt: null } } } },
      },
    });
    if (!s) throw notFound('seller_not_found', 'No such shop.');
    if (people || kyc) await this.viewed(by, 'seller', id, 'Opened the maker page');
    const kycRow = kyc ? s.kyc : null;
    const [[row], owner, cover, rating, products, orders, sums, shelf, recent, reviewer, history] =
      await Promise.all([
        this.rows.sellers(by.role, { where: { id }, take: 1 }),
        this.rows.people(by.role, [s.userId]),
        this.media.imagesFor(s.coverMediaId ? [s.coverMediaId] : []),
        this.prisma.review.aggregate({
          where: { sellerId: id, moderationStatus: 'live' },
          _avg: { rating: true },
          _count: { _all: true },
        }),
        this.prisma.product.groupBy({
          by: ['status'],
          where: { sellerId: id },
          _count: { _all: true },
        }),
        this.prisma.order.groupBy({
          by: ['status'],
          where: { sellerId: id, status: { not: 'draft' } },
          _count: { _all: true },
        }),
        this.prisma.order.aggregate({
          where: { sellerId: id, status: { in: [...SALE_STATUSES] } },
          _sum: { totalPaise: true, commissionPaise: true },
        }),
        this.rows.products({
          where: { sellerId: id, status: { in: ['active', 'paused', 'preorder'] } },
          orderBy: { id: 'desc' },
          take: 24,
        }),
        this.rows.orders(by.role, {
          where: { sellerId: id, status: { not: 'draft' } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 15,
        }),
        this.rows.staffNames([kycRow?.reviewerId ?? null]),
        this.rows.history(by.role, id),
      ]);
    return {
      ...row!,
      owner: owner.get(s.userId) ?? { id: s.userId, name: null, phone: null },
      coverUrl: s.coverMediaId ? (cover.get(s.coverMediaId)?.urls.full ?? null) : null,
      storyEn: s.storyEn,
      storyTa: s.storyTa,
      pincode: s.pincode,
      pickupAddress: kyc
        ? [s.pickupAddressLine, s.pickupLandmark].filter(Boolean).join(', ') || null
        : null,
      pickupAvailable: s.pickupAvailable,
      localDelivery: s.localDelivery,
      courierAvailable: s.courierAvailable,
      localDeliveryFeePaise: paise(s.localDeliveryFeePaise),
      // The day staff approved the KYC. Only the date: the rest of the KYC stays below.
      verifiedAt: s.kyc?.status === 'approved' ? iso(s.kyc.reviewedAt) : null,
      rating: {
        average: rating._avg.rating === null ? null : Math.round(rating._avg.rating * 10) / 10,
        count: rating._count._all,
      },
      followers: s._count.followers,
      reels: s._count.reels,
      productsByStatus: count(products),
      ordersByStatus: count(orders),
      salesPaise: money ? paise(sums._sum.totalPaise) : null,
      commissionPaise: money ? paise(sums._sum.commissionPaise) : null,
      products: shelf,
      orders: recent,
      kyc: kycRow && {
        status: kycRow.status,
        legalName: kycRow.legalName,
        panLast4: kycRow.panLast4,
        panVerified: kycRow.panVerified,
        bankLast4: kycRow.bankLast4,
        bankIfsc: kycRow.bankIfsc,
        fssaiNumber: kycRow.fssaiNumber,
        fssaiValidUntil: iso(kycRow.fssaiValidUntil)?.slice(0, 10) ?? null,
        rejectionReason: kycRow.rejectionReason,
        refused: kycRow.refused,
        submittedAt: iso(kycRow.submittedAt),
        reviewedAt: iso(kycRow.reviewedAt),
        reviewerName: kycRow.reviewerId ? (reviewer.get(kycRow.reviewerId) ?? null) : null,
      },
      history,
    };
  }

  /** Searches by order code (part of it), order id, shop, or the buyer's phone number. */
  async orders(
    by: StaffUser,
    f: {
      status?: OrderStatus | undefined;
      mode?: FulfilmentMode | undefined;
      payment?: PaymentStatus | undefined;
      refund?: 'to_approve' | undefined;
      q?: string | undefined;
      sellerId?: string | undefined;
      from?: Date | undefined;
      to?: Date | undefined;
      cursor?: string | undefined;
    },
  ): Promise<{ items: AdminOrderRow[]; nextCursor: string | null }> {
    const { q } = f;
    const digits = q?.replace(/\D/g, '') ?? '';
    const search: Prisma.OrderWhereInput = !q
      ? {}
      : UUID.test(q)
        ? { id: q }
        : {
            OR: [
              { code: { contains: q, mode: 'insensitive' } },
              { seller: { businessName: { contains: q, mode: 'insensitive' } } },
              { seller: { handle: { contains: q, mode: 'insensitive' } } },
              ...(seesPeople(by.role) && digits.length >= 5
                ? [{ buyer: { phone: { contains: digits } } }]
                : []),
            ],
          };
    const rows = await this.rows.orders(by.role, {
      where: {
        ...(f.status ? { status: f.status } : {}),
        ...(f.mode ? { fulfilmentMode: f.mode } : {}),
        ...(f.payment ? { payments: { some: { status: f.payment } } } : {}),
        ...(f.refund ? { refundRequests: { some: { kind: 'staff', status: 'requested' } } } : {}),
        ...(f.sellerId ? { sellerId: f.sellerId } : {}),
        ...between(f.from, f.to),
        ...search,
      },
      // Order ids are random (not time-ordered like the other lists), so page by date.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
      take: PAGE + 1,
    });
    return page(rows);
  }

  /** One order for the console: lines, timeline and payments (refunds: GET .../refunds). */
  async order(by: StaffUser, id: string): Promise<AdminOrderDetail> {
    const o = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        events: { orderBy: { createdAt: 'asc' } },
        payments: { orderBy: { createdAt: 'asc' } },
        dispute: { select: { id: true, status: true, reason: true } },
        gift: { select: { id: true } },
        seller: { select: { userId: true } },
      },
    });
    if (!o) throw notFound('order_not_found', 'No such order.');
    if (seesPeople(by.role)) await this.viewed(by, 'order', id, 'Opened the order page');
    const money = seesMoney(by.role);
    const [[row], photos, line] = await Promise.all([
      this.rows.orders(by.role, { where: { id } }),
      this.rows.productPhotos(o.items.map((i) => i.productId)),
      money
        ? this.prisma.settlementLine.findUnique({
            where: { orderId: id },
            select: { netPaise: true, batch: { select: { id: true, status: true } } },
          })
        : null,
    ]);
    const actor = (actorId: string | null) =>
      actorId === null
        ? 'system'
        : actorId === o.buyerId
          ? 'buyer'
          : actorId === o.seller.userId
            ? 'maker'
            : 'staff';
    return {
      ...row!,
      subtotalPaise: paise(o.subtotalPaise),
      deliveryFeePaise: paise(o.deliveryFeePaise),
      commissionPaise: money ? paise(o.commissionPaise) : null,
      completedAt: iso(o.completedAt),
      acceptedAt: iso(o.acceptedAt),
      respondBy: iso(o.respondBy),
      scheduledFor: iso(o.scheduledFor)?.slice(0, 10) ?? null,
      pickupSlotStart: iso(o.pickupSlotStart),
      pickupSlotEnd: iso(o.pickupSlotEnd),
      gift: o.gift !== null,
      // A gift's address belongs to the person receiving it, so it isn't shown here either.
      deliveryAddress: seesPeople(by.role) && !o.gift ? addressText(o.addressSnapshot) : null,
      items: o.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        photoUrl: photos.get(i.productId) ?? null,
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
        by: actor(e.actorId),
        at: e.createdAt.toISOString(),
      })),
      payments: o.payments.map((p) => ({
        id: p.id,
        status: p.status,
        amountPaise: paise(p.amountPaise),
        providerPaymentId: p.providerPaymentId,
        verifiedBy: p.verifiedBy,
        failureReason: p.failureReason,
        createdAt: p.createdAt.toISOString(),
      })),
      dispute: o.dispute,
      settlement: line && {
        batchId: line.batch.id,
        status: line.batch.status,
        netPaise: paise(line.netPaise),
      },
    };
  }

  async products(f: {
    moderation?: 'pending' | 'live' | 'held' | 'removed' | 'all' | undefined;
    q?: string | undefined;
    cursor?: string | undefined;
  }): Promise<{ items: AdminProductRow[]; nextCursor: string | null }> {
    const moderation = f.moderation ?? 'held';
    const has = { contains: f.q ?? '', mode: 'insensitive' as const };
    const rows = await this.rows.products({
      where: {
        ...before(f.cursor),
        ...(moderation === 'all' ? {} : { moderationStatus: moderation }),
        ...(f.q
          ? { OR: [{ title: has }, { titleTa: has }, { seller: { businessName: has } }] }
          : {}),
      },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(rows);
  }

  async product(by: StaffUser, id: string): Promise<AdminProductDetail> {
    const p = await this.prisma.product.findUnique({
      where: { id },
      include: {
        media: { orderBy: { position: 'asc' }, select: { mediaId: true } },
        variants: { where: { deletedAt: null }, orderBy: { position: 'asc' } },
      },
    });
    if (!p) throw notFound('product_not_found', 'No such product.');
    const [[row], images, sold, openReports, history] = await Promise.all([
      this.rows.products({ where: { id } }),
      this.media.imagesFor(p.media.map((m) => m.mediaId)),
      this.prisma.orderItem.aggregate({
        where: { productId: id, order: { status: { in: [...SALE_STATUSES] } } },
        _sum: { quantity: true },
      }),
      this.prisma.report.count({
        where: { targetType: 'product', targetId: id, status: { in: ['open', 'reviewing'] } },
      }),
      this.rows.history(by.role, id),
    ]);
    return {
      ...row!,
      titleTa: p.titleTa,
      description: p.description,
      descriptionTa: p.descriptionTa,
      madeToOrder: p.madeToOrder,
      leadTimeDays: p.leadTimeDays,
      fulfilmentModes: p.fulfilmentModes,
      publishedAt: iso(p.publishedAt),
      photos: p.media.flatMap((m) => {
        const i = images.get(m.mediaId);
        return i
          ? [{ id: i.id, thumb: i.urls.thumb, full: i.urls.full, width: i.width, height: i.height }]
          : [];
      }),
      variants: p.variants.map((v) => ({
        id: v.id,
        label: v.label,
        pricePaise: paise(v.pricePaise),
        stock: v.stock,
      })),
      sold: sold._sum.quantity ?? 0,
      openReports,
      history,
    };
  }

  async settlements(
    status?: SettlementStatus,
    cursor?: string,
    sellerId?: string,
  ): Promise<{ items: AdminSettlementRow[]; nextCursor: string | null }> {
    const rows = await this.prisma.settlementBatch.findMany({
      where: {
        ...before(cursor),
        ...(status ? { status } : {}),
        ...(sellerId ? { sellerId } : {}),
      },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    const { items, nextCursor } = page(rows);
    return { items: await this.settlementRows(items), nextCursor };
  }

  private async settlementRows(rows: SettlementBatch[]): Promise<AdminSettlementRow[]> {
    const shops = await this.rows.shops(rows.map((b) => b.sellerId));
    return rows.map((b) => ({
      id: b.id,
      sellerId: b.sellerId,
      shop: shops.get(b.sellerId) ?? {
        id: b.sellerId,
        handle: '',
        businessName: '',
        photoUrl: null,
      },
      businessDay: b.businessDay.toISOString(),
      status: b.status,
      grossPaise: paise(b.grossPaise),
      commissionPaise: paise(b.commissionPaise),
      netPaise: paise(b.netPaise),
      approvedAt: iso(b.approvedAt),
      exportedAt: iso(b.exportedAt),
      paidAt: iso(b.paidAt),
      paymentReference: b.paymentReference,
    }));
  }

  /** One payout batch with every order in it (what the maker gets and what is taken off). */
  async settlement(id: string): Promise<AdminSettlementDetail> {
    const b = await this.prisma.settlementBatch.findUnique({
      where: { id },
      include: { lines: { orderBy: { createdAt: 'asc' } } },
    });
    if (!b) throw notFound('settlement_not_found', 'No such payout.');
    const [[row], names, orders] = await Promise.all([
      this.settlementRows([b]),
      this.rows.staffNames([b.approvedById]),
      this.prisma.order.findMany({
        where: { id: { in: b.lines.map((l) => l.orderId) } },
        select: { id: true, code: true },
      }),
    ]);
    const codes = new Map(orders.map((o) => [o.id, o.code]));
    return {
      ...row!,
      commissionGstPaise: paise(b.commissionGstPaise),
      tcsPaise: paise(b.tcsPaise),
      tdsPaise: paise(b.tdsPaise),
      approvedByName: b.approvedById ? (names.get(b.approvedById) ?? null) : null,
      lines: b.lines.map((l) => ({
        orderId: l.orderId,
        orderCode: codes.get(l.orderId) ?? '',
        itemsPaise: paise(l.itemsPaise),
        deliveryPaise: paise(l.deliveryPaise),
        grossPaise: paise(l.grossPaise),
        commissionPaise: paise(l.commissionPaise),
        commissionGstPaise: paise(l.commissionGstPaise),
        tcsPaise: paise(l.tcsPaise),
        tdsPaise: paise(l.tdsPaise),
        netPaise: paise(l.netPaise),
      })),
    };
  }

  /** Problems found by the nightly check: open ones, or (asked for) the ones since resolved. */
  async reconciliation(cursor?: string, resolved = false) {
    const rows = await this.prisma.reconciliationIssue.findMany({
      where: { ...before(cursor), resolvedAt: resolved ? { not: null } : null },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    return page(rows);
  }

  /** A person checked this mismatch and dealt with it. Changes no money: only the list and the log. */
  async resolveReconciliation(by: StaffUser, id: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const issue = await tx.reconciliationIssue.findUnique({ where: { id } });
      if (!issue) throw notFound('issue_not_found', 'This problem is not available.');
      const resolvedAt = new Date();
      const { count: solved } = await tx.reconciliationIssue.updateMany({
        where: { id, resolvedAt: null },
        data: { resolvedAt, resolution: reason },
      });
      if (solved !== 1) {
        throw new AppError(
          'issue_already_solved',
          'This problem was already marked solved.',
          HttpStatus.CONFLICT,
        );
      }
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'reconciliation.resolve',
        targetType: 'reconciliation_issue',
        targetId: id,
        before: issue,
        after: { ...issue, resolvedAt, resolution: reason },
        reason,
      });
      return { id, resolvedAt: resolvedAt.toISOString() };
    });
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
    const { items, nextCursor } = page(rows);
    return { items: await this.rows.audit(items), nextCursor };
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

const userSelect = {
  id: true,
  phone: true,
  name: true,
  status: true,
  roles: true,
  createdAt: true,
  deletedAt: true,
  staffMember: { select: { role: true, active: true } },
  sellerProfile: { select: { id: true, handle: true } },
} satisfies Prisma.UserSelect;

/** Only the list fields (the detail query selects more, which must not leak through). */
const pickUserRow = (r: AdminUserRow): AdminUserRow => ({
  id: r.id,
  phone: r.phone,
  name: r.name,
  status: r.status,
  roles: r.roles,
  createdAt: r.createdAt,
  deletedAt: r.deletedAt,
  staffMember: r.staffMember,
  orderCount: r.orderCount,
  spentPaise: r.spentPaise,
  shop: r.shop,
});

/** The address saved with the order, on one line. */
function addressText(snapshot: Prisma.JsonValue): string | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
  const parts = ['name', 'phone', 'line1', 'line2', 'landmark', 'city', 'pincode']
    .map((k) => snapshot[k])
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '');
  return parts.length ? parts.join(', ') : null;
}
