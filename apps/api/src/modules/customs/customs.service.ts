import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  type AcceptQuoteResult,
  type CreateCustomRequest,
  CUSTOM_MAX_NEEDED_DAYS,
  CUSTOM_MAX_OPEN_REQUESTS,
  CUSTOM_MAX_QUOTES,
  CUSTOM_NOTIFY_MAKERS,
  CUSTOM_RADIUS_KM,
  CUSTOM_REPORTS_TO_REMOVE,
  CUSTOM_REQUEST_HOURS,
  type CustomMetrics,
  type CustomRequestView,
  formatPaise,
  istDay,
  type MakerRequestView,
  type QuoteView,
  type ReportCustomRequest,
  roundPoint,
  type SendQuote,
} from '@xatu/shared';
import { AnalyticsService } from '../../analytics/analytics.service.js';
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
import { ProfilesService } from '../profiles/profiles.service.js';

type RequestRow = Prisma.CustomRequestGetPayload<{ include: { quotes: true } }>;
type QuoteRow = RequestRow['quotes'][number];

const DAY_MS = 86_400_000;
const RADIUS_M = CUSTOM_RADIUS_KM * 1000;

/** Request a Custom (prompt 26). Owns custom_requests, quotes and custom_request_reports. */
@Injectable()
export class CustomsService {
  private readonly logger = new Logger(CustomsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FlagsService,
    private readonly media: MediaService,
    private readonly catalog: CatalogService,
    private readonly cart: CartService,
    private readonly profiles: ProfilesService,
    private readonly notifications: NotificationsService,
    private readonly analytics: AnalyticsService,
  ) {}

  // ── Buyer ──

