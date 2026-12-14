import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MediaModule } from '../media/media.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { FreshController } from './fresh.controller.js';
import { FreshJobs } from './fresh.jobs.js';
import { FreshService } from './fresh.service.js';

/** Fresh Today (prompt 23). Owns batches. */
@Module({
  imports: [IdentityModule, CatalogModule, MediaModule, ProfilesModule, FlagsModule],
  controllers: [FreshController],
  providers: [FreshService, FreshJobs, RateLimitGuard],
  exports: [FreshService],
})
export class FreshModule {}
