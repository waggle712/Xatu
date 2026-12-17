import { ShopChatModule } from '../shopchat/shopchat.module.js';
import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdempotencyInterceptor } from '../../common/idempotency.js';
import { AdminModule } from '../admin/admin.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { MediaModule } from '../media/media.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { ReelVisibilityModule } from '../reels/reel-visibility.js';
import { AdminDisputesController, DisputesController } from './disputes.controller.js';
import { DisputesService } from './disputes.service.js';
import { GrievancesService } from './grievances.service.js';
import { KycReviewService } from './kyc-review.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { ReviewsService } from './reviews.service.js';
import {
  AdminTrustController,
  GrievancesController,
  ReviewsController,
} from './trust.controller.js';
import { TrustJobs } from './trust.jobs.js';

/**
 * Trust and safety. Owns reports, disputes, reviews and grievances. Reaches orders, listings,
 * shops, media and refunds only through their modules' services.
 */
@Module({
  imports: [
    IdentityModule,
    CatalogModule,
    FlagsModule,
    ProfilesModule,
    OrdersModule,
    MediaModule,
    LedgerModule,
    AdminModule,
    ShopChatModule,
    ReelVisibilityModule,
  ],
  controllers: [
    ReportsController,
    DisputesController,
    AdminDisputesController,
    ReviewsController,
    GrievancesController,
    AdminTrustController,
  ],
  providers: [
    ReportsService,
    DisputesService,
    ReviewsService,
    KycReviewService,
    GrievancesService,
    TrustJobs,
    RateLimitGuard,
    IdempotencyInterceptor,
  ],
  exports: [ReportsService, ReviewsService, GrievancesService],
})
export class TrustModule {}
