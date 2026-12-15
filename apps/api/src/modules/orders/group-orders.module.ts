import { Module, type OnModuleInit } from '@nestjs/common';
import { IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { OutboxRelay } from '../../outbox/outbox.relay.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { GroupOrdersController, SellerGroupOrdersController } from './group-orders.controller.js';
import { GroupOrdersJobs } from './group-orders.jobs.js';
import { GroupOrdersService } from './group-orders.service.js';
import { OrdersModule } from './orders.module.js';

/**
 * Order Together (prompt 29). Owns group_orders and group_order_members; the member orders
 * stay the orders module's (it is imported, not the other way round).
 */
@Module({
  imports: [FlagsModule, IdentityModule, NotificationsModule, OrdersModule, ProfilesModule],
  controllers: [GroupOrdersController, SellerGroupOrdersController],
  providers: [GroupOrdersService, GroupOrdersJobs, RateLimitGuard, IdempotencyInterceptor],
  exports: [GroupOrdersService],
})
export class GroupOrdersModule implements OnModuleInit {
  constructor(
    private readonly relay: OutboxRelay,
    private readonly groups: GroupOrdersService,
  ) {}

  onModuleInit(): void {
    this.relay.on('group.closed', (m) => this.groups.onClosed(m));
    this.relay.on('group.cancelled', (m) => this.groups.onCancelled(m));
  }
}
