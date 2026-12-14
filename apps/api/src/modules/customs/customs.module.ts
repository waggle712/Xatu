import { Module, type OnModuleInit } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { OutboxRelay } from '../../outbox/outbox.relay.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MediaModule } from '../media/media.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { CustomRequestsController, SellerCustomRequestsController } from './customs.controller.js';
import { CustomsJobs } from './customs.jobs.js';
import { CustomsService } from './customs.service.js';

/** Request a Custom (prompt 26). Owns custom_requests, quotes and custom_request_reports. */
@Module({
  imports: [
    IdentityModule,
    CatalogModule,
    MediaModule,
    OrdersModule,
    ProfilesModule,
    NotificationsModule,
    FlagsModule,
  ],
  controllers: [CustomRequestsController, SellerCustomRequestsController],
  providers: [CustomsService, CustomsJobs, RateLimitGuard],
  exports: [CustomsService],
})
export class CustomsModule implements OnModuleInit {
  constructor(
    private readonly relay: OutboxRelay,
    private readonly customs: CustomsService,
  ) {}

  onModuleInit(): void {
    this.relay.on('custom.request_created', (m) => this.customs.onRequestCreated(m));
    this.relay.on('order.placed', (m) => this.customs.onOrderPlaced(m));
  }
}
