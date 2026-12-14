import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type CreateGroupOrder,
  formatPaise,
  GROUP_MAX_MEMBERS,
  GROUP_MAX_OPEN_DAYS,
  GROUP_MIN_OPEN_MINUTES,
  GROUP_PREP_HOURS,
  type GroupMetrics,
  type GroupOrderView,
  type SellerGroupOrderView,
} from '@xatu/shared';
import { AnalyticsService } from '../../analytics/analytics.service.js';
import { AppError } from '../../common/errors.js';
import { paiseToNumber } from '../../common/money.js';
import type { OrderStatus } from '../../generated/prisma/client.js';
import type { OutboxMessage } from '../../outbox/outbox.relay.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { FlagsService } from '../flags/flags.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { groupIdFromToken, groupShareUrl, groupToken } from './group-link.js';
import { OrdersService } from './orders.service.js';
import { slotsFor } from './pickup.js';

/** Member orders that count toward the maker's combined order. */
const LIVE: OrderStatus[] = [
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'completed',
  'in_dispute',
  'partially_refunded',
];
const MAX_OPEN_PER_ORGANISER = 3;
const HOUR_MS = 3_600_000;

const SLOT_LABEL = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const IST_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

const notFound = () =>
  new AppError('group_not_found', 'This group order link is not valid.', HttpStatus.NOT_FOUND);
const closed = () =>
  new AppError('group_closed', 'This group order has closed.', HttpStatus.CONFLICT);

type SellerAction = 'accept' | 'preparing' | 'ready' | 'reject';

/**
 * Order Together (prompt 29). Owns group_orders and group_order_members. MONEY: a group never
 * holds or moves money. Every member pays for their own ordinary order (OrdersService); the group
 * decides only when the maker sees those orders (at the close) and, through the ordinary cancel
 * paths, who is refunded.
 */
@Injectable()
export class GroupOrdersService {
  private readonly logger = new Logger(GroupOrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FlagsService,
    private readonly profiles: ProfilesService,
    private readonly orders: OrdersService,
    private readonly notifications: NotificationsService,
    private readonly analytics: AnalyticsService,
  ) {}

  /** Pickup times a group closing at `closesAt` can offer (at least 2 h after the close). */
  async slots(userId: string, handle: string, closesAtIso: string) {
    await this.flags.require('group_orders', userId);
    const { shop, closesAt } = await this.checkShopAndClose(userId, handle, closesAtIso);
    return this.slotsAfter(shop.openingHours, closesAt).map((s) => ({
      start: s.start.toISOString(),
      end: s.end.toISOString(),
    }));
  }

