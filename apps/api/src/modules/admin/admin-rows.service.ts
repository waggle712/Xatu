import { Injectable } from '@nestjs/common';
import {
  type AdminAuditRow,
  type AdminOrderRow,
  type AdminPersonRef,
  type AdminProductRow,
  type AdminSellerRow,
  type AdminShopRef,
  type StaffRole,
  staffMay,
  type ReportTargetRow,
} from '@xatu/shared';
import type { AdminAuditLog, OrderStatus, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MediaService } from '../media/media.service.js';

/** Paid and not cancelled or fully refunded: what "sales" and "paid orders" count. */
export const SALE_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'completed',
  'in_dispute',
  'partially_refunded',
] as const satisfies readonly OrderStatus[];
/** Being worked on by the maker right now. */
export const OPEN_ORDER_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
] as const satisfies readonly OrderStatus[];

export const paise = (v: bigint | null | undefined) => Number(v ?? 0n);
export const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const uniq = (ids: (string | null | undefined)[]) => [
  ...new Set(ids.filter((x): x is string => !!x)),
];

/** May this role see who the customers are (names, phone numbers, addresses)? */
export const seesPeople = (role: StaffRole) => staffMay(role, 'GET /admin/users');
/** May this role see totals of money (sales, commission, payouts)? */
export const seesMoney = (role: StaffRole) => staffMay(role, 'GET /admin/settlements');
export const seesAudit = (role: StaffRole) => staffMay(role, 'GET /admin/audit');

const orderInclude = {
  items: {
    orderBy: { createdAt: 'asc' as const },
    select: { titleSnapshot: true, productId: true },
  },
  payments: { orderBy: { createdAt: 'desc' as const }, take: 1, select: { status: true } },
} satisfies Prisma.OrderInclude;

/**
 * Builds the rows the staff console shows, with real photos and names, for any staff list.
 * Read-only, and the same documented exception as AdminConsoleService (staff lists read other
 * modules' tables). Every caller passes the role: what it may not see comes back as null.
 */
