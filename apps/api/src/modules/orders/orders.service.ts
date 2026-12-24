import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type CustomisationSnapshot,
  canTransitionOrder,
  type CreateOrderRequest,
  GIFT_CLAIM_HOURS,
  GIFT_MAX_PER_DAY,
  GROUP_PREP_HOURS,
  type OrderActor,
  type OrderStatus,
  type OrderView,
  orderTotals,
  pickCommissionRule,
  RESERVATION_TTL_MINUTES,
  respondBy,
  type SellerOrderView,
  type Image,
} from '@xatu/shared';
import { randomInt } from 'node:crypto';
import { AnalyticsService } from '../../analytics/analytics.service.js';
import { decodeCursor, encodeCursor } from '../../common/cursor.js';
import { AppError } from '../../common/errors.js';
import { paiseToNumber } from '../../common/money.js';
import {
  type Address as AddressRow,
  type GiftOrder,
  type Order,
  type OrderItem,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { FlagsService } from '../flags/flags.service.js';
import { AddressesService } from '../identity/addresses.service.js';
import { type OrderingShop, ProfilesService } from '../profiles/profiles.service.js';
import { CartService } from './cart.service.js';
import { giftLink, phoneHash } from './gift-link.js';
import { MediaService } from '../media/media.service.js';
import {
  newCodeNonce,
  PICKUP_CODE_MAX_ATTEMPTS,
  pickupCode,
  pickupCodeHash,
  pickupCodeMatches,
  slotsFor,
} from './pickup.js';
import { APP_NAME } from '@xatu/config/brand';
import { assertRequiredConsents } from '../privacy/consents.js';

type Tx = Prisma.TransactionClient;
type OrderRow = Order & { items: OrderItem[]; gift: GiftOrder | null };
const ORDER_INCLUDE = { items: true, gift: true } as const;
/** Enough of an order to tell whether the maker approved all of it before payment. */
const APPROVED_SELECT = {
  groupOrderId: true,
  gift: { select: { id: true } },
  items: { select: { customisation: true } },
} as const;
const isApproved = (o: {
  groupOrderId: string | null;
  gift: unknown;
  items: { customisation: unknown }[];
}): boolean =>
  !o.groupOrderId && !o.gift && o.items.length > 0 && o.items.every((i) => !!i.customisation);
type TimelineRow = { toStatus: OrderStatus; createdAt: Date };

/** Paid and waiting for the maker; the buyer may still cancel (decided 12 Nov 2026). */
const CANCELLABLE_BY_BUYER: OrderStatus[] = ['awaiting_payment', 'placed'];
/** Orders a maker sees: paid ones only (never unpaid or lapsed). */
const SELLER_VISIBLE: OrderStatus[] = [
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'completed',
  'cancelled_by_seller',
  'cancelled_by_buyer',
  'in_dispute',
  'refunded',
  'partially_refunded',
];
/** The maker can cancel after accepting until handover (prompt 18): full automatic refund. */
const SELLER_CANCELLABLE: OrderStatus[] = [
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
];
/** The maker accepted: the buyer gets the code and the exact pickup place. */
const AFTER_ACCEPT: OrderStatus[] = [
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
];
export const SELLER_INBOX = {
  new: ['placed'],
  active: ['accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery'],
  done: SELLER_VISIBLE.filter(
    (s) => !['placed', 'accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery'].includes(s),
  ),
} satisfies Record<string, OrderStatus[]>;
export type SellerInboxFilter = keyof typeof SELLER_INBOX;
/** Reminders to a maker who hasn't replied: 2 hours and 30 minutes before the deadline. */
const REMIND_BEFORE_MS = 2 * 60 * 60_000;
const FINAL_REMIND_BEFORE_MS = 30 * 60_000;

/** Orders staff decide on when a maker is suspended (prompt 20). */
const OPEN_FOR_SUSPENSION: OrderStatus[] = [
  'awaiting_payment',
  'placed',
  ...SELLER_CANCELLABLE,
  'in_dispute',
];
export type SuspensionOutcome =
  'expired' | 'refunded' | 'left_to_complete' | 'in_dispute' | 'already_closed';

/** Many buyers can queue on one locked row; give them time instead of failing with a 500. */
const TX_OPTIONS = { maxWait: 15_000, timeout: 20_000 } as const;
const MAX_UNPAID_ORDERS = 3;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I

/**
 * Orders: creation from the bag with stock holds, buyer cancel, expiry. Every status change is
 * a compare-and-set on the current status and writes an order_events row and an outbox row in
 * the same transaction. Payment (prompt 15) is the only way to `placed`.
 */
const ORDERS_PAGE = 50;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly profiles: ProfilesService,
    private readonly addresses: AddressesService,
    private readonly cart: CartService,
    private readonly analytics: AnalyticsService,
    private readonly flags: FlagsService,
    private readonly media: MediaService,
  ) {}

  async create(buyerId: string, input: CreateOrderRequest): Promise<OrderView> {
    // Reads that use the shared connection pool happen BEFORE the transaction: inside it, only
    // `tx` may be used, or many buyers queued on one locked row could starve the pool.
    // The current terms and privacy policy must be accepted before buying (prompt 21).
    await assertRequiredConsents(this.prisma, buyerId);
    const sellerId = await this.cart.sellerOf(buyerId);
    if (!sellerId) throw new AppError('cart_empty', 'Your bag is empty.', HttpStatus.CONFLICT);
    const shop = await this.profiles.shopForOrder(sellerId);
    if (!shop)
      throw new AppError('cart_has_problems', 'This shop is not available.', HttpStatus.CONFLICT);
    if (shop.ownerUserId === buyerId) {
      throw new AppError(
        'cannot_buy_own',
        "You can't buy from your own shop.",
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!shop.acceptingOrders) {
      throw new AppError(
        'shop_not_accepting',
        'This maker is not taking orders right now.',
        HttpStatus.CONFLICT,
      );
    }
    if (!shop.offeredModes.includes(input.fulfilmentMode)) {
      throw new AppError(
        'fulfilment_not_offered',
        'This maker does not offer that.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const address = input.addressId ? await this.addresses.owned(buyerId, input.addressId) : null;
    // Stops one buyer tying up a maker's stock with orders they never pay.
    const unpaid = await this.prisma.order.count({
      where: { buyerId, status: 'awaiting_payment', expiresAt: { gt: new Date() } },
    });
    if (unpaid >= MAX_UNPAID_ORDERS) {
      throw new AppError(
        'too_many_unpaid_orders',
        'You have unpaid orders waiting. Pay or cancel one first.',
        HttpStatus.CONFLICT,
      );
    }

    const group = input.groupOrderId
      ? await this.groupForCheckout(buyerId, input.groupOrderId, sellerId, input.pickupSlotStart)
      : null;
    const preorders = await this.flags.isOn('festival_preorders', buyerId);
    // Gift in Trichy (prompt 28): the recipient gives the address later, on the gift page.
    if (input.gift) {
      await this.flags.require('gifts', buyerId);
      if (input.gift.voiceNoteId) {
        await this.media.requireReady(buyerId, input.gift.voiceNoteId, 'gift_voice_note');
      }
    }
    for (let attempt = 1; ; attempt++) {
      try {
        const order = await this.prisma.$transaction(
          (tx) => this.createIn(tx, buyerId, input, shop, address, preorders, group),
          TX_OPTIONS,
        );
        // After commit; analytics never affects the order (fire-and-forget).
        this.analytics.capture(buyerId, 'order_created', {
          order_id: order.id,
          seller_id: shop.id,
          total_paise: order.totalPaise,
          fulfilment_mode: order.fulfilmentMode,
          item_count: order.items.reduce((n, i) => n + i.quantity, 0),
        });
        return order;
      } catch (err) {
        // The short order code collided: the whole transaction rolled back, so just try again.
        const codeClash =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002' &&
          JSON.stringify(err.meta ?? {}).includes('code');
        if (!codeClash || attempt >= 3) throw err;
      }
    }
  }

  private async createIn(
    tx: Tx,
    buyerId: string,
    input: CreateOrderRequest,
    shop: OrderingShop,
    address: AddressRow | null,
    preordersOn = false,
    group: {
      id: string;
      memberId: string;
      previousOrderId: string | null;
      readyFrom: Date;
    } | null = null,
  ): Promise<OrderView> {
    // Under a shared lock on the shop: a suspension committed after the read above still wins.
    if ((await this.profiles.lockShopStatusTx(tx, shop.id)) !== 'active') {
      throw new AppError(
        'shop_not_accepting',
        'This maker is not taking orders right now.',
        HttpStatus.CONFLICT,
      );
    }
    const bag = await this.cart.takeLines(tx, buyerId); // empties the bag in this transaction
    if (!bag) throw new AppError('cart_empty', 'Your bag is empty.', HttpStatus.CONFLICT);
    if (bag.sellerId !== shop.id) {
      throw new AppError(
        'cart_changed',
        'Your bag changed. Check it and try again.',
        HttpStatus.CONFLICT,
      );
    }

    const orderId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + RESERVATION_TTL_MINUTES * 60_000);
    const lines = await this.catalog.reserve(tx, { buyerId, lines: bag.lines });
    if (lines.some((l) => l.sellerId !== shop.id)) {
      throw new AppError(
        'cart_has_problems',
        'Your bag has items from more than one maker.',
        HttpStatus.CONFLICT,
      );
    }
    if (input.gift) {
      // At most GIFT_MAX_PER_DAY gifts a day; the buyer's row lock makes parallel checkouts
      // count one after another.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${buyerId}::uuid FOR UPDATE`;
      const recent = await tx.giftOrder.count({
        where: { senderId: buyerId, createdAt: { gt: new Date(Date.now() - 86_400_000) } },
      });
      if (recent >= GIFT_MAX_PER_DAY) {
        throw new AppError(
          'too_many_gifts',
          'You have sent a lot of gifts today. Try again tomorrow.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    // Festival pre-orders (prompt 27): only while the feature is on, and one day per order.
    const days = new Set(lines.map((l) => l.availableOn));
    const scheduledFor = lines[0]?.availableOn ?? null;
    if (
      days.size > 1 ||
      (scheduledFor && !preordersOn) ||
      (scheduledFor && (input.gift || group))
    ) {
      throw new AppError(
        'cart_has_problems',
        'Something in your bag is no longer available.',
        HttpStatus.CONFLICT,
      );
    }
    if (lines.some((l) => !l.fulfilmentModes.includes(input.fulfilmentMode))) {
      throw new AppError(
        'fulfilment_not_offered',
        'Not every item can be had this way.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const now = new Date();
    let slot: { start: Date; end: Date } | null = null;
    if (input.fulfilmentMode === 'pickup') {
      // Recomputed here from the shop's hours and the lines' lead time; only one of those is accepted.
      const wanted = new Date(input.pickupSlotStart!).getTime();
      slot =
        slotsFor(shop.openingHours, lines, group?.readyFrom ?? now).find(
          (t) => t.start.getTime() === wanted,
        ) ?? null;
      if (!slot) {
        throw new AppError(
          'pickup_slot_unavailable',
          'That pickup time is no longer available. Choose another.',
          HttpStatus.CONFLICT,
        );
      }
    }
    const rules = await tx.commissionRule.findMany({ where: { validFrom: { lte: now } } });
    const withRules = lines.map((l) => {
      const rule = pickCommissionRule(rules, l.categoryId, now);
      return { ...l, rule, commissionBps: rule?.rateBps ?? 0 };
    });
    const fee = input.fulfilmentMode === 'local_delivery' ? shop.localDeliveryFeePaise : 0n;
    const totals = orderTotals(withRules, fee);
    if (paiseToNumber(totals.totalPaise) !== input.expectedTotalPaise) {
      // Rolls back the holds too.
      throw new AppError(
        'price_changed',
        'The price changed. Check the new total and try again.',
        HttpStatus.CONFLICT,
        {
          totalPaise: paiseToNumber(totals.totalPaise),
        },
      );
    }

    const order = await tx.order.create({
      data: {
        id: orderId,
        code: newOrderCode(),
        buyerId,
        sellerId: shop.id,
        status: 'awaiting_payment',
        fulfilmentMode: input.fulfilmentMode,
        subtotalPaise: totals.subtotalPaise,
        deliveryFeePaise: totals.deliveryFeePaise,
        totalPaise: totals.totalPaise,
        commissionPaise: totals.commissionPaise,
        expiresAt,
        pickupSlotStart: slot?.start ?? null,
        pickupSlotEnd: slot?.end ?? null,
        scheduledFor: scheduledFor ? new Date(`${scheduledFor}T00:00:00Z`) : null,
        groupOrderId: group?.id ?? null,
        gift: input.gift
          ? {
              create: {
                sender: { connect: { id: buyerId } },
                recipientName: input.gift.recipientName,
                recipientPhone: input.gift.recipientPhone,
                recipientPhoneHash: phoneHash(input.gift.recipientPhone),
                cardText: input.gift.cardText ?? null,
                ...(input.gift.voiceNoteId
                  ? { voiceNote: { connect: { id: input.gift.voiceNoteId } } }
                  : {}),
                claimBy: new Date(now.getTime() + GIFT_CLAIM_HOURS * 3_600_000),
              },
            }
          : undefined,
        // Purchase-time copies. The exact pickup spot is not copied: it's shown after acceptance.
        sellerSnapshot: {
          handle: shop.handle,
          businessName: shop.businessName,
          areaName: shop.areaName,
          city: shop.city,
        },
        addressSnapshot: address
          ? {
              name: address.name,
              phone: address.phone,
              line1: address.line1,
              line2: address.line2,
              landmark: address.landmark,
              city: address.city,
              state: address.state,
              pincode: address.pincode,
            }
          : Prisma.JsonNull,
        city: shop.city,
        items: {
          create: withRules.map((l, i) => ({
            productId: l.productId,
            variantId: l.variantId,
            titleSnapshot: l.title,
            titleTaSnapshot: l.titleTa,
            variantSnapshot: l.label,
            unitPricePaise: l.unitPricePaise,
            quantity: l.quantity,
            lineTotalPaise: totals.lines[i]!.lineTotalPaise,
            commissionBps: l.commissionBps,
            commissionPaise: totals.lines[i]!.commissionPaise,
            commissionRuleId: l.rule?.id ?? null,
            ...(l.customisation ? { customisation: l.customisation } : {}),
          })),
        },
      },
      include: ORDER_INCLUDE,
    });
    await this.catalog.holdForOrder(tx, { buyerId, orderId: order.id, expiresAt, lines });
    if (group) {
      // Compare-and-set: two checkouts at once can't both join for the same member.
      const { count } = await tx.groupOrderMember.updateMany({
        where: { id: group.memberId, orderId: group.previousOrderId },
        data: { orderId: order.id },
      });
      if (count !== 1) {
        throw new AppError(
          'group_already_ordered',
          'You already have an order in this group.',
          HttpStatus.CONFLICT,
        );
      }
    }
    await this.recordChange(tx, order.id, null, 'awaiting_payment', buyerId, 'order.created', {
      buyerId,
      sellerId: shop.id,
      totalPaise: paiseToNumber(totals.totalPaise),
      expiresAt: expiresAt.toISOString(),
    });
    return toView(order, {
      timeline: [{ toStatus: 'awaiting_payment', createdAt: order.createdAt }],
    });
  }

  /** The buyer's orders, newest first, a page at a time. */
  async list(
    buyerId: string,
    cursor?: string,
  ): Promise<{ items: OrderView[]; nextCursor: string | null }> {
    const after = cursor === undefined ? null : decodeCursor(cursor);
    const found = await this.prisma.order.findMany({
      where: {
        buyerId,
        ...(after
          ? {
              OR: [
                { createdAt: { lt: after.createdAt } },
                { createdAt: after.createdAt, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      include: ORDER_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: ORDERS_PAGE + 1,
    });
    const rows = found.slice(0, ORDERS_PAGE);
    const last = rows[rows.length - 1];
    const [timelines, photos] = await Promise.all([
      this.timelines(rows.map((r) => r.id)),
      this.photosFor(rows),
    ]);
    return {
      items: rows.map((r) => toView(r, { timeline: timelines.get(r.id) ?? [], photos })),
      nextCursor: found.length > ORDERS_PAGE && last ? encodeCursor(last) : null,
    };
  }

  /** The buyer's order, with its code and the exact pickup place once the maker accepted. */
  async get(buyerId: string, orderId: string): Promise<OrderView> {
    const order = await this.owned(buyerId, orderId);
    const accepted = AFTER_ACCEPT.includes(order.status);
    const [timelines, photos, place] = await Promise.all([
      this.timelines([order.id]),
      this.photosFor([order]),
      accepted && order.fulfilmentMode === 'pickup'
        ? this.profiles.pickupPlace(order.sellerId)
        : Promise.resolve(null),
    ]);
    return toView(order, {
      timeline: timelines.get(order.id) ?? [],
      photos,
      pickupCode:
        accepted && order.pickupCodeNonce && !order.pickupCodeUsedAt && !order.gift
          ? pickupCode(order.id, order.pickupCodeNonce)
          : null,
      pickupPlace: place,
    });
  }

  /**
   * The buyer cancels: an unpaid order (its holds end at once), or a paid one the maker hasn't
   * accepted yet (stock goes back on sale and the payment is refunded automatically).
   */
  async cancel(buyerId: string, orderId: string): Promise<OrderView> {
    const order = await this.owned(buyerId, orderId);
    if (!CANCELLABLE_BY_BUYER.includes(order.status)) throw invalidStatus();
    // Order Together (prompt 29): members may leave (with a full refund) only before the close.
    if (order.groupOrderId && order.status !== 'awaiting_payment') {
      const g = await this.prisma.groupOrder.findUnique({ where: { id: order.groupOrderId } });
      if (g?.status !== 'open') {
        throw new AppError(
          'group_closed',
          'The group order has closed. Ask the maker if you need to change it.',
          HttpStatus.CONFLICT,
        );
      }
    }
    await this.prisma.$transaction(async (tx) => {
      if (order.status === 'awaiting_payment') {
        await this.transition(
          tx,
          order.id,
          'awaiting_payment',
          'cancelled_by_buyer',
          'buyer',
          buyerId,
        );
        await this.catalog.releaseForOrder(tx, order.id, 'released');
      } else {
        await this.cancelPaid(tx, order, 'cancelled_by_buyer', 'buyer', buyerId, 'buyer_cancelled');
      }
    }, TX_OPTIONS);
    this.analytics.capture(buyerId, 'order_cancelled', {
      order_id: order.id,
      by: 'buyer',
      paid: order.status === 'placed',
    });
    return this.get(buyerId, orderId);
  }

  /**
   * Cancels a paid order that wasn't handed over inside `tx`: compare-and-set from its current
   * status (placed, or accepted to out for delivery when the maker cancels), stock back on sale
   * and `order.refund_needed` (full refund) for the payment that placed it, in one transaction.
   * The ledger reverses the whole seller payable from the `order.cancelled_*` event; staff
   * refunds only happen after handover, so nothing else ever reverses this order.
   */
  private async cancelPaid(
    tx: Tx,
    order: OrderRow,
    to: 'cancelled_by_buyer' | 'cancelled_by_seller',
    actor: OrderActor,
    actorId: string | null,
    reason: string,
  ): Promise<void> {
    await this.transition(tx, order.id, order.status, to, actor, actorId, reason);
    await this.catalog.restockForOrder(tx, {
      orderId: order.id,
      lines: order.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
    });
    const placedBy = await tx.orderEvent.findFirst({
      where: { orderId: order.id, toStatus: 'placed' },
      orderBy: { createdAt: 'desc' },
      select: { note: true },
    });
    if (!placedBy?.note) throw new Error(`Placed order ${order.id} has no placing payment`);
    await this.refundNeeded(
      tx,
      { orderId: order.id, paymentId: placedBy.note },
      reason,
      'order_cancelled',
    );
  }

  /**
   * Gift in Trichy (prompt 28): nobody claimed the gift in time. Cancelled by the system from
   * placed or accepted (never once making started), with stock back and a full refund to the
   * sender. Returns false when the order moved on meanwhile.
   */
  async cancelUnclaimedGift(orderId: string): Promise<boolean> {
    return this.cancelForBuyerBySystem(orderId, 'gift_unclaimed', (o) => !!o.gift);
  }

  /**
   * Order Together (prompt 29): the organiser cancelled the group before it closed. Paid member
   * orders are cancelled by the system with stock back and a full refund; unpaid ones expire.
   */
  async cancelForGroup(groupOrderId: string): Promise<{ refunded: string[] }> {
    const orders = await this.prisma.order.findMany({
      where: { groupOrderId, status: { in: ['awaiting_payment', 'placed'] } },
      select: { id: true, status: true },
    });
    const refunded: string[] = [];
    for (const o of orders) {
      if (o.status === 'awaiting_payment') {
        await this.expireOne(o.id);
      } else if (
        await this.cancelForBuyerBySystem(o.id, 'group_cancelled', (x) => !!x.groupOrderId)
      ) {
        refunded.push(o.id);
      }
    }
    return { refunded };
  }

  /** Payment may start only while the order's group (if any) is open and before its close time. */
  async groupOpenForPayment(orderId: string): Promise<boolean> {
    const o = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { groupOrder: { select: { status: true, closesAt: true } } },
    });
    const g = o?.groupOrder;
    return !g || (g.status === 'open' && g.closesAt > new Date());
  }

  /** At a group's close (prompt 29): members who didn't pay drop out (their holds end). */
  async expireUnpaidInGroup(groupOrderId: string): Promise<number> {
    const unpaid = await this.prisma.order.findMany({
      where: { groupOrderId, status: 'awaiting_payment' },
      select: { id: true },
    });
    let n = 0;
    for (const o of unpaid) if (await this.expireOne(o.id)) n += 1;
    return n;
  }

  private async expireOne(id: string): Promise<boolean> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.transition(tx, id, 'awaiting_payment', 'expired', 'system', null);
        await this.catalog.releaseForOrder(tx, id, 'expired');
      });
      return true;
    } catch (err) {
      if (!(err instanceof AppError && err.code === 'invalid_order_status')) throw err;
      return false;
    }
  }

  /** The checks for joining a group at checkout (prompt 29). Throws when it can't. */
  private async groupForCheckout(
    buyerId: string,
    groupOrderId: string,
    sellerId: string,
    pickupSlotStart: string | undefined,
  ): Promise<{ id: string; memberId: string; previousOrderId: string | null; readyFrom: Date }> {
    await this.flags.require('group_orders', buyerId);
    const g = await this.prisma.groupOrder.findUnique({
      where: { id: groupOrderId },
      include: {
        members: { where: { userId: buyerId }, include: { order: { select: { status: true } } } },
      },
    });
    const member = g?.members[0];
    if (!g || !member) {
      throw new AppError('not_group_member', 'Join the group first.', HttpStatus.FORBIDDEN);
    }
    if (g.status !== 'open' || g.closesAt <= new Date()) {
      throw new AppError('group_closed', 'This group order has closed.', HttpStatus.CONFLICT);
    }
    if (g.sellerId !== sellerId) {
      throw new AppError(
        'group_other_maker',
        'Your bag is from another maker. This group orders from one maker.',
        HttpStatus.CONFLICT,
      );
    }
    if (!pickupSlotStart || new Date(pickupSlotStart).getTime() !== g.pickupSlotStart.getTime()) {
      throw new AppError(
        'pickup_slot_unavailable',
        "Group orders are picked up at the group's time.",
        HttpStatus.CONFLICT,
      );
    }
    // One live order per member; a new one may replace an unpaid order that lapsed.
    if (member.order && !['expired', 'cancelled_by_buyer'].includes(member.order.status)) {
      throw new AppError(
        'group_already_ordered',
        'You already have an order in this group.',
        HttpStatus.CONFLICT,
      );
    }
    return {
      id: g.id,
      memberId: member.id,
      previousOrderId: member.orderId,
      // The maker starts at the close: lead times count from then (prompt 29).
      readyFrom: new Date(g.closesAt.getTime() + GROUP_PREP_HOURS * 3_600_000),
    };
  }

  /** A system cancel for the buyer's side (placed or accepted), with a full refund. */
  private async cancelForBuyerBySystem(
    orderId: string,
    reason: string,
    applies: (o: OrderRow) => boolean,
  ): Promise<boolean> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_INCLUDE,
    });
    if (!order || !applies(order) || !['placed', 'accepted'].includes(order.status)) return false;
    try {
      await this.prisma.$transaction(
        (tx) => this.cancelPaid(tx, order, 'cancelled_by_buyer', 'system', null, reason),
        TX_OPTIONS,
      );
    } catch (err) {
      if (err instanceof AppError && err.code === 'invalid_order_status') return false;
      throw err;
    }
    this.analytics.capture(order.buyerId, 'order_cancelled', {
      order_id: order.id,
      by: 'system',
      paid: true,
    });
    return true;
  }

  // ───────────────────────────── Seller suspension (prompt 20) ─────────────────────────────

  /** A maker's orders that are still open, for staff to decide on when suspending. */
  async openForSeller(sellerId: string) {
    return this.prisma.order.findMany({
      where: { sellerId, status: { in: OPEN_FOR_SUSPENSION } },
      select: { id: true, code: true, status: true, totalPaise: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * One open order of a suspended maker, inside the caller's transaction and under the order's
   * row lock. Unpaid: expired at once (stock hold released). Paid, before handover: "refund"
   * cancels it with a full refund (the maker-cancel path: stock back, payable reversed),
   * "complete" leaves it with the maker. Disputes stay in the dispute flow.
   */
  async closeForSuspensionTx(
    tx: Tx,
    input: {
      orderId: string;
      sellerId: string;
      action: 'complete' | 'refund';
      staffUserId: string;
    },
  ): Promise<{ from: OrderStatus; outcome: SuspensionOutcome }> {
    const locked = await this.lockForMoney(tx, input.orderId);
    if (!locked || locked.sellerId !== input.sellerId) {
      throw new AppError('order_not_found', 'This order is not available.', HttpStatus.NOT_FOUND);
    }
    const order = await tx.order.findUniqueOrThrow({
      where: { id: input.orderId },
      include: ORDER_INCLUDE,
    });
    const from = order.status;
    if (from === 'awaiting_payment') {
      await this.transition(
        tx,
        order.id,
        from,
        'expired',
        'admin',
        input.staffUserId,
        'seller_suspended',
      );
      await this.catalog.releaseForOrder(tx, order.id, 'released');
      return { from, outcome: 'expired' };
    }
    if (from === 'in_dispute') return { from, outcome: 'in_dispute' };
    if (from === 'placed' || SELLER_CANCELLABLE.includes(from)) {
      if (input.action === 'complete') return { from, outcome: 'left_to_complete' };
      await this.cancelPaid(
        tx,
        order,
        'cancelled_by_seller',
        'admin',
        input.staffUserId,
        'seller_suspended',
      );
      return { from, outcome: 'refunded' };
    }
    return { from, outcome: 'already_closed' };
  }

  // ───────────────────────────── Commission rules (prompt 20) ─────────────────────────────

  async commissionRules() {
    return this.prisma.commissionRule.findMany({ orderBy: [{ validFrom: 'desc' }] });
  }

  /**
   * Starts an approved commission rule inside the caller's transaction (staff approval is the
   * caller's job). The rule for the same category (or the default) that is live at `validFrom`
   * gets `validTo = validFrom`, so ranges never overlap; a rule already scheduled to start
   * later would overlap, so that is refused.
   */
  async startCommissionRuleTx(
    tx: Tx,
    input: { name: string; categoryId: string | null; rateBps: number; validFrom: Date },
  ) {
    // One change per category at a time (the advisory lock is held until commit).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'commission:' + (input.categoryId ?? 'default')}))`;
    const later = await tx.commissionRule.count({
      where: { categoryId: input.categoryId, validFrom: { gte: input.validFrom } },
    });
    if (later > 0) {
      throw new AppError(
        'commission_overlap',
        'Another change for this category starts at or after this one.',
        HttpStatus.CONFLICT,
      );
    }
    await tx.commissionRule.updateMany({
      where: {
        categoryId: input.categoryId,
        validFrom: { lt: input.validFrom },
        OR: [{ validTo: null }, { validTo: { gt: input.validFrom } }],
      },
      data: { validTo: input.validFrom },
    });
    return tx.commissionRule.create({ data: input });
  }

  // ───────────────────────────── The maker's side ─────────────────────────────

  /** The maker's orders, newest first: only paid ones (placed or later). */
  async sellerList(
    userId: string,
    filter: SellerInboxFilter,
  ): Promise<{ items: SellerOrderView[] }> {
    const sellerId = await this.profiles.ownedShopId(userId);
    if (!sellerId) return { items: [] };
    const rows = await this.prisma.order.findMany({
      // Paid at some point: an unpaid order the buyer cancelled is never the maker's business.
      where: {
        sellerId,
        status: { in: SELLER_INBOX[filter] },
        events: { some: { toStatus: 'placed' } },
        OR: [{ groupOrderId: null }, { groupOrder: { status: 'closed' } }],
      },
      include: ORDER_INCLUDE,
      orderBy: filter === 'new' ? { respondBy: 'asc' } : { createdAt: 'desc' },
      take: 100,
    });
    const [timelines, photos] = await Promise.all([
      this.timelines(rows.map((r) => r.id)),
      this.photosFor(rows),
    ]);
    return { items: rows.map((r) => toSellerView(r, timelines.get(r.id) ?? [], photos)) };
  }

  async sellerGet(userId: string, orderId: string): Promise<SellerOrderView> {
    const order = await this.sellerOwned(userId, orderId);
    const [timelines, photos] = await Promise.all([
      this.timelines([order.id]),
      this.photosFor([order]),
    ]);
    return toSellerView(order, timelines.get(order.id) ?? [], photos);
  }

  private photosFor(orders: OrderRow[]): Promise<Map<string, Image>> {
    return this.catalog.coverPhotos(orders.flatMap((o) => o.items.map((i) => i.productId)));
  }

  /** Accept: the buyer gets their pickup / handover code (made now; only a keyed hash is kept). */
  async accept(userId: string, orderId: string): Promise<SellerOrderView> {
    const order = await this.sellerOwned(userId, orderId);
    const now = new Date();
    if (order.status === 'placed' && order.respondBy && order.respondBy <= now) {
      throw new AppError(
        'reply_deadline_passed',
        'The time to accept this order is over. It is being cancelled and refunded.',
        HttpStatus.CONFLICT,
      );
    }
    const nonce = newCodeNonce();
    const code = pickupCode(order.id, nonce);
    await this.prisma.$transaction((tx) =>
      this.transition(
        tx,
        order.id,
        'placed',
        'accepted',
        'seller',
        userId,
        undefined,
        {
          acceptedAt: now,
          pickupCodeNonce: nonce,
          pickupCodeHash: pickupCodeHash(order.id, code),
          pickupCodeAttempts: 0,
        },
        // The deadline holds even if the auto-cancel job hasn't run yet.
        { OR: [{ respondBy: null }, { respondBy: { gt: now } }] },
      ),
    );
    const placedAt = await this.placedAt(order.id);
    this.analytics.capture(userId, 'order_accepted', {
      order_id: order.id,
      seller_id: order.sellerId,
      minutes_to_respond: placedAt
        ? Math.max(0, Math.round((Date.now() - placedAt.getTime()) / 60_000))
        : 0,
    });
    return this.sellerGet(userId, orderId);
  }

  /**
   * A paid order of customised pieces only: the maker already approved each one (price and days),
   * so it is accepted at once. Anything else in the bag, a gift or a group order waits for the
   * maker as usual. Safe to run twice.
   */
  async acceptApproved(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { status: true, sellerId: true, ...APPROVED_SELECT },
    });
    if (!order || order.status !== 'placed' || !isApproved(order)) return;
    const owner = (await this.profiles.ownerUserIds([order.sellerId])).get(order.sellerId);
    if (owner) await this.accept(owner, orderId);
  }

  /** The buyer's unpaid, still open order that holds this product, if there is one. */
  async awaitingPaymentFor(buyerId: string, productId: string): Promise<string | null> {
    const order = await this.prisma.order.findFirst({
      where: { buyerId, status: 'awaiting_payment', items: { some: { productId } } },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    });
    return order?.id ?? null;
  }

  /** Reject a paid order before accepting: stock back on sale, the buyer refunded automatically. */
  async reject(
    userId: string,
    orderId: string,
    reason: 'out_of_stock' | 'cannot_make_in_time' | 'shop_closed' | 'other',
  ): Promise<SellerOrderView> {
    const order = await this.sellerOwned(userId, orderId);
    if (order.status !== 'placed') throw invalidStatus();
    await this.prisma.$transaction(
      (tx) =>
        this.cancelPaid(
          tx,
          order,
          'cancelled_by_seller',
          'seller',
          userId,
          `seller_rejected:${reason}`,
        ),
      TX_OPTIONS,
    );
    this.analytics.capture(userId, 'order_rejected', {
      order_id: order.id,
      seller_id: order.sellerId,
      reason,
    });
    return this.sellerGet(userId, orderId);
  }

  /**
   * The maker can't complete an accepted order after all (prompt 18): cancelled, stock back on
   * sale and a full automatic refund. Only before handover; after it, refunds are for staff.
   */
  async sellerCancel(
    userId: string,
    orderId: string,
    reason: 'out_of_stock' | 'cannot_make_in_time' | 'shop_closed' | 'damaged' | 'other',
  ): Promise<SellerOrderView> {
    const order = await this.sellerOwned(userId, orderId);
    if (!SELLER_CANCELLABLE.includes(order.status)) throw invalidStatus();
    await this.prisma.$transaction(
      (tx) =>
        this.cancelPaid(
          tx,
          order,
          'cancelled_by_seller',
          'seller',
          userId,
          `seller_cancelled:${reason}`,
        ),
      TX_OPTIONS,
    );
    this.analytics.capture(userId, 'order_cancelled', {
      order_id: order.id,
      by: 'seller',
      paid: true,
    });
    return this.sellerGet(userId, orderId);
  }

  async markPreparing(userId: string, orderId: string): Promise<SellerOrderView> {
    const order = await this.sellerOwned(userId, orderId);
    assertGiftClaimed(order);
    await this.prisma.$transaction((tx) =>
      this.transition(tx, order.id, 'accepted', 'preparing', 'seller', userId),
    );
    return this.sellerGet(userId, orderId);
  }

  /** Ready for pickup, or out for delivery (local delivery). */
  async markReady(userId: string, orderId: string): Promise<SellerOrderView> {
    const order = await this.sellerOwned(userId, orderId);
    assertGiftClaimed(order);
    const to = order.fulfilmentMode === 'pickup' ? 'ready_for_pickup' : 'out_for_delivery';
    await this.prisma.$transaction((tx) =>
      this.transition(tx, order.id, 'preparing', to, 'seller', userId),
    );
    return this.sellerGet(userId, orderId);
  }

  /**
   * Handover: the maker types the buyer's code. Each try is counted atomically BEFORE comparing
   * (so parallel guesses can't exceed 5); the comparison is constant time; a right code completes
   * the order once (compare-and-set) and can't be used again. The code is never logged.
   */
  async complete(userId: string, orderId: string, code: string): Promise<SellerOrderView> {
    const order = await this.sellerOwned(userId, orderId);
    if (order.status !== 'ready_for_pickup' && order.status !== 'out_for_delivery') {
      throw invalidStatus();
    }
    const counted = await this.prisma.$queryRaw<{ hash: string | null; attempts: number }[]>`
      UPDATE orders SET pickup_code_attempts = pickup_code_attempts + 1, updated_at = now()
      WHERE id = ${order.id}::uuid AND status = ${order.status}::"OrderStatus"
        AND pickup_code_used_at IS NULL AND pickup_code_attempts < ${PICKUP_CODE_MAX_ATTEMPTS}
      RETURNING pickup_code_hash AS hash, pickup_code_attempts AS attempts`;
    const row = counted[0];
    if (!row) {
      const now = await this.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      if (now.pickupCodeAttempts >= PICKUP_CODE_MAX_ATTEMPTS && !now.pickupCodeUsedAt) {
        throw new AppError(
          'pickup_code_locked',
          `Too many wrong codes. Contact ${APP_NAME} support to finish this order.`,
          HttpStatus.CONFLICT,
        );
      }
      throw invalidStatus();
    }
    if (!row.hash || !pickupCodeMatches(order.id, code, row.hash)) {
      throw new AppError(
        'pickup_code_wrong',
        "That code doesn't match. Ask the buyer again.",
        HttpStatus.BAD_REQUEST,
        {
          attemptsLeft: Math.max(0, PICKUP_CODE_MAX_ATTEMPTS - row.attempts),
        },
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: order.id, pickupCodeUsedAt: null },
        data: { pickupCodeUsedAt: new Date() },
      });
      if (count !== 1) throw invalidStatus();
      await this.transition(tx, order.id, order.status, 'completed', 'seller', userId);
    });
    this.analytics.capture(userId, 'order_delivered', {
      order_id: order.id,
      seller_id: order.sellerId,
      fulfilment_mode: order.fulfilmentMode,
    });
    return this.sellerGet(userId, orderId);
  }

  /**
   * Every minute: makers who haven't replied get a reminder 2 hours and 30 minutes before the
   * deadline (each once, marked on the order), and orders past the deadline are cancelled and
   * refunded (system). Each step is a compare-and-set, so an accept at the same moment wins or
   * loses cleanly and the job is safe to run on several workers.
   */
  async respondDeadlines(
    now = new Date(),
    limit = 200,
  ): Promise<{ reminded: number; cancelled: number }> {
    let reminded = 0;
    let cancelled = 0;
    for (const final of [false, true]) {
      const column = final ? 'sellerFinalRemindedAt' : 'sellerRemindedAt';
      const due = await this.prisma.order.findMany({
        where: {
          status: 'placed',
          [column]: null,
          OR: [{ groupOrderId: null }, { groupOrder: { status: 'closed' } }],
          respondBy: {
            gt: now,
            lte: new Date(now.getTime() + (final ? FINAL_REMIND_BEFORE_MS : REMIND_BEFORE_MS)),
          },
        },
        select: { id: true },
        take: limit,
      });
      for (const { id } of due) {
        const sent = await this.prisma.$transaction(async (tx) => {
          const { count } = await tx.order.updateMany({
            where: { id, status: 'placed', [column]: null },
            data: { [column]: now },
          });
          if (count !== 1) return false;
          await tx.outboxEvent.create({
            data: {
              topic: 'order.seller_reminder',
              aggregateId: id,
              payload: { orderId: id, final },
            },
          });
          return true;
        });
        if (sent) reminded += 1;
      }
    }

    const late = await this.prisma.order.findMany({
      where: { status: 'placed', respondBy: { lte: now } },
      include: ORDER_INCLUDE,
      orderBy: { respondBy: 'asc' },
      take: limit,
    });
    for (const order of late) {
      try {
        await this.prisma.$transaction(
          (tx) =>
            this.cancelPaid(tx, order, 'cancelled_by_seller', 'system', null, 'no_reply_in_time'),
          TX_OPTIONS,
        );
        cancelled += 1;
        this.analytics.capture(order.buyerId, 'order_cancelled', {
          order_id: order.id,
          by: 'system',
          paid: true,
        });
      } catch (err) {
        // The maker accepted (or rejected) a moment ago: the compare-and-set lost, which is fine.
        if (!(err instanceof AppError && err.code === 'invalid_order_status')) throw err;
      }
    }
    return { reminded, cancelled };
  }

  // ── For staff refunds and settlement (they never read order tables) ──

  /**
   * Locks an order row (FOR UPDATE) inside the caller's transaction, so a staff refund and the
   * settlement of that order can never interleave. Returns what they need, or null.
   */
  async lockForMoney(
    tx: Tx,
    orderId: string,
  ): Promise<{
    id: string;
    status: OrderStatus;
    sellerId: string;
    buyerId: string;
    totalPaise: bigint;
    placingPaymentId: string | null;
  } | null> {
    const rows = await tx.$queryRaw<
      {
        id: string;
        status: OrderStatus;
        seller_id: string;
        buyer_id: string;
        total_paise: bigint;
      }[]
    >`SELECT id, status, seller_id, buyer_id, total_paise FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row) return null;
    const placed = await tx.orderEvent.findFirst({
      where: { orderId, toStatus: 'placed' },
      orderBy: { createdAt: 'desc' },
      select: { note: true },
    });
    return {
      id: row.id,
      status: row.status,
      sellerId: row.seller_id,
      buyerId: row.buyer_id,
      totalPaise: row.total_paise,
      placingPaymentId: placed?.note ?? null,
    };
  }

  /** A staff refund was approved: the order is refunded or partly refunded (compare-and-set). */
  async markRefunded(
    tx: Tx,
    orderId: string,
    from: OrderStatus,
    full: boolean,
    staffUserId: string,
    refundId: string,
  ): Promise<void> {
    await this.transition(
      tx,
      orderId,
      from,
      full ? 'refunded' : 'partially_refunded',
      'admin',
      staffUserId,
      `refund:${refundId}`,
    );
  }

  // ── For disputes and reviews (trust; they never read order tables) ──

  /** A buyer opens a dispute on a completed order (inside the caller's tx, order row locked). */
  async openDispute(tx: Tx, orderId: string, buyerId: string): Promise<void> {
    await this.transition(tx, orderId, 'completed', 'in_dispute', 'buyer', buyerId, 'dispute');
  }

  /** The order row locked (the lock settlement and refunds take), with what a dispute checks. */
  async lockForDispute(tx: Tx, orderId: string) {
    const order = await this.lockForMoney(tx, orderId);
    if (!order) return null;
    const { completedAt } = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { completedAt: true },
    });
    return { ...order, completedAt };
  }

  /** The buyer withdrew their dispute: the order is completed again. */
  async withdrawDispute(tx: Tx, orderId: string, buyerId: string): Promise<void> {
    await this.transition(
      tx,
      orderId,
      'in_dispute',
      'completed',
      'buyer',
      buyerId,
      'dispute_withdrawn',
    );
  }

  /** Ops decided no refund: the order is completed again (its completion time unchanged). */
  async closeDisputeNoRefund(tx: Tx, orderId: string, staffUserId: string): Promise<void> {
    await this.transition(
      tx,
      orderId,
      'in_dispute',
      'completed',
      'admin',
      staffUserId,
      'dispute_no_refund',
    );
  }

  /** What a review needs about the order item it's for. */
  async reviewFacts(orderItemId: string) {
    const item = await this.prisma.orderItem.findUnique({
      where: { id: orderItemId },
      select: {
        id: true,
        productId: true,
        titleSnapshot: true,
        product: { select: { customisedAs: { select: { productId: true } } } },
        order: {
          select: { id: true, buyerId: true, sellerId: true, status: true, completedAt: true },
        },
      },
    });
    if (!item) return null;
    return {
      orderItemId: item.id,
      // A customised piece is a hidden one-off product: its review belongs to the listing it was
      // made from, where other buyers can read it.
      productId: item.product.customisedAs?.productId ?? item.productId,
      title: item.titleSnapshot,
      orderId: item.order.id,
      buyerId: item.order.buyerId,
      sellerId: item.order.sellerId,
      status: item.order.status,
      completedAt: item.order.completedAt,
    };
  }

  /** Purchase-time titles of order items, for review lists. */
  async itemTitles(orderItemIds: string[]): Promise<Map<string, string>> {
    const rows = await this.prisma.orderItem.findMany({
      where: { id: { in: orderItemIds } },
      select: { id: true, titleSnapshot: true },
    });
    return new Map(rows.map((r) => [r.id, r.titleSnapshot]));
  }

  // ── For messaging and notifications (they never read order tables) ──

  /** Who is on an order and where it stands. */
  async participants(orderId: string): Promise<{
    orderId: string;
    code: string;
    buyerId: string;
    sellerId: string;
    sellerUserId: string | null;
    status: OrderStatus;
    fulfilmentMode: string;
    businessName: string;
    totalPaise: bigint;
    respondBy: Date | null;
    /** Order Together (prompt 29): the maker hears about these once, when the group closes. */
    groupOrderId: string | null;
    /** False while the order's group hasn't closed (or was cancelled): the maker doesn't know it. */
    makerSees: boolean;
    /** Customised pieces the maker approved before payment: accepted without asking again. */
    approved: boolean;
    /** Paid at some point (chat and the maker only ever deal with those). */
    wasPlaced: boolean;
    endedAt: Date | null;
  } | null> {
    const o = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        code: true,
        buyerId: true,
        sellerId: true,
        status: true,
        fulfilmentMode: true,
        sellerSnapshot: true,
        updatedAt: true,
        completedAt: true,
        totalPaise: true,
        respondBy: true,
        groupOrder: { select: { status: true } },
        ...APPROVED_SELECT,
      },
    });
    if (!o) return null;
    const [owners, placedAt] = await Promise.all([
      this.profiles.ownerUserIds([o.sellerId]),
      this.placedAt(o.id),
    ]);
    const owner = owners.get(o.sellerId) ?? null;
    const ended = [
      'completed',
      'cancelled_by_buyer',
      'cancelled_by_seller',
      'expired',
      'refunded',
    ].includes(o.status);
    return {
      orderId: o.id,
      code: o.code,
      buyerId: o.buyerId,
      sellerId: o.sellerId,
      sellerUserId: owner,
      status: o.status,
      fulfilmentMode: o.fulfilmentMode,
      businessName: (o.sellerSnapshot as { businessName: string }).businessName,
      totalPaise: o.totalPaise,
      respondBy: o.respondBy,
      groupOrderId: o.groupOrderId,
      makerSees: !o.groupOrder || o.groupOrder.status === 'closed',
      approved: isApproved(o),
      wasPlaced: placedAt !== null,
      endedAt: ended ? (o.completedAt ?? o.updatedAt) : null,
    };
  }

  /** Paid orders that were later cancelled (for the ledger's reversal backfill). */
  async cancelledAfterPlacedIds(): Promise<string[]> {
    const placed = await this.placedOrderIds();
    if (placed.length === 0) return [];
    const rows = await this.prisma.order.findMany({
      where: { id: { in: placed }, status: { in: ['cancelled_by_buyer', 'cancelled_by_seller'] } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  /** Whether an order was ever placed (paid). */
  async wasPlaced(orderId: string): Promise<boolean> {
    return (await this.placedAt(orderId)) !== null;
  }

  private async placedAt(orderId: string): Promise<Date | null> {
    const e = await this.prisma.orderEvent.findFirst({
      where: { orderId, toStatus: 'placed' },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    return e?.createdAt ?? null;
  }

  private async timelines(orderIds: string[]): Promise<Map<string, TimelineRow[]>> {
    const map = new Map<string, TimelineRow[]>();
    if (orderIds.length === 0) return map;
    const rows = await this.prisma.orderEvent.findMany({
      where: { orderId: { in: orderIds } },
      select: { orderId: true, toStatus: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    for (const r of rows) map.set(r.orderId, [...(map.get(r.orderId) ?? []), r]);
    return map;
  }

  private async sellerOwned(userId: string, orderId: string): Promise<OrderRow> {
    const sellerId = await this.profiles.ownedShopId(userId);
    const order = sellerId
      ? await this.prisma.order.findFirst({
          where: {
            id: orderId,
            sellerId,
            status: { in: SELLER_VISIBLE },
            events: { some: { toStatus: 'placed' } },
            // A group's orders reach the maker together, at the close (prompt 29).
            OR: [{ groupOrderId: null }, { groupOrder: { status: 'closed' } }],
          },
          include: ORDER_INCLUDE,
        })
      : null;
    if (!order)
      throw new AppError('order_not_found', 'This order is not available.', HttpStatus.NOT_FOUND);
    return order;
  }

  /**
   * A payment for this order was verified (outbox `payment.verified`). Safe to run twice.
   * Unpaid or expired order: lower stock (catalog, under row locks) and place it. If the stock is
   * gone (late payment) or the order was closed meanwhile (cancelled), ask payments to refund
   * (`order.refund_needed`). Never changes a payment itself.
   */
  async onPaymentVerified(input: { orderId: string; paymentId: string }): Promise<void> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ status: OrderStatus; placed_by: string | null }[]>`
        SELECT o.status, (SELECT e.note FROM order_events e WHERE e.order_id = o.id AND e.to_status = 'placed' LIMIT 1) AS placed_by
        FROM orders o WHERE o.id = ${input.orderId}::uuid FOR UPDATE`;
      const row = rows[0];
      if (!row) return 'missing' as const;
      if (row.placed_by === input.paymentId) return 'already' as const;
      if (row.status !== 'awaiting_payment' && row.status !== 'expired') {
        await this.refundNeeded(
          tx,
          input,
          row.status === 'placed' ? 'second_payment' : 'order_closed',
          'never_placed',
        );
        return 'refund' as const;
      }
      // A suspended shop never gets a new order: the money goes back (prompt 20).
      const { sellerId } = await tx.order.findUniqueOrThrow({
        where: { id: input.orderId },
        select: { sellerId: true },
      });
      if ((await this.profiles.lockShopStatusTx(tx, sellerId)) === 'suspended') {
        await this.refundNeeded(tx, input, 'seller_suspended', 'never_placed');
        return 'refund' as const;
      }
      // Order Together (prompt 29): only while the group is open (the close takes this row's
      // lock FOR UPDATE, so a payment and the close never cross). The maker's deadline counts
      // from the close.
      const { groupOrderId } = await tx.order.findUniqueOrThrow({
        where: { id: input.orderId },
        select: { groupOrderId: true },
      });
      let placedExtra: Prisma.OrderUpdateManyMutationInput = {};
      if (groupOrderId) {
        const g = await tx.$queryRaw<{ status: string; closes_at: Date }[]>`
          SELECT status, closes_at FROM group_orders WHERE id = ${groupOrderId}::uuid FOR SHARE`;
        if (g[0]?.status !== 'open' || g[0].closes_at <= new Date()) {
          await this.refundNeeded(tx, input, 'group_closed', 'never_placed');
          return 'refund' as const;
        }
        placedExtra = { respondBy: respondBy(g[0].closes_at) };
      }
      const items = await tx.orderItem.findMany({ where: { orderId: input.orderId } });
      const ok = await this.catalog.commitForOrder(tx, {
        orderId: input.orderId,
        lines: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      });
      if (!ok) {
        await this.refundNeeded(tx, input, 'out_of_stock', 'never_placed');
        return 'refund' as const;
      }
      await this.transition(
        tx,
        input.orderId,
        row.status,
        'placed',
        'system',
        null,
        input.paymentId,
        placedExtra,
      );
      return 'placed' as const;
    }, TX_OPTIONS);

    if (outcome === 'placed') {
      const order = await this.prisma.order.findUniqueOrThrow({ where: { id: input.orderId } });
      this.analytics.capture(order.buyerId, 'order_paid', {
        order_id: order.id,
        seller_id: order.sellerId,
        total_paise: paiseToNumber(order.totalPaise),
        fulfilment_mode: order.fulfilmentMode,
      });
    }
  }

  private async refundNeeded(
    tx: Tx,
    input: { orderId: string; paymentId: string },
    reason: string,
    kind: 'order_cancelled' | 'never_placed',
  ): Promise<void> {
    await tx.outboxEvent.create({
      data: {
        topic: 'order.refund_needed',
        aggregateId: input.orderId,
        payload: { ...input, reason, kind },
      },
    });
  }

  /** For payments: unpaid orders whose hold time is over (check them with Razorpay first). */
  async dueForExpiry(limit = 200): Promise<string[]> {
    const rows = await this.prisma.order.findMany({
      where: { status: 'awaiting_payment', expiresAt: { lte: new Date() } },
      select: { id: true },
      orderBy: { expiresAt: 'asc' }, // the same ones expireDue takes next
      take: limit,
    });
    return rows.map((r) => r.id);
  }

  // ── For the ledger (it never reads order tables itself) ──

  /** What the ledger needs to post an order's seller payable and settlement. */
  async ledgerFacts(orderIds: string[]) {
    const rows = await this.prisma.order.findMany({
      where: { id: { in: orderIds } },
      select: {
        id: true,
        sellerId: true,
        status: true,
        subtotalPaise: true,
        deliveryFeePaise: true,
        totalPaise: true,
        commissionPaise: true,
        completedAt: true,
      },
    });
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** One shop's orders with an open problem report (for its earnings page). */
  inDisputeCount(sellerId: string): Promise<number> {
    return this.prisma.order.count({ where: { sellerId, status: 'in_dispute' } });
  }

  /**
   * Completed orders past the dispute window (status still `completed`: no dispute or refund),
   * oldest first, one keyset page at a time on (completed_at, id).
   */
  async settlementCandidates(
    completedBefore: Date,
    after: { completedAt: Date; id: string } | null,
    limit = 500,
    sellerId?: string,
  ): Promise<{ id: string; completedAt: Date }[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        ...(sellerId ? { sellerId } : {}),
        // Partly refunded by staff: the rest still settles (net of the refunds).
        status: { in: ['completed', 'partially_refunded'] },
        completedAt: { lte: completedBefore },
        ...(after
          ? {
              OR: [
                { completedAt: { gt: after.completedAt } },
                { completedAt: after.completedAt, id: { gt: after.id } },
              ],
            }
          : {}),
      },
      select: { id: true, completedAt: true },
      orderBy: [{ completedAt: 'asc' }, { id: 'asc' }],
      take: limit,
    });
    return rows.map((r) => ({ id: r.id, completedAt: r.completedAt! }));
  }

  /** Orders that were placed (paid) at some point and not refunded, for the completeness check. */
  async placedOrderIds(): Promise<string[]> {
    const rows = await this.prisma.orderEvent.findMany({
      where: { toStatus: 'placed' },
      select: { orderId: true },
      distinct: ['orderId'],
    });
    return rows.map((r) => r.orderId);
  }

  /** For payments: an order's current status, or null. */
  async statusOf(orderId: string): Promise<OrderStatus | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { status: true },
    });
    return row?.status ?? null;
  }

  /** Expires unpaid orders whose hold time is over. Safe to run any number of times. */
  async expireDue(limit = 200): Promise<number> {
    const due = await this.prisma.order.findMany({
      where: { status: 'awaiting_payment', expiresAt: { lte: new Date() } },
      select: { id: true },
      orderBy: { expiresAt: 'asc' },
      take: limit,
    });
    let expired = 0;
    for (const { id } of due) {
      try {
        await this.prisma.$transaction(async (tx) => {
          await this.transition(tx, id, 'awaiting_payment', 'expired', 'system', null);
          await this.catalog.releaseForOrder(tx, id, 'expired');
        });
        expired += 1;
      } catch (err) {
        // Cancelled or paid in the meantime: the compare-and-set lost, which is fine.
        if (!(err instanceof AppError && err.code === 'invalid_order_status')) throw err;
      }
    }
    return expired;
  }

  /**
   * Moves an order from `from` to `to` only if it is still in `from` (compare-and-set), so a
   * cancel, the expiry job and a payment can never overwrite each other.
   */
  private async transition(
    tx: Tx,
    orderId: string,
    from: OrderStatus,
    to: OrderStatus,
    actor: OrderActor,
    actorId: string | null,
    note?: string,
    extra: Prisma.OrderUpdateManyMutationInput = {},
    guard: Prisma.OrderWhereInput = {},
  ): Promise<void> {
    if (!canTransitionOrder(from, to, actor)) throw invalidStatus();
    const { count } = await tx.order.updateMany({
      where: { ...guard, id: orderId, status: from },
      data: {
        // The maker must reply by 21:00 IST (next day when placed from 18:00); `extra` may set
        // another (a group order's deadline counts from its close, prompt 29).
        ...(to === 'placed' ? { respondBy: respondBy(new Date()) } : {}),
        ...extra,
        status: to,
        // Back from a dispute with no refund keeps its original completion time (settlement
        // and the review window don't move).
        ...(to === 'completed' && from !== 'in_dispute' ? { completedAt: new Date() } : {}),
        ...(to === 'awaiting_payment' ? {} : { expiresAt: null }),
      },
    });
    if (count !== 1) throw invalidStatus();
    await this.recordChange(
      tx,
      orderId,
      from,
      to,
      actorId,
      `order.${to}`,
      { from, to, actor },
      note,
    );
  }

  private async recordChange(
    tx: Tx,
    orderId: string,
    from: OrderStatus | null,
    to: OrderStatus,
    actorId: string | null,
    topic: string,
    payload: Prisma.InputJsonObject,
    note?: string,
  ): Promise<void> {
    await tx.orderEvent.create({
      data: { orderId, fromStatus: from, toStatus: to, actorId, note: note ?? null },
    });
    await tx.outboxEvent.create({
      data: { topic, aggregateId: orderId, payload: { orderId, ...payload } },
    });
  }

  private async owned(buyerId: string, orderId: string): Promise<OrderRow> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, buyerId },
      include: ORDER_INCLUDE,
    });
    if (!order)
      throw new AppError('order_not_found', 'This order is not available.', HttpStatus.NOT_FOUND);
    return order;
  }
}

function invalidStatus(): AppError {
  return new AppError(
    'invalid_order_status',
    'This order can no longer be changed that way.',
    HttpStatus.CONFLICT,
  );
}

function newOrderCode(): string {
  let s = 'XT-';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

interface ViewExtras {
  timeline: TimelineRow[];
  /** Product photos by product id. */
  photos?: Map<string, Image>;
  pickupCode?: string | null;
  pickupPlace?: { addressLine: string; landmark: string | null } | null;
}

function baseView(o: OrderRow, timeline: TimelineRow[], photos?: Map<string, Image>) {
  const seller = o.sellerSnapshot as {
    handle: string;
    businessName: string;
    areaName: string | null;
    city: string;
  };
  return {
    id: o.id,
    code: o.code,
    status: o.status,
    fulfilmentMode: o.fulfilmentMode as OrderView['fulfilmentMode'],
    seller: {
      handle: seller.handle,
      businessName: seller.businessName,
      areaName: seller.areaName,
      city: seller.city,
    },
    items: o.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      variantId: i.variantId,
      title: i.titleSnapshot,
      titleTa: i.titleTaSnapshot,
      variantLabel: i.variantSnapshot,
      unitPricePaise: paiseToNumber(i.unitPricePaise),
      quantity: i.quantity,
      lineTotalPaise: paiseToNumber(i.lineTotalPaise),
      photo: photos?.get(i.productId) ?? null,
      customisation: i.customisation as CustomisationSnapshot | null,
    })),
    subtotalPaise: paiseToNumber(o.subtotalPaise),
    deliveryFeePaise: paiseToNumber(o.deliveryFeePaise),
    totalPaise: paiseToNumber(o.totalPaise),
    createdAt: o.createdAt.toISOString(),
    scheduledFor: o.scheduledFor ? o.scheduledFor.toISOString().slice(0, 10) : null,
    pickupSlot:
      o.pickupSlotStart && o.pickupSlotEnd
        ? { start: o.pickupSlotStart.toISOString(), end: o.pickupSlotEnd.toISOString() }
        : null,
    respondBy: o.status === 'placed' && o.respondBy ? o.respondBy.toISOString() : null,
    timeline: timeline.map((t) => ({ status: t.toStatus, at: t.createdAt.toISOString() })),
  };
}

function addressOf(o: OrderRow): OrderView['address'] {
  const address = o.addressSnapshot as OrderView['address'];
  return address
    ? {
        name: address.name,
        phone: address.phone,
        line1: address.line1,
        line2: address.line2 ?? null,
        landmark: address.landmark ?? null,
        city: address.city,
        state: address.state,
        pincode: address.pincode,
      }
    : null;
}

/** The sender's view of a gift: never the recipient's address or the handover code. */
function giftView(g: GiftOrder): OrderView['gift'] {
  return {
    recipientName: g.recipientName,
    status: g.status,
    shareUrl: g.status === 'awaiting_recipient' ? giftLink(g.id) : null,
    claimBy: g.claimBy.toISOString(),
    deliverySlot:
      g.deliverySlotStart && g.deliverySlotEnd
        ? { start: g.deliverySlotStart.toISOString(), end: g.deliverySlotEnd.toISOString() }
        : null,
    hasVoiceNote: !!g.voiceNoteId,
  };
}

/** A gift can't be made or sent out before the recipient chose a time and gave the address. */
function assertGiftClaimed(o: OrderRow): void {
  if (o.gift && o.gift.status !== 'confirmed') {
    throw new AppError(
      'gift_awaiting_recipient',
      'Wait for the recipient to choose a time and give their address.',
      HttpStatus.CONFLICT,
    );
  }
}

function toView(o: OrderRow, x: ViewExtras): OrderView {
  return {
    ...baseView(o, x.timeline, x.photos),
    address: o.gift ? null : addressOf(o),
    groupOrderId: o.groupOrderId,
    gift: o.gift ? giftView(o.gift) : null,
    expiresAt: o.status === 'awaiting_payment' && o.expiresAt ? o.expiresAt.toISOString() : null,
    pickupCode: x.pickupCode ?? null,
    pickupPlace: x.pickupPlace ?? null,
    canCancel: CANCELLABLE_BY_BUYER.includes(o.status),
  };
}

/** The maker's view: the delivery address only after accepting; never the pickup code. */
function toSellerView(
  o: OrderRow,
  timeline: TimelineRow[],
  photos: Map<string, Image>,
): SellerOrderView {
  const address = addressOf(o);
  const accepted = o.acceptedAt !== null;
  const actions: SellerOrderView['actions'] =
    o.status === 'placed'
      ? ['accept', 'reject']
      : o.status === 'accepted'
        ? ['preparing', 'cancel']
        : o.status === 'preparing'
          ? ['ready', 'cancel']
          : o.status === 'ready_for_pickup' || o.status === 'out_for_delivery'
            ? ['complete', 'cancel']
            : [];
  return {
    ...baseView(o, timeline, photos),
    address: accepted ? address : null,
    deliveryPincode: address?.pincode ?? null,
    gift: o.gift
      ? {
          recipientName: o.gift.recipientName,
          confirmed: o.gift.status === 'confirmed',
          deliverySlot:
            o.gift.deliverySlotStart && o.gift.deliverySlotEnd
              ? {
                  start: o.gift.deliverySlotStart.toISOString(),
                  end: o.gift.deliverySlotEnd.toISOString(),
                }
              : null,
        }
      : null,
    actions,
  };
}
