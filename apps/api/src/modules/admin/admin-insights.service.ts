import { Injectable } from '@nestjs/common';
import {
  type AdminCounts,
  type AdminDay,
  type AdminMakerCommission,
  type AdminOverview,
  type AdminReconciliationItem,
  type AdminReconciliationSummary,
  type AdminSearchResults,
  type AdminStaffRow,
  type StaffRole,
  staffMay,
} from '@xatu/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RefundsService } from '../payments/refunds.service.js';
import {
  AdminRowsService,
  iso,
  OPEN_ORDER_STATUSES,
  paise,
  SALE_STATUSES,
  seesAudit,
  seesMoney,
  seesPeople,
} from './admin-rows.service.js';

const DAY_MS = 86_400_000;
const IST_MS = 5.5 * 3_600_000;
const PAGE = 50;
const OPEN_REPORTS = ['open', 'reviewing'] as const;

/** The IST calendar day of an instant, YYYY-MM-DD. */
const istDay = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
/** The instant an IST calendar day starts. */
const istStart = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - IST_MS);
/** The start of a period of `days` Indian days that ends today. */
const periodStart = (days: number, now = new Date()) =>
  new Date(istStart(istDay(now)).getTime() - (days - 1) * DAY_MS);
const istDate = (column: Prisma.Sql) =>
  Prisma.sql`to_char(${column} + interval '5 hours 30 minutes', 'YYYY-MM-DD')`;
const sales = Prisma.sql`status::text = ANY(${[...SALE_STATUSES]}::text[])`;

/** People who only buy: not deleted, no shop, not staff. */
const CUSTOMER = {
  deletedAt: null,
  sellerProfile: { is: null },
  staffMember: { is: null },
} satisfies Prisma.UserWhereInput;

const byKey = <T extends string>(rows: { _count: { _all: number } }[], key: (r: never) => T) =>
  Object.fromEntries(rows.map((r) => [key(r as never), r._count._all])) as Record<string, number>;

/**
 * The console's dashboard, menu badges, search and reports. Everything is counted from the live
 * tables when asked; nothing is stored or estimated.
 */
