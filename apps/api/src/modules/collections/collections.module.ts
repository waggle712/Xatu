import { Module } from '@nestjs/common';
import { IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { AdminModule } from '../admin/admin.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MediaModule } from '../media/media.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { CollectionsAdminController } from './collections-admin.controller.js';
import { CollectionsController } from './collections.controller.js';
import { CollectionsService } from './collections.service.js';

/** Photos with several products marked by dots. Owns collections and collection_products. */
@Module({
  imports: [AdminModule, CatalogModule, FlagsModule, IdentityModule, MediaModule, ProfilesModule],
  controllers: [CollectionsController, CollectionsAdminController],
  providers: [CollectionsService, RateLimitGuard, IdempotencyInterceptor],
})
export class CollectionsModule {}
