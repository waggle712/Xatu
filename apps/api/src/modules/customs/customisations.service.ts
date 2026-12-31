import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  type AcceptCustomisationResult,
  type CreateCustomisation,
  CUSTOMISATION_OPEN,
  type CustomisationAccept,
  type CustomisationLine,
  type CustomisationOffer,
  type CustomisationSnapshot,
  type CustomisationView,
  CUSTOMISE_MAX_MESSAGES,
  CUSTOMISE_MAX_OPEN,
  CUSTOMISE_MAX_TOTAL_PAISE,
  CUSTOMISE_REPLY_HOURS,
  customiseEstimate,
  customiseLines,
  customiseProblems,
  formatPaise,
  maskContacts,
  type NotificationTemplate,
} from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { paiseToBigInt, paiseToNumber } from '../../common/money.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { OutboxMessage } from '../../outbox/outbox.relay.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { FlagsService } from '../flags/flags.service.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CartService } from '../orders/cart.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';

type Tx = Prisma.TransactionClient;
type Status = CustomisationView['status'];
type Side = 'buyer' | 'maker';
/** What happened, for the notification (outbox topic `customisation.changed`). */
type Change =
  | 'requested'
  | 'answered'
  | 'cancelled'
  | 'question'
  | 'approved'
  | 'offer_changed'
  | 'declined'
  | 'expired';

const INCLUDE = {
  messages: { orderBy: { createdAt: 'asc' } },
  product: { select: { id: true, title: true, titleTa: true } },
  buyer: { select: { name: true } },
} satisfies Prisma.CustomisationInclude;
type Row = Prisma.CustomisationGetPayload<{ include: typeof INCLUDE }>;

const DAY_MS = 86_400_000;
const MAX_NEEDED_DAYS = 120;

const NOTICE: Record<Change, { to: Side; template: NotificationTemplate }> = {
  requested: { to: 'maker', template: 'customise_request_for_seller' },
  answered: { to: 'maker', template: 'customise_answer_for_seller' },
  cancelled: { to: 'maker', template: 'customise_cancelled_for_seller' },
  question: { to: 'buyer', template: 'customise_question_for_buyer' },
  approved: { to: 'buyer', template: 'customise_approved_for_buyer' },
  offer_changed: { to: 'buyer', template: 'customise_changed_for_buyer' },
  declined: { to: 'buyer', template: 'customise_declined_for_buyer' },
  expired: { to: 'buyer', template: 'customise_expired_for_buyer' },
};

/**
 * "Customise this product": one buyer, one maker, one product. The maker approves the price and
 * days, then the buyer pays through the normal bag and checkout. Every step locks the request row
 * and checks its status, so two taps or two phones can't both win. Owns customisations and
 * customisation_messages.
 */