@Injectable()
export class AdminInsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rows: AdminRowsService,
    private readonly refunds: RefundsService,
  ) {}

  async counts(role: StaffRole): Promise<AdminCounts> {
    const p = this.prisma;
    const may = (route: Parameters<typeof staffMay>[1]) => staffMay(role, route);
    const now = new Date();
    const people = seesPeople(role);
    const [
      sellers,
      orders,
      disputes,
      toApprove,
      notSent,
      kyc,
      products,
      reels,
      reported,
      reports,
      grievances,
      late,
      settlements,
      issues,
      proposals,
      collections,
    ] = await Promise.all([
      p.sellerProfile.groupBy({ by: ['status'], _count: { _all: true } }),
      p.order.groupBy({ by: ['status'], _count: { _all: true } }),
      p.dispute.groupBy({ by: ['status'], _count: { _all: true } }),
      p.refundRequest.count({ where: { kind: 'staff', status: 'requested' } }),
      this.refunds.waiting(),
      may('GET /admin/kyc')
        ? p.sellerKyc.groupBy({ by: ['status'], _count: { _all: true } })
        : null,
      may('GET /admin/products')
        ? p.product.groupBy({ by: ['moderationStatus'], _count: { _all: true } })
        : null,
      may('GET /admin/reels')
        ? Promise.all([
            p.reel.groupBy({
              by: ['moderationStatus'],
              where: { deletedAt: null },
              _count: { _all: true },
            }),
            p.reel.count({ where: { deletedAt: { not: null } } }),
            p.reel.count({
              where: { deletedAt: null, moderationStatus: 'pending', needsReview: true },
            }),
          ])
        : null,
      may('GET /admin/reels')
        ? p.report.groupBy({
            by: ['targetId'],
            where: { targetType: 'reel', status: { in: [...OPEN_REPORTS] } },
          })
        : [],
      may('GET /admin/reports')
        ? p.report.groupBy({ by: ['status'], _count: { _all: true } })
        : null,
      people ? p.grievance.groupBy({ by: ['status'], _count: { _all: true } }) : null,
      people
        ? p.grievance.count({
            where: {
              OR: [
                { status: 'open', acknowledgeBy: { lt: now } },
                { status: 'acknowledged', resolveBy: { lt: now } },
              ],
            },
          })
        : 0,
      seesMoney(role)
        ? p.settlementBatch.groupBy({
            by: ['status'],
            _count: { _all: true },
            _sum: { netPaise: true },
          })
        : null,
      may('GET /admin/reconciliation')
        ? p.reconciliationIssue.count({ where: { resolvedAt: null } })
        : null,
      may('GET /admin/commission')
        ? p.commissionRuleProposal.count({ where: { status: 'pending' } })
        : null,
      may('GET /admin/collections')
        ? p.collection.count({ where: { deletedAt: null, moderationStatus: 'pending' } })
        : null,
    ]);
    const status = (r: { status: string }) => r.status;
    const moderation = (r: { moderationStatus: string }) => r.moderationStatus;
    return {
      sellers: byKey(sellers, status),
      orders: byKey(orders, status),
      disputes: byKey(disputes, status),
      refunds: { toApprove, notSent: notSent.length },
      kyc: kyc && byKey(kyc, status),
      products: products && byKey(products, moderation),
      reels: reels && {
        ...byKey(reels[0], moderation),
        deleted: reels[1],
        waiting: reels[2],
        reported: reported.length,
      },
      collections: collections === null ? null : { waiting: collections },
      reports: reports && byKey(reports, status),
      grievances: grievances && { ...byKey(grievances, status), late },
      settlements:
        settlements &&
        Object.fromEntries(
          settlements.map((s) => [
            s.status,
            { count: s._count._all, netPaise: paise(s._sum.netPaise) },
          ]),
        ),
      reconciliation: issues === null ? null : { open: issues },
      commissionProposals: proposals,
    };
  }

  async overview(role: StaffRole, days: number, now = new Date()): Promise<AdminOverview> {
    const p = this.prisma;
    const people = seesPeople(role);
    const money = seesMoney(role);
    const from = periodStart(days, now);
    const before = new Date(from.getTime() - days * DAY_MS);
    const statuses = { in: [...SALE_STATUSES] };

    const daily = (table: Prisma.Sql, where: Prisma.Sql) => p.$queryRaw<
      { day: string; n: number }[]
    >`
      SELECT ${istDate(Prisma.sql`created_at`)} AS day, count(*)::int AS n
      FROM ${table} WHERE created_at >= ${before}::timestamp AND ${where} GROUP BY 1`;
    const customer = Prisma.sql`deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM seller_profiles s WHERE s.user_id = users.id)
      AND NOT EXISTS (SELECT 1 FROM staff_members m WHERE m.user_id = users.id)`;

    const [
      customers,
      makers,
      activeProducts,
      saleTotals,
      openOrders,
      done,
      orderDays,
      commissionDays,
      customerDays,
      makerDays,
      categories,
      byStatus,
      recentOrders,
      newMakers,
      newProducts,
      kyc,
      grievances,
      activity,
    ] = await Promise.all([
      people ? p.user.count({ where: CUSTOMER }) : null,
      p.sellerProfile.count(),
      p.product.count({ where: { status: 'active', moderationStatus: 'live' } }),
      p.order.aggregate({
        where: { status: statuses },
        _count: { _all: true },
        _sum: { totalPaise: true },
      }),
      p.order.count({ where: { status: { in: [...OPEN_ORDER_STATUSES] } } }),
      p.order.aggregate({
        where: { status: { in: ['completed', 'partially_refunded'] } },
        _sum: { commissionPaise: true },
      }),
      p.$queryRaw<{ day: string; n: number; total: bigint }[]>`
        SELECT ${istDate(Prisma.sql`created_at`)} AS day, count(*)::int AS n,
               sum(total_paise)::bigint AS total
        FROM orders WHERE created_at >= ${before}::timestamp AND ${sales} GROUP BY 1`,
      // Earned on the day an order is completed, not the day it is placed.
      money
        ? p.$queryRaw<{ day: string; n: bigint }[]>`
            SELECT ${istDate(Prisma.sql`completed_at`)} AS day, sum(commission_paise)::bigint AS n
            FROM orders
            WHERE completed_at >= ${before}::timestamp
              AND status IN ('completed', 'partially_refunded')
            GROUP BY 1`
        : [],
      people ? daily(Prisma.sql`users`, customer) : [],
      daily(Prisma.sql`seller_profiles`, Prisma.sql`true`),
      p.$queryRaw<{ id: string | null; name: string | null; items: number; total: bigint }[]>`
        SELECT c.id, c.name_en AS name, sum(i.quantity)::int AS items,
               sum(i.line_total_paise)::bigint AS total
        FROM orders o
        JOIN order_items i ON i.order_id = o.id
        JOIN products pr ON pr.id = i.product_id
        LEFT JOIN categories c ON c.id = pr.category_id
        WHERE o.created_at >= ${from}::timestamp AND o.status::text = ANY(${[...SALE_STATUSES]}::text[])
        GROUP BY 1, 2 ORDER BY total DESC LIMIT 8`,
      p.order.groupBy({
        by: ['status'],
        where: { createdAt: { gte: from }, status: { not: 'draft' } },
        _count: { _all: true },
      }),
      this.rows.orders(role, {
        where: { status: { not: 'draft' } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 6,
      }),
      this.rows.sellers(role, { orderBy: { id: 'desc' }, take: 5 }),
      staffMay(role, 'GET /admin/products')
        ? this.rows.products({
            where: {
              status: 'active',
              moderationStatus: { in: ['live', 'held', 'pending'] },
              media: { some: {} },
            },
            orderBy: { id: 'desc' },
            take: 12,
          })
        : null,
      staffMay(role, 'GET /admin/kyc')
        ? p.sellerKyc.findMany({
            where: { status: { in: ['submitted', 'in_review'] } },
            orderBy: { submittedAt: 'asc' },
            take: 5,
            select: { sellerId: true, submittedAt: true },
          })
        : null,
      people
        ? p.grievance.findMany({
            where: { status: { in: ['open', 'acknowledged'] } },
            orderBy: { createdAt: 'asc' },
            take: 5,
          })
        : null,
      seesAudit(role)
        ? p.adminAuditLog.findMany({
            // Changes only: opened pages would push them out of this short list.
            where: { NOT: { action: { endsWith: '.view' } } },
            orderBy: { id: 'desc' },
            take: 8,
          })
        : null,
    ]);

    const orderBy = new Map(orderDays.map((d) => [d.day, d]));
    const commissionBy = new Map(commissionDays.map((d) => [d.day, d.n]));
    const customerBy = new Map(customerDays.map((d) => [d.day, d.n]));
    const makerBy = new Map(makerDays.map((d) => [d.day, d.n]));
    const all: AdminDay[] = Array.from({ length: days * 2 }, (_, i) => {
      const day = istDay(new Date(before.getTime() + i * DAY_MS));
      const o = orderBy.get(day);
      return {
        day,
        orders: o?.n ?? 0,
        customers: customerBy.get(day) ?? 0,
        makers: makerBy.get(day) ?? 0,
        salesPaise: money ? paise(o?.total) : null,
        commissionPaise: money ? paise(commissionBy.get(day)) : null,
      };
    });
    const sum = (part: AdminDay[]) => ({
      orders: part.reduce((a, d) => a + d.orders, 0),
      customers: part.reduce((a, d) => a + d.customers, 0),
      makers: part.reduce((a, d) => a + d.makers, 0),
      salesPaise: money ? part.reduce((a, d) => a + (d.salesPaise ?? 0), 0) : null,
    });
    const shops = await this.rows.shops((kyc ?? []).map((k) => k.sellerId));
    return {
      days,
      totals: {
        customers,
        makers,
        activeProducts,
        orders: saleTotals._count._all,
        openOrders,
        salesPaise: money ? paise(saleTotals._sum.totalPaise) : null,
        commissionPaise: money ? paise(done._sum.commissionPaise) : null,
      },
      period: sum(all.slice(days)),
      previous: sum(all.slice(0, days)),
      series: all.slice(days),
      categories: categories.map((c) => ({
        id: c.id,
        nameEn: c.name ?? 'No category',
        items: c.items,
        salesPaise: money ? paise(c.total) : null,
      })),
      statuses: byStatus
        .map((s) => ({ status: s.status, count: s._count._all }))
        .sort((a, b) => b.count - a.count),
      recentOrders,
      newMakers,
      newProducts,
      kycWaiting:
        kyc &&
        kyc.flatMap((k) => {
          const shop = shops.get(k.sellerId);
          return shop ? [{ sellerId: k.sellerId, shop, submittedAt: iso(k.submittedAt) }] : [];
        }),
      grievances:
        grievances &&
        grievances.map((g) => ({
          id: g.id,
          ticket: g.ticket,
          category: g.category,
          status: g.status,
          dueAt: (g.status === 'open' ? g.acknowledgeBy : g.resolveBy).toISOString(),
        })),
      activity: activity && (await this.rows.audit(activity)),
    };
  }

  /** Finds orders, shops, people, products and grievance tickets, five of each. */
  async search(role: StaffRole, q: string): Promise<AdminSearchResults> {
    const p = this.prisma;
    const people = seesPeople(role);
    const has = { contains: q, mode: 'insensitive' as const };
    const digits = q.replace(/\D/g, '');
    const [orders, sellers, users, products, grievances] = await Promise.all([
      p.order.findMany({
        where: { code: has },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, code: true, status: true, totalPaise: true },
      }),
      p.sellerProfile.findMany({
        where: { OR: [{ handle: has }, { businessName: has }] },
        orderBy: { id: 'desc' },
        take: 5,
        select: { id: true, status: true },
      }),
      people
        ? p.user.findMany({
            where: {
              deletedAt: null,
              OR: [{ name: has }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])],
            },
            orderBy: { id: 'desc' },
            take: 5,
            select: { id: true, name: true, phone: true },
          })
        : null,
      staffMay(role, 'GET /admin/products')
        ? this.rows.products({
            where: { OR: [{ title: has }, { titleTa: has }] },
            orderBy: { id: 'desc' },
            take: 5,
          })
        : null,
      people
        ? p.grievance.findMany({
            where: { ticket: has },
            take: 5,
            select: { id: true, ticket: true, status: true },
          })
        : null,
    ]);
    const shops = await this.rows.shops(sellers.map((s) => s.id));
    return {
      orders: orders.map((o) => ({ ...o, totalPaise: paise(o.totalPaise) })),
      sellers: sellers.flatMap((s) => {
        const shop = shops.get(s.id);
        return shop ? [{ ...shop, status: s.status }] : [];
      }),
      users,
      products:
        products &&
        products.map((x) => ({
          id: x.id,
          title: x.title,
          photoUrl: x.photoUrl,
          shop: x.shop.businessName,
        })),
      grievances,
    };
  }

  async reconciliationSummary(): Promise<AdminReconciliationSummary> {
    const [runs, open, resolved] = await Promise.all([
      this.prisma.reconciliationRun.findMany({ orderBy: { day: 'desc' }, take: 14 }),
      this.prisma.reconciliationIssue.groupBy({
        by: ['kind'],
        where: { resolvedAt: null },
        _count: { _all: true },
      }),
      this.prisma.reconciliationIssue.count({ where: { resolvedAt: { not: null } } }),
    ]);
    return {
      runs: runs.map((r) => ({
        day: r.day.toISOString().slice(0, 10),
        items: r.items,
        issues: r.issues,
        finishedAt: iso(r.finishedAt),
      })),
      openByKind: open.map((o) => ({ kind: o.kind, count: o._count._all })),
      resolved,
    };
  }

  /** Razorpay's settlement lines; one is matched when no open problem is about it. */
  async reconciliationItems(
    type?: string,
    cursor?: string,
  ): Promise<{ items: AdminReconciliationItem[]; nextCursor: string | null }> {
    const rows = await this.prisma.reconciliationItem.findMany({
      where: { ...(type ? { type } : {}), ...(cursor ? { id: { lt: cursor } } : {}) },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
    });
    const items = rows.slice(0, PAGE);
    const bad = new Set(
      (
        await this.prisma.reconciliationIssue.findMany({
          where: { resolvedAt: null, entityId: { in: items.map((i) => i.entityId) } },
          select: { entityId: true },
        })
      ).map((i) => i.entityId),
    );
    return {
      items: items.map((i) => ({
        id: i.id,
        entityId: i.entityId,
        type: i.type,
        amountPaise: paise(i.amountPaise),
        feePaise: paise(i.feePaise),
        taxPaise: paise(i.taxPaise),
        settled: i.settled,
        day: i.day.toISOString().slice(0, 10),
        matched: !bad.has(i.entityId),
      })),
      nextCursor: rows.length > PAGE ? items[items.length - 1]!.id : null,
    };
  }

  /** Commission recorded on each maker's completed orders in the last `days` days. */
  async commissionByMaker(
    days: number,
  ): Promise<{ items: AdminMakerCommission[]; totalPaise: number }> {
    const groups = await this.prisma.order.groupBy({
      by: ['sellerId'],
      where: {
        status: { in: ['completed', 'partially_refunded'] },
        completedAt: { gte: periodStart(days) },
      },
      _count: { _all: true },
      _sum: { subtotalPaise: true, commissionPaise: true },
      orderBy: { _sum: { commissionPaise: 'desc' } },
    });
    const top = groups.slice(0, 50);
    const shops = await this.rows.shops(top.map((g) => g.sellerId));
    return {
      // Every maker counts here, also those below the first 50.
      totalPaise: groups.reduce((a, g) => a + paise(g._sum.commissionPaise), 0),
      items: top.flatMap((g) => {
        const shop = shops.get(g.sellerId);
        return shop
          ? [
              {
                shop,
                orders: g._count._all,
                itemsPaise: paise(g._sum.subtotalPaise),
                commissionPaise: paise(g._sum.commissionPaise),
              },
            ]
          : [];
      }),
    };
  }

  async staff(): Promise<{ items: AdminStaffRow[] }> {
    const rows = await this.prisma.staffMember.findMany({
      // Employees without a marketplace role are on the People pages.
      where: { role: { not: null } },
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
      include: {
        user: { select: { name: true, phone: true } },
        mfa: { select: { confirmedAt: true } },
        sessions: { orderBy: { lastSeenAt: 'desc' }, take: 1, select: { lastSeenAt: true } },
      },
    });
    const names = await this.rows.staffNames(rows.map((r) => r.grantedById));
    return {
      items: rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        name: r.user.name,
        phone: r.user.phone,
        role: r.role!,
        active: r.active,
        authenticator: !!r.mfa?.confirmedAt,
        createdAt: r.createdAt.toISOString(),
        grantedByName: r.grantedById ? (names.get(r.grantedById) ?? null) : null,
        lastSeenAt: iso(r.sessions[0]?.lastSeenAt),
      })),
    };
  }
}
