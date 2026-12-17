import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MediaModule } from '../media/media.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { ShopChatModule } from '../shopchat/shopchat.module.js';
import { TrustModule } from '../trust/trust.module.js';
import { ReelsController } from './reels.controller.js';
import { ReelsService } from './reels.service.js';

/**
 * Seller reels: short shop videos with tagged products. Owns reels, reel_products, reel_likes,
 * reel_views and reel_edits; reaches shops, products, media, reviews and chat only through
 * their modules' services.
 */
@Module({
  imports: [
    CatalogModule,
    FlagsModule,
    IdentityModule,
    MediaModule,
    ProfilesModule,
    ShopChatModule,
    TrustModule,
  ],
  controllers: [ReelsController],
  providers: [ReelsService, RateLimitGuard],
  exports: [ReelsService],
})
export class ReelsModule {}
