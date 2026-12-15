import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MediaModule } from '../media/media.module.js';
import { TrustModule } from '../trust/trust.module.js';
import { LegalController } from './legal.controller.js';
import { PrivacyController } from './privacy.controller.js';
import { PrivacyJobs } from './privacy.jobs.js';
import { PrivacyService } from './privacy.service.js';

/** Consent, data export and account deletion (prompt 21). */
@Module({
  imports: [IdentityModule, MediaModule, TrustModule],
  controllers: [PrivacyController, LegalController],
  providers: [PrivacyService, PrivacyJobs, RateLimitGuard],
  exports: [PrivacyService],
})
export class PrivacyModule {}
