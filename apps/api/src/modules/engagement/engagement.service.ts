import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  DIGEST_RADIUS_KM,
  formatPaise,
  istDay,
  LOW_STOCK_THRESHOLD,
  type BuyerPreferences,
  type NotificationTemplate,
} from '@xatu/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { AnalyticsService } from '../../analytics/analytics.service.js';
import type { OutboxMessage } from '../../outbox/outbox.relay.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { FlagsService } from '../flags/flags.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';

type BatchPosted = {
  batchId: string;
  sellerId: string;
  productId: string;
  title: string;
  quantity: number;
  closesAt: string;
};

/**
 * Prompts 24–25: what brings buyers back. Owns no tables of its own: follows through
 * ProfilesService, pushes through NotificationsService.sendMarketing (consent, caps, quiet
 * hours), the auto-follow preference on users. Handlers never throw (outbox rows also feed
 * money handlers); problems go to Sentry.
 */
@Injectable()
export class EngagementService {
  private readonly logger = new Logger(EngagementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly orders: OrdersService,
    private readonly notifications: NotificationsService,
    private readonly flags: FlagsService,
    private readonly analytics: AnalyticsService,
  ) {}

  /** A followed maker posted a batch: ONE push per follower ("Meena's ragi cookies are ready"). */
  async onBatchPosted(m: OutboxMessage, now = new Date()): Promise<void> {
    try {
      const p = m.payload as BatchPosted;
      // Off by default; a partial rollout is decided per follower below.
      const flag = await this.prisma.featureFlag.findUnique({ where: { key: 'new_batch_push' } });
      if (!flag?.enabled) return;
      const shop = await this.prisma.sellerProfile.findUnique({
        where: { id: p.sellerId },
        select: { businessName: true, userId: true },
      });
      if (!shop) return;
      for (const userId of await this.profiles.followerIds(p.sellerId)) {
        if (userId === shop.userId) continue;
        if (!(await this.flags.isOn('new_batch_push', userId))) continue;
        const r = await this.notifications.sendMarketing({
          userId,
          sellerId: p.sellerId,
          template: 'batch_ready_for_follower',
          params: { shop: shop.businessName, item: p.title, count: String(p.quantity) },
          data: { productId: p.productId, batchId: p.batchId, expiresAt: p.closesAt },
          dedupeKey: `batch:${p.batchId}:${userId}`,
          now,
        });
        if (r.status === 'queued') {
          this.analytics.capture(userId, 'batch_push_sent', {
            batch_id: p.batchId,
            seller_id: p.sellerId,
          });
        }
      }
    } catch (err) {
      this.logger.error(`New-batch push for ${m.id} failed: ${String(err)}`);
      Sentry.captureException(err, { extra: { outboxId: m.id } });
    }
  }

  /** After a buyer's FIRST completed order with a maker, follow that maker (can be turned off). */
  async onOrderCompleted(m: OutboxMessage): Promise<void> {
    try {
      if (m.payload.from === 'in_dispute') return;
      const orderId = (m.payload.orderId as string | undefined) ?? m.aggregateId;
      const p = await this.orders.participants(orderId);
      if (!p) return;
      const buyer = await this.prisma.user.findUnique({
        where: { id: p.buyerId },
        select: { autoFollowMakers: true },
      });
      if (!buyer?.autoFollowMakers) return;
      const completed = await this.prisma.order.count({
        where: { buyerId: p.buyerId, sellerId: p.sellerId, status: 'completed' },
      });
      if (completed !== 1) return;
      await this.profiles.autoFollow(p.buyerId, p.sellerId);
    } catch (err) {
      this.logger.error(`Auto-follow for ${m.id} failed: ${String(err)}`);
      Sentry.captureException(err, { extra: { outboxId: m.id } });
    }
  }

