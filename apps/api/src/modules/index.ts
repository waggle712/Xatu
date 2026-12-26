import { AdminModule } from './admin/admin.module.js';
import { FlagsModule } from './flags/flags.module.js';
import { FreshModule } from './fresh/fresh.module.js';
import { EngagementModule } from './engagement/engagement.module.js';
import { CustomsModule } from './customs/customs.module.js';
import { FestivalsModule } from './festivals/festivals.module.js';
import { GiftsModule } from './gifts/gifts.module.js';
import { GroupOrdersModule } from './orders/group-orders.module.js';
import { CollectionsModule } from './collections/collections.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ContentModule } from './content/content.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { OtpModule } from './identity/otp/otp.module.js';
import { LedgerModule } from './ledger/ledger.module.js';
import { MediaModule } from './media/media.module.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { EngineeringModule } from './engineering/engineering.module.js';
import { PeopleModule } from './people/people.module.js';
import { PrivacyModule } from './privacy/privacy.module.js';
import { ReelsModule } from './reels/reels.module.js';
import { ProfilesModule } from './profiles/profiles.module.js';
import { ShopChatModule } from './shopchat/shopchat.module.js';
import { SearchModule } from './search/search.module.js';
import { TrustModule } from './trust/trust.module.js';

export const domainModules = [
  IdentityModule,
  FlagsModule,
  OtpModule,
  MediaModule,
  ProfilesModule,
  ContentModule,
  CatalogModule,
  OrdersModule,
  PaymentsModule,
  LedgerModule,
  TrustModule,
  MessagingModule,
  NotificationsModule,
  AdminModule,
  EngineeringModule,
  PeopleModule,
  SearchModule,
  PrivacyModule,
  FreshModule,
  EngagementModule,
  CustomsModule,
  FestivalsModule,
  GiftsModule,
  GroupOrdersModule,
  ShopChatModule,
  ReelsModule,
  CollectionsModule,
];
