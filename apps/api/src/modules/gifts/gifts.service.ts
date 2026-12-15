import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { APP_NAME } from '@xatu/config/brand';
import { type GiftClaim, GIFT_NOTE_DAYS, type GiftMetrics } from '@xatu/shared';
import { AnalyticsService } from '../../analytics/analytics.service.js';
import { AppError } from '../../common/errors.js';
import type { OutboxMessage } from '../../outbox/outbox.relay.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { FlagsService } from '../flags/flags.service.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { giftIdFromToken, giftLink, phoneHash } from '../orders/gift-link.js';
import { OrdersService } from '../orders/orders.service.js';
import { pickupCode, slotsFor } from '../orders/pickup.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import type { GiftPageInput } from './gift-page.js';

const DAY_MS = 86_400_000;

/**
 * The sender's first name as shown to the recipient (SMS and page): letters only (Latin or
 * Tamil), apostrophes and hyphens, at most 20, no dots or digits, so a profile name can't
 * carry a link or a domain. Else "Someone".
 */
export function safeFirstName(name: string | null | undefined): string {
  const first = (name ?? '').trim().split(/\s+/)[0] ?? '';
  return /^[\p{L}][\p{L}\p{M}'’-]{0,19}$/u.test(first) ? first : 'Someone';
}
/** Orders a recipient can still answer for (paid, and making hasn't started). */
const CLAIMABLE = ['placed', 'accepted'] as const;
const CANCELLED = ['cancelled_by_buyer', 'cancelled_by_seller', 'expired', 'refunded'];

const SLOT_LABEL = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
export const slotLabel = (start: Date, end: Date) =>
  `${SLOT_LABEL.format(start)} – ${end.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  })}`;

export type PageResult = { status: 200; page: GiftPageInput } | { status: 404 } | { status: 410 };

/**
 * Gift in Trichy (prompt 28). Owns gift_orders (the order module writes the row with the order,
 * in one transaction). The recipient's address goes on the order for the maker; the sender's
 * views never carry it, and neither does the recipient's page once it's given.
 */
@Injectable()
export class GiftsService {
  private readonly logger = new Logger(GiftsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FlagsService,
    private readonly orders: OrdersService,
    private readonly catalog: CatalogService,
    private readonly profiles: ProfilesService,
    private readonly media: MediaService,
    private readonly notifications: NotificationsService,
    private readonly analytics: AnalyticsService,
  ) {}

  // ── The recipient's page ──

  async page(token: string, now = new Date(), error?: string): Promise<PageResult> {
    const id = giftIdFromToken(token);
    if (!id || !(await this.flags.isOn('gifts'))) return { status: 404 };
    const g = await this.load(id);
    // An unpaid order is nobody's gift yet.
    if (!g || !g.order.events.length) return { status: 404 };
    if (g.status !== 'cancelled' && g.noteGoneAt) return { status: 410 };
    const shop = await this.profiles.shopForOrder(g.order.sellerId);
    const base = {
      senderName: safeFirstName(g.sender.name),
      shopName:
        shop?.businessName ?? (g.order.sellerSnapshot as { businessName: string }).businessName,
      items: g.order.items.map((i) => `${i.titleSnapshot} × ${i.quantity}`).join(', '),
      cardText: g.cardText,
      voiceNoteUrl:
        g.status === 'cancelled' ? null : await this.media.privateUrl(g.voiceNoteId, 3600),
    };
    if (g.status === 'cancelled' || CANCELLED.includes(g.order.status)) {
      return {
        status: 200,
        page: { ...base, cardText: null, voiceNoteUrl: null, state: { kind: 'cancelled' } },
      };
    }
    if (g.status === 'confirmed') {
      const o = g.order;
      return {
        status: 200,
        page: {
          ...base,
          state: {
            kind: 'claimed',
            slot: slotLabel(g.deliverySlotStart!, g.deliverySlotEnd!),
            delivered: o.status === 'completed',
            code:
              o.acceptedAt && o.pickupCodeNonce && !o.pickupCodeUsedAt
                ? pickupCode(o.id, o.pickupCodeNonce)
                : null,
          },
        },
      };
    }
    const slots = await this.slots(g, now);
    return {
      status: 200,
      page: {
        ...base,
        state: {
          kind: 'claim',
          name: g.recipientName,
          error,
          slots: slots.map((t) => ({
            start: t.start.toISOString(),
            label: slotLabel(t.start, t.end),
          })),
        },
      },
    };
  }

  /** The recipient chose a time and gave the address. Once only. */
  async claim(token: string, input: GiftClaim, now = new Date()): Promise<void> {
    const id = giftIdFromToken(token);
    if (!id || !(await this.flags.isOn('gifts'))) {
      throw new AppError('gift_not_found', 'Gift not found.', HttpStatus.NOT_FOUND);
    }
    const g = await this.load(id);
    if (!g || !g.order.events.length) {
      throw new AppError('gift_not_found', 'Gift not found.', HttpStatus.NOT_FOUND);
    }
    if (
      g.status !== 'awaiting_recipient' ||
      !(CLAIMABLE as readonly string[]).includes(g.order.status) ||
      g.claimBy <= now
    ) {
      throw new AppError('gift_closed', 'This gift can no longer be changed.', HttpStatus.CONFLICT);
    }
    const wanted = new Date(input.slotStart).getTime();
    const slot = (await this.slots(g, now)).find((t) => t.start.getTime() === wanted);
    if (!slot) {
      throw new AppError(
        'delivery_slot_unavailable',
        'That time is no longer available. Choose another.',
        HttpStatus.CONFLICT,
      );
    }
    const shop = await this.profiles.shopForOrder(g.order.sellerId);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.giftOrder.updateMany({
        where: { id, status: 'awaiting_recipient' },
        data: {
          status: 'confirmed',
          claimedAt: now,
          deliverySlotStart: slot.start,
          deliverySlotEnd: slot.end,
        },
      });
      if (count !== 1) {
        throw new AppError(
          'gift_closed',
          'This gift can no longer be changed.',
          HttpStatus.CONFLICT,
        );
      }
      // For the maker only (after they accept); the sender's views drop it.
      await tx.order.update({
        where: { id: g.orderId },
        data: {
          addressSnapshot: {
            name: input.name,
            phone: g.recipientPhone,
            line1: input.line1,
            line2: input.line2 || null,
            landmark: input.landmark || null,
            city: shop?.city ?? 'Trichy',
            state: 'Tamil Nadu',
            pincode: input.pincode,
          },
        },
      });
      await tx.outboxEvent.create({
        data: {
          topic: 'gift.claimed',
          aggregateId: id,
          payload: { giftId: id, orderId: g.orderId },
        },
      });
    });
  }

  // ── Outbox ──

  /** `order.placed`: text the recipient their link (once). */
  async onOrderPlaced(m: OutboxMessage): Promise<void> {
    try {
      const orderId = (m.payload.orderId as string | undefined) ?? m.aggregateId;
      const g = await this.prisma.giftOrder.findUnique({
        where: { orderId },
        include: {
          sender: { select: { name: true } },
          order: { select: { sellerSnapshot: true } },
        },
      });
      if (!g || g.linkSentAt || !g.recipientPhone || g.status !== 'awaiting_recipient') return;
      const { count } = await this.prisma.giftOrder.updateMany({
        where: { id: g.id, linkSentAt: null },
        data: { linkSentAt: new Date() },
      });
      if (count !== 1) return;
      const from = safeFirstName(g.sender.name);
      const shop = (g.order.sellerSnapshot as { businessName: string }).businessName;
      await this.notifications.sendText(
        g.recipientPhone,
        `${from} sent you a gift from ${shop} on ${APP_NAME}. Choose when it comes: ${giftLink(g.id)}`,
      );
      this.analytics.capture(g.senderId, 'gift_order_placed', {
        order_id: orderId,
        has_voice_note: !!g.voiceNoteId,
      });
    } catch (err) {
      this.logger.error(`Gift link for ${m.id} failed: ${String(err)}`);
      Sentry.captureException(err, { extra: { outboxId: m.id } });
      throw err;
    }
  }

  /** `gift.claimed`: tell the sender (time only) and the maker. */
  async onClaimed(m: OutboxMessage): Promise<void> {
    const g = await this.prisma.giftOrder.findUnique({
      where: { id: m.payload.giftId as string },
      include: { order: { include: { seller: { select: { userId: true, businessName: true } } } } },
    });
    if (!g || g.status !== 'confirmed') return;
    const slot = slotLabel(g.deliverySlotStart!, g.deliverySlotEnd!);
    await this.notifications.sendService({
      userId: g.senderId,
      template: 'gift_claimed_for_buyer',
      params: { name: g.recipientName, shop: g.order.seller.businessName, slot },
      dedupeKey: `gift_claimed_for_buyer:${g.id}`,
    });
    await this.notifications.sendService({
      userId: g.order.seller.userId,
      template: 'gift_claimed_for_seller',
      params: { code: g.order.code, slot },
      dedupeKey: `gift_claimed_for_seller:${g.id}`,
    });
    this.analytics.capture(g.senderId, 'gift_claimed', { order_id: g.orderId });
  }

  /** `identity.user_signed_up`: a gift's recipient made an account. */
  async onUserSignedUp(m: OutboxMessage): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: m.payload.userId as string },
      select: { phone: true, createdAt: true },
    });
    if (!user) return;
    const gifts = await this.prisma.giftOrder.findMany({
      where: {
        recipientPhoneHash: phoneHash(user.phone),
        recipientSignedUpAt: null,
        createdAt: { lte: user.createdAt },
      },
      select: { id: true, orderId: true, senderId: true },
    });
    for (const g of gifts) {
      await this.prisma.giftOrder.update({
        where: { id: g.id },
        data: { recipientSignedUpAt: user.createdAt },
      });
      this.analytics.capture(g.senderId, 'gift_recipient_signed_up', { order_id: g.orderId });
    }
  }

  // ── Jobs ──

  /**
   * Every 15 minutes: gifts nobody claimed in time are cancelled with a full refund (from placed
   * or accepted). Gifts whose order never got paid, or closed some other way, are closed quietly.
   */
  async cancelUnclaimed(now = new Date()): Promise<number> {
    const due = await this.prisma.giftOrder.findMany({
      where: { status: 'awaiting_recipient', claimBy: { lte: now } },
      include: { order: { select: { status: true } } },
      take: 200,
    });
    let cancelled = 0;
    for (const g of due) {
      const paidAndOpen = (CLAIMABLE as readonly string[]).includes(g.order.status);
      if (paidAndOpen && !(await this.orders.cancelUnclaimedGift(g.orderId))) continue;
      const { count } = await this.prisma.giftOrder.updateMany({
        where: { id: g.id, status: 'awaiting_recipient' },
        data: { status: 'cancelled', ...cleared(now) },
      });
      if (count === 1 && paidAndOpen) {
        cancelled += 1;
        await this.notifications.sendService({
          userId: g.senderId,
          template: 'gift_unclaimed_for_buyer',
          params: { name: g.recipientName },
          dedupeKey: `gift_unclaimed_for_buyer:${g.id}`,
          now,
        });
      }
    }
    // An order that closed while waiting (unpaid and expired, or cancelled): close its gift too.
    const closed = await this.prisma.giftOrder.updateMany({
      where: {
        status: 'awaiting_recipient',
        order: { status: { in: ['expired', 'cancelled_by_buyer', 'cancelled_by_seller'] } },
      },
      data: { status: 'cancelled', ...cleared(now) },
    });
    return cancelled + closed.count;
  }

  /** Daily: 7 days after delivery (or after the order closed) the note, card and phone go. */
  async clearOld(now = new Date()): Promise<number> {
    const before = new Date(now.getTime() - GIFT_NOTE_DAYS * DAY_MS);
    const { count } = await this.prisma.giftOrder.updateMany({
      where: {
        noteGoneAt: null,
        OR: [
          { order: { completedAt: { lte: before } } },
          { status: 'cancelled', updatedAt: { lte: before } },
        ],
      },
      data: cleared(now),
    });
    return count;
  }

  async metrics(days: number, now = new Date()): Promise<GiftMetrics> {
    const since = new Date(now.getTime() - days * DAY_MS);
    const paid = {
      createdAt: { gte: since },
      order: { events: { some: { toStatus: 'placed' as const } } },
    };
    const [giftOrders, confirmed, unclaimed, withVoiceNote, recipientsSignedUp] = await Promise.all(
      [
        this.prisma.giftOrder.count({ where: paid }),
        this.prisma.giftOrder.count({ where: { ...paid, claimedAt: { not: null } } }),
        this.prisma.giftOrder.count({
          where: {
            ...paid,
            status: 'cancelled',
            claimedAt: null,
            order: { ...paid.order, status: 'cancelled_by_buyer' },
          },
        }),
        this.prisma.giftOrder.count({
          where: { ...paid, OR: [{ voiceNoteId: { not: null } }, { noteGoneAt: { not: null } }] },
        }),
        this.prisma.giftOrder.count({ where: { ...paid, recipientSignedUpAt: { not: null } } }),
      ],
    );
    return { days, giftOrders, confirmed, unclaimed, withVoiceNote, recipientsSignedUp };
  }

  // ── Internals ──

  private load(id: string) {
    return this.prisma.giftOrder.findUnique({
      where: { id },
      include: {
        sender: { select: { name: true } },
        order: {
          include: {
            items: true,
            events: { where: { toStatus: 'placed' }, select: { id: true }, take: 1 },
          },
        },
      },
    });
  }

  private async slots(
    g: { order: { sellerId: string; items: { variantId: string }[] } },
    now: Date,
  ) {
    const shop = await this.profiles.shopForOrder(g.order.sellerId);
    if (!shop) return [];
    const variants = await this.catalog.variantsForCart(g.order.items.map((i) => i.variantId));
    return slotsFor(
      shop.openingHours,
      g.order.items.map((i) => ({ leadTimeDays: variants.get(i.variantId)?.leadTimeDays ?? 0 })),
      now,
    );
  }
}

/** What goes when a gift is over: the words, the voice and the number (the hash stays). */
function cleared(now: Date) {
  return { recipientPhone: null, cardText: null, voiceNoteId: null, noteGoneAt: now };
}