  async create(buyerId: string, input: CreateCustomRequest): Promise<CustomRequestView> {
    await this.flags.require('custom_requests', buyerId);
    const neededBy = dateOnly(input.neededBy);
    const today = istDay(new Date()).start;
    if (
      neededBy < todayDate() ||
      neededBy.getTime() > today.getTime() + CUSTOM_MAX_NEEDED_DAYS * DAY_MS
    ) {
      throw new AppError(
        'needed_by_out_of_range',
        `Pick a date from today to ${CUSTOM_MAX_NEEDED_DAYS} days away.`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const category = await this.prisma.category.findUnique({ where: { id: input.categoryId } });
    if (!category) {
      throw new AppError('category_not_found', 'Pick a category.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (input.voiceNoteId) {
      await this.media.requireReady(buyerId, input.voiceNoteId, 'request_voice_note');
    }
    if (input.photoId) await this.media.requireReady(buyerId, input.photoId, 'request_photo');
    const point = roundPoint({ lat: input.lat, lng: input.lng });

    const row = await this.prisma.$transaction(async (tx) => {
      // One buyer's requests are counted under a lock, so two taps can't both make a fourth.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`custom:${buyerId}`}))`;
      const open = await tx.customRequest.count({
        where: { buyerId, status: 'open', expiresAt: { gt: new Date() } },
      });
      if (open >= CUSTOM_MAX_OPEN_REQUESTS) {
        throw new AppError(
          'too_many_requests_open',
          `You can have ${CUSTOM_MAX_OPEN_REQUESTS} requests open at a time. Close one or wait for quotes.`,
          HttpStatus.CONFLICT,
        );
      }
      const created = await tx.customRequest.create({
        data: {
          buyerId,
          categoryId: input.categoryId,
          text: input.text?.length ? input.text : null,
          voiceNoteId: input.voiceNoteId ?? null,
          photoId: input.photoId ?? null,
          budgetMinPaise: paiseToBigInt(input.budgetMinPaise),
          budgetMaxPaise: paiseToBigInt(input.budgetMaxPaise),
          neededBy,
          lat: point.lat,
          lng: point.lng,
          expiresAt: new Date(Date.now() + CUSTOM_REQUEST_HOURS * 3_600_000),
        },
        include: { quotes: true },
      });
      await tx.outboxEvent.create({
        data: {
          topic: 'custom.request_created',
          aggregateId: created.id,
          payload: { requestId: created.id },
        },
      });
      return created;
    });
    this.analytics.capture(buyerId, 'custom_request_created', {
      request_id: row.id,
      has_voice: !!row.voiceNoteId,
      has_photo: !!row.photoId,
    });
    return this.buyerView(row);
  }

  async mine(buyerId: string): Promise<CustomRequestView[]> {
    const rows = await this.prisma.customRequest.findMany({
      where: { buyerId },
      include: { quotes: true },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return Promise.all(rows.map((r) => this.buyerView(r)));
  }

  async one(buyerId: string, id: string): Promise<CustomRequestView> {
    return this.buyerView(await this.ownRequest(buyerId, id));
  }

  async cancel(buyerId: string, id: string): Promise<CustomRequestView> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lockRequest(tx, id);
      if (!r || r.buyer_id !== buyerId) throw notFound();
      if (r.status !== 'open') throw notOpen();
      await tx.customRequest.update({ where: { id }, data: { status: 'cancelled' } });
      await tx.quote.updateMany({
        where: { requestId: id, status: 'sent' },
        data: { status: 'declined' },
      });
    });
    return this.one(buyerId, id);
  }

  /**
   * The buyer picks a quote: a one-off item at the quoted price goes in their bag (replacing
   * what was there) and the app goes to checkout. The other quotes are declined.
   */
  async accept(buyerId: string, requestId: string, quoteId: string): Promise<AcceptQuoteResult> {
    // It goes in the bag to be paid for, so nothing is agreed while ordering is off.
    await this.flags.requireOrdering();
    // Read before the transaction: inside it only `tx` may be used (see CustomisationsService).
    const asked = await this.prisma.quote.findFirst({
      where: { id: quoteId, requestId, request: { buyerId } },
      select: { sellerId: true },
    });
    const shop = asked ? await this.profiles.shopForOrder(asked.sellerId) : null;
    const { variantId, sellerUserId, pricePaise, quoteCount } = await this.prisma.$transaction(
      async (tx) => {
        const r = await this.lockRequest(tx, requestId);
        if (!r || r.buyer_id !== buyerId) throw notFound();
        if (r.status !== 'open' || r.expires_at <= new Date()) throw notOpen();
        const quote = await tx.quote.findFirst({ where: { id: quoteId, requestId } });
        if (!quote || quote.status !== 'sent') {
          throw new AppError(
            'quote_not_found',
            'This quote is no longer open.',
            HttpStatus.NOT_FOUND,
          );
        }
        if (!shop?.acceptingOrders || shop.offeredModes.length === 0) {
          throw new AppError(
            'shop_not_accepting',
            'This maker is not taking orders right now. Pick another quote.',
            HttpStatus.CONFLICT,
          );
        }
        const request = await tx.customRequest.findUniqueOrThrow({
          where: { id: requestId },
          include: { category: true },
        });
        const lead = Math.ceil((quote.readyBy.getTime() - todayDate().getTime()) / DAY_MS);
        const made = await this.catalog.createCustomTx(tx, {
          sellerId: quote.sellerId,
          buyerId,
          categoryId: request.categoryId,
          title: customTitle(request.text, request.category.nameEn),
          pricePaise: quote.pricePaise,
          leadTimeDays: lead,
          fulfilmentModes: shop.offeredModes,
        });
        await tx.quote.update({
          where: { id: quote.id },
          data: { status: 'accepted', productId: made.productId },
        });
        await tx.quote.updateMany({
          where: { requestId, status: 'sent', id: { not: quote.id } },
          data: { status: 'declined' },
        });
        await tx.customRequest.update({
          where: { id: requestId },
          data: { status: 'accepted', acceptedQuoteId: quote.id },
        });
        const quoteCount = await tx.quote.count({ where: { requestId } });
        return {
          variantId: made.variantId,
          sellerUserId: shop.ownerUserId,
          pricePaise: quote.pricePaise,
          quoteCount,
        };
      },
    );
    await this.cart.setItem(buyerId, variantId, 1, true);
    this.analytics.capture(buyerId, 'custom_quote_accepted', {
      request_id: requestId,
      quote_count: quoteCount,
    });
    await this.notifications
      .sendService({
        userId: sellerUserId,
        template: 'custom_quote_accepted_for_seller',
        params: { price: formatPaise(Number(pricePaise)) },
        data: { requestId },
        dedupeKey: `custom-accepted:${requestId}`,
      })
      .catch((err) => this.logger.warn(`Quote-accepted notice failed: ${String(err)}`));
    return { variantId };
  }

  // ── Maker ──

  /** Open requests near the maker's shop, in their category, newest first. */
  async nearby(userId: string): Promise<MakerRequestView[]> {
    const shop = await this.makerShop(userId);
    const rows = await this.prisma.$queryRaw<{ id: string; distance_m: number }[]>`
      SELECT r.id, ST_Distance(s.approx_location, ST_SetSRID(ST_MakePoint(r.lng, r.lat), 4326)::geography) AS distance_m
      FROM custom_requests r, seller_profiles s
      WHERE s.id = ${shop.id}::uuid AND s.approx_location IS NOT NULL
        AND r.status = 'open' AND r.expires_at > now() AND r.buyer_id <> s.user_id
        AND ST_DWithin(s.approx_location, ST_SetSRID(ST_MakePoint(r.lng, r.lat), 4326)::geography, ${RADIUS_M})
        AND ${this.categoryMatch(Prisma.sql`r.category_id`, Prisma.sql`s`)}
        AND NOT EXISTS (SELECT 1 FROM custom_request_reports x WHERE x.request_id = r.id AND x.seller_id = s.id)
        AND ((SELECT count(*) FROM quotes q WHERE q.request_id = r.id AND q.status IN ('sent', 'accepted')) < ${CUSTOM_MAX_QUOTES}
             OR EXISTS (SELECT 1 FROM quotes q WHERE q.request_id = r.id AND q.seller_id = s.id))
      ORDER BY r.created_at DESC
      LIMIT 50`;
    const distance = new Map(rows.map((r) => [r.id, r.distance_m]));
    const requests = await this.prisma.customRequest.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      include: { quotes: true },
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(requests.map((r) => this.makerView(r, shop.id, distance.get(r.id) ?? 0)));
  }

  async nearbyOne(userId: string, id: string): Promise<MakerRequestView> {
    const shop = await this.makerShop(userId);
    const distance = await this.visibleDistance(shop.id, id);
    if (distance === null) throw notFound();
    const r = await this.prisma.customRequest.findUniqueOrThrow({
      where: { id },
      include: { quotes: true },
    });
    return this.makerView(r, shop.id, distance);
  }

  async quote(userId: string, requestId: string, input: SendQuote): Promise<MakerRequestView> {
    const shop = await this.makerShop(userId);
    if (!shop.acceptingOrders) {
      throw new AppError(
        'shop_not_active',
        'Your shop must be open to send quotes.',
        HttpStatus.CONFLICT,
      );
    }
    const readyBy = dateOnly(input.readyBy);
    if (
      readyBy < todayDate() ||
      readyBy.getTime() > todayDate().getTime() + CUSTOM_MAX_NEEDED_DAYS * DAY_MS
    ) {
      throw new AppError(
        'ready_by_out_of_range',
        `Pick a date from today to ${CUSTOM_MAX_NEEDED_DAYS} days away.`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    let count = 0;
    let buyerId = '';
    try {
      await this.prisma.$transaction(async (tx) => {
        const r = await this.lockRequest(tx, requestId);
        if (!r || (await this.visibleDistance(shop.id, requestId, tx)) === null) throw notFound();
        if (r.status !== 'open' || r.expires_at <= new Date()) throw notOpen();
        count = await tx.quote.count({
          where: { requestId, status: { in: ['sent', 'accepted'] } },
        });
        if (count >= CUSTOM_MAX_QUOTES) {
          throw new AppError(
            'quotes_full',
            'This request already has enough quotes.',
            HttpStatus.CONFLICT,
          );
        }
        await tx.quote.create({
          data: {
            requestId,
            sellerId: shop.id,
            pricePaise: paiseToBigInt(input.pricePaise),
            readyBy,
            note: input.note?.length ? input.note : null,
          },
        });
        count += 1;
        buyerId = r.buyer_id;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError(
          'already_quoted',
          'You already sent a quote for this.',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
    this.analytics.capture(userId, 'custom_quote_sent', {
      request_id: requestId,
      seller_id: shop.id,
      quote_count: count,
    });
    await this.notifications
      .sendService({
        userId: buyerId,
        template: 'custom_quote_for_buyer',
        params: { shop: shop.businessName, price: formatPaise(input.pricePaise) },
        data: { requestId },
        dedupeKey: `custom-quote:${requestId}:${shop.id}`,
      })
      .catch((err) => this.logger.warn(`Quote notice failed: ${String(err)}`));
    return this.nearbyOne(userId, requestId);
  }

  /** A maker reports a request; enough reports take it down. Reported requests leave their list. */
  async report(userId: string, requestId: string, input: ReportCustomRequest): Promise<void> {
    const shop = await this.makerShop(userId);
    try {
      await this.prisma.$transaction(async (tx) => {
        const r = await this.lockRequest(tx, requestId);
        if (!r || (await this.visibleDistance(shop.id, requestId, tx, true)) === null) {
          throw notFound();
        }
        await tx.customRequestReport.create({
          data: {
            requestId,
            sellerId: shop.id,
            reason: input.reason,
            note: input.note?.length ? input.note : null,
          },
        });
        const reports = await tx.customRequestReport.count({ where: { requestId } });
        if (reports >= CUSTOM_REPORTS_TO_REMOVE && r.status === 'open') {
          await tx.customRequest.update({ where: { id: requestId }, data: { status: 'removed' } });
          await tx.quote.updateMany({
            where: { requestId, status: 'sent' },
            data: { status: 'declined' },
          });
        }
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return;
      throw err;
    }
  }

  // ── Outbox and jobs ──

  /** Tells the nearest makers in the category (up to 25). Quiet hours apply. */
  async onRequestCreated(m: OutboxMessage): Promise<void> {
    try {
      const requestId = m.payload.requestId as string;
      const r = await this.prisma.customRequest.findUnique({
        where: { id: requestId },
        include: { category: true },
      });
      if (!r || r.status !== 'open') return;
      const makers = await this.prisma.$queryRaw<{ user_id: string; seller_id: string }[]>`
        SELECT s.user_id, s.id AS seller_id
        FROM seller_profiles s
        WHERE s.status = 'active' AND s.approx_location IS NOT NULL AND s.user_id <> ${r.buyerId}::uuid
          AND ST_DWithin(s.approx_location, ST_SetSRID(ST_MakePoint(${r.lng}, ${r.lat}), 4326)::geography, ${RADIUS_M})
          AND ${this.categoryMatch(Prisma.sql`${r.categoryId}::uuid`, Prisma.sql`s`)}
        ORDER BY ST_Distance(s.approx_location, ST_SetSRID(ST_MakePoint(${r.lng}, ${r.lat}), 4326)::geography)
        LIMIT ${CUSTOM_NOTIFY_MAKERS}`;
      const budget = `${formatPaise(Number(r.budgetMinPaise))}–${formatPaise(Number(r.budgetMaxPaise))}`;
      for (const mk of makers) {
        await this.notifications.sendService({
          userId: mk.user_id,
          template: 'custom_request_for_seller',
          params: { category: r.category.nameEn, budget },
          data: { requestId },
          dedupeKey: `custom-request:${requestId}:${mk.seller_id}`,
        });
      }
    } catch (err) {
      this.logger.error(`Custom request notice ${m.id} failed: ${String(err)}`);
      Sentry.captureException(err, { extra: { outboxId: m.id } });
    }
  }

  /** Checkout made an order with a one-off item: link it to its request. */
  async onOrderPlaced(m: OutboxMessage): Promise<void> {
    const orderId = m.payload.orderId as string;
    const items = await this.prisma.orderItem.findMany({
      where: { orderId, product: { status: 'custom' } },
      select: { productId: true, order: { select: { buyerId: true } } },
    });
    for (const item of items) {
      const quote = await this.prisma.quote.findUnique({
        where: { productId: item.productId },
        select: { requestId: true },
      });
      if (!quote) continue;
      const linked = await this.prisma.customRequest.updateMany({
        where: { id: quote.requestId, orderId: null },
        data: { orderId },
      });
      if (linked.count > 0) {
        this.analytics.capture(item.order.buyerId, 'custom_order_placed', {
          request_id: quote.requestId,
          order_id: orderId,
        });
      }
    }
  }

  /** Every 5 minutes: requests past 48 hours close, with their open quotes. */
  async expire(now = new Date()): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const due = await tx.customRequest.findMany({
        where: { status: 'open', expiresAt: { lte: now } },
        select: { id: true },
        take: 500,
      });
      const ids = due.map((d) => d.id);
      if (ids.length === 0) return 0;
      await tx.customRequest.updateMany({
        where: { id: { in: ids }, status: 'open' },
        data: { status: 'expired' },
      });
      await tx.quote.updateMany({
        where: { requestId: { in: ids }, status: 'sent' },
        data: { status: 'expired' },
      });
      return ids.length;
    });
  }

  /** For the console: requests with 2+ quotes and the quote-to-order rate (last `days`). */
  async metrics(days: number): Promise<CustomMetrics> {
    const since = new Date(Date.now() - days * DAY_MS);
    const [row] = await this.prisma.$queryRaw<
      { requests: number; quoted: number; two_plus: number; accepted: number; ordered: number }[]
    >`
      SELECT count(*)::int AS requests,
             count(*) FILTER (WHERE q.n >= 1)::int AS quoted,
             count(*) FILTER (WHERE q.n >= 2)::int AS two_plus,
             count(*) FILTER (WHERE r.accepted_quote_id IS NOT NULL)::int AS accepted,
             count(*) FILTER (WHERE r.order_id IS NOT NULL)::int AS ordered
      FROM custom_requests r
      LEFT JOIN LATERAL (SELECT count(*) AS n FROM quotes WHERE request_id = r.id) q ON true
      WHERE r.created_at >= ${since}`;
    const r = row ?? { requests: 0, quoted: 0, two_plus: 0, accepted: 0, ordered: 0 };
    return {
      requests: r.requests,
      withTwoPlusQuotes: r.two_plus,
      accepted: r.accepted,
      ordered: r.ordered,
      quoteToOrderRate: r.quoted > 0 ? Math.round((r.ordered / r.quoted) * 1000) / 1000 : 0,
    };
  }

  // ── Helpers ──

  /** The maker's shop has the category, or sells something live in it. */
  private categoryMatch(category: Prisma.Sql, shop: Prisma.Sql): Prisma.Sql {
    return Prisma.sql`(${shop}.category_id = ${category} OR EXISTS (
      SELECT 1 FROM products p WHERE p.seller_id = ${shop}.id AND p.category_id = ${category}
        AND p.status = 'active' AND p.moderation_status = 'live'))`;
  }

  /**
   * Metres from the maker's shop to the request if the maker may see it (near, in category, not
   * their own, not reported by them unless `allowReported`), else null.
   */
  private async visibleDistance(
    sellerId: string,
    requestId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
    allowReported = false,
  ): Promise<number | null> {
    const rows = await db.$queryRaw<{ d: number }[]>`
      SELECT ST_Distance(s.approx_location, ST_SetSRID(ST_MakePoint(r.lng, r.lat), 4326)::geography) AS d
      FROM custom_requests r, seller_profiles s
      WHERE r.id = ${requestId}::uuid AND s.id = ${sellerId}::uuid AND s.approx_location IS NOT NULL
        AND r.buyer_id <> s.user_id
        AND ST_DWithin(s.approx_location, ST_SetSRID(ST_MakePoint(r.lng, r.lat), 4326)::geography, ${RADIUS_M})
        AND ${this.categoryMatch(Prisma.sql`r.category_id`, Prisma.sql`s`)}
        AND (${allowReported} OR NOT EXISTS (
          SELECT 1 FROM custom_request_reports x WHERE x.request_id = r.id AND x.seller_id = s.id))`;
    return rows[0]?.d ?? null;
  }

  private async makerShop(userId: string) {
    const owner = await this.profiles.ownerShop(userId);
    const shop = owner ? await this.profiles.shopForOrder(owner.id) : null;
    if (!shop) {
      throw new AppError('no_shop', 'Open your shop to see requests.', HttpStatus.FORBIDDEN);
    }
    await this.flags.require('custom_requests', userId);
    return shop;
  }

  private async lockRequest(tx: Prisma.TransactionClient, id: string) {
    const rows = await tx.$queryRaw<
      { id: string; buyer_id: string; status: string; expires_at: Date }[]
    >`SELECT id, buyer_id, status::text, expires_at FROM custom_requests WHERE id = ${id}::uuid FOR UPDATE`;
    return rows[0] ?? null;
  }

  private async ownRequest(buyerId: string, id: string): Promise<RequestRow> {
    const r = await this.prisma.customRequest.findFirst({
      where: { id, buyerId },
      include: { quotes: true },
    });
    if (!r) throw notFound();
    return r;
  }

  private async quoteViews(quotes: QuoteRow[]): Promise<QuoteView[]> {
    const shops = await this.profiles.publicSellers([...new Set(quotes.map((q) => q.sellerId))]);
    return quotes
      .filter((q) => shops.has(q.sellerId))
      .sort((a, b) => Number(a.pricePaise - b.pricePaise))
      .map((q) => {
        const s = shops.get(q.sellerId)!;
        return {
          id: q.id,
          shop: {
            handle: s.handle,
            businessName: s.businessName,
            areaName: s.areaName,
            photo: null,
          },
          pricePaise: paiseToNumber(q.pricePaise),
          readyBy: isoDate(q.readyBy),
          note: q.note,
          status: q.status,
          createdAt: q.createdAt.toISOString(),
        };
      });
  }

  private async buyerView(r: RequestRow): Promise<CustomRequestView> {
    const photoUrl = await this.media.privateUrl(r.photoId);
    return {
      id: r.id,
      status: r.status,
      categoryId: r.categoryId,
      text: r.text,
      hasVoiceNote: !!r.voiceNoteId,
      photo: photoUrl ? { url: photoUrl } : null,
      budgetMinPaise: paiseToNumber(r.budgetMinPaise),
      budgetMaxPaise: paiseToNumber(r.budgetMaxPaise),
      neededBy: isoDate(r.neededBy),
      expiresAt: r.expiresAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      quotes: await this.quoteViews(r.quotes),
      orderId: r.orderId,
    };
  }

  private async makerView(
    r: RequestRow,
    sellerId: string,
    distanceM: number,
  ): Promise<MakerRequestView> {
    const mine = r.quotes.find((q) => q.sellerId === sellerId);
    const [voiceNoteUrl, photoUrl, myQuote] = await Promise.all([
      this.media.privateUrl(r.voiceNoteId),
      this.media.privateUrl(r.photoId),
      mine ? this.quoteViews([mine]).then((v) => v[0] ?? null) : Promise.resolve(null),
    ]);
    return {
      id: r.id,
      categoryId: r.categoryId,
      text: r.text,
      voiceNoteUrl,
      photoUrl,
      budgetMinPaise: paiseToNumber(r.budgetMinPaise),
      budgetMaxPaise: paiseToNumber(r.budgetMaxPaise),
      neededBy: isoDate(r.neededBy),
      expiresAt: r.expiresAt.toISOString(),
      distanceKm: Math.max(1, Math.round(distanceM / 1000)),
      quoteCount: r.quotes.filter((q) => q.status === 'sent' || q.status === 'accepted').length,
      myQuote,
    };
  }
}

/** The buyer's own words, shortened, else "Custom <category>". */
function customTitle(text: string | null, category: string): string {
  const words = (text ?? '').replace(/\s+/g, ' ').trim();
  if (words.length === 0) return `Custom ${category.toLowerCase()}`;
  return words.length > 60 ? `${words.slice(0, 57)}…` : words;
}

/** "2027-01-14" as a UTC-midnight Date (Postgres DATE). */
function dateOnly(s: string): Date {
  return new Date(`${s}T00:00:00.000Z`);
}

/** Today's IST calendar date as a UTC-midnight Date. */
function todayDate(): Date {
  return dateOnly(new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10));
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function notFound(): AppError {
  return new AppError('request_not_found', 'This request is not available.', HttpStatus.NOT_FOUND);
}

function notOpen(): AppError {
  return new AppError('request_closed', 'This request is closed.', HttpStatus.CONFLICT);
}
