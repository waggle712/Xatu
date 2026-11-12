import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { MessagingController } from './messaging.controller.js';
import { MessagingService } from './messaging.service.js';

/**
 * Messaging: order chat between buyer and maker (masked). Owns order_messages; reads orders
 * only through OrdersService.
 */
@Module({
  imports: [IdentityModule, OrdersModule],
  controllers: [MessagingController],
  providers: [MessagingService, RateLimitGuard],
  exports: [MessagingService],
})
export class MessagingModule {}
