import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MediaModule } from '../media/media.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { ReelVisibilityModule } from '../reels/reel-visibility.js';
import { ShopChatController } from './shopchat.controller.js';
import { ShopChatService } from './shopchat.service.js';

/**
 * Shop chat: a buyer asks a shop about a pre-order before ordering. Owns shop_conversations,
 * shop_messages and chat_blocks; learns about shops only through ProfilesService.
 */
@Module({
  imports: [
    CatalogModule,
    IdentityModule,
    FlagsModule,
    MediaModule,
    ProfilesModule,
    ReelVisibilityModule,
  ],
  controllers: [ShopChatController],
  providers: [ShopChatService, RateLimitGuard],
  exports: [ShopChatService],
})
export class ShopChatModule {}