@Injectable()
export class CustomisationsService {
  private readonly logger = new Logger(CustomisationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FlagsService,
    private readonly media: MediaService,
    private readonly catalog: CatalogService,
    private readonly cart: CartService,
    private readonly orders: OrdersService,
    private readonly profiles: ProfilesService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── Buyer ──

  async create(buyerId: string, input: CreateCustomisation): Promise<CustomisationView> {
    await this.flags.requireNotKilled('custom_products');
    const product = await this.catalog.customisable(input.productId, input.variantId);
    if (!product) throw productGone();
    const shop = await this.profiles.shopForOrder(product.sellerId);
    if (!shop) throw productGone();
    if (shop.ownerUserId === buyerId) {
      throw new AppError(
        'cannot_buy_own',
        "You can't buy from your own shop.",
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!shop.acceptingOrders) throw notAccepting();

    const { settings } = product;
    const problems = customiseProblems(settings, input);
    if (problems.length > 0) {
      throw new AppError(
        'customise_incomplete',
        'Check your choices and try again.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { problems },
      );
    }
    // Refused, not hidden: what is painted or engraved must be exactly what the buyer typed.
    if (input.text && maskContacts(input.text) !== input.text) {
      throw new AppError(
        'contact_details',
        "Phone numbers, emails and links can't be added here.",
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (input.photoId) await this.media.requireReady(buyerId, input.photoId, 'request_photo');
    const neededBy = input.neededBy ? new Date(`${input.neededBy}T00:00:00.000Z`) : null;
    if (neededBy) {
      const today = istToday().getTime();
      const at = neededBy.getTime();
      if (Number.isNaN(at) || at < today || at > today + MAX_NEEDED_DAYS * DAY_MS) {
        throw new AppError(
          'needed_by_out_of_range',
          `Pick a date from today to ${MAX_NEEDED_DAYS} days away.`,
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
    }

    const lines = customiseLines(settings, input, product.variantLabel);
    const total = customiseEstimate(product.basePaise, settings.feePaise, lines, input.quantity);
    if (total !== input.expectedTotalPaise) {
      throw new AppError(
        'price_changed',
        'The price changed. Check the new total and try again.',
        HttpStatus.CONFLICT,
        { totalPaise: total },
      );
    }
    if (total > CUSTOMISE_MAX_TOTAL_PAISE) {
      throw new AppError(
        'customise_too_large',
        `One request can be up to ${formatPaise(CUSTOMISE_MAX_TOTAL_PAISE)}. Ask for fewer pieces.`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const id = await this.prisma.$transaction(async (tx) => {
      // Counted under a lock, so two taps can't both make one too many.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customise:${buyerId}`}))`;
      const open = await tx.customisation.count({
        where: { buyerId, status: { in: CUSTOMISATION_OPEN } },
      });
      if (open >= CUSTOMISE_MAX_OPEN) {
        throw new AppError(
          'too_many_requests_open',
          `You can have ${CUSTOMISE_MAX_OPEN} custom requests open at a time.`,
          HttpStatus.CONFLICT,
        );
      }
      const row = await tx.customisation.create({
        data: {
          productId: input.productId,
          sellerId: product.sellerId,
          buyerId,
          quantity: input.quantity,
          lines,
          note: input.note ? maskContacts(input.note) : null,
          photoId: input.photoId ?? null,
          neededBy,
          estimatePaise: paiseToBigInt(total),
          minDays: settings.minDays,
          maxDays: settings.maxDays,
          expiresAt: replyBy(),
        },
      });
      await this.changed(tx, row.id, 'requested');
      return row.id;
    });
    return this.one(buyerId, id);
  }

  async mine(buyerId: string): Promise<CustomisationView[]> {
    const rows = await this.prisma.customisation.findMany({
      where: { buyerId },
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return this.views(rows, 'buyer');
  }

  async one(buyerId: string, id: string): Promise<CustomisationView> {
    return this.view({ id, buyerId }, 'buyer');
  }

  /** An answer, or "can you change this?" after an offer (which then no longer stands). */
  async reply(buyerId: string, id: string, body: string): Promise<CustomisationView> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, { id, buyerId }, ['requested', 'question', 'offered']);
      await this.say(tx, id, true, body);
      await tx.customisation.update({
        where: { id },
        data: { status: 'requested', expiresAt: replyBy(), ...NO_OFFER },
      });
      await this.changed(tx, id, 'answered');
    });
    return this.one(buyerId, id);
  }

  async cancel(buyerId: string, id: string): Promise<CustomisationView> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, { id, buyerId }, CUSTOMISATION_OPEN);
      await this.withdraw(tx, r.customProductId);
      await tx.customisation.update({
        where: { id },
        data: { status: 'cancelled', expiresAt: null },
      });
      await this.changed(tx, id, 'cancelled');
    });
    return this.one(buyerId, id);
  }

  /**
   * The buyer says yes to the offer they saw: a one-off item at that price goes in the bag, alone,
   * and the app goes to checkout. Again after that: back in the bag, or on to the checkout that is
   * already waiting for payment.
   */
  async accept(
    buyerId: string,
    id: string,
    seen: CustomisationAccept,
  ): Promise<AcceptCustomisationResult> {
    await this.flags.requireNotKilled('custom_products');
    // It goes in the bag to be paid for, so nothing is agreed while ordering is off.
    await this.flags.requireOrdering();
    // Read before the transaction: inside it only `tx` may be used, or many buyers at once could
    // use up the connection pool. Paying checks the shop again, under a lock.
    const request = await this.prisma.customisation.findFirst({
      where: { id, buyerId },
      select: { sellerId: true },
    });
    if (!request) throw notFound();
    const shop = await this.profiles.shopForOrder(request.sellerId);
    const itemId = await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, { id, buyerId }, ['offered', 'accepted']);
      if (!(await this.catalog.allowedTx(tx, r.productId))) throw productGone();
      if (paiseToNumber(r.offerPaise!) !== seen.pricePaise || r.offerDays !== seen.days) {
        throw new AppError(
          'offer_changed',
          'The maker changed the offer. Check the new one.',
          HttpStatus.CONFLICT,
        );
      }
      if (r.customProductId) return r.customProductId;
      if (!shop?.acceptingOrders) throw notAccepting();
      const product = await tx.product.findUniqueOrThrow({ where: { id: r.productId } });
      const modes = product.fulfilmentModes.filter((m) => shop.offeredModes.includes(m));
      if (modes.length === 0) throw notAccepting();
      const agreed: CustomisationSnapshot = {
        requestId: id,
        quantity: r.quantity,
        lines: r.lines as unknown as CustomisationLine[],
        note: r.note,
        hasPhoto: !!r.photoId,
        estimatePaise: paiseToNumber(r.estimatePaise),
        pricePaise: seen.pricePaise,
        days: seen.days,
        makerNote: r.offerNote,
        agreedAt: new Date().toISOString(),
      };
      const made = await this.catalog.createCustomTx(tx, {
        sellerId: r.sellerId,
        buyerId,
        categoryId: product.categoryId!,
        title: product.title!,
        titleTa: product.titleTa,
        pricePaise: r.offerPaise!,
        leadTimeDays: seen.days,
        fulfilmentModes: modes,
        customisation: agreed,
      });
      await tx.customisation.update({
        where: { id },
        data: { status: 'accepted', customProductId: made.productId, expiresAt: replyBy() },
      });
      return made.productId;
    });

