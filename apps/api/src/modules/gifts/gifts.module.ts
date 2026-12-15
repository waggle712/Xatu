import { Module, type OnModuleInit } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { OutboxRelay } from '../../outbox/outbox.relay.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FlagsModule } from '../flags/flags.module.js';
import { MediaModule } from '../media/media.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { GiftPageController } from './gifts.controller.js';
import { GiftsJobs } from './gifts.jobs.js';
import { GiftsService } from './gifts.service.js';

/** Gift in Trichy (prompt 28). Owns gift_orders. */
@Module({
  imports: [
    CatalogModule,
    FlagsModule,
    MediaModule,
    NotificationsModule,
    OrdersModule,
    ProfilesModule,
  ],
  controllers: [GiftPageController],
  providers: [GiftsService, GiftsJobs, RateLimitGuard],
  exports: [GiftsService],
})
export class GiftsModule implements OnModuleInit {
  constructor(
    private readonly relay: OutboxRelay,
    private readonly gifts: GiftsService,
  ) {}

  onModuleInit(): void {
    this.relay.on('order.placed', (m) => this.gifts.onOrderPlaced(m));
    this.relay.on('gift.claimed', (m) => this.gifts.onClaimed(m));
    this.relay.on('identity.user_signed_up', (m) => this.gifts.onUserSignedUp(m));
  }
}
