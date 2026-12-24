import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  type FestivalCampaignInput,
  type FestivalDetail,
  type FestivalMetrics,
  type FestivalView,
  type MyPreorderWindow,
  type OpenPreorder,
  PREORDER_REMINDER_DAYS,
  type PreorderCard,
} from '@xatu/shared';
import { AnalyticsService } from '../../analytics/analytics.service.js';
import { AppError } from '../../common/errors.js';
import { paiseToNumber } from '../../common/money.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { OutboxMessage } from '../../outbox/outbox.relay.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { FlagsService } from '../flags/flags.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { istYmd, opensOn } from '../orders/pickup.js';
import { ProfilesService } from '../profiles/profiles.service.js';

type Tx = Prisma.TransactionClient;
type WindowRow = Prisma.PreorderWindowGetPayload<{
  include: { campaign: true; seller: true; product: { include: { variants: true } } };
}>;

/** Orders that count as sold: paid and not cancelled or refunded in full. */
const SOLD: Prisma.OrderWhereInput['status'] = {
  in: [
    'placed',
    'accepted',
    'preparing',
    'ready_for_pickup',
    'out_for_delivery',
    'completed',
    'in_dispute',
    'partially_refunded',
  ],
};
/** Paid orders still to be handed over (reminders go to these). */
const UPCOMING: Prisma.OrderWhereInput['status'] = {
  in: ['placed', 'accepted', 'preparing', 'ready_for_pickup'],
};

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const asDate = (s: string) => new Date(`${s}T00:00:00Z`);
const addDays = (s: string, n: number) =>
  ymd(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000));

/** Neither the pre-order nor the listing it was made from is held or removed by staff. */
const ALLOWED = {
  product: { moderationStatus: 'live' },
  sourceProduct: { moderationStatus: 'live' },
} as const;

/**
 * Festival Pre-order Calendar (prompt 27). Owns festival_campaigns and preorder_windows.
 * Money moves only through ordinary checkout: the window's hidden item is bought like any
 * product (full payment, the usual refunds), with `scheduledFor` on the order.
 */
@Injectable()
export class FestivalsService {
  private readonly logger = new Logger(FestivalsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FlagsService,
    private readonly catalog: CatalogService,
    private readonly profiles: ProfilesService,
    private readonly notifications: NotificationsService,
    private readonly analytics: AnalyticsService,
  ) {}

  // ── Staff ──