  async preferences(userId: string): Promise<BuyerPreferences> {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { autoFollowMakers: true, weeklyDigest: true },
    });
    return { autoFollowMakers: u.autoFollowMakers, weeklyDigest: u.weeklyDigest };
  }

  /** Opt in (with a point, rounded to ~1 km before it is stored) or out of the Friday digest. */
  async setWeeklyDigest(
    userId: string,
    input: { enabled: boolean; lat?: number; lng?: number },
  ): Promise<BuyerPreferences> {
    const round = (x: number) => Math.round(x * 100) / 100;
    await this.prisma.user.update({
      where: { id: userId },
      data: input.enabled
        ? { weeklyDigest: true, digestLat: round(input.lat!), digestLng: round(input.lng!) }
        : { weeklyDigest: false, digestLat: null, digestLng: null },
    });
    return this.preferences(userId);
  }

  // ── Wishlist alerts (prompt 25): same consent, caps and quiet hours as every marketing push ──

  async onBackInStock(m: OutboxMessage, now = new Date()): Promise<void> {
    await this.wishlistAlert(m, 'wishlist_back_in_stock', now, () => ({}));
  }

  async onPriceDropped(m: OutboxMessage, now = new Date()): Promise<void> {
    await this.wishlistAlert(m, 'wishlist_price_drop', now, (p) => ({
      price: formatPaise(Number(p.newPricePaise)),
    }));
  }

  /** A maker opened festival pre-orders on a product people saved (prompt 27). */
  async onPreorderOpened(m: OutboxMessage, now = new Date()): Promise<void> {
    await this.wishlistAlert(m, 'wishlist_preorder_open', now, (p) => ({
      festival: String(p.festival ?? ''),
    }));
  }

  private async wishlistAlert(
    m: OutboxMessage,
    template: NotificationTemplate,
    now: Date,
    extra: (payload: Record<string, unknown>) => Record<string, string>,
  ): Promise<void> {
    try {
      const flag = await this.prisma.featureFlag.findUnique({ where: { key: 'wishlist_alerts' } });
      if (!flag?.enabled) return;
      const productId = m.payload.productId as string;
      const product = await this.prisma.product.findUnique({
        where: { id: productId },
        select: {
          title: true,
          status: true,
          moderationStatus: true,
          sellerId: true,
          seller: { select: { businessName: true, status: true } },
        },
      });
      if (
        !product?.title ||
        product.status !== 'active' ||
        product.moderationStatus !== 'live' ||
        product.seller.status !== 'active'
      ) {
        return;
      }
      const savers = await this.prisma.savedProduct.findMany({
        where: { productId },
        select: { userId: true },
      });
      const day = istDay(now).start.toISOString().slice(0, 10);
      for (const { userId } of savers) {
        if (!(await this.flags.isOn('wishlist_alerts', userId))) continue;
        await this.notifications.sendMarketing({
          userId,
          sellerId: product.sellerId,
          template,
          params: { item: product.title, shop: product.seller.businessName, ...extra(m.payload) },
          data: { productId },
          dedupeKey: `${template}:${productId}:${userId}:${day}`,
          now,
        });
      }
    } catch (err) {
      this.logger.error(`Wishlist alert for ${m.id} failed: ${String(err)}`);
      Sentry.captureException(err, { extra: { outboxId: m.id } });
    }
  }

  // ── Seller nudges (prompt 25, flag seller_nudges): about their own shop ──

  /** 20:00 IST: "3 orders, ₹1,240 today" to makers who had paid orders today. */
  async sellerDailySummaries(now = new Date()): Promise<number> {
    if (!(await this.flags.isOn('seller_nudges'))) return 0;
    const { start, end } = istDay(now);
    const rows = await this.prisma.$queryRaw<
      { seller_id: string; user_id: string; n: number; total: bigint }[]
    >`
      SELECT o.seller_id, s.user_id, count(*)::int AS n, sum(o.total_paise)::bigint AS total
      FROM orders o JOIN seller_profiles s ON s.id = o.seller_id
      WHERE EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.to_status = 'placed'
                    AND e.created_at >= ${start} AND e.created_at < ${end})
      GROUP BY o.seller_id, s.user_id`;
    const day = start.toISOString().slice(0, 10);
    let sent = 0;
    for (const r of rows) {
      if (
        await this.notifications.sendService({
          userId: r.user_id,
          template: 'seller_daily_summary_for_seller',
          params: { count: String(r.n), total: formatPaise(Number(r.total)) },
          dedupeKey: `summary:${r.seller_id}:${day}`,
          now,
        })
      ) {
        sent++;
      }
    }
    return sent;
  }

  /** Hourly: an option that sold down to 2 or fewer in the last hour gets one nudge a day. */
  async lowStockNudges(now = new Date()): Promise<number> {
    if (!(await this.flags.isOn('seller_nudges'))) return 0;
    const rows = await this.prisma.$queryRaw<
      { variant_id: string; product_id: string; title: string; stock: number; user_id: string }[]
    >`
      SELECT DISTINCT ON (v.id) v.id AS variant_id, p.id AS product_id, p.title, v.stock, s.user_id
      FROM stock_movements sm
      JOIN product_variants v ON v.id = sm.variant_id
      JOIN products p ON p.id = v.product_id
      JOIN seller_profiles s ON s.id = p.seller_id
      WHERE sm.reason = 'order_sold' AND sm.created_at > ${new Date(now.getTime() - 3_600_000)}
        AND v.stock <= ${LOW_STOCK_THRESHOLD} AND v.deleted_at IS NULL
        AND p.status = 'active' AND p.made_to_order = false AND p.title IS NOT NULL
      ORDER BY v.id`;
    const day = istDay(now).start.toISOString().slice(0, 10);
    let sent = 0;
    for (const r of rows) {
      if (
        await this.notifications.sendService({
          userId: r.user_id,
          template: 'seller_low_stock_for_seller',
          params: { count: String(r.stock), item: r.title },
          data: { productId: r.product_id },
          dedupeKey: `low-stock:${r.variant_id}:${day}`,
          now,
        })
      ) {
        sent++;
      }
    }
    return sent;
  }

  /**
   * Hourly: "Post today's batch?" at the maker's usual posting hour (the most common IST hour of
   * their batches in the last 14 days, with at least 3), if they haven't posted today.
   */
  async batchReminders(now = new Date()): Promise<number> {
    if (!(await this.flags.isOn('seller_nudges')) || !(await this.flags.isOn('fresh_today'))) {
      return 0;
    }
    const { start } = istDay(now);
    const hourNow = Math.floor((now.getTime() - start.getTime()) / 3_600_000);
    const rows = await this.prisma.$queryRaw<{ seller_id: string; user_id: string }[]>`
      WITH recent AS (
        SELECT b.seller_id,
               extract(hour FROM b.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::int AS h
        FROM batches b
        WHERE b.created_at > ${new Date(now.getTime() - 14 * 86_400_000)} AND b.created_at < ${start}
      ), usual AS (
        SELECT seller_id, mode() WITHIN GROUP (ORDER BY h) AS h, count(*) AS n
        FROM recent GROUP BY seller_id
      )
      SELECT u.seller_id, s.user_id FROM usual u JOIN seller_profiles s ON s.id = u.seller_id
      WHERE u.n >= 3 AND u.h = ${hourNow} AND s.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM batches b WHERE b.seller_id = u.seller_id AND b.created_at >= ${start})`;
    const day = start.toISOString().slice(0, 10);
    let sent = 0;
    for (const r of rows) {
      if (
        await this.notifications.sendService({
          userId: r.user_id,
          template: 'seller_batch_reminder_for_seller',
          params: {},
          dedupeKey: `batch-reminder:${r.seller_id}:${day}`,
          now,
        })
      ) {
        sent++;
      }
    }
    return sent;
  }

  // ── Friday digest (prompt 25, flag weekly_digest): opt-in "New near you this week" ──

  async weeklyDigest(now = new Date()): Promise<number> {
    const flag = await this.prisma.featureFlag.findUnique({ where: { key: 'weekly_digest' } });
    if (!flag?.enabled) return 0;
    const since = new Date(now.getTime() - 7 * 86_400_000);
    const users = await this.prisma.user.findMany({
      where: { weeklyDigest: true, digestLat: { not: null }, deletedAt: null, status: 'active' },
      select: { id: true, digestLat: true, digestLng: true },
    });
    const week = istDay(now).start.toISOString().slice(0, 10);
    let sent = 0;
    for (const u of users) {
      if (!(await this.flags.isOn('weekly_digest', u.id))) continue;
      const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${u.digestLng}, ${u.digestLat}), 4326)::geography`;
      const [row] = await this.prisma.$queryRaw<{ n: number; seller_id: string | null }[]>`
        SELECT count(*)::int AS n, min(p.seller_id::text) AS seller_id
        FROM products p JOIN seller_profiles s ON s.id = p.seller_id
        WHERE p.status = 'active' AND p.moderation_status = 'live' AND p.published_at > ${since}
          AND s.status = 'active' AND s.approx_location IS NOT NULL
          AND ST_DWithin(s.approx_location, ${point}, ${DIGEST_RADIUS_KM * 1000})`;
      if (!row || row.n === 0 || !row.seller_id) continue;
      // Counts toward the 3-a-day cap like any marketing push; the "maker" is the first one listed.
      const r = await this.notifications.sendMarketing({
        userId: u.id,
        sellerId: row.seller_id,
        template: 'weekly_digest',
        params: { count: String(row.n) },
        data: {},
        dedupeKey: `digest:${u.id}:${week}`,
        now,
      });
      if (r.status === 'queued') sent++;
    }
    return sent;
  }

  async setAutoFollow(userId: string, enabled: boolean): Promise<BuyerPreferences> {
    await this.prisma.user.update({ where: { id: userId }, data: { autoFollowMakers: enabled } });
    return this.preferences(userId);
  }
}
