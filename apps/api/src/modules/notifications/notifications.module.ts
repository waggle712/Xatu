import { Module, type OnModuleInit } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { OutboxRelay } from '../../outbox/outbox.relay.js';
import { FlagsModule } from '../flags/flags.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ShopChatModule } from '../shopchat/shopchat.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { ExpoPushProvider, FakeSmsProvider, PUSH_PROVIDER, SMS_PROVIDER } from './providers.js';

/** Topics that tell someone something. Handlers only write rows; sending is a separate job. */
export const NOTIFYING_TOPICS = [
  'order.placed',
  'order.seller_reminder',
  'order.accepted',
  'order.preparing',
  'order.ready_for_pickup',
  'order.out_for_delivery',
  'order.cancelled_by_seller',
  'order.cancelled_by_buyer',
  'order.completed',
  'payment.refunded',
  'chat.message',
  'shop_chat.message',
  'dispute.opened',
  'dispute.decided',
  'reel.reviewed',
  'shop.decided',
] as const;

/**
 * Notifications: in-app inbox, Expo push, SMS fallback (provider not chosen: fake). Owns
 * notifications and notification_deliveries. A failure here never changes order or payment
 * state: handlers only read orders (OrdersService) and write their own rows.
 */
@Module({
  imports: [IdentityModule, OrdersModule, FlagsModule, ShopChatModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    RateLimitGuard,
    { provide: PUSH_PROVIDER, useClass: ExpoPushProvider },
    { provide: SMS_PROVIDER, useClass: FakeSmsProvider },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule implements OnModuleInit {
  constructor(
    private readonly relay: OutboxRelay,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    for (const topic of NOTIFYING_TOPICS) {
      this.relay.on(topic, (m) => this.notifications.onEvent(m));
    }
  }
}
