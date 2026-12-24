import { Module } from '@nestjs/common';
import { IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { IdentityModule } from '../identity/identity.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { MediaModule } from '../media/media.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { AdminConsoleController } from './admin-console.controller.js';
import { AdminConsoleService } from './admin-console.service.js';
import { AdminInsightsService } from './admin-insights.service.js';
import { AdminRowsService } from './admin-rows.service.js';
import { AdminCommissionController } from './admin-commission.controller.js';
import { AdminCommissionService } from './admin-commission.service.js';
import { AdminSellersController } from './admin-sellers.controller.js';
import { AdminSellersService } from './admin-sellers.service.js';
import { AdminAuthController, AdminMeController } from './admin-auth.controller.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminRefundsController } from './admin-refunds.controller.js';
import { AdminRefundsService } from './admin-refunds.service.js';
import { AdminFlagsController } from './admin-flags.controller.js';
import { AdminFlagsService } from './admin-flags.service.js';
import { FlagsModule } from '../flags/flags.module.js';
import { CustomsModule } from '../customs/customs.module.js';
import { FestivalsModule } from '../festivals/festivals.module.js';
import { GiftsModule } from '../gifts/gifts.module.js';
import { GroupOrdersModule } from '../orders/group-orders.module.js';
import { AdminCustomsController } from './admin-customs.controller.js';
import { AdminFestivalsController } from './admin-festivals.controller.js';
import { AdminGiftsController } from './admin-gifts.controller.js';
import { AdminGroupOrdersController } from './admin-group-orders.controller.js';
import { AccessService } from './access.service.js';
import { PeopleGuard, StaffGuard } from './staff.guard.js';
import { StaffService } from './staff.service.js';

/**
 * Admin: staff roles, the admin audit log and staff tools (refunds now; the console in prompt
 * 20). Owns staff_members and admin_audit_logs; everything else through other modules' services.
 */
@Module({
  imports: [
    IdentityModule,
    FlagsModule,
    OrdersModule,
    PaymentsModule,
    LedgerModule,
    ProfilesModule,
    CatalogModule,
    CustomsModule,
    FestivalsModule,
    GiftsModule,
    GroupOrdersModule,
    MediaModule,
  ],
  controllers: [
    AdminFlagsController,
    AdminCustomsController,
    AdminFestivalsController,
    AdminGiftsController,
    AdminGroupOrdersController,
    AdminAuthController,
    AdminMeController,
    AdminRefundsController,
    AdminSellersController,
    AdminCommissionController,
    AdminConsoleController,
  ],
  providers: [
    AdminFlagsService,
    StaffService,
    AdminAuthService,
    AccessService,
    StaffGuard,
    PeopleGuard,
    AdminRefundsService,
    AdminSellersService,
    AdminCommissionService,
    AdminConsoleService,
    AdminInsightsService,
    AdminRowsService,
    RateLimitGuard,
    IdempotencyInterceptor,
  ],
  exports: [
    AdminRowsService,
    StaffService,
    AdminAuthService,
    AccessService,
    StaffGuard,
    PeopleGuard,
    AdminRefundsService,
  ],
})
export class AdminModule {}
