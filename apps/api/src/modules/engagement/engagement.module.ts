import { Module, type OnModuleInit } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { OutboxRelay } from '../../outbox/outbox.relay.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { EngagementController } from './engagement.controller.js';
import { EngagementJobs } from './engagement.jobs.js';
import { EngagementService } from './engagement.service.js';

/** Prompts 24–25: new-batch pushes, auto-follow, wishlist alerts, seller nudges, the digest. */
@Module({
  imports: [IdentityModule, ProfilesModule, OrdersModule, NotificationsModule, FlagsModule],
  controllers: [EngagementController],
  providers: [EngagementService, EngagementJobs, RateLimitGuard],
  exports: [EngagementService],
})
export class EngagementModule implements OnModuleInit {
  constructor(
    private readonly relay: OutboxRelay,
    private readonly engagement: EngagementService,
  ) {}

  onModuleInit(): void {
    this.relay.on('fresh.batch_posted', (m) => this.engagement.onBatchPosted(m));
    this.relay.on('order.completed', (m) => this.engagement.onOrderCompleted(m));
    this.relay.on('catalog.back_in_stock', (m) => this.engagement.onBackInStock(m));
    this.relay.on('catalog.price_dropped', (m) => this.engagement.onPriceDropped(m));
    this.relay.on('festival.preorder_opened', (m) => this.engagement.onPreorderOpened(m));
  }
}
