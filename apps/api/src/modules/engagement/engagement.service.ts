import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { BuyerPreferences } from '@xatu/shared';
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
      select: { autoFollowMakers: true },
    });
    return { autoFollowMakers: u.autoFollowMakers };
  }

  async setAutoFollow(userId: string, enabled: boolean): Promise<BuyerPreferences> {
    await this.prisma.user.update({ where: { id: userId }, data: { autoFollowMakers: enabled } });
    return this.preferences(userId);
  }
}