  /** Creates a festival; `audit` writes the admin audit row in the same transaction. */
  async createCampaign(
    input: FestivalCampaignInput,
    audit: (tx: Tx, id: string) => Promise<void>,
  ): Promise<FestivalView> {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const { reason: _reason, ...fields } = input;
        const c = await tx.festivalCampaign.create({
          data: {
            ...fields,
            preordersOpenOn: asDate(input.preordersOpenOn),
            startsOn: asDate(input.startsOn),
            endsOn: asDate(input.endsOn),
          },
        });
        await audit(tx, c.id);
        return c;
      });
      return this.campaignView(row, 0);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError(
          'festival_exists',
          'A festival with that slug exists.',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
  }

  async allCampaigns(): Promise<FestivalView[]> {
    const rows = await this.prisma.festivalCampaign.findMany({
      orderBy: { startsOn: 'desc' },
      take: 100,
      include: { _count: { select: { windows: { where: { status: 'open' } } } } },
    });
    return rows.map((r) => this.campaignView(r, r._count.windows));
  }

  // ── Buyer ──

  /** Festivals in a city that haven't ended, soonest first. */
  async list(userId: string | null, city: string, now = new Date()): Promise<FestivalView[]> {
    await this.flags.require('festival_preorders', userId);
    const rows = await this.prisma.festivalCampaign.findMany({
      where: {
        active: true,
        city: { equals: city, mode: 'insensitive' },
        endsOn: { gte: asDate(istYmd(now)) },
      },
      orderBy: { startsOn: 'asc' },
      take: 20,
      include: { _count: { select: { windows: { where: { status: 'open', ...ALLOWED } } } } },
    });
    return rows.map((r) => this.campaignView(r, r._count.windows));
  }

  async detail(userId: string | null, slug: string): Promise<FestivalDetail> {
    await this.flags.require('festival_preorders', userId);
    const c = await this.prisma.festivalCampaign.findFirst({ where: { slug, active: true } });
    if (!c) throw new AppError('festival_not_found', 'Festival not found.', HttpStatus.NOT_FOUND);
    const windows = await this.prisma.preorderWindow.findMany({
      where: { campaignId: c.id, status: 'open', seller: { status: 'active' }, ...ALLOWED },
      orderBy: { fulfilmentDate: 'asc' },
      take: 100,
      include: { campaign: true, seller: true, product: { include: { variants: true } } },
    });
    const cards = await this.cards(windows);
    const preorders = cards.map((x) => x.card);
    return { ...this.campaignView(c, windows.length), preorders };
  }

  // ── Maker ──

  async open(userId: string, input: OpenPreorder, now = new Date()): Promise<MyPreorderWindow> {
    await this.flags.require('festival_preorders', userId);
    const shop = await this.activeShop(userId);
    const campaign = await this.prisma.festivalCampaign.findFirst({
      where: { id: input.campaignId, active: true },
    });
    if (!campaign) {
      throw new AppError('festival_not_found', 'Festival not found.', HttpStatus.NOT_FOUND);
    }
    const today = istYmd(now);
    if (today < ymd(campaign.preordersOpenOn)) {
      throw new AppError(
        'preorders_not_open',
        'Pre-orders for this festival have not opened yet.',
        HttpStatus.CONFLICT,
      );
    }
    // The hand-over day: after today, and no later than the festival's last day.
    if (input.fulfilmentDate <= today || input.fulfilmentDate > ymd(campaign.endsOn)) {
      throw new AppError(
        'fulfilment_date_invalid',
        'Pick a day after today and before the festival ends.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!opensOn(shop.openingHours, input.fulfilmentDate)) {
      throw new AppError(
        'shop_closed_that_day',
        'Your shop is closed that day. Pick a day you are open.',
        HttpStatus.BAD_REQUEST,
      );
    }
    let windowId: string;
    try {
      windowId = await this.prisma.$transaction(async (tx) => {
        const item = await this.catalog.createPreorderTx(tx, {
          sellerId: shop.id,
          sourceProductId: input.productId,
          sourceVariantId: input.variantId,
          slotCap: input.slotCap,
          availableOn: input.fulfilmentDate,
        });
        const w = await tx.preorderWindow.create({
          data: {
            campaignId: campaign.id,
            sellerId: shop.id,
            sourceProductId: input.productId,
            sourceVariantId: input.variantId,
            productId: item.productId,
            variantId: item.variantId,
            slotCap: input.slotCap,
            fulfilmentDate: asDate(input.fulfilmentDate),
          },
        });
        await tx.outboxEvent.create({
          data: {
            topic: 'festival.preorder_opened',
            aggregateId: w.id,
            payload: {
              windowId: w.id,
              productId: input.productId,
              festival: campaign.nameEn,
              festivalTa: campaign.nameTa,
            },
          },
        });
        return w.id;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError(
          'preorder_already_open',
          'This item already has a pre-order for this festival.',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
    this.analytics.capture(userId, 'preorder_window_opened', {
      window_id: windowId,
      campaign: campaign.slug,
      slot_cap: input.slotCap,
    });
    return (await this.mine(userId)).find((w) => w.windowId === windowId)!;
  }

  async mine(userId: string): Promise<MyPreorderWindow[]> {
    const shop = await this.profiles.ownerShop(userId);
    if (!shop) throw new AppError('shop_not_found', 'You have no shop.', HttpStatus.NOT_FOUND);
    const windows = await this.prisma.preorderWindow.findMany({
      where: { sellerId: shop.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { campaign: true, seller: true, product: { include: { variants: true } } },
    });
    const sold = await this.unitsSold(windows.map((w) => w.variantId));
    const cards = await this.cards(windows);
    return cards.map(({ w, card }) => ({
      ...card,
      campaign: { slug: w.campaign.slug, nameEn: w.campaign.nameEn, nameTa: w.campaign.nameTa },
      status: w.status,
      sold: sold.get(w.variantId) ?? 0,
    }));
  }

  /** The maker stops taking pre-orders. Paid ones stand; unpaid holds simply lapse. */
  async close(userId: string, windowId: string): Promise<MyPreorderWindow> {
    const shop = await this.profiles.ownerShop(userId);
    const w = await this.prisma.preorderWindow.findUnique({ where: { id: windowId } });
    if (!shop || !w || w.sellerId !== shop.id) {
      throw new AppError('preorder_not_found', 'Pre-order not found.', HttpStatus.NOT_FOUND);
    }
    await this.closeTx(windowId);
    return (await this.mine(userId)).find((x) => x.windowId === windowId)!;
  }

  // ── Jobs ──

  /** Hourly: closes windows whose hand-over day has come (no more sales on the day itself). */
  async closeDue(now = new Date()): Promise<number> {
    const due = await this.prisma.preorderWindow.findMany({
      where: { status: 'open', fulfilmentDate: { lte: asDate(istYmd(now)) } },
      select: { id: true },
      take: 500,
    });
    for (const w of due) await this.closeTx(w.id);
    return due.length;
  }

  /**
   * Daily: reminders 7 days and 1 day before the hand-over, to each buyer (per order) and to
   * the maker (per window). Service notices: no marketing consent needed; once per day each.
   */
  async reminders(now = new Date()): Promise<number> {
    if (!(await this.flags.isOn('festival_preorders'))) return 0;
    const today = istYmd(now);
    let sent = 0;
    for (const ahead of PREORDER_REMINDER_DAYS) {
      const day = addDays(today, ahead);
      const orders = await this.prisma.order.findMany({
        where: { scheduledFor: asDate(day), status: UPCOMING },
        select: {
          id: true,
          buyerId: true,
          sellerId: true,
          items: { select: { variantId: true, titleSnapshot: true }, take: 1 },
        },
        take: 2000,
      });
      const variantIds = [...new Set(orders.flatMap((o) => o.items.map((i) => i.variantId)))];
      const windows = await this.prisma.preorderWindow.findMany({
        where: { variantId: { in: variantIds } },
        include: { campaign: true, seller: true },
      });
      const byVariant = new Map(windows.map((w) => [w.variantId, w]));
      const perWindow = new Map<string, number>();
      for (const o of orders) {
        const w = byVariant.get(o.items[0]?.variantId ?? '');
        if (!w) continue;
        perWindow.set(w.id, (perWindow.get(w.id) ?? 0) + 1);
        if (
          await this.notifications.sendService({
            userId: o.buyerId,
            template: 'preorder_reminder',
            params: {
              festival: w.campaign.nameEn,
              item: o.items[0]!.titleSnapshot,
              shop: w.seller.businessName,
              date: day,
            },
            data: { productId: w.sourceProductId },
            dedupeKey: `preorder_reminder:${o.id}:${ahead}`,
            now,
          })
        ) {
          sent += 1;
        }
      }
      for (const w of windows) {
        const count = perWindow.get(w.id);
        if (!count) continue;
        if (
          await this.notifications.sendService({
            userId: w.seller.userId,
            template: 'preorder_reminder_for_seller',
            params: { festival: w.campaign.nameEn, count: String(count), date: day },
            dedupeKey: `preorder_reminder_for_seller:${w.id}:${ahead}`,
            now,
          })
        ) {
          sent += 1;
        }
      }
    }
    return sent;
  }

  /** Outbox `order.placed`: counts a placed pre-order (analytics only). */
  async onOrderPlaced(m: OutboxMessage): Promise<void> {
    try {
      const orderId = (m.payload.orderId as string | undefined) ?? m.aggregateId;
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: { buyerId: true, scheduledFor: true, items: { select: { variantId: true } } },
      });
      if (!order?.scheduledFor) return;
      const w = await this.prisma.preorderWindow.findFirst({
        where: { variantId: { in: order.items.map((i) => i.variantId) } },
        include: { campaign: true },
      });
      if (!w) return;
      this.analytics.capture(order.buyerId, 'preorder_placed', {
        window_id: w.id,
        order_id: orderId,
        campaign: w.campaign.slug,
      });
    } catch (err) {
      this.logger.error(`Pre-order analytics for ${m.id} failed: ${String(err)}`);
      Sentry.captureException(err, { extra: { outboxId: m.id } });
    }
  }

  /** Console: pre-orders per festival and how many were handed over on time. */
  async metrics(now = new Date()): Promise<FestivalMetrics> {
    const today = istYmd(now);
    const campaigns = await this.prisma.festivalCampaign.findMany({
      orderBy: { startsOn: 'desc' },
      take: 20,
      include: { windows: { select: { variantId: true } } },
    });
    const festivals = [];
    for (const c of campaigns) {
      const variantIds = c.windows.map((w) => w.variantId);
      const orders = variantIds.length
        ? await this.prisma.order.findMany({
            where: {
              scheduledFor: { not: null },
              status: { in: [...(SOLD as { in: string[] }).in, 'refunded'] as never },
              items: { some: { variantId: { in: variantIds } } },
            },
            select: {
              status: true,
              scheduledFor: true,
              completedAt: true,
              items: { select: { quantity: true } },
            },
          })
        : [];
      const paid = orders.filter((o) => o.status !== 'refunded');
      const due = orders.filter((o) => ymd(o.scheduledFor!) <= today);
      const fulfilled = due.filter((o) => o.completedAt);
      const onTime = fulfilled.filter((o) => istYmd(o.completedAt!) <= ymd(o.scheduledFor!));
      festivals.push({
        slug: c.slug,
        nameEn: c.nameEn,
        windows: c.windows.length,
        preorders: paid.length,
        units: paid.reduce((n, o) => n + o.items.reduce((k, i) => k + i.quantity, 0), 0),
        fulfilled: fulfilled.length,
        onTime: onTime.length,
        onTimeRate: due.length ? onTime.length / due.length : 0,
      });
    }
    return { festivals };
  }

  // ── Internals ──

  private async closeTx(windowId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const w = await tx.preorderWindow.update({
        where: { id: windowId },
        data: { status: 'closed' },
      });
      // Archiving the hidden item stops every way of buying it (bag, checkout, order-again).
      await tx.product.update({ where: { id: w.productId }, data: { status: 'archived' } });
    });
  }

  private async activeShop(userId: string) {
    const own = await this.profiles.ownerShop(userId);
    const shop = own?.status === 'active' ? await this.profiles.shopForOrder(own.id) : null;
    if (!own || !shop) {
      throw new AppError(
        'shop_not_active',
        'Your shop must be live to take pre-orders.',
        HttpStatus.FORBIDDEN,
      );
    }
    return shop;
  }

  private async unitsSold(variantIds: string[]): Promise<Map<string, number>> {
    if (variantIds.length === 0) return new Map();
    const rows = await this.prisma.orderItem.groupBy({
      by: ['variantId'],
      where: { variantId: { in: variantIds }, order: { status: SOLD } },
      _sum: { quantity: true },
    });
    return new Map(rows.map((r) => [r.variantId, r._sum.quantity ?? 0]));
  }

  private async cards(windows: WindowRow[]): Promise<{ w: WindowRow; card: PreorderCard }[]> {
    const variants = await this.catalog.variantsForCart(windows.map((w) => w.variantId));
    return windows.map((w) => {
      const v = variants.get(w.variantId);
      return {
        w,
        card: {
          windowId: w.id,
          variantId: w.variantId,
          sourceProductId: w.sourceProductId,
          title: w.product.title ?? '',
          titleTa: w.product.titleTa,
          pricePaise: paiseToNumber(w.product.variants[0]?.pricePaise ?? 0n),
          photo: v?.photo ?? null,
          shop: {
            handle: w.seller.handle,
            businessName: w.seller.businessName,
            areaName: w.seller.areaName,
          },
          fulfilmentDate: ymd(w.fulfilmentDate),
          slotsLeft: w.status === 'open' ? (v?.available ?? 0) : 0,
          slotCap: w.slotCap,
        },
      };
    });
  }

  private campaignView(
    c: {
      id: string;
      slug: string;
      nameEn: string;
      nameTa: string;
      city: string;
      banner: string;
      preordersOpenOn: Date;
      startsOn: Date;
      endsOn: Date;
    },
    openWindows: number,
  ): FestivalView {
    return {
      id: c.id,
      slug: c.slug,
      nameEn: c.nameEn,
      nameTa: c.nameTa,
      city: c.city,
      banner: c.banner as FestivalView['banner'],
      preordersOpenOn: ymd(c.preordersOpenOn),
      startsOn: ymd(c.startsOn),
      endsOn: ymd(c.endsOn),
      openWindows,
    };
  }
}