  async create(userId: string, input: CreateGroupOrder): Promise<GroupOrderView> {
    await this.flags.require('group_orders', userId);
    const { shop, closesAt } = await this.checkShopAndClose(
      userId,
      input.shopHandle,
      input.closesAt,
    );
    const wanted = new Date(input.pickupSlotStart).getTime();
    const slot = this.slotsAfter(shop.openingHours, closesAt).find(
      (s) => s.start.getTime() === wanted,
    );
    if (!slot) {
      throw new AppError(
        'pickup_slot_unavailable',
        'Pick a pickup time from the list.',
        HttpStatus.CONFLICT,
      );
    }
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const open = await tx.groupOrder.count({ where: { organiserId: userId, status: 'open' } });
      if (open >= MAX_OPEN_PER_ORGANISER) {
        throw new AppError(
          'too_many_open_groups',
          'You already have open group orders. Close one first.',
          HttpStatus.CONFLICT,
        );
      }
      const g = await tx.groupOrder.create({
        data: {
          sellerId: shop.id,
          organiserId: userId,
          title: input.title ?? null,
          closesAt,
          pickupSlotStart: slot.start,
          pickupSlotEnd: slot.end,
          members: { create: { userId } },
        },
      });
      return g.id;
    });
    this.analytics.capture(userId, 'group_order_created', { group_id: id });
    return this.view(userId, id);
  }

  async get(userId: string, token: string): Promise<GroupOrderView> {
    await this.flags.require('group_orders', userId);
    return this.view(userId, this.idOf(token));
  }

  /** Joining is free and safe to repeat; only while open and not full. */
  async join(userId: string, token: string): Promise<GroupOrderView> {
    await this.flags.require('group_orders', userId);
    const id = this.idOf(token);
    const joined = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ status: string; closes_at: Date; seller_id: string }[]>`
        SELECT status, closes_at, seller_id FROM group_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const g = rows[0];
      if (!g) throw notFound();
      const existing = await tx.groupOrderMember.findUnique({
        where: { groupOrderId_userId: { groupOrderId: id, userId } },
      });
      if (existing) return false;
      if (g.status !== 'open' || g.closes_at <= new Date()) throw closed();
      if ((await this.profiles.ownedShopId(userId)) === g.seller_id) {
        throw new AppError(
          'own_shop',
          "You can't join a group order from your own shop.",
          HttpStatus.FORBIDDEN,
        );
      }
      if ((await tx.groupOrderMember.count({ where: { groupOrderId: id } })) >= GROUP_MAX_MEMBERS) {
        throw new AppError('group_full', 'This group order is full.', HttpStatus.CONFLICT);
      }
      await tx.groupOrderMember.create({ data: { groupOrderId: id, userId } });
      return true;
    });
    if (joined) this.analytics.capture(userId, 'group_order_joined', { group_id: id });
    return this.view(userId, id);
  }

  /**
   * The organiser cancels before the close. Paid members are refunded in full (the system
   * cancels their orders); unpaid ones lapse.
   */
  async cancel(userId: string, token: string): Promise<GroupOrderView> {
    await this.flags.require('group_orders', userId);
    const id = this.idOf(token);
    await this.prisma.$transaction(async (tx) => {
      // The row lock makes a payment in flight finish first, or refuse after.
      const rows = await tx.$queryRaw<{ status: string; organiser_id: string }[]>`
        SELECT status, organiser_id FROM group_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const g = rows[0];
      if (!g) throw notFound();
      if (g.organiser_id !== userId) {
        throw new AppError(
          'not_group_organiser',
          'Only the person who started the group can cancel it.',
          HttpStatus.FORBIDDEN,
        );
      }
      if (g.status !== 'open') throw closed();
      await tx.groupOrder.update({ where: { id }, data: { status: 'cancelled' } });
      // Refunds run from the outbox (retried until done), never lost to a crash after this.
      await tx.outboxEvent.create({
        data: { aggregateId: id, topic: 'group.cancelled', payload: { groupId: id } },
      });
    });
    return this.view(userId, id);
  }

  /** The close job: due groups close; unpaid members drop out; the maker hears once. */
  async closeDue(now = new Date(), limit = 100): Promise<number> {
    const due = await this.prisma.groupOrder.findMany({
      where: { status: 'open', closesAt: { lte: now } },
      select: { id: true },
      orderBy: { closesAt: 'asc' },
      take: limit,
    });
    let n = 0;
    for (const { id } of due) {
      try {
        const didClose = await this.prisma.$transaction(async (tx) => {
          const rows = await tx.$queryRaw<{ status: string }[]>`
            SELECT status FROM group_orders WHERE id = ${id}::uuid FOR UPDATE`;
          if (rows[0]?.status !== 'open') return false;
          await tx.groupOrder.update({
            where: { id },
            data: { status: 'closed', closedAt: new Date() },
          });
          // Unpaid orders drop out and the maker hears from the outbox handler (retried).
          await tx.outboxEvent.create({
            data: { aggregateId: id, topic: 'group.closed', payload: { groupId: id } },
          });
          return true;
        });
        if (didClose) n += 1;
      } catch (err) {
        this.logger.error(
          `Group ${id} close failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return n;
  }

  /** `group.closed`: one notice to the maker, one to each paid member. */
  async onClosed(m: OutboxMessage): Promise<void> {
    const id = m.payload.groupId as string;
    const g = await this.prisma.groupOrder.findUnique({
      where: { id },
      include: { seller: { select: { userId: true, businessName: true } } },
    });
    if (!g || g.status !== 'closed') return;
    // Safe to repeat: only orders still awaiting payment are expired.
    await this.orders.expireUnpaidInGroup(id);
    const [orders, dropped] = await Promise.all([
      this.prisma.order.findMany({
        where: { groupOrderId: id, status: { in: LIVE } },
        select: { buyerId: true, totalPaise: true, respondBy: true },
      }),
      this.prisma.order.count({ where: { groupOrderId: id, status: 'expired' } }),
    ]);
    this.analytics.capture(g.organiserId, 'group_order_closed', {
      group_id: id,
      paid_members: orders.length,
      dropped,
    });
    if (orders.length === 0) return;
    const total = orders.reduce((s, o) => s + o.totalPaise, 0n);
    const respondBy = orders.map((o) => o.respondBy).find(Boolean);
    await this.notifications.sendService({
      userId: g.seller.userId,
      template: 'group_closed_for_seller',
      params: {
        count: String(orders.length),
        title: g.title ?? 'Group order',
        total: formatPaise(paiseToNumber(total)),
        time: respondBy ? IST_TIME.format(respondBy) : '',
      },
      dedupeKey: `group_closed_for_seller:${id}`,
    });
    for (const o of orders) {
      await this.notifications.sendService({
        userId: o.buyerId,
        template: 'group_closed_for_member',
        params: { shop: g.seller.businessName, slot: SLOT_LABEL.format(g.pickupSlotStart) },
        dedupeKey: `group_closed_for_member:${id}:${o.buyerId}`,
      });
    }
  }

  /** `group.cancelled`: paid members are refunded in full, then hear why. Safe to repeat. */
  async onCancelled(m: OutboxMessage): Promise<void> {
    const id = m.payload.groupId as string;
    await this.orders.cancelForGroup(id);
    const orders = await this.prisma.order.findMany({
      where: {
        groupOrderId: id,
        events: { some: { toStatus: 'cancelled_by_buyer', note: 'group_cancelled' } },
      },
      select: { id: true, buyerId: true },
    });
    for (const o of orders) {
      await this.notifications.sendService({
        userId: o.buyerId,
        template: 'group_cancelled_for_member',
        params: {},
        dedupeKey: `group_cancelled_for_member:${o.id}`,
      });
    }
  }

  /** The maker's combined order: only once the group has closed. */
  async sellerView(userId: string, id: string): Promise<SellerGroupOrderView> {
    const sellerId = await this.profiles.ownedShopId(userId);
    const g = await this.prisma.groupOrder.findUnique({ where: { id } });
    if (!g || !sellerId || g.sellerId !== sellerId || g.status !== 'closed') {
      throw new AppError('group_not_found', 'Group order not found.', HttpStatus.NOT_FOUND);
    }
    const orders = await this.prisma.order.findMany({
      where: { groupOrderId: id, status: { in: LIVE } },
      include: { items: true },
      orderBy: { createdAt: 'asc' },
    });
    const items = new Map<string, { title: string; label: string | null; quantity: number }>();
    for (const o of orders) {
      for (const i of o.items) {
        const k = i.variantId;
        const cur = items.get(k) ?? {
          title: i.titleSnapshot,
          label: i.variantSnapshot,
          quantity: 0,
        };
        cur.quantity += i.quantity;
        items.set(k, cur);
      }
    }
    const respondBy = orders
      .map((o) => o.respondBy)
      .filter((d): d is Date => !!d)
      .sort((a, b) => a.getTime() - b.getTime())[0];
    return {
      id: g.id,
      title: g.title,
      status: g.status,
      closesAt: g.closesAt.toISOString(),
      pickupSlot: { start: g.pickupSlotStart.toISOString(), end: g.pickupSlotEnd.toISOString() },
      orders: orders.length,
      totalPaise: paiseToNumber(orders.reduce((s, o) => s + o.totalPaise, 0n)),
      items: [...items.values()],
      memberOrders: orders.map((o) => ({
        id: o.id,
        code: o.code,
        status: o.status,
        totalPaise: paiseToNumber(o.totalPaise),
      })),
      respondBy: respondBy?.toISOString() ?? null,
    };
  }

  /**
   * One tap for the whole group: the same action on every member order that can take it.
   * Each is the ordinary compare-and-set action (refunds on reject included).
   */
  async sellerAct(
    userId: string,
    id: string,
    action: SellerAction,
    reason?: Parameters<OrdersService['reject']>[2],
  ): Promise<SellerGroupOrderView> {
    const view = await this.sellerView(userId, id);
    const from: Record<SellerAction, OrderStatus[]> = {
      accept: ['placed'],
      reject: ['placed'],
      preparing: ['accepted'],
      ready: ['preparing'],
    };
    let done = 0;
    for (const o of view.memberOrders) {
      if (!from[action].includes(o.status as OrderStatus)) continue;
      try {
        if (action === 'accept') await this.orders.accept(userId, o.id);
        if (action === 'reject') await this.orders.reject(userId, o.id, reason ?? 'other');
        if (action === 'preparing') await this.orders.markPreparing(userId, o.id);
        if (action === 'ready') await this.orders.markReady(userId, o.id);
        done += 1;
      } catch (err) {
        // Changed in the meantime (the buyer cancelled, the deadline passed): skip that one.
        if (!(err instanceof AppError && err.code === 'invalid_order_status')) throw err;
      }
    }
    if (done === 0) {
      throw new AppError(
        'invalid_order_status',
        'None of the orders in this group can take that step now.',
        HttpStatus.CONFLICT,
      );
    }
    return this.sellerView(userId, id);
  }

  async metrics(days: number): Promise<GroupMetrics> {
    const since = new Date(Date.now() - days * 86_400_000);
    const groups = await this.prisma.groupOrder.findMany({
      where: { createdAt: { gte: since } },
      select: { status: true, _count: { select: { orders: { where: { status: { in: LIVE } } } } } },
    });
    const closedGroups = groups.filter((g) => g.status === 'closed');
    const paid = closedGroups.map((g) => g._count.orders);
    const memberOrders = paid.reduce((s, n) => s + n, 0);
    return {
      days,
      created: groups.length,
      closed: closedGroups.length,
      closedWithTwoPlus: paid.filter((n) => n >= 2).length,
      averagePaidMembers: closedGroups.length
        ? Math.round((memberOrders / closedGroups.length) * 10) / 10
        : 0,
      memberOrders,
    };
  }

  /** For the web link preview: no members, no counts. Null when the link isn't ours. */
  async publicPreview(token: string) {
    const id = groupIdFromToken(token);
    if (!id || !(await this.flags.isOn('group_orders'))) return null;
    const g = await this.prisma.groupOrder.findUnique({
      where: { id },
      include: { seller: { select: { businessName: true } } },
    });
    if (!g || g.status === 'cancelled') return null;
    return {
      shopName: g.seller.businessName,
      title: g.title,
      closesAt: g.closesAt,
      open: g.status === 'open' && g.closesAt > new Date(),
    };
  }

  // ──────────────────────────────────────────────────────────────────────────

  private idOf(token: string): string {
    const id = groupIdFromToken(token);
    if (!id) throw notFound();
    return id;
  }

  private slotsAfter(hours: Parameters<typeof slotsFor>[0], closesAt: Date) {
    return slotsFor(
      hours,
      [{ leadTimeDays: 0 }],
      new Date(closesAt.getTime() + GROUP_PREP_HOURS * HOUR_MS),
    );
  }

  private async checkShopAndClose(userId: string, handle: string, closesAtIso: string) {
    const sellerId = await this.profiles.shopIdByHandle(handle);
    const shop = sellerId ? await this.profiles.shopForOrder(sellerId) : null;
    if (!shop || !shop.acceptingOrders || !shop.offeredModes.includes('pickup')) {
      throw new AppError(
        'shop_unavailable',
        "This maker isn't taking pickup orders right now.",
        HttpStatus.CONFLICT,
      );
    }
    if (shop.ownerUserId === userId) {
      throw new AppError(
        'own_shop',
        "You can't start a group order from your own shop.",
        HttpStatus.FORBIDDEN,
      );
    }
    const closesAt = new Date(closesAtIso);
    const ahead = closesAt.getTime() - Date.now();
    if (
      Number.isNaN(ahead) ||
      ahead < GROUP_MIN_OPEN_MINUTES * 60_000 ||
      ahead > GROUP_MAX_OPEN_DAYS * 86_400_000
    ) {
      throw new AppError(
        'group_close_time_invalid',
        `Pick a close time between ${GROUP_MIN_OPEN_MINUTES} minutes and ${GROUP_MAX_OPEN_DAYS} days from now.`,
        HttpStatus.BAD_REQUEST,
      );
    }
    return { shop, closesAt };
  }

  private async view(userId: string, id: string): Promise<GroupOrderView> {
    const g = await this.prisma.groupOrder.findUnique({
      where: { id },
      include: {
        seller: { select: { handle: true, businessName: true, areaName: true } },
        organiser: { select: { name: true } },
        members: { select: { userId: true, orderId: true } },
      },
    });
    if (!g) throw notFound();
    const me = g.members.find((m) => m.userId === userId);
    const paidMembers = await this.prisma.order.count({
      where: { groupOrderId: id, status: { in: LIVE } },
    });
    return {
      id: g.id,
      token: groupToken(g.id),
      shareUrl: groupShareUrl(g.id),
      title: g.title,
      status: g.status,
      organiserName: (g.organiser.name ?? '').trim().split(/\s+/)[0] || 'Someone',
      isOrganiser: g.organiserId === userId,
      isMember: !!me,
      shop: g.seller,
      closesAt: g.closesAt.toISOString(),
      pickupSlot: { start: g.pickupSlotStart.toISOString(), end: g.pickupSlotEnd.toISOString() },
      members: g.members.length,
      paidMembers,
      myOrderId: me?.orderId ?? null,
    };
  }
}
