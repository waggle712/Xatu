import { Logger, Module, type OnModuleInit } from '@nestjs/common';
import { IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { OutboxRelay } from '../../outbox/outbox.relay.js';
import { AdminModule } from '../admin/admin.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MediaModule } from '../media/media.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { SearchModule } from '../search/search.module.js';
import { ShopChatModule } from '../shopchat/shopchat.module.js';
import { TrustModule } from '../trust/trust.module.js';
import { ReelCommentsService } from './reel-comments.service.js';
import { ReelCounters } from './reel-counters.js';
import { MediaService } from '../media/media.service.js';
import { REEL_FILES_SYNC, ReelVisibilityModule } from './reel-visibility.js';
import { ReelsAdminController } from './reels-admin.controller.js';
import { ReelsAdminService } from './reels-admin.service.js';
import { ReelsController } from './reels.controller.js';
import { ReelsFeedService } from './reels-feed.service.js';
import { ReelsJobs } from './reels.jobs.js';
import { REEL_FILES_DELETE, ReelsService } from './reels.service.js';

/**
 * Seller reels: short shop videos with tagged products. Owns reels, reel_products, reel_likes,
 * reel_comments, reel_views and reel_edits; reaches shops, products, media, reviews and chat only through
 * their modules' services. Documented exception: the feed query (ReelsFeedService) reads
 * seller_profiles and shop_follows in SQL, like the home feed does.
 */
@Module({
  imports: [
    AdminModule,
    CatalogModule,
    FlagsModule,
    IdentityModule,
    MediaModule,
    ProfilesModule,
    ReelVisibilityModule,
    SearchModule,
    ShopChatModule,
    TrustModule,
  ],
  controllers: [ReelsController, ReelsAdminController],
  providers: [
    ReelsService,
    ReelsAdminService,
    ReelsFeedService,
    ReelCommentsService,
    ReelCounters,
    ReelsJobs,
    RateLimitGuard,
    IdempotencyInterceptor,
  ],
  exports: [ReelsService, ReelVisibilityModule],
})
export class ReelsModule implements OnModuleInit {
  private readonly logger = new Logger(ReelsModule.name);

  constructor(
    private readonly relay: OutboxRelay,
    private readonly reels: ReelsService,
    private readonly media: MediaService,
  ) {}

  onModuleInit(): void {
    this.relay.on(REEL_FILES_DELETE, (m) => this.reels.deleteFiles(m));
    this.relay.on(REEL_FILES_SYNC, async (m) => {
      const suffix = typeof m.payload.suffix === 'string' ? m.payload.suffix : undefined;
      try {
        await this.reels.syncFiles(m.aggregateId, 'relay', suffix);
      } catch (e) {
        // The relay retries (about 9 hours) and then parks the event with a Sentry alert; this
        // names the reel whose files are not where its status says.
        this.logger.error(`Reel ${m.aggregateId} files sync failed: ${String(e)}`);
        throw e;
      }
    });
    this.media.setReelUploadPolicy((userId) => this.reels.assertCanUpload(userId));
  }
}
