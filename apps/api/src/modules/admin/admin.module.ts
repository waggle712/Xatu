import { Module } from '@nestjs/common';
import { IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { IdentityModule } from '../identity/identity.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { AdminSellersController } from './admin-sellers.controller.js';
import { AdminSellersService } from './admin-sellers.service.js';
import { AdminAuthController, AdminMeController } from './admin-auth.controller.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminRefundsController } from './admin-refunds.controller.js';
import { AdminRefundsService } from './admin-refunds.service.js';
import { StaffGuard } from './staff.guard.js';
import { StaffService } from './staff.service.js';

/**
 * Admin: staff roles, the admin audit log and staff tools (refunds now; the console in prompt
 * 20). Owns staff_members and admin_audit_logs; everything else through other modules' services.
 */
@Module({
  imports: [IdentityModule, OrdersModule, PaymentsModule, LedgerModule, ProfilesModule],
  controllers: [
    AdminAuthController,
    AdminMeController,
    AdminRefundsController,
    AdminSellersController,
  ],
  providers: [
    StaffService,
    AdminAuthService,
    StaffGuard,
    AdminRefundsService,
    AdminSellersService,
    RateLimitGuard,
    IdempotencyInterceptor,
  ],
  exports: [StaffService, AdminAuthService, StaffGuard, AdminRefundsService],
})
export class AdminModule {}