    const waiting = await this.orders.awaitingPaymentFor(buyerId, itemId);
    if (waiting) return { variantId: null, orderId: waiting };
    if (!shop?.acceptingOrders) throw notAccepting();
    const variantId = await this.catalog.customVariantId(itemId);
    if (!variantId) throw notOpen();
    await this.cart.clear(buyerId);
    await this.cart.setItem(buyerId, variantId, 1, true);
    return { variantId, orderId: null };
  }

  // ── Maker ──

  async forShop(userId: string): Promise<CustomisationView[]> {
    const sellerId = await this.shopId(userId);
    const rows = await this.prisma.customisation.findMany({
      where: { sellerId },
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return this.views(rows, 'maker');
  }

  async shopOne(userId: string, id: string): Promise<CustomisationView> {
    return this.view({ id, sellerId: await this.shopId(userId) }, 'maker');
  }

  /** Approves what was asked, or offers another price or time. Replaces an unaccepted offer. */
  async offer(userId: string, id: string, input: CustomisationOffer): Promise<CustomisationView> {
    const sellerId = await this.shopId(userId);
    await this.flags.requireNotKilled('custom_products');
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, { id, sellerId }, ['requested', 'question', 'offered']);
      if (!(await this.catalog.allowedTx(tx, r.productId))) throw productGone();
      await tx.customisation.update({
        where: { id },
        data: {
          status: 'offered',
          offerPaise: paiseToBigInt(input.pricePaise),
          offerDays: input.days,
          offerNote: input.note ? maskContacts(input.note) : null,
          expiresAt: replyBy(),
        },
      });
      const changed = differs(r, input.pricePaise, input.days);
      await this.changed(tx, id, changed ? 'offer_changed' : 'approved');
    });
    return this.shopOne(userId, id);
  }

  async ask(userId: string, id: string, body: string): Promise<CustomisationView> {
    const sellerId = await this.shopId(userId);
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, { id, sellerId }, ['requested', 'question']);
      await this.say(tx, id, false, body);
      await tx.customisation.update({
        where: { id },
        data: { status: 'question', expiresAt: replyBy() },
      });
      await this.changed(tx, id, 'question');
    });
    return this.shopOne(userId, id);
  }

  /** No, with a reason. Also after the buyer's yes, as long as nobody is paying. */
  async decline(userId: string, id: string, reason: string): Promise<CustomisationView> {
    const sellerId = await this.shopId(userId);
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, { id, sellerId }, CUSTOMISATION_OPEN);
      await this.withdraw(tx, r.customProductId);
      await tx.customisation.update({
        where: { id },
        data: { status: 'declined', declineReason: maskContacts(reason), expiresAt: null },
      });
      await this.changed(tx, id, 'declined');
    });
    return this.shopOne(userId, id);
  }

  // ── Outbox and jobs ──

  /** Paid: link the order, take the one-off item off sale, and accept the order. Safe twice. */
  async onOrderPlaced(m: OutboxMessage): Promise<void> {
    const orderId = m.payload.orderId as string;
    try {
      const linked = await this.prisma.$transaction(async (tx) => {
        const found = await tx.customisation.findMany({
          where: { customProduct: { orderItems: { some: { orderId } } } },
          select: { id: true },
        });
        let agreed = 0;
        for (const { id } of found) {
          const r = (await this.row(tx, { id }))!;
          if (r.status === 'accepted') {
            await tx.customisation.update({
              where: { id },
              data: { status: 'ordered', orderId, expiresAt: null },
            });
          }
          // Only what both sides still agreed to; anything else waits for the maker's own yes.
          if (r.status === 'accepted' || r.orderId === orderId) agreed += 1;
          await this.catalog.retireCustomTx(tx, r.customProductId!, true);
        }
        return found.length > 0 && agreed === found.length;
      });
      if (linked) await this.orders.acceptApproved(orderId);
    } catch (err) {
      // The same outbox row feeds the ledger; the maker can still accept by hand in time.
      this.logger.error(`Custom order ${orderId} not accepted by itself: ${String(err)}`);
      Sentry.captureException(err, { extra: { orderId } });
    }
  }

  async onChanged(m: OutboxMessage): Promise<void> {
    try {
      const { customisationId: id, change } = m.payload as {
        customisationId: string;
        change: Change;
      };
      const r = await this.prisma.customisation.findUnique({ where: { id }, include: INCLUDE });
      if (!r) return;
      const shop = (await this.profiles.publicSellers([r.sellerId])).get(r.sellerId);
      const { to, template } = NOTICE[change];
      const userId =
        to === 'buyer'
          ? r.buyerId
          : (await this.profiles.ownerUserIds([r.sellerId])).get(r.sellerId);
      if (!userId) return;
      await this.notifications.sendService({
        userId,
        template,
        params: {
          item: r.product.title ?? '',
          shop: shop?.businessName ?? '',
          price: r.offerPaise === null ? '' : formatPaise(paiseToNumber(r.offerPaise)),
        },
        data: { requestId: id },
        dedupeKey: `customise:${m.id}`,
      });
    } catch (err) {
      this.logger.error(`Custom request notice ${m.id} failed: ${String(err)}`);
      Sentry.captureException(err, { extra: { outboxId: m.id } });
    }
  }

  /** Every 5 minutes: requests nobody answered (or paid for) in time close. */
  async expire(now = new Date()): Promise<number> {
    const due = await this.prisma.customisation.findMany({
      where: { status: { in: CUSTOMISATION_OPEN }, expiresAt: { lte: now } },
      select: { id: true },
      take: 500,
    });
    let closed = 0;
    for (const { id } of due) {
      closed += await this.prisma.$transaction(async (tx) => {
        const r = await this.row(tx, { id });
        const open = r && CUSTOMISATION_OPEN.includes(r.status);
        if (!open || !r.expiresAt || r.expiresAt > now) return 0;
        // Someone is paying for it right now: try again next time.
        if (r.customProductId && !(await this.catalog.retireCustomTx(tx, r.customProductId))) {
          return 0;
        }
        await tx.customisation.update({
          where: { id },
          data: { status: 'expired', expiresAt: null },
        });
        await this.changed(tx, id, 'expired');
        return 1;
      });
    }
    return closed;
  }

  // ── Helpers ──

  private async row(tx: Tx, where: Prisma.CustomisationWhereInput & { id: string }) {
    await tx.$queryRaw`SELECT id FROM customisations WHERE id = ${where.id}::uuid FOR UPDATE`;
    return tx.customisation.findFirst({ where });
  }

  /** The caller's own request, locked, in one of `from` and not past its time. */
  private async lock(
    tx: Tx,
    where: { id: string; buyerId?: string; sellerId?: string },
    from: Status[],
  ) {
    const r = await this.row(tx, where);
    if (!r) throw notFound();
    if (!from.includes(r.status) || (r.expiresAt && r.expiresAt <= new Date())) throw notOpen();
    return r;
  }

  private async withdraw(tx: Tx, itemId: string | null): Promise<void> {
    if (itemId && !(await this.catalog.retireCustomTx(tx, itemId))) {
      throw new AppError(
        'payment_in_progress',
        'A payment for this is in progress. Try again in a few minutes.',
        HttpStatus.CONFLICT,
      );
    }
  }

  private async say(tx: Tx, id: string, fromBuyer: boolean, body: string): Promise<void> {
    if (
      (await tx.customisationMessage.count({ where: { customisationId: id } })) >=
      CUSTOMISE_MAX_MESSAGES
    ) {
      throw new AppError(
        'too_many_messages',
        'This request has too many messages. Decide on it, or start a new one.',
        HttpStatus.CONFLICT,
      );
    }
    await tx.customisationMessage.create({
      data: { customisationId: id, fromBuyer, body: maskContacts(body) },
    });
  }

  private async changed(tx: Tx, id: string, change: Change): Promise<void> {
    await tx.outboxEvent.create({
      data: {
        topic: 'customisation.changed',
        aggregateId: id,
        payload: { customisationId: id, change },
      },
    });
  }

  private async shopId(userId: string): Promise<string> {
    const id = await this.profiles.ownedShopId(userId);
    if (!id) {
      throw new AppError('no_shop', 'Open your shop to see requests.', HttpStatus.FORBIDDEN);
    }
    return id;
  }

  private async view(
    where: Prisma.CustomisationWhereInput,
    side: Side,
  ): Promise<CustomisationView> {
    const r = await this.prisma.customisation.findFirst({ where, include: INCLUDE });
    if (!r) throw notFound();
    return (await this.views([r], side, true))[0]!;
  }

  private async views(rows: Row[], side: Side, withPhoto = false): Promise<CustomisationView[]> {
    const [shops, photos] = await Promise.all([
      this.profiles.publicSellers([...new Set(rows.map((r) => r.sellerId))]),
      this.catalog.coverPhotos(rows.map((r) => r.productId)),
    ]);
    return Promise.all(
      rows.map(async (r) => {
        const shop = shops.get(r.sellerId);
        const offer = r.offerPaise === null ? null : paiseToNumber(r.offerPaise);
        return {
          id: r.id,
          status: r.status,
          product: {
            id: r.product.id,
            title: r.product.title ?? '',
            titleTa: r.product.titleTa,
            photo: photos.get(r.productId) ?? null,
          },
          shop: {
            handle: shop?.handle ?? '',
            businessName: shop?.businessName ?? '',
            areaName: shop?.areaName ?? null,
          },
          buyerName: side === 'maker' ? r.buyer.name : null,
          quantity: r.quantity,
          lines: r.lines as unknown as CustomisationLine[],
          note: r.note,
          photoUrl: withPhoto ? await this.media.privateUrl(r.photoId) : null,
          neededBy: r.neededBy ? r.neededBy.toISOString().slice(0, 10) : null,
          estimatePaise: paiseToNumber(r.estimatePaise),
          minDays: r.minDays,
          maxDays: r.maxDays,
          offer:
            offer === null
              ? null
              : {
                  pricePaise: offer,
                  days: r.offerDays!,
                  note: r.offerNote,
                  changed: differs(r, offer, r.offerDays!),
                },
          declineReason: r.declineReason,
          messages: r.messages.map((m) => ({
            id: m.id,
            from: m.fromBuyer ? ('buyer' as const) : ('maker' as const),
            body: m.body,
            at: m.createdAt.toISOString(),
          })),
          expiresAt: r.expiresAt?.toISOString() ?? null,
          orderId: r.orderId,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    );
  }
}

const NO_OFFER = { offerPaise: null, offerDays: null, offerNote: null };

/** Another price than the estimate, or longer than the product says. */
function differs(
  r: { estimatePaise: bigint; maxDays: number },
  pricePaise: number,
  days: number,
): boolean {
  return paiseToNumber(r.estimatePaise) !== pricePaise || days > r.maxDays;
}

function replyBy(): Date {
  return new Date(Date.now() + CUSTOMISE_REPLY_HOURS * 3_600_000);
}

/** Today's IST calendar date as a UTC-midnight Date. */
function istToday(): Date {
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  return new Date(`${day}T00:00:00.000Z`);
}

function notFound(): AppError {
  return new AppError('request_not_found', 'This request is not available.', HttpStatus.NOT_FOUND);
}

function notOpen(): AppError {
  return new AppError(
    'request_not_open',
    'This request has moved on. Open it again to see where it is.',
    HttpStatus.CONFLICT,
  );
}

function productGone(): AppError {
  return new AppError('product_not_found', 'This product is not available.', HttpStatus.NOT_FOUND);
}

function notAccepting(): AppError {
  return new AppError(
    'shop_not_accepting',
    'This maker is not taking orders right now.',
    HttpStatus.CONFLICT,
  );
}