@Injectable()
export class AdminRowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  /** Small photo links by media id (only published images; anything else is missing). */
  private async thumbs(ids: string[]): Promise<Map<string, string>> {
    const images = await this.media.imagesFor(uniq(ids));
    return new Map([...images].map(([id, i]) => [id, i.urls.thumb]));
  }

  async shops(ids: string[]): Promise<Map<string, AdminShopRef>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.sellerProfile.findMany({
      where: { id: { in: uniq(ids) } },
      select: { id: true, handle: true, businessName: true, coverMediaId: true },
    });
    const photos = await this.thumbs(uniq(rows.map((r) => r.coverMediaId)));
    return new Map(
      rows.map((r) => [
        r.id,
        {
          id: r.id,
          handle: r.handle,
          businessName: r.businessName,
          photoUrl: r.coverMediaId ? (photos.get(r.coverMediaId) ?? null) : null,
        },
      ]),
    );
  }

  /** First photo of each product. */
  async productPhotos(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.productMedia.findMany({
      where: { productId: { in: uniq(ids) } },
      orderBy: { position: 'asc' },
      select: { productId: true, mediaId: true },
    });
    const first = new Map<string, string>();
    for (const r of rows) if (!first.has(r.productId)) first.set(r.productId, r.mediaId);
    const photos = await this.thumbs([...first.values()]);
    return new Map(
      [...first].flatMap(([productId, mediaId]) => {
        const url = photos.get(mediaId);
        return url ? [[productId, url] as const] : [];
      }),
    );
  }

  /** People by user id; names and phones only for roles that may open the customer list. */
  async people(role: StaffRole, ids: (string | null)[]): Promise<Map<string, AdminPersonRef>> {
    const wanted = uniq(ids);
    if (wanted.length === 0) return new Map();
    if (!seesPeople(role))
      return new Map(wanted.map((id) => [id, { id, name: null, phone: null }]));
    const rows = await this.prisma.user.findMany({
      where: { id: { in: wanted } },
      select: { id: true, name: true, phone: true },
    });
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** Staff names (for "who did this"); staff see each other's names, not phone numbers. */
  async staffNames(ids: (string | null)[]): Promise<Map<string, string>> {
    const wanted = uniq(ids);
    if (wanted.length === 0) return new Map();
    const rows = await this.prisma.user.findMany({
      where: { id: { in: wanted } },
      select: { id: true, name: true, employee: { select: { name: true } } },
    });
    return new Map(
      rows.flatMap((r) => {
        const name = r.employee?.name ?? r.name;
        return name ? [[r.id, name] as const] : [];
      }),
    );
  }

  async orders(
    role: StaffRole,
    args: Pick<Prisma.OrderFindManyArgs, 'where' | 'orderBy' | 'take' | 'cursor' | 'skip'>,
  ): Promise<(AdminOrderRow & { buyerId: string; sellerId: string })[]> {
    const rows = await this.prisma.order.findMany({ ...args, include: orderInclude });
    const [shops, people, photos] = await Promise.all([
      this.shops(rows.map((r) => r.sellerId)),
      this.people(
        role,
        rows.map((r) => r.buyerId),
      ),
      this.productPhotos(rows.flatMap((r) => r.items.slice(0, 1).map((i) => i.productId))),
    ]);
    return rows.map((r) => {
      const first = r.items[0];
      return {
        id: r.id,
        code: r.code,
        status: r.status,
        totalPaise: paise(r.totalPaise),
        fulfilmentMode: r.fulfilmentMode,
        createdAt: r.createdAt.toISOString(),
        buyerId: r.buyerId,
        sellerId: r.sellerId,
        buyer: people.get(r.buyerId) ?? { id: r.buyerId, name: null, phone: null },
        shop: shops.get(r.sellerId) ?? unknownShop(r.sellerId),
        item: first
          ? {
              title: first.titleSnapshot,
              photoUrl: photos.get(first.productId) ?? null,
              more: r.items.length - 1,
            }
          : null,
        paymentStatus: r.payments[0]?.status ?? null,
      };
    });
  }

  async sellers(
    role: StaffRole,
    args: Pick<Prisma.SellerProfileFindManyArgs, 'where' | 'orderBy' | 'take'>,
  ): Promise<AdminSellerRow[]> {
    const rows = await this.prisma.sellerProfile.findMany({
      ...args,
      include: { user: { select: { name: true } }, category: { select: { nameEn: true } } },
    });
    const ids = rows.map((r) => r.id);
    const [shops, products, orders] = await Promise.all([
      this.shops(ids),
      this.prisma.product.groupBy({
        by: ['sellerId'],
        where: { sellerId: { in: ids }, status: { in: ['active', 'paused'] } },
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ['sellerId'],
        where: { sellerId: { in: ids }, status: { in: [...SALE_STATUSES] } },
        _count: { _all: true },
      }),
    ]);
    const productCount = new Map(products.map((p) => [p.sellerId, p._count._all]));
    const orderCount = new Map(orders.map((o) => [o.sellerId, o._count._all]));
    return rows.map((r) => ({
      id: r.id,
      handle: r.handle,
      businessName: r.businessName,
      ownerName: seesPeople(role) ? r.user.name : null,
      areaName: r.areaName,
      city: r.city,
      status: r.status,
      verificationStatus: r.verificationStatus,
      payoutsHeldAt: iso(r.payoutsHeldAt),
      payoutsHeldReason: r.payoutsHeldReason,
      createdAt: r.createdAt.toISOString(),
      photoUrl: shops.get(r.id)?.photoUrl ?? null,
      categoryName: r.category?.nameEn ?? null,
      productCount: productCount.get(r.id) ?? 0,
      orderCount: orderCount.get(r.id) ?? 0,
    }));
  }

  async products(
    args: Pick<Prisma.ProductFindManyArgs, 'where' | 'orderBy' | 'take'>,
  ): Promise<AdminProductRow[]> {
    const rows = await this.prisma.product.findMany({
      ...args,
      include: {
        category: { select: { nameEn: true } },
        variants: { where: { deletedAt: null }, select: { pricePaise: true } },
      },
    });
    const [shops, photos] = await Promise.all([
      this.shops(rows.map((r) => r.sellerId)),
      this.productPhotos(rows.map((r) => r.id)),
    ]);
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      sellerId: r.sellerId,
      status: r.status,
      moderationStatus: r.moderationStatus,
      updatedAt: r.updatedAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      photoUrl: photos.get(r.id) ?? null,
      shop: shops.get(r.sellerId) ?? unknownShop(r.sellerId),
      categoryName: r.category?.nameEn ?? null,
      fromPaise: r.variants.length ? Math.min(...r.variants.map((v) => paise(v.pricePaise))) : null,
    }));
  }

  /** What each report is about: a name and a photo to recognise it by. */
  async reportTargets(
    role: StaffRole,
    reports: { targetType: string; targetId: string }[],
  ): Promise<Map<string, ReportTargetRow>> {
    const ids = (type: string) =>
      uniq(reports.filter((r) => r.targetType === type).map((r) => r.targetId));
    const [products, shops, reels, reviews, chats, comments, people] = await Promise.all([
      this.products({ where: { id: { in: ids('product') } } }),
      this.shops(ids('seller')),
      this.prisma.reel.findMany({
        where: { id: { in: ids('reel') } },
        select: {
          id: true,
          caption: true,
          coverMediaId: true,
          seller: { select: { businessName: true } },
        },
      }),
      this.prisma.review.findMany({
        where: { id: { in: ids('review') } },
        select: { id: true, body: true, rating: true, seller: { select: { businessName: true } } },
      }),
      // Only which shop: opening the chat itself is audited (ReportsService.conversationForStaff).
      this.prisma.shopConversation.findMany({
        where: { id: { in: ids('conversation') } },
        select: { id: true, sellerId: true },
      }),
      this.prisma.reelComment.findMany({
        where: { id: { in: ids('reel_comment') } },
        select: {
          id: true,
          body: true,
          reelId: true,
          reel: { select: { seller: { select: { businessName: true } } } },
        },
      }),
      this.people(role, ids('user')),
    ]);
    const [covers, chatShops] = await Promise.all([
      this.reelCovers(reels.map((r) => r.coverMediaId)),
      this.shops(uniq(chats.map((c) => c.sellerId))),
    ]);
    return new Map<string, ReportTargetRow>([
      ...products.map(
        (p) =>
          [
            p.id,
            { title: p.title ?? 'No title', detail: p.shop.businessName, photoUrl: p.photoUrl },
          ] as const,
      ),
      ...[...shops.values()].map(
        (s) =>
          [s.id, { title: s.businessName, detail: `@${s.handle}`, photoUrl: s.photoUrl }] as const,
      ),
      ...reels.map(
        (r) =>
          [
            r.id,
            {
              title: r.caption || 'Reel without a caption',
              detail: r.seller.businessName,
              photoUrl: covers.get(r.coverMediaId) ?? null,
            },
          ] as const,
      ),
      ...reviews.map(
        (r) =>
          [
            r.id,
            {
              title: r.body ?? 'Rating without words',
              detail: `${r.rating} of 5 for ${r.seller.businessName}`,
              photoUrl: null,
            },
          ] as const,
      ),
      ...comments.map(
        (c) =>
          [
            c.id,
            {
              title: c.body || 'Comment deleted',
              detail: `Under a reel by ${c.reel.seller.businessName}`,
              photoUrl: null,
              reelId: c.reelId,
            },
          ] as const,
      ),
      ...chats.map(
        (c) =>
          [
            c.id,
            {
              title: `Chat with ${chatShops.get(c.sellerId)?.businessName ?? 'a shop'}`,
              detail: null,
              photoUrl: null,
            },
          ] as const,
      ),
      ...[...people.values()].map(
        (p) => [p.id, { title: p.name ?? 'No name', detail: p.phone, photoUrl: null }] as const,
      ),
    ]);
  }

  /** Reel covers for staff: held and removed reels are private, so theirs are short-lived links. */
  async reelCovers(mediaIds: string[]): Promise<Map<string, string>> {
    const [live, hidden] = await Promise.all([
      this.media.imagesFor(mediaIds),
      this.media.privateCoverUrls(mediaIds),
    ]);
    return new Map([...hidden, ...[...live].map(([id, i]) => [id, i.urls.card] as const)]);
  }

  async audit(rows: AdminAuditLog[]): Promise<AdminAuditRow[]> {
    const names = await this.staffNames(rows.map((r) => r.adminId));
    return rows.map((r) => ({
      id: r.id,
      adminId: r.adminId,
      adminName: names.get(r.adminId) ?? null,
      action: r.action,
      targetType: r.targetType,
      targetId: r.targetId,
      before: r.before,
      after: r.after,
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /**
   * Staff actions on one thing, newest first; null for roles without the audit log. Page views
   * are left out here: the audit log page has them.
   */
  async history(role: StaffRole, targetId: string): Promise<AdminAuditRow[] | null> {
    if (!seesAudit(role)) return null;
    return this.audit(
      await this.prisma.adminAuditLog.findMany({
        where: { targetId, NOT: { action: { endsWith: '.view' } } },
        orderBy: { id: 'desc' },
        take: 20,
      }),
    );
  }
}

const unknownShop = (id: string): AdminShopRef => ({
  id,
  handle: '',
  businessName: '',
  photoUrl: null,
});
