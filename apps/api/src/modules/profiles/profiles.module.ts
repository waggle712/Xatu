import { FlagsModule } from '../flags/flags.module.js';
import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MediaModule } from '../media/media.module.js';
import { KycController } from './kyc.controller.js';
import { KycService } from './kyc.service.js';
import { ProfilesController } from './profiles.controller.js';
import { ProfilesService } from './profiles.service.js';
import { FakeVerificationProvider, VERIFICATION_PROVIDER } from './verification.provider.js';

/**
 * Profiles: shops (seller profiles), categories for onboarding, public shop pages, and seller
 * KYC (seller_kyc; staff decisions come through the admin module, payouts read it via KycService).
 */
@Module({
  imports: [FlagsModule, IdentityModule, MediaModule],
  controllers: [ProfilesController, KycController],
  providers: [
    ProfilesService,
    KycService,
    RateLimitGuard,
    { provide: VERIFICATION_PROVIDER, useClass: FakeVerificationProvider },
  ],
  exports: [ProfilesService, KycService],
})
export class ProfilesModule {}
