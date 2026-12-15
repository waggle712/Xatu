import { Module, type OnModuleInit } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { OutboxRelay } from '../../outbox/outbox.relay.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { FestivalsController, SellerPreordersController } from './festivals.controller.js';
import { FestivalsJobs } from './festivals.jobs.js';
import { FestivalsService } from './festivals.service.js';

/** Festival Pre-order Calendar (prompt 27). Owns festival_campaigns and preorder_windows. */
@Module({
  imports: [IdentityModule, CatalogModule, ProfilesModule, NotificationsModule, FlagsModule],
  controllers: [FestivalsController, SellerPreordersController],
  providers: [FestivalsService, FestivalsJobs, RateLimitGuard],
  exports: [FestivalsService],
})
export class FestivalsModule implements OnModuleInit {
  constructor(
    private readonly relay: OutboxRelay,
    private readonly festivals: FestivalsService,
  ) {}

  onModuleInit(): void {
    this.relay.on('order.placed', (m) => this.festivals.onOrderPlaced(m));
  }
}
